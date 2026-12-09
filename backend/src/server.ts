import { createApp } from "./app";
import { ensureMessageIndex } from "./config/elasticsearch";
import { env } from "./config/env";
import { prisma } from "./config/prisma";
import { redisClient } from "./config/redis";
import { reconcileInterruptedJobs } from "./engines/queue/boot-recovery";
import { closeDispatchQueue } from "./engines/queue/dispatch.queue";
import { RunningWorkerHandle, startOutboundWorker } from "./engines/queue/outbound.worker";
import { etherealMailer } from "./engines/smtp/ethereal-mailer";

async function bootstrap() {
  await prisma.$connect();
  await ensureMessageIndex();
  await reconcileInterruptedJobs();

  let workerHandle: RunningWorkerHandle | null = null;
  if (env.RUN_EMBEDDED_WORKER) {
    workerHandle = startOutboundWorker();
  }

  const app = createApp();
  const server = app.listen(env.PORT, () => {
    console.log(`[api] CadenceBox server listening on ${env.BACKEND_URL}`);
    console.log(`[api] BullMQ dashboard mounted at ${env.BACKEND_URL}/ops/queues`);
  });

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[api] Received ${signal}, shutting down gracefully...`);

    server.close(async () => {
      try {
        if (workerHandle) {
          await workerHandle.close();
        }
        etherealMailer.closeAll();
        await closeDispatchQueue();
        await redisClient.quit();
        await prisma.$disconnect();
        console.log("[api] Clean shutdown complete");
        process.exit(0);
      } catch (err) {
        console.error("[api] Shutdown error:", err);
        process.exit(1);
      }
    });
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

bootstrap().catch((err) => {
  console.error("[api] Fatal startup error:", err);
  process.exit(1);
});
