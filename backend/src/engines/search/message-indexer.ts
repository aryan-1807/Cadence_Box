import { MessageStatus } from "@prisma/client";
import { esClient } from "../../config/elasticsearch";
import { env } from "../../config/env";

export interface IndexedMessageDocument {
  id: string;
  userId: string;
  senderMailboxId: string;
  senderEmail: string;
  senderName: string;
  recipientEmail: string;
  recipientName: string | null;
  subject: string;
  textSnippet: string;
  trackingCode: string;
  status: MessageStatus;
  isStarred: boolean;
  isArchived: boolean;
  scheduledFor: string;
  sentAt: string | null;
}

class MessageIndexer {
  public async bulkIndex(docs: IndexedMessageDocument[]): Promise<void> {
    if (!esClient || docs.length === 0) return;

    try {
      const operations = docs.flatMap((doc) => [
        { index: { _index: env.ELASTICSEARCH_INDEX, _id: doc.id } },
        doc,
      ]);
      const response = await esClient.bulk({ refresh: "wait_for", operations });
      if (response.errors) {
        console.warn("[elasticsearch] Bulk index reported partial errors");
      }
    } catch (err) {
      console.warn(
        "[elasticsearch] Bulk index failed:",
        err instanceof Error ? err.message : err
      );
    }
  }

  public async updateFields(
    id: string,
    partial: Partial<IndexedMessageDocument>
  ): Promise<void> {
    if (!esClient) return;

    try {
      await esClient.update({
        index: env.ELASTICSEARCH_INDEX,
        id,
        doc: partial,
        doc_as_upsert: true,
        refresh: true,
      });
    } catch (err) {
      console.warn(
        `[elasticsearch] Failed to update doc ${id}:`,
        err instanceof Error ? err.message : err
      );
    }
  }

  public async remove(id: string): Promise<void> {
    if (!esClient) return;

    try {
      await esClient.delete({
        index: env.ELASTICSEARCH_INDEX,
        id,
        refresh: true,
      });
    } catch (err) {
      console.warn(
        `[elasticsearch] Failed to delete doc ${id}:`,
        err instanceof Error ? err.message : err
      );
    }
  }

  public async searchIds(params: {
    userId: string;
    query: string;
    statuses: MessageStatus[];
    senderMailboxId?: string;
    starredOnly?: boolean;
    from?: number;
    size?: number;
  }): Promise<{ ids: string[]; total: number } | null> {
    if (!esClient) return null;

    try {
      const filters: Record<string, unknown>[] = [
        { term: { userId: params.userId } },
        { terms: { status: params.statuses } },
        { term: { isArchived: false } },
      ];

      if (params.senderMailboxId) {
        filters.push({ term: { senderMailboxId: params.senderMailboxId } });
      }
      if (params.starredOnly) {
        filters.push({ term: { isStarred: true } });
      }

      const sortField = params.statuses.includes(MessageStatus.SENT)
        ? "sentAt"
        : "scheduledFor";

      const result = await esClient.search<IndexedMessageDocument>({
        index: env.ELASTICSEARCH_INDEX,
        from: params.from ?? 0,
        size: params.size ?? 50,
        query: {
          bool: {
            filter: filters,
            must: [
              {
                multi_match: {
                  query: params.query,
                  fields: [
                    "subject^3",
                    "recipientEmail^2",
                    "recipientName^2",
                    "senderEmail",
                    "textSnippet",
                    "trackingCode^2",
                  ],
                  fuzziness: "AUTO",
                },
              },
            ],
          },
        },
        sort: [{ [sortField]: { order: "desc", missing: "_last" } }],
      });

      const totalObj = result.hits.total;
      const total = typeof totalObj === "number" ? totalObj : totalObj?.value ?? 0;
      const ids = result.hits.hits.map((h) => h._id).filter((id): id is string => Boolean(id));
      return { ids, total };
    } catch (err) {
      console.warn(
        "[elasticsearch] Search unavailable, falling back to PostgreSQL:",
        err instanceof Error ? err.message : err
      );
      return null;
    }
  }
}

export const messageIndexer = new MessageIndexer();
