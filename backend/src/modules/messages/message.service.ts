import { MessageStatus, Prisma } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { dispatchQueue } from "../../engines/queue/dispatch.queue";
import { messageIndexer } from "../../engines/search/message-indexer";
import { AppError } from "../../middleware/error-handler";

export interface ListMessagesParams {
  userId: string;
  folder: "scheduled" | "sent";
  q?: string;
  senderMailboxId?: string;
  starredOnly?: boolean;
  page: number;
  limit: number;
}

const FOLDER_STATUSES: Record<"scheduled" | "sent", MessageStatus[]> = {
  scheduled: [MessageStatus.SCHEDULED, MessageStatus.PROCESSING],
  sent: [MessageStatus.SENT, MessageStatus.FAILED],
};

class MessageService {
  public async list(params: ListMessagesParams) {
    const statuses = FOLDER_STATUSES[params.folder];
    const skip = (params.page - 1) * params.limit;
    const trimmedQuery = params.q?.trim();

    if (trimmedQuery) {
      const esHit = await messageIndexer.searchIds({
        userId: params.userId,
        query: trimmedQuery,
        statuses,
        senderMailboxId: params.senderMailboxId,
        starredOnly: params.starredOnly,
        from: skip,
        size: params.limit,
      });

      if (esHit) {
        if (esHit.ids.length === 0) {
          return {
            items: [],
            total: 0,
            page: params.page,
            limit: params.limit,
            searchEngine: "elasticsearch" as const,
          };
        }

        const rows = await prisma.outboundMessage.findMany({
          where: {
            id: { in: esHit.ids },
            userId: params.userId,
            isArchived: false,
            status: { in: statuses },
            ...(params.senderMailboxId ? { senderMailboxId: params.senderMailboxId } : {}),
            ...(params.starredOnly ? { isStarred: true } : {}),
          },
          include: {
            senderMailbox: { select: { id: true, displayName: true, emailAddress: true } },
          },
        });
        const byId = new Map(rows.map((r) => [r.id, r]));
        const ordered = esHit.ids
          .map((id) => byId.get(id))
          .filter((item): item is NonNullable<typeof item> => Boolean(item));

        return {
          items: ordered,
          total: esHit.total,
          page: params.page,
          limit: params.limit,
          searchEngine: "elasticsearch" as const,
        };
      }
    }

    const where: Prisma.OutboundMessageWhereInput = {
      userId: params.userId,
      status: { in: statuses },
      isArchived: false,
      ...(params.senderMailboxId ? { senderMailboxId: params.senderMailboxId } : {}),
      ...(params.starredOnly ? { isStarred: true } : {}),
      ...(trimmedQuery
        ? {
            OR: [
              { subject: { contains: trimmedQuery, mode: "insensitive" } },
              { recipientEmail: { contains: trimmedQuery, mode: "insensitive" } },
              { recipientName: { contains: trimmedQuery, mode: "insensitive" } },
              { textSnippet: { contains: trimmedQuery, mode: "insensitive" } },
              { trackingCode: { contains: trimmedQuery, mode: "insensitive" } },
            ],
          }
        : {}),
    };

    const orderBy: Prisma.OutboundMessageOrderByWithRelationInput =
      params.folder === "scheduled" ? { scheduledFor: "asc" } : { sentAt: "desc" };

    const [items, total] = await Promise.all([
      prisma.outboundMessage.findMany({
        where,
        orderBy,
        skip,
        take: params.limit,
        include: {
          senderMailbox: { select: { id: true, displayName: true, emailAddress: true } },
        },
      }),
      prisma.outboundMessage.count({ where }),
    ]);

    return {
      items,
      total,
      page: params.page,
      limit: params.limit,
      searchEngine: "postgres" as const,
    };
  }

  public async getCounts(userId: string) {
    const [scheduled, sent] = await Promise.all([
      prisma.outboundMessage.count({
        where: {
          userId,
          isArchived: false,
          status: { in: FOLDER_STATUSES.scheduled },
        },
      }),
      prisma.outboundMessage.count({
        where: {
          userId,
          isArchived: false,
          status: { in: FOLDER_STATUSES.sent },
        },
      }),
    ]);
    return { scheduled, sent };
  }

  public async getDetail(userId: string, messageId: string) {
    const message = await prisma.outboundMessage.findFirst({
      where: { id: messageId, userId },
      include: {
        senderMailbox: { select: { id: true, displayName: true, emailAddress: true } },
        batch: {
          select: {
            delaySeconds: true,
            hourlyLimit: true,
            attachments: {
              select: {
                id: true,
                fileName: true,
                mimeType: true,
                byteSize: true,
              },
            },
          },
        },
      },
    });

    if (!message) {
      throw new AppError(404, "MESSAGE_NOT_FOUND", "Email message not found");
    }

    return message;
  }

  private async requireOwnedMessage(userId: string, messageId: string) {
    const existing = await prisma.outboundMessage.findFirst({
      where: { id: messageId, userId },
    });
    if (!existing) {
      throw new AppError(404, "MESSAGE_NOT_FOUND", "Email message not found");
    }
    return existing;
  }

  public async setStarred(userId: string, messageId: string, isStarred: boolean) {
    await this.requireOwnedMessage(userId, messageId);

    const updated = await prisma.outboundMessage.update({
      where: { id: messageId },
      data: { isStarred },
    });
    await messageIndexer.updateFields(messageId, { isStarred });
    return updated;
  }

  public async setArchived(userId: string, messageId: string, isArchived: boolean) {
    await this.requireOwnedMessage(userId, messageId);

    const updated = await prisma.outboundMessage.update({
      where: { id: messageId },
      data: { isArchived },
    });
    await messageIndexer.updateFields(messageId, { isArchived });
    return updated;
  }

  public async cancelOrDelete(userId: string, messageId: string): Promise<void> {
    const existing = await this.requireOwnedMessage(userId, messageId);

    if (existing.status === MessageStatus.PROCESSING) {
      throw new AppError(
        409,
        "MESSAGE_PROCESSING",
        "Cannot delete an email while it is actively being dispatched"
      );
    }

    if (existing.status === MessageStatus.SCHEDULED) {
      const job = await dispatchQueue.getJob(existing.id);
      if (job) {
        await job.remove().catch(() => undefined);
      }
    }

    await prisma.outboundMessage.delete({ where: { id: existing.id } });
    await messageIndexer.remove(existing.id);
  }

  public async getAttachmentForUser(userId: string, attachmentId: string) {
    const attachment = await prisma.messageAttachment.findFirst({
      where: {
        id: attachmentId,
        batch: { userId },
      },
    });
    if (!attachment) {
      throw new AppError(404, "ATTACHMENT_NOT_FOUND", "Attachment not found");
    }
    return attachment;
  }
}

export const messageService = new MessageService();
