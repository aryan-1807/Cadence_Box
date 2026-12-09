import { ensureMessageIndex } from "./config/elasticsearch";
import { prisma } from "./config/prisma";
import { redisClient } from "./config/redis";
import { reconcileInterruptedJobs } from "./engines/queue/boot-recovery";
import { closeDispatchQueue } from "./engines/queue/dispatch.queue";
import { startOutboundWorker } from "./engines/queue/outbound.worker";
import { etherealMailer } from "./engines/smtp/ethereal-mailer";

async function bootstrapWorker() {
  await prisma.$connect();
  await ensureMessageIndex();
  await reconcileInterruptedJobs();

  const handle = startOutboundWorker();

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[worker] Received ${signal}, draining active jobs...`);
    await handle.close();
    etherealMailer.closeAll();
    await closeDispatchQueue();
    await redisClient.quit();
    await prisma.$disconnect();
    process.exit(0);
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

bootstrapWorker().catch((err) => {
  console.error("[worker] Fatal worker startup error:", err);
  process.exit(1);
});
