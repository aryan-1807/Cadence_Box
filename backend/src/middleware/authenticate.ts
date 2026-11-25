import { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { env } from "../config/env";
import { AuthSessionUser } from "../types/express";
import { AppError } from "./error-handler";

export const SESSION_COOKIE_NAME = "cadence_session";

export function signSessionToken(user: AuthSessionUser): string {
  return jwt.sign(user, env.JWT_SECRET, { expiresIn: "7d" });
}

export function verifySessionToken(token: string): AuthSessionUser {
  const decoded = jwt.verify(token, env.JWT_SECRET) as AuthSessionUser & {
    iat?: number;
    exp?: number;
  };
  return {
    id: decoded.id,
    email: decoded.email,
    name: decoded.name,
  };
}

export function authenticate(req: Request, _res: Response, next: NextFunction): void {
  const cookieToken = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const authHeader = req.headers.authorization;
  const bearerToken =
    authHeader && authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : undefined;

  const token = cookieToken || bearerToken;
  if (!token) {
    next(new AppError(401, "UNAUTHORIZED", "Authentication required"));
    return;
  }

  try {
    req.authUser = verifySessionToken(token);
    next();
  } catch {
    next(new AppError(401, "INVALID_SESSION", "Session expired or invalid"));
  }
}
