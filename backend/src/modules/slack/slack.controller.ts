import { Request, Response } from "express";
import { env } from "../../config/env";
import { asyncHandler } from "../../middleware/async-handler";
import { slackService } from "./slack.service";

export const slackController = {
  getConnectUrl: asyncHandler((req: Request, res: Response): void => {
    const url = slackService.buildAuthorizeUrl(req.authUser!.id);
    res.json({ url });
  }),

  async callback(req: Request, res: Response): Promise<void> {
    const code = typeof req.query.code === "string" ? req.query.code : "";
    const state = typeof req.query.state === "string" ? req.query.state : "";
    const oauthError = typeof req.query.error === "string" ? req.query.error : "";

    if (oauthError || !code || !state) {
      res.redirect(
        `${env.FRONTEND_URL}/dashboard?slack_error=${encodeURIComponent(
          oauthError || "Missing Slack authorization parameters"
        )}`
      );
      return;
    }

    try {
      await slackService.handleOAuthCallback(code, state);
      res.redirect(`${env.FRONTEND_URL}/dashboard?slack=connected`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Slack connection failed";
      res.redirect(`${env.FRONTEND_URL}/dashboard?slack_error=${encodeURIComponent(msg)}`);
    }
  },

  getStatus: asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const status = await slackService.getStatus(req.authUser!.id);
    res.json(status);
  }),

  disconnect: asyncHandler(async (req: Request, res: Response): Promise<void> => {
    await slackService.disconnect(req.authUser!.id);
    res.json({ connected: false });
  }),

  sendTestAlert: asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const delivered = await slackService.sendMessageForUser(
      req.authUser!.id,
      ":white_check_mark: *CadenceBox Slack Integration Verified!* Hourly rate-limit alerts will post to this channel."
    );
    res.json({ delivered });
  }),
};
