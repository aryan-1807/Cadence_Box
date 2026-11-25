import { Router } from "express";
import { authenticate } from "../../middleware/authenticate";
import { messageController } from "./message.controller";

export const messageRouter = Router();

messageRouter.use(authenticate);
messageRouter.get("/", messageController.list);
messageRouter.get("/counts", messageController.counts);
messageRouter.get("/attachments/:attachmentId", messageController.downloadAttachment);
messageRouter.get("/:id", messageController.detail);
messageRouter.patch("/:id/star", messageController.toggleStar);
messageRouter.patch("/:id/archive", messageController.toggleArchive);
messageRouter.delete("/:id", messageController.remove);
