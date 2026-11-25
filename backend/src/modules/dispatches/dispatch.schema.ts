import { z } from "zod";

export const recipientSchema = z.object({
  email: z.string().email(),
  name: z.string().max(120).nullable().optional(),
});

export const createDispatchSchema = z.object({
  senderMailboxId: z.string().uuid("Valid senderMailboxId is required"),
  recipients: z
    .array(recipientSchema)
    .min(1, "At least one recipient email is required")
    .max(5000, "Maximum 5,000 recipients per batch"),
  subject: z.string().min(1, "Subject is required").max(300),
  htmlBody: z.string().min(1, "Email body is required"),
  scheduledStartAt: z.string().datetime().optional(),
  delaySeconds: z.coerce.number().int().min(0).max(3600).default(2),
  hourlyLimit: z.coerce.number().int().min(1).max(10000).nullable().optional(),
});

export type CreateDispatchInput = z.infer<typeof createDispatchSchema>;
