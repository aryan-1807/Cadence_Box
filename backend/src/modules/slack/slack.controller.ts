import { NextFunction, Request, Response } from "express";
import { env } from "../../config/env";
import { slackService } from "./slack.service";

export const slackController = {
  getConnectUrl(req: Request, res: Response, next: NextFunction): void {
    try {
      const url = slackService.buildAuthorizeUrl(req.authUser!.id);
      res.json({ url });
    } catch (err) {
      next(err);
    }
  },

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

  async getStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const status = await slackService.getStatus(req.authUser!.id);
      res.json(status);
    } catch (err) {
      next(err);
    }
  },

  async disconnect(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      await slackService.disconnect(req.authUser!.id);
      res.json({ connected: false });
    } catch (err) {
      next(err);
    }
  },

  async sendTestAlert(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const delivered = await slackService.sendMessageForUser(
        req.authUser!.id,
        ":white_check_mark: *CadenceBox Slack Integration Verified!* Hourly rate-limit alerts will post to this channel."
      );
      res.json({ delivered });
    } catch (err) {
      next(err);
    }
  },
};
