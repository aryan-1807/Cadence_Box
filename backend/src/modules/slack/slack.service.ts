import jwt from "jsonwebtoken";
import { decryptSecret, encryptSecret } from "../../config/crypto";
import { env } from "../../config/env";
import { prisma } from "../../config/prisma";
import { AppError } from "../../middleware/error-handler";

interface SlackOAuthResponse {
  ok: boolean;
  error?: string;
  access_token?: string;
  team?: {
    id: string;
    name: string;
  };
  incoming_webhook?: {
    url: string;
    channel: string;
    channel_id: string;
  };
}

interface RateLimitAlertPayload {
  userId: string;
  senderEmail: string;
  senderName: string;
  hourlyLimit: number;
  hourBucket: string;
  rescheduledFor: Date;
}

class SlackService {
  public buildAuthorizeUrl(userId: string): string {
    if (!env.SLACK_CLIENT_ID || !env.SLACK_CLIENT_SECRET) {
      throw new AppError(
        503,
        "SLACK_NOT_CONFIGURED",
        "Slack OAuth credentials (SLACK_CLIENT_ID / SLACK_CLIENT_SECRET) are not configured on the server"
      );
    }

    const state = jwt.sign({ userId, purpose: "slack_oauth" }, env.JWT_SECRET, {
      expiresIn: "15m",
    });

    const params = new URLSearchParams({
      client_id: env.SLACK_CLIENT_ID,
      scope: "chat:write,incoming-webhook",
      redirect_uri: env.SLACK_REDIRECT_URI,
      state,
    });

    return `https://slack.com/oauth/v2/authorize?${params.toString()}`;
  }

  public async handleOAuthCallback(code: string, state: string): Promise<void> {
    let decoded: { userId: string; purpose: string };
    try {
      decoded = jwt.verify(state, env.JWT_SECRET) as { userId: string; purpose: string };
    } catch {
      throw new AppError(400, "INVALID_OAUTH_STATE", "Slack OAuth state token is invalid or expired");
    }

    if (decoded.purpose !== "slack_oauth" || !decoded.userId) {
      throw new AppError(400, "INVALID_OAUTH_STATE", "Invalid Slack OAuth state payload");
    }

    const body = new URLSearchParams({
      client_id: env.SLACK_CLIENT_ID,
      client_secret: env.SLACK_CLIENT_SECRET,
      code,
      redirect_uri: env.SLACK_REDIRECT_URI,
    });

    const response = await fetch("https://slack.com/api/oauth.v2.access", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
    });

    const data = (await response.json()) as SlackOAuthResponse;
    if (!data.ok || !data.team) {
      throw new AppError(
        502,
        "SLACK_OAUTH_FAILED",
        `Slack OAuth exchange failed: ${data.error ?? "unknown_error"}`
      );
    }

    await prisma.slackIntegration.upsert({
      where: { userId: decoded.userId },
      update: {
        workspaceId: data.team.id,
        workspaceName: data.team.name,
        channelId: data.incoming_webhook?.channel_id ?? null,
        channelName: data.incoming_webhook?.channel ?? null,
        botTokenEncrypted: data.access_token ? encryptSecret(data.access_token) : null,
        incomingWebhookEncrypted: data.incoming_webhook?.url
          ? encryptSecret(data.incoming_webhook.url)
          : null,
        isActive: true,
        connectedAt: new Date(),
      },
      create: {
        userId: decoded.userId,
        workspaceId: data.team.id,
        workspaceName: data.team.name,
        channelId: data.incoming_webhook?.channel_id ?? null,
        channelName: data.incoming_webhook?.channel ?? null,
        botTokenEncrypted: data.access_token ? encryptSecret(data.access_token) : null,
        incomingWebhookEncrypted: data.incoming_webhook?.url
          ? encryptSecret(data.incoming_webhook.url)
          : null,
        isActive: true,
      },
    });
  }

  public async getStatus(userId: string) {
    const integration = await prisma.slackIntegration.findUnique({
      where: { userId },
    });

    if (!integration || !integration.isActive) {
      return {
        connected: false,
        workspaceName: null,
        channelName: null,
        connectedAt: null,
      };
    }

    return {
      connected: true,
      workspaceName: integration.workspaceName,
      channelName: integration.channelName,
      connectedAt: integration.connectedAt,
    };
  }

  public async disconnect(userId: string): Promise<void> {
    await prisma.slackIntegration.updateMany({
      where: { userId },
      data: { isActive: false },
    });
  }

  public async sendMessageForUser(
    userId: string,
    text: string
  ): Promise<boolean> {
    const integration = await prisma.slackIntegration.findUnique({
      where: { userId },
    });

    if (!integration || !integration.isActive) {
      return false;
    }

    // Prefer incoming webhook URL granted directly for a selected channel
    if (integration.incomingWebhookEncrypted) {
      const webhookUrl = decryptSecret(integration.incomingWebhookEncrypted);
      const res = await fetch(webhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });
      if (res.ok) return true;
      console.warn(`[slack] Webhook delivery returned status ${res.status}`);
    }

    if (integration.botTokenEncrypted && integration.channelId) {
      const botToken = decryptSecret(integration.botTokenEncrypted);
      const res = await fetch("https://slack.com/api/chat.postMessage", {
        method: "POST",
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          Authorization: `Bearer ${botToken}`,
        },
        body: JSON.stringify({
          channel: integration.channelId,
          text,
        }),
      });
      const json = (await res.json()) as { ok: boolean; error?: string };
      if (!json.ok) {
        console.warn(`[slack] chat.postMessage error: ${json.error}`);
        return false;
      }
      return true;
    }

    return false;
  }

  public async notifyRateLimitHit(payload: RateLimitAlertPayload): Promise<boolean> {
    const text = [
      `:warning: *CadenceBox Hourly Rate Limit Reached*`,
      `• *Sender:* ${payload.senderName} (${payload.senderEmail})`,
      `• *Hourly Limit:* ${payload.hourlyLimit} emails/hour (window \`${payload.hourBucket} UTC\`)`,
      `• *Action:* Remaining queued emails have been automatically deferred to *${payload.rescheduledFor.toISOString()}* without dropping any jobs.`,
    ].join("\n");

    try {
      return await this.sendMessageForUser(payload.userId, text);
    } catch (err) {
      console.error(
        "[slack] Failed to deliver rate-limit alert:",
        err instanceof Error ? err.message : err
      );
      return false;
    }
  }
}

export const slackService = new SlackService();
