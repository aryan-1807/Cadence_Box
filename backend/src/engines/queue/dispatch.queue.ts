import { Queue } from "bullmq";
import { createBullBoard } from "@bull-board/api";
import { BullMQAdapter } from "@bull-board/api/bullMQAdapter";
import { ExpressAdapter } from "@bull-board/express";
import { env } from "../../config/env";
import { createRedisConnection } from "../../config/redis";

export interface OutboundJobPayload {
  outboundMessageId: string;
  batchId: string;
  userId: string;
  senderMailboxId: string;
  effectiveDelayMs: number;
  effectiveHourlyLimit: number;
}

const queueConnection = createRedisConnection("queue");

export const dispatchQueue = new Queue<OutboundJobPayload>(env.QUEUE_NAME, {
  connection: queueConnection,
  defaultJobOptions: {
    attempts: 5,
    backoff: {
      type: "exponential",
      delay: 5000,
    },
    removeOnComplete: {
      count: 500,
      age: 86400,
    },
    removeOnFail: {
      count: 1000,
    },
  },
});

export const bullBoardAdapter = new ExpressAdapter();
bullBoardAdapter.setBasePath("/ops/queues");

createBullBoard({
  queues: [new BullMQAdapter(dispatchQueue)],
  serverAdapter: bullBoardAdapter,
});

export async function closeDispatchQueue(): Promise<void> {
  await dispatchQueue.close();
  await queueConnection.quit();
}
