import IORedis from "ioredis";
import { env } from "./env";

export function createRedisConnection(label: string): IORedis {
  const client = new IORedis(env.REDIS_URL, {
    maxRetriesPerRequest: null, // Required by BullMQ
    enableReadyCheck: true,
    retryStrategy(times) {
      return Math.min(times * 200, 3000);
    },
  });

  client.on("error", (err) => {
    console.error(`[redis:${label}] Connection error:`, err.message);
  });

  return client;
}

export const redisClient = createRedisConnection("shared");
