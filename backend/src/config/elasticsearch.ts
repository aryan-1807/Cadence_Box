import { Client } from "@elastic/elasticsearch";
import { env } from "./env";

export const esClient = env.ELASTICSEARCH_URL
  ? new Client({
      node: env.ELASTICSEARCH_URL,
    })
  : null;

export async function ensureMessageIndex(): Promise<boolean> {
  if (!esClient) {
    console.log(
      "[elasticsearch] Disabled (no ELASTICSEARCH_URL configured); using PostgreSQL search"
    );
    return false;
  }

  try {
    const exists = await esClient.indices.exists({ index: env.ELASTICSEARCH_INDEX });
    if (!exists) {
      await esClient.indices.create({
        index: env.ELASTICSEARCH_INDEX,
        mappings: {
          properties: {
            id: { type: "keyword" },
            userId: { type: "keyword" },
            senderMailboxId: { type: "keyword" },
            senderEmail: { type: "keyword" },
            senderName: { type: "text" },
            recipientEmail: { type: "text", fields: { keyword: { type: "keyword" } } },
            recipientName: { type: "text" },
            subject: { type: "text" },
            textSnippet: { type: "text" },
            trackingCode: { type: "keyword" },
            status: { type: "keyword" },
            isStarred: { type: "boolean" },
            isArchived: { type: "boolean" },
            scheduledFor: { type: "date" },
            sentAt: { type: "date" },
          },
        },
      });
      console.log(`[elasticsearch] Created index '${env.ELASTICSEARCH_INDEX}'`);
    }
    return true;
  } catch (err) {
    console.warn(
      "[elasticsearch] Index bootstrap skipped (service unreachable):",
      err instanceof Error ? err.message : err
    );
    return false;
  }
}
