import nodemailer, { Transporter } from "nodemailer";
import { SenderMailbox } from "@prisma/client";
import { decryptSecret } from "../../config/crypto";

export interface OutboundEmailPayload {
  to: string;
  subject: string;
  html: string;
  text: string;
  attachments?: Array<{
    filename: string;
    path: string;
    contentType: string;
  }>;
}

export interface SmtpSendResult {
  messageId: string;
  previewUrl: string | null;
}

class EtherealMailer {
  private readonly transportCache = new Map<string, Transporter>();

  private getTransport(mailbox: SenderMailbox): Transporter {
    const cacheKey = `${mailbox.id}:${mailbox.smtpUser}:${mailbox.smtpPassEncrypted}`;
    const existing = this.transportCache.get(cacheKey);
    if (existing) {
      return existing;
    }

    const password = decryptSecret(mailbox.smtpPassEncrypted);
    const transporter = nodemailer.createTransport({
      host: mailbox.smtpHost,
      port: mailbox.smtpPort,
      secure: mailbox.smtpPort === 465,
      auth: {
        user: mailbox.smtpUser,
        pass: password,
      },
      pool: true,
      maxConnections: 5,
      maxMessages: 100,
    });

    this.transportCache.set(cacheKey, transporter);
    return transporter;
  }

  public async send(
    mailbox: SenderMailbox,
    payload: OutboundEmailPayload
  ): Promise<SmtpSendResult> {
    const transporter = this.getTransport(mailbox);
    const info = await transporter.sendMail({
      from: `"${mailbox.displayName}" <${mailbox.emailAddress}>`,
      to: payload.to,
      subject: payload.subject,
      text: payload.text,
      html: payload.html,
      attachments: payload.attachments,
    });

    const preview = nodemailer.getTestMessageUrl(info);
    return {
      messageId: info.messageId,
      previewUrl: typeof preview === "string" ? preview : null,
    };
  }

  public async provisionTestAccount(): Promise<{
    user: string;
    pass: string;
    host: string;
    port: number;
  }> {
    const res = await fetch("https://api.nodemailer.com/user", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        requestor: "cadencebox",
        version: "1.0.0",
      }),
    });

    if (!res.ok) {
      throw new Error(`Ethereal provisioning failed (${res.status})`);
    }

    const data = (await res.json()) as {
      user: string;
      pass: string;
      smtp?: { host?: string; port?: number };
    };

    return {
      user: data.user,
      pass: data.pass,
      host: data.smtp?.host || "smtp.ethereal.email",
      port: data.smtp?.port || 587,
    };
  }

  public closeAll(): void {
    for (const transporter of this.transportCache.values()) {
      transporter.close();
    }
    this.transportCache.clear();
  }
}

export const etherealMailer = new EtherealMailer();
