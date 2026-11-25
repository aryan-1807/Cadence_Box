import crypto from "crypto";
import sanitizeHtml from "sanitize-html";
import { MessageStatus } from "@prisma/client";
import { env } from "../../config/env";
import { prisma } from "../../config/prisma";
import { dispatchQueue } from "../../engines/queue/dispatch.queue";
import { messageIndexer } from "../../engines/search/message-indexer";
import { AppError } from "../../middleware/error-handler";
import { CreateDispatchInput } from "./dispatch.schema";

function buildTextSnippet(html: string): string {
  const plain = html
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  return plain.slice(0, 180);
}

function generateTrackingCode(): string {
  const token = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `CB#${token}`;
}

function sanitizeEmailHtml(dirtyHtml: string): string {
  return sanitizeHtml(dirtyHtml, {
    allowedTags: sanitizeHtml.defaults.allowedTags.concat([
      "img",
      "h1",
      "h2",
      "h3",
      "u",
      "span",
    ]),
    allowedAttributes: {
      ...sanitizeHtml.defaults.allowedAttributes,
      "*": ["style", "class"],
      img: ["src", "alt", "width", "height"],
      a: ["href", "target", "rel"],
    },
  });
}

export interface UploadedAttachmentFile {
  originalname: string;
  mimetype: string;
  size: number;
  path: string;
}

class DispatchService {
  public async scheduleBatch(
    userId: string,
    input: CreateDispatchInput,
    uploadedFiles: UploadedAttachmentFile[]
  ) {
    const mailbox = await prisma.senderMailbox.findFirst({
      where: { id: input.senderMailboxId, userId },
    });

    if (!mailbox) {
      throw new AppError(404, "MAILBOX_NOT_FOUND", "Selected sender mailbox not found");
    }

    // Deduplicate recipients within the batch
    const deduped = new Map<string, string | null>();
    for (const r of input.recipients) {
      const email = r.email.trim().toLowerCase();
      if (!deduped.has(email)) {
        deduped.set(email, r.name?.trim() || null);
      }
    }
    const recipients = Array.from(deduped.entries()).map(([email, name]) => ({
      email,
      name,
    }));

    const cleanHtml = sanitizeEmailHtml(input.htmlBody);
    const snippet = buildTextSnippet(cleanHtml);
    const nowMs = Date.now();
    const requestedStartMs = input.scheduledStartAt
      ? new Date(input.scheduledStartAt).getTime()
      : nowMs;
    const baseStartMs = Math.max(nowMs, requestedStartMs);

    const effectiveDelayMs = Math.max(env.MIN_SEND_DELAY_MS, input.delaySeconds * 1000);
    const effectiveHourlyLimit =
      input.hourlyLimit ??
      mailbox.hourlyLimitOverride ??
      env.MAX_EMAILS_PER_HOUR_PER_SENDER;

    const batchId = crypto.randomUUID();
    const messageRecords = recipients.map((recipient, idx) => ({
      id: crypto.randomUUID(),
      batchId,
      userId,
      senderMailboxId: mailbox.id,
      recipientEmail: recipient.email,
      recipientName: recipient.name,
      subject: input.subject.trim(),
      htmlBody: cleanHtml,
      textSnippet: snippet,
      status: MessageStatus.SCHEDULED,
      scheduledFor: new Date(baseStartMs + idx * effectiveDelayMs),
      trackingCode: generateTrackingCode(),
    }));

    await prisma.$transaction(async (tx) => {
      await tx.dispatchBatch.create({
        data: {
          id: batchId,
          userId,
          senderMailboxId: mailbox.id,
          subject: input.subject.trim(),
          htmlBody: cleanHtml,
          textSnippet: snippet,
          delaySeconds: input.delaySeconds,
          hourlyLimit: input.hourlyLimit ?? null,
          scheduledStartAt: new Date(baseStartMs),
          totalRecipients: recipients.length,
        },
      });

      if (uploadedFiles.length > 0) {
        await tx.messageAttachment.createMany({
          data: uploadedFiles.map((file) => ({
            batchId,
            fileName: file.originalname,
            mimeType: file.mimetype || "application/octet-stream",
            byteSize: file.size,
            storagePath: file.path,
          })),
        });
      }

      await tx.outboundMessage.createMany({
        data: messageRecords,
      });
    });

    // Enqueue persistent BullMQ delayed jobs (zero cron)
    await dispatchQueue.addBulk(
      messageRecords.map((msg) => ({
        name: "send-email",
        data: {
          outboundMessageId: msg.id,
          batchId,
          userId,
          senderMailboxId: mailbox.id,
          effectiveDelayMs,
          effectiveHourlyLimit,
        },
        opts: {
          jobId: msg.id,
          delay: Math.max(0, msg.scheduledFor.getTime() - Date.now()),
        },
      }))
    );

    // Index in Elasticsearch for instant full-text search
    await messageIndexer.bulkIndex(
      messageRecords.map((msg) => ({
        id: msg.id,
        userId,
        senderMailboxId: mailbox.id,
        senderEmail: mailbox.emailAddress,
        senderName: mailbox.displayName,
        recipientEmail: msg.recipientEmail,
        recipientName: msg.recipientName,
        subject: msg.subject,
        textSnippet: msg.textSnippet,
        trackingCode: msg.trackingCode,
        status: msg.status,
        isStarred: false,
        isArchived: false,
        scheduledFor: msg.scheduledFor.toISOString(),
        sentAt: null,
      }))
    );

    return {
      batchId,
      totalScheduled: messageRecords.length,
      scheduledStartAt: new Date(baseStartMs).toISOString(),
      effectiveDelayMs,
      effectiveHourlyLimit,
    };
  }
}

export const dispatchService = new DispatchService();
