import { Request, Response } from "express";
import { z } from "zod";
import { env } from "../../config/env";
import { asyncHandler } from "../../middleware/async-handler";
import { SESSION_COOKIE_NAME, signSessionToken } from "../../middleware/authenticate";
import { AppError } from "../../middleware/error-handler";
import { authService } from "./auth.service";

const OAUTH_STATE_COOKIE_NAME = "cadence_oauth_state";

const localAuthSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6, "Password must be at least 6 characters"),
  name: z.string().min(1).max(80).optional(),
});

function getSessionCookieOptions() {
  const isProd = env.NODE_ENV === "production";
  return {
    httpOnly: true,
    sameSite: (isProd ? "none" : "lax") as "none" | "lax",
    secure: isProd,
    path: "/",
  };
}

function setSessionCookie(res: Response, token: string): void {
  res.cookie(SESSION_COOKIE_NAME, token, {
    ...getSessionCookieOptions(),
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

export const authController = {
  redirectToGoogle: asyncHandler((_req: Request, res: Response): void => {
    const { url, nonce } = authService.createGoogleAuthorizeSession();
    res.cookie(OAUTH_STATE_COOKIE_NAME, nonce, {
      httpOnly: true,
      sameSite: "lax",
      secure: env.NODE_ENV === "production",
      maxAge: 15 * 60 * 1000,
      path: "/api/auth/google/callback",
    });
    res.redirect(url);
  }),

  async googleCallback(req: Request, res: Response): Promise<void> {
    const code = typeof req.query.code === "string" ? req.query.code : "";
    const state = typeof req.query.state === "string" ? req.query.state : "";
    const oauthError = typeof req.query.error === "string" ? req.query.error : "";
    const cookieNonce = req.cookies?.[OAUTH_STATE_COOKIE_NAME] as string | undefined;

    res.clearCookie(OAUTH_STATE_COOKIE_NAME, { path: "/api/auth/google/callback" });

    if (oauthError || !code || !state) {
      res.redirect(
        `${env.FRONTEND_URL}/login?error=${encodeURIComponent(
          oauthError || "Missing Google authorization parameters"
        )}`
      );
      return;
    }

    try {
      authService.verifyGoogleOAuthState(state, cookieNonce);
      const user = await authService.authenticateWithGoogleCode(code);
      const token = signSessionToken({
        id: user.id,
        email: user.email,
        name: user.name,
      });
      setSessionCookie(res, token);
      res.redirect(`${env.FRONTEND_URL}/dashboard`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Google authentication failed";
      res.redirect(`${env.FRONTEND_URL}/login?error=${encodeURIComponent(msg)}`);
    }
  },

  localLogin: asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const body = localAuthSchema.parse(req.body);
    const user = await authService.loginOrRegisterLocal(
      body.email,
      body.password,
      body.name
    );
    const token = signSessionToken({
      id: user.id,
      email: user.email,
      name: user.name,
    });
    setSessionCookie(res, token);
    res.json({
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        avatarUrl: user.avatarUrl,
      },
      token,
    });
  }),

  getMe: asyncHandler(async (req: Request, res: Response): Promise<void> => {
    if (!req.authUser) {
      throw new AppError(401, "UNAUTHORIZED", "Authentication required");
    }
    const user = await authService.getProfileById(req.authUser.id);
    res.json({ user });
  }),

  logout(_req: Request, res: Response): void {
    res.clearCookie(SESSION_COOKIE_NAME, getSessionCookieOptions());
    res.json({ success: true });
  },
};
