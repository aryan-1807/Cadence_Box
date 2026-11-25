import { Router } from "express";
import { authenticate } from "../../middleware/authenticate";
import { slackController } from "./slack.controller";

export const slackRouter = Router();

slackRouter.get("/callback", slackController.callback);
slackRouter.get("/connect", authenticate, slackController.getConnectUrl);
slackRouter.get("/status", authenticate, slackController.getStatus);
slackRouter.delete("/disconnect", authenticate, slackController.disconnect);
slackRouter.post("/test", authenticate, slackController.sendTestAlert);
