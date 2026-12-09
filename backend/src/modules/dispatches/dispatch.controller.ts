import fs from "fs/promises";
import { Request, Response } from "express";
import { asyncHandler } from "../../middleware/async-handler";
import { AppError } from "../../middleware/error-handler";
import { createDispatchSchema } from "./dispatch.schema";
import { dispatchService } from "./dispatch.service";
import { parseLeadContent } from "./lead-parser";

function parseRecipientsField(raw: unknown): unknown {
  if (typeof raw === "string") {
    try {
      return JSON.parse(raw);
    } catch {
      return raw
        .split(/[\s,;]+/)
        .filter(Boolean)
        .map((email) => ({ email }));
    }
  }
  return raw;
}

async function cleanupUploadedFiles(files: Express.Multer.File[]): Promise<void> {
  await Promise.all(
    files.map((file) => fs.unlink(file.path).catch(() => undefined))
  );
}

export const dispatchController = {
  parseLeads: asyncHandler((req: Request, res: Response): void => {
    let rawText = "";
    if (req.file) {
      rawText = req.file.buffer.toString("utf8");
    } else if (typeof req.body?.rawText === "string") {
      rawText = req.body.rawText;
    } else {
      throw new AppError(400, "MISSING_LEAD_SOURCE", "Upload a CSV/TXT file or provide rawText");
    }

    const result = parseLeadContent(rawText);
    res.json(result);
  }),

  create: asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const files = Array.isArray(req.files)
      ? (req.files as Express.Multer.File[])
      : [];

    try {
      const normalizedBody = {
        ...req.body,
        recipients: parseRecipientsField(req.body?.recipients),
        hourlyLimit:
          req.body?.hourlyLimit === "" || req.body?.hourlyLimit === "null"
            ? null
            : req.body?.hourlyLimit,
      };

      const parsed = createDispatchSchema.parse(normalizedBody);
      const summary = await dispatchService.scheduleBatch(req.authUser!.id, parsed, files);
      res.status(201).json(summary);
    } catch (err) {
      if (files.length > 0) {
        await cleanupUploadedFiles(files);
      }
      throw err;
    }
  }),
};
