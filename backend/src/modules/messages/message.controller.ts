import { Request, Response } from "express";
import { z } from "zod";
import { asyncHandler } from "../../middleware/async-handler";
import { parseUuidParam } from "../../utils/validation";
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
  list: asyncHandler(async (req: Request, res: Response): Promise<void> => {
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
  }),

  counts: asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const counts = await messageService.getCounts(req.authUser!.id);
    res.json(counts);
  }),

  detail: asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const messageId = parseUuidParam(req.params.id, "id");
    const message = await messageService.getDetail(req.authUser!.id, messageId);
    res.json({ message });
  }),

  toggleStar: asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const messageId = parseUuidParam(req.params.id, "id");
    const body = z.object({ isStarred: z.boolean() }).parse(req.body);
    const message = await messageService.setStarred(
      req.authUser!.id,
      messageId,
      body.isStarred
    );
    res.json({ message });
  }),

  toggleArchive: asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const messageId = parseUuidParam(req.params.id, "id");
    const body = z.object({ isArchived: z.boolean() }).parse(req.body);
    const message = await messageService.setArchived(
      req.authUser!.id,
      messageId,
      body.isArchived
    );
    res.json({ message });
  }),

  remove: asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const messageId = parseUuidParam(req.params.id, "id");
    await messageService.cancelOrDelete(req.authUser!.id, messageId);
    res.json({ success: true });
  }),

  downloadAttachment: asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const attachmentId = parseUuidParam(req.params.attachmentId, "attachmentId");
    const attachment = await messageService.getAttachmentForUser(
      req.authUser!.id,
      attachmentId
    );
    res.download(attachment.storagePath, attachment.fileName);
  }),
};
