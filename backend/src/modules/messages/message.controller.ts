import { NextFunction, Request, Response } from "express";
import { z } from "zod";
import { messageService } from "./message.service";

const listQuerySchema = z.object({
  folder: z.enum(["scheduled", "sent"]).default("scheduled"),
  q: z.string().optional(),
  senderMailboxId: z.string().uuid().optional(),
  starred: z
    .string()
    .optional()
    .transform((v) => v === "true"),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

export const messageController = {
  async list(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const query = listQuerySchema.parse(req.query);
      const data = await messageService.list({
        userId: req.authUser!.id,
        folder: query.folder,
        q: query.q,
        senderMailboxId: query.senderMailboxId,
        starredOnly: query.starred,
        page: query.page,
        limit: query.limit,
      });
      res.json(data);
    } catch (err) {
      next(err);
    }
  },

  async counts(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const counts = await messageService.getCounts(req.authUser!.id);
      res.json(counts);
    } catch (err) {
      next(err);
    }
  },

  async detail(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const message = await messageService.getDetail(
        req.authUser!.id,
        String(req.params.id)
      );
      res.json({ message });
    } catch (err) {
      next(err);
    }
  },

  async toggleStar(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const body = z.object({ isStarred: z.boolean() }).parse(req.body);
      const message = await messageService.setStarred(
        req.authUser!.id,
        String(req.params.id),
        body.isStarred
      );
      res.json({ message });
    } catch (err) {
      next(err);
    }
  },

  async toggleArchive(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const body = z.object({ isArchived: z.boolean() }).parse(req.body);
      const message = await messageService.setArchived(
        req.authUser!.id,
        String(req.params.id),
        body.isArchived
      );
      res.json({ message });
    } catch (err) {
      next(err);
    }
  },

  async remove(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      await messageService.cancelOrDelete(req.authUser!.id, String(req.params.id));
      res.json({ success: true });
    } catch (err) {
      next(err);
    }
  },

  async downloadAttachment(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const attachment = await messageService.getAttachmentForUser(
        req.authUser!.id,
        String(req.params.attachmentId)
      );
      res.download(attachment.storagePath, attachment.fileName);
    } catch (err) {
      next(err);
    }
  },
};
