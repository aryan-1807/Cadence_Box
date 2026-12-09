import { Request, Response } from "express";
import { asyncHandler } from "../../middleware/async-handler";
import { parseUuidParam } from "../../utils/validation";
import { createMailboxSchema, mailboxService } from "./mailbox.service";

export const mailboxController = {
  list: asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const mailboxes = await mailboxService.listForUser(req.authUser!.id);
    res.json({ mailboxes });
  }),

  create: asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const body = createMailboxSchema.parse(req.body);
    const mailbox = await mailboxService.createForUser(req.authUser!.id, body);
    res.status(201).json({ mailbox });
  }),

  remove: asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const mailboxId = parseUuidParam(req.params.id, "id");
    await mailboxService.removeForUser(req.authUser!.id, mailboxId);
    res.json({ success: true });
  }),
};
