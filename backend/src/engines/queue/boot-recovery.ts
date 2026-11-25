import { MessageStatus } from "@prisma/client";
import { env } from "../../config/env";
import { prisma } from "../../config/prisma";
import { dispatchQueue } from "./dispatch.queue";

/**
 * One-time boot reconciliation (not a cron job).
 * Recovers orphaned PROCESSING rows after an abrupt crash and guarantees
 * every SCHEDULED DB row has a matching delayed/waiting BullMQ job.
 */
export async function reconcileInterruptedJobs(): Promise<void> {
  const staleCutoff = new Date(Date.now() - 2 * 60 * 1000);

  const recovered = await prisma.outboundMessage.updateMany({
    where: {
      status: MessageStatus.PROCESSING,
      updatedAt: { lt: staleCutoff },
    },
    data: {
      status: MessageStatus.SCHEDULED,
    },
  });

  if (recovered.count > 0) {
    console.log(`[boot-recovery] Reset ${recovered.count} interrupted PROCESSING messages`);
  }

  const pendingMessages = await prisma.outboundMessage.findMany({
    where: { status: MessageStatus.SCHEDULED },
    include: {
      batch: {
        select: { delaySeconds: true, hourlyLimit: true },
      },
      senderMailbox: {
        select: { hourlyLimitOverride: true },
      },
    },
    take: 5000,
  });

  let reattachedCount = 0;
  for (const msg of pendingMessages) {
    const existingJob = await dispatchQueue.getJob(msg.id);
    if (existingJob) {
      continue;
    }

    const effectiveDelayMs = Math.max(
      env.MIN_SEND_DELAY_MS,
      msg.batch.delaySeconds * 1000
    );
    const effectiveHourlyLimit =
      msg.batch.hourlyLimit ??
      msg.senderMailbox.hourlyLimitOverride ??
      env.MAX_EMAILS_PER_HOUR_PER_SENDER;

    await dispatchQueue.add(
      "send-email",
      {
        outboundMessageId: msg.id,
        batchId: msg.batchId,
        userId: msg.userId,
        senderMailboxId: msg.senderMailboxId,
        effectiveDelayMs,
        effectiveHourlyLimit,
      },
      {
        jobId: msg.id,
        delay: Math.max(0, msg.scheduledFor.getTime() - Date.now()),
      }
    );
    reattachedCount += 1;
  }

  if (reattachedCount > 0) {
    console.log(`[boot-recovery] Re-attached ${reattachedCount} scheduled jobs to BullMQ`);
  }
}
