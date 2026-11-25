import { NextFunction, Request, Response } from "express";
import { z } from "zod";
import { env } from "../../config/env";
import { SESSION_COOKIE_NAME, signSessionToken } from "../../middleware/authenticate";
import { AppError } from "../../middleware/error-handler";
import { authService } from "./auth.service";

const localAuthSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6, "Password must be at least 6 characters"),
  name: z.string().min(1).max(80).optional(),
});

function setSessionCookie(res: Response, token: string): void {
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: env.NODE_ENV === "production",
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: "/",
  });
}

export const authController = {
  redirectToGoogle(_req: Request, res: Response, next: NextFunction): void {
    try {
      const url = authService.getGoogleAuthorizeUrl();
      res.redirect(url);
    } catch (err) {
      next(err);
    }
  },

  async googleCallback(req: Request, res: Response): Promise<void> {
    const code = typeof req.query.code === "string" ? req.query.code : "";
    const oauthError = typeof req.query.error === "string" ? req.query.error : "";

    if (oauthError || !code) {
      res.redirect(
        `${env.FRONTEND_URL}/login?error=${encodeURIComponent(
          oauthError || "Missing Google authorization code"
        )}`
      );
      return;
    }

    try {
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

  async localLogin(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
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
    } catch (err) {
      next(err);
    }
  },

  async getMe(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.authUser) {
        throw new AppError(401, "UNAUTHORIZED", "Authentication required");
      }
      const user = await authService.getProfileById(req.authUser.id);
      res.json({ user });
    } catch (err) {
      next(err);
    }
  },

  logout(_req: Request, res: Response): void {
    res.clearCookie(SESSION_COOKIE_NAME, { path: "/" });
    res.json({ success: true });
  },
};
