import jwt from "jsonwebtoken";
import { env } from "../config/env";
import { AppError } from "../middleware/error-handler";

export type OAuthPurpose = "google_oauth" | "slack_oauth";

export interface OAuthStatePayload {
  purpose: OAuthPurpose;
  userId?: string;
  nonce?: string;
}

/**
 * Signs a short-lived JWT used as an anti-CSRF OAuth `state` parameter.
 */
export function signOAuthState(payload: OAuthStatePayload): string {
  return jwt.sign(payload, env.JWT_SECRET, { expiresIn: "15m" });
}

/**
 * Verifies a signed OAuth `state` token and ensures it matches the expected flow purpose.
 */
export function verifyOAuthState(
  token: string,
  expectedPurpose: OAuthPurpose
): OAuthStatePayload {
  let decoded: OAuthStatePayload;
  try {
    decoded = jwt.verify(token, env.JWT_SECRET) as OAuthStatePayload;
  } catch {
    throw new AppError(
      400,
      "INVALID_OAUTH_STATE",
      "OAuth state token is invalid or expired"
    );
  }

  if (decoded.purpose !== expectedPurpose) {
    throw new AppError(
      400,
      "INVALID_OAUTH_STATE",
      "Invalid OAuth state payload"
    );
  }

  return decoded;
}
