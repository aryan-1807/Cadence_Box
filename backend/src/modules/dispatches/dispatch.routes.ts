import { Router } from "express";
import { authenticate } from "../../middleware/authenticate";
import { attachmentUpload, leadListUpload } from "../../middleware/upload";
import { dispatchController } from "./dispatch.controller";

export const dispatchRouter = Router();

dispatchRouter.use(authenticate);
dispatchRouter.post("/parse-leads", leadListUpload.single("file"), dispatchController.parseLeads);
dispatchRouter.post("/", attachmentUpload.array("attachments", 5), dispatchController.create);
