import { NextFunction, Request, Response } from "express";
import { createMailboxSchema, mailboxService } from "./mailbox.service";

export const mailboxController = {
  async list(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const mailboxes = await mailboxService.listForUser(req.authUser!.id);
      res.json({ mailboxes });
    } catch (err) {
      next(err);
    }
  },

  async create(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const body = createMailboxSchema.parse(req.body);
      const mailbox = await mailboxService.createForUser(req.authUser!.id, body);
      res.status(201).json({ mailbox });
    } catch (err) {
      next(err);
    }
  },

  async remove(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      await mailboxService.removeForUser(req.authUser!.id, String(req.params.id));
      res.json({ success: true });
    } catch (err) {
      next(err);
    }
  },
};
