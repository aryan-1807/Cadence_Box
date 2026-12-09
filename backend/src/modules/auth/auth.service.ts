import crypto from "crypto";
import { User } from "@prisma/client";
import { encryptSecret } from "../../config/crypto";
import { env } from "../../config/env";
import { prisma } from "../../config/prisma";
import { etherealMailer } from "../../engines/smtp/ethereal-mailer";
import { AppError } from "../../middleware/error-handler";
import { signOAuthState, verifyOAuthState } from "../../utils/oauth-state";
import { hashPassword, verifyPassword } from "./password";

interface GoogleTokenResponse {
  access_token?: string;
  error?: string;
  error_description?: string;
}

interface GoogleUserInfo {
  id: string;
  email: string;
  verified_email?: boolean;
  name?: string;
  picture?: string;
}

function buildFallbackAvatarUrl(seed: string): string {
  return `https://api.dicebear.com/9.x/initials/svg?seed=${encodeURIComponent(seed)}`;
}

class AuthService {
  public createGoogleAuthorizeSession(): { url: string; nonce: string } {
    if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
      throw new AppError(
        503,
        "GOOGLE_OAUTH_NOT_CONFIGURED",
        "Google OAuth credentials (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET) are not configured"
      );
    }

    const nonce = crypto.randomBytes(16).toString("hex");
    const state = signOAuthState({ purpose: "google_oauth", nonce });

    const params = new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID,
      redirect_uri: env.GOOGLE_REDIRECT_URI,
      response_type: "code",
      scope: "openid email profile",
      access_type: "offline",
      prompt: "consent",
      state,
    });

    return {
      url: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
      nonce,
    };
  }

  public verifyGoogleOAuthState(stateToken: string, cookieNonce?: string): void {
    const decoded = verifyOAuthState(stateToken, "google_oauth");
    if (!decoded.nonce || !cookieNonce || decoded.nonce !== cookieNonce) {
      throw new AppError(
        400,
        "INVALID_OAUTH_STATE",
        "Google OAuth state verification failed"
      );
    }
  }

  public async authenticateWithGoogleCode(code: string): Promise<User> {
    if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
      throw new AppError(
        503,
        "GOOGLE_OAUTH_NOT_CONFIGURED",
        "Google OAuth credentials are not configured"
      );
    }

    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: env.GOOGLE_CLIENT_ID,
        client_secret: env.GOOGLE_CLIENT_SECRET,
        redirect_uri: env.GOOGLE_REDIRECT_URI,
        grant_type: "authorization_code",
      }),
    });

    const tokenJson = (await tokenRes.json()) as GoogleTokenResponse;
    if (!tokenRes.ok || !tokenJson.access_token) {
      throw new AppError(
        401,
        "GOOGLE_TOKEN_EXCHANGE_FAILED",
        tokenJson.error_description || tokenJson.error || "Failed to exchange Google OAuth code"
      );
    }

    const profileRes = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
      headers: { Authorization: `Bearer ${tokenJson.access_token}` },
    });

    if (!profileRes.ok) {
      throw new AppError(401, "GOOGLE_PROFILE_FETCH_FAILED", "Failed to fetch Google user profile");
    }

    const profile = (await profileRes.json()) as GoogleUserInfo;
    if (!profile.email) {
      throw new AppError(400, "GOOGLE_EMAIL_MISSING", "Google account did not return an email");
    }
    if (profile.verified_email === false) {
      throw new AppError(403, "GOOGLE_EMAIL_UNVERIFIED", "Google account email is not verified");
    }

    const normalizedEmail = profile.email.toLowerCase();
    const displayName = profile.name?.trim() || normalizedEmail.split("@")[0];
    const user = await prisma.user.upsert({
      where: { email: normalizedEmail },
      update: {
        googleId: profile.id,
        name: displayName,
        avatarUrl: profile.picture ?? undefined,
      },
      create: {
        email: normalizedEmail,
        googleId: profile.id,
        name: displayName,
        avatarUrl: profile.picture || buildFallbackAvatarUrl(displayName),
      },
    });

    await this.ensureDefaultSenderMailbox(user);
    return user;
  }

  public async loginOrRegisterLocal(email: string, password: string, name?: string): Promise<User> {
    const normalizedEmail = email.trim().toLowerCase();
    const existing = await prisma.user.findUnique({ where: { email: normalizedEmail } });

    if (existing) {
      if (!existing.passwordHash) {
        throw new AppError(
          401,
          "USE_GOOGLE_LOGIN",
          "This account uses Google Sign-In. Please click Login with Google."
        );
      }
      if (!verifyPassword(password, existing.passwordHash)) {
        throw new AppError(401, "INVALID_CREDENTIALS", "Invalid email or password");
      }
      await this.ensureDefaultSenderMailbox(existing);
      return existing;
    }

    const displayName = name?.trim() || normalizedEmail.split("@")[0];
    const created = await prisma.user.create({
      data: {
        email: normalizedEmail,
        name: displayName,
        passwordHash: hashPassword(password),
        avatarUrl: buildFallbackAvatarUrl(displayName),
      },
    });

    await this.ensureDefaultSenderMailbox(created);
    return created;
  }

  public async getProfileById(userId: string) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        name: true,
        avatarUrl: true,
        createdAt: true,
      },
    });

    if (!user) {
      throw new AppError(404, "USER_NOT_FOUND", "User account not found");
    }
    return user;
  }

  private async ensureDefaultSenderMailbox(user: User): Promise<void> {
    const count = await prisma.senderMailbox.count({ where: { userId: user.id } });
    if (count > 0) return;

    try {
      const account = await etherealMailer.provisionTestAccount();
      await prisma.senderMailbox.create({
        data: {
          userId: user.id,
          displayName: user.name,
          emailAddress: account.user,
          smtpHost: account.host,
          smtpPort: account.port,
          smtpUser: account.user,
          smtpPassEncrypted: encryptSecret(account.pass),
          isDefault: true,
        },
      });
    } catch (err) {
      console.warn(
        "[auth] Unable to auto-provision Ethereal mailbox on login:",
        err instanceof Error ? err.message : err
      );
    }
  }
}

export const authService = new AuthService();
