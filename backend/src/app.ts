import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import { env } from "./config/env";
import { bullBoardAdapter } from "./engines/queue/dispatch.queue";
import { errorHandler } from "./middleware/error-handler";
import { authRouter } from "./modules/auth/auth.routes";
import { dispatchRouter } from "./modules/dispatches/dispatch.routes";
import { mailboxRouter } from "./modules/mailboxes/mailbox.routes";
import { messageRouter } from "./modules/messages/message.routes";
import { slackRouter } from "./modules/slack/slack.routes";

export function createApp() {
  const app = express();
  app.set("trust proxy", 1);

  app.use(
    helmet({
      contentSecurityPolicy: false,
    })
  );

  app.use(
    cors({
      origin: env.FRONTEND_URL,
      credentials: true,
    })
  );

  app.use(cookieParser());
  app.use(express.json({ limit: "5mb" }));
  app.use(express.urlencoded({ extended: true }));

  app.get("/health", (_req, res) => {
    res.json({
      status: "ok",
      service: "cadencebox-api",
      timestamp: new Date().toISOString(),
    });
  });

  // Live BullMQ Queue Dashboard
  app.use("/ops/queues", bullBoardAdapter.getRouter());

  app.use("/api/auth", authRouter);
  app.use("/api/mailboxes", mailboxRouter);
  app.use("/api/dispatches", dispatchRouter);
  app.use("/api/messages", messageRouter);
  app.use("/api/slack", slackRouter);

  app.use(errorHandler);

  return app;
}
