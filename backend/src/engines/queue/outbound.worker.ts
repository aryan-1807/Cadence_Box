import { DelayedError, Job, Worker } from "bullmq";
import { MessageStatus, OutboundMessage } from "@prisma/client";
import { env } from "../../config/env";
import { prisma } from "../../config/prisma";
import { createRedisConnection } from "../../config/redis";
import { messageIndexer } from "../search/message-indexer";
import { etherealMailer } from "../smtp/ethereal-mailer";
import { OutboundJobPayload } from "./dispatch.queue";
import { quotaWindowGuard } from "./quota-window.guard";
import { spacingCoordinator } from "./spacing.coordinator";

const INLINE_WAIT_THRESHOLD_MS = 5000;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function stripHtmlToPlainText(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

async function claimMessageForProcessing(
  outboundMessageId: string
): Promise<OutboundMessage | null> {
  const result = await prisma.outboundMessage.updateMany({
    where: {
      id: outboundMessageId,
      status: MessageStatus.SCHEDULED,
    },
    data: {
      status: MessageStatus.PROCESSING,
    },
  });
  if (result.count === 0) {
    return null;
  }
  return prisma.outboundMessage.findUnique({
    where: { id: outboundMessageId },
  });
}

async function processOutboundJob(
  job: Job<OutboundJobPayload>,
  token?: string
): Promise<void> {
  const { outboundMessageId, effectiveDelayMs, effectiveHourlyLimit } = job.data;

  // Stage 1: Atomic DB idempotency claim
  const claimed = await claimMessageForProcessing(outboundMessageId);
  if (!claimed) {
    return;
  }

  const [mailbox, attachments] = await Promise.all([
    prisma.senderMailbox.findUnique({ where: { id: claimed.senderMailboxId } }),
    prisma.messageAttachment.findMany({ where: { batchId: claimed.batchId } }),
  ]);

  if (!mailbox) {
    await prisma.outboundMessage.update({
      where: { id: claimed.id },
      data: {
        status: MessageStatus.FAILED,
        errorMessage: "Sender mailbox no longer exists",
      },
    });
    await messageIndexer.updateFields(claimed.id, { status: MessageStatus.FAILED });
    return;
  }

  // Stage 2: Minimum inter-email spacing guard across concurrent workers
  const spacing = await spacingCoordinator.reserveSlot(mailbox.id, effectiveDelayMs);
  if (spacing.waitMs > INLINE_WAIT_THRESHOLD_MS && token) {
    const deferredDate = new Date(spacing.reservedAtMs);
    await prisma.outboundMessage.update({
      where: { id: claimed.id },
      data: {
        status: MessageStatus.SCHEDULED,
        scheduledFor: deferredDate,
      },
    });
    await messageIndexer.updateFields(claimed.id, {
      status: MessageStatus.SCHEDULED,
      scheduledFor: deferredDate.toISOString(),
    });
    await job.moveToDelayed(spacing.reservedAtMs, token);
    throw new DelayedError();
  }

  // Stage 3: Per-sender & global hourly rate-limit guard (Redis atomic Lua)
  const quotaDecision = await quotaWindowGuard.acquireOrDefer({
    userId: claimed.userId,
    senderMailboxId: mailbox.id,
    senderEmail: mailbox.emailAddress,
    senderName: mailbox.displayName,
    effectiveHourlyLimit,
    effectiveDelayMs,
  });

  if (!quotaDecision.allowed) {
    await prisma.outboundMessage.update({
      where: { id: claimed.id },
      data: {
        status: MessageStatus.SCHEDULED,
        scheduledFor: quotaDecision.rescheduleAt,
        rateLimitDeferredCount: { increment: 1 },
      },
    });
    await messageIndexer.updateFields(claimed.id, {
      status: MessageStatus.SCHEDULED,
      scheduledFor: quotaDecision.rescheduleAt.toISOString(),
    });
    if (token) {
      await job.moveToDelayed(quotaDecision.rescheduleAt.getTime(), token);
      throw new DelayedError();
    }
    throw new Error("Quota exceeded without job token; retrying via BullMQ backoff");
  }

  // Honor short spacing wait inline before SMTP call
  if (spacing.waitMs > 0) {
    await sleep(spacing.waitMs);
  }

  // Stage 4: Ethereal SMTP send & persistence update
  try {
    const result = await etherealMailer.send(mailbox, {
      to: claimed.recipientEmail,
      subject: claimed.subject,
      html: claimed.htmlBody,
      text: stripHtmlToPlainText(claimed.htmlBody) || claimed.textSnippet,
      attachments: attachments.map((att) => ({
        filename: att.fileName,
        path: att.storagePath,
        contentType: att.mimeType,
      })),
    });

    const sentAt = new Date();
    await prisma.outboundMessage.update({
      where: { id: claimed.id },
      data: {
        status: MessageStatus.SENT,
        sentAt,
        providerMessageId: result.messageId,
        etherealPreviewUrl: result.previewUrl,
        errorMessage: null,
      },
    });

    await messageIndexer.updateFields(claimed.id, {
      status: MessageStatus.SENT,
      sentAt: sentAt.toISOString(),
    });
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : "Unknown SMTP dispatch error";
    const maxAttempts = job.opts.attempts ?? 1;
    const isFinalAttempt = job.attemptsMade + 1 >= maxAttempts;

    if (isFinalAttempt) {
      await prisma.outboundMessage.update({
        where: { id: claimed.id },
        data: {
          status: MessageStatus.FAILED,
          errorMessage: errorMsg,
        },
      });
      await messageIndexer.updateFields(claimed.id, { status: MessageStatus.FAILED });
    } else {
      // Revert to SCHEDULED so next BullMQ retry can reclaim cleanly
      await prisma.outboundMessage.update({
        where: { id: claimed.id },
        data: {
          status: MessageStatus.SCHEDULED,
          errorMessage: errorMsg,
        },
      });
    }

    throw err;
  }
}

export interface RunningWorkerHandle {
  worker: Worker<OutboundJobPayload>;
  close: () => Promise<void>;
}

export function startOutboundWorker(): RunningWorkerHandle {
  const workerConnection = createRedisConnection("worker");

  const worker = new Worker<OutboundJobPayload>(
    env.QUEUE_NAME,
    async (job, token) => processOutboundJob(job, token),
    {
      connection: workerConnection,
      concurrency: env.WORKER_CONCURRENCY,
      lockDuration: 60_000,
    }
  );

  worker.on("completed", (job) => {
    console.log(`[worker] Delivered job ${job.id}`);
  });

  worker.on("failed", (job, err) => {
    console.error(`[worker] Job ${job?.id ?? "unknown"} failed:`, err.message);
  });

  worker.on("error", (err) => {
    console.error("[worker] Worker error:", err.message);
  });

  console.log(
    `[worker] OutboundWorker listening on '${env.QUEUE_NAME}' (concurrency=${env.WORKER_CONCURRENCY})`
  );

  return {
    worker,
    close: async () => {
      await worker.close();
      await workerConnection.quit();
    },
  };
}
