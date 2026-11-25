import { Router } from "express";
import { authenticate } from "../../middleware/authenticate";
import { mailboxController } from "./mailbox.controller";

export const mailboxRouter = Router();

mailboxRouter.use(authenticate);
mailboxRouter.get("/", mailboxController.list);
mailboxRouter.post("/", mailboxController.create);
mailboxRouter.delete("/:id", mailboxController.remove);
