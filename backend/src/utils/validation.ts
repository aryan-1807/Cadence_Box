import { z } from "zod";
import { AppError } from "../middleware/error-handler";

const uuidSchema = z.string().uuid();

/**
 * Validates that a route parameter is a well-formed UUID, throwing a 400 AppError otherwise.
 */
export function parseUuidParam(raw: unknown, paramName = "id"): string {
  const result = uuidSchema.safeParse(raw);
  if (!result.success) {
    throw new AppError(
      400,
      "INVALID_PARAMETER",
      `Invalid ${paramName}: expected a valid UUID`
    );
  }
  return result.data;
}
