import { NextFunction, Request, Response } from "express";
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

export const dispatchController = {
  parseLeads(req: Request, res: Response, next: NextFunction): void {
    try {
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
    } catch (err) {
      next(err);
    }
  },

  async create(req: Request, res: Response, next: NextFunction): Promise<void> {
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
      const files = Array.isArray(req.files)
        ? (req.files as Express.Multer.File[])
        : [];

      const summary = await dispatchService.scheduleBatch(req.authUser!.id, parsed, files);
      res.status(201).json(summary);
    } catch (err) {
      next(err);
    }
  },
};
