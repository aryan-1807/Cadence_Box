import { redisClient } from "../../config/redis";
import { env } from "../../config/env";
import { prisma } from "../../config/prisma";
import { slackService } from "../../modules/slack/slack.service";

const CHECK_AND_INCREMENT_QUOTA_LUA = `
local senderKey = KEYS[1]
local globalKey = KEYS[2]
local senderLimit = tonumber(ARGV[1])
local globalLimit = tonumber(ARGV[2])
local ttlSeconds = tonumber(ARGV[3])

local senderCount = tonumber(redis.call("GET", senderKey) or "0")
if senderCount >= senderLimit then
  return {0, senderCount}
end

local globalCount = tonumber(redis.call("GET", globalKey) or "0")
if globalCount >= globalLimit then
  return {-1, globalCount}
end

local newSenderCount = redis.call("INCR", senderKey)
if newSenderCount == 1 then
  redis.call("EXPIRE", senderKey, ttlSeconds)
end

local newGlobalCount = redis.call("INCR", globalKey)
if newGlobalCount == 1 then
  redis.call("EXPIRE", globalKey, ttlSeconds)
end

return {1, newSenderCount}
`;

export function formatUtcHourBucket(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  const h = String(date.getUTCHours()).padStart(2, "0");
  return `${y}${m}${d}${h}`;
}

export function getNextUtcHourStart(now: Date): Date {
  const next = new Date(now.getTime());
  next.setUTCMinutes(0, 0, 0);
  next.setUTCHours(next.getUTCHours() + 1);
  return next;
}

export interface QuotaCheckInput {
  userId: string;
  senderMailboxId: string;
  senderEmail: string;
  senderName: string;
  effectiveHourlyLimit: number;
  effectiveDelayMs: number;
}

export type QuotaDecision =
  | { allowed: true; hourBucket: string; currentCount: number }
  | {
      allowed: false;
      reason: "SENDER_LIMIT" | "GLOBAL_LIMIT";
      hourBucket: string;
      rescheduleAt: Date;
      limitValue: number;
    };

class QuotaWindowGuard {
  public async acquireOrDefer(input: QuotaCheckInput): Promise<QuotaDecision> {
    const now = new Date();
    const hourBucket = formatUtcHourBucket(now);
    const senderKey = `cadence:quota:sender:${input.senderMailboxId}:${hourBucket}`;
    const globalKey = `cadence:quota:global:${hourBucket}`;

    const senderLimit = Math.max(1, input.effectiveHourlyLimit);
    const globalLimit = Math.max(1, env.GLOBAL_MAX_EMAILS_PER_HOUR);

    const result = (await redisClient.eval(
      CHECK_AND_INCREMENT_QUOTA_LUA,
      2,
      senderKey,
      globalKey,
      String(senderLimit),
      String(globalLimit),
      "7200"
    )) as [number, number];

    const status = Number(result[0]);
    const count = Number(result[1]);

    if (status === 1) {
      return { allowed: true, hourBucket, currentCount: count };
    }

    const reason = status === 0 ? "SENDER_LIMIT" : "GLOBAL_LIMIT";
    const activeLimit = status === 0 ? senderLimit : globalLimit;

    const nextHourStart = getNextUtcHourStart(now);
    const nextHourBucket = formatUtcHourBucket(nextHourStart);
    const overflowKey = `cadence:overflow:${input.senderMailboxId}:${nextHourBucket}`;

    const slot = await redisClient.incr(overflowKey);
    if (slot === 1) {
      await redisClient.expire(overflowKey, 14400);
    }

    // Spread overflowed jobs across future hour buckets while preserving FIFO spacing
    const hourOffset = Math.floor((slot - 1) / senderLimit);
    const slotInHour = (slot - 1) % senderLimit;
    const maxSafeStepMs = Math.max(250, Math.floor(3500_000 / senderLimit));
    const stepMs = Math.min(input.effectiveDelayMs, maxSafeStepMs);
    const rescheduleAt = new Date(
      nextHourStart.getTime() + hourOffset * 3600_000 + slotInHour * stepMs
    );

    await this.recordAndNotifyLimitHit({
      userId: input.userId,
      senderMailboxId: input.senderMailboxId,
      senderEmail: input.senderEmail,
      senderName: input.senderName,
      hourBucket,
      limitValue: activeLimit,
      rescheduleAt,
    });

    return {
      allowed: false,
      reason,
      hourBucket,
      rescheduleAt,
      limitValue: activeLimit,
    };
  }

  private async recordAndNotifyLimitHit(params: {
    userId: string;
    senderMailboxId: string;
    senderEmail: string;
    senderName: string;
    hourBucket: string;
    limitValue: number;
    rescheduleAt: Date;
  }): Promise<void> {
    const alertDedupKey = `cadence:slack-alerted:${params.senderMailboxId}:${params.hourBucket}`;
    const shouldAlertSlack = (await redisClient.set(alertDedupKey, "1", "EX", 3600, "NX")) === "OK";

    let slackNotified = false;
    if (shouldAlertSlack) {
      slackNotified = await slackService.notifyRateLimitHit({
        userId: params.userId,
        senderEmail: params.senderEmail,
        senderName: params.senderName,
        hourlyLimit: params.limitValue,
        hourBucket: params.hourBucket,
        rescheduledFor: params.rescheduleAt,
      });
    }

    try {
      await prisma.rateLimitEvent.upsert({
        where: {
          senderMailboxId_hourBucket: {
            senderMailboxId: params.senderMailboxId,
            hourBucket: params.hourBucket,
          },
        },
        update: {
          deferredJobsCount: { increment: 1 },
          ...(slackNotified ? { slackNotified: true } : {}),
        },
        create: {
          userId: params.userId,
          senderMailboxId: params.senderMailboxId,
          hourBucket: params.hourBucket,
          limitValue: params.limitValue,
          deferredJobsCount: 1,
          slackNotified,
        },
      });
    } catch (err) {
      console.warn(
        "[quota] Failed to persist rate_limit_event:",
        err instanceof Error ? err.message : err
      );
    }
  }
}

export const quotaWindowGuard = new QuotaWindowGuard();
