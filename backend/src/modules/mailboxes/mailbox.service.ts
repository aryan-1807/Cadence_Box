import { Prisma } from "@prisma/client";
import { z } from "zod";
import { encryptSecret } from "../../config/crypto";
import { prisma } from "../../config/prisma";
import { etherealMailer } from "../../engines/smtp/ethereal-mailer";
import { AppError } from "../../middleware/error-handler";

export const createMailboxSchema = z.object({
  displayName: z.string().min(1).max(80),
  emailAddress: z.string().email().optional(),
  smtpHost: z.string().min(1).optional(),
  smtpPort: z.coerce.number().int().positive().optional(),
  smtpUser: z.string().min(1).optional(),
  smtpPass: z.string().min(1).optional(),
  hourlyLimitOverride: z.coerce.number().int().positive().nullable().optional(),
  autoProvisionEthereal: z.boolean().optional().default(false),
});

const MAILBOX_PUBLIC_SELECT = {
  id: true,
  displayName: true,
  emailAddress: true,
  smtpHost: true,
  smtpPort: true,
  hourlyLimitOverride: true,
  isDefault: true,
  createdAt: true,
} satisfies Prisma.SenderMailboxSelect;

class MailboxService {
  public async listForUser(userId: string) {
    return prisma.senderMailbox.findMany({
      where: { userId },
      orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
      select: MAILBOX_PUBLIC_SELECT,
    });
  }

  public async createForUser(
    userId: string,
    input: z.infer<typeof createMailboxSchema>
  ) {
    let smtpHost = input.smtpHost || "smtp.ethereal.email";
    let smtpPort = input.smtpPort || 587;
    let smtpUser = input.smtpUser;
    let smtpPass = input.smtpPass;
    let emailAddress = input.emailAddress?.toLowerCase();

    if (input.autoProvisionEthereal || (!smtpUser && !smtpPass)) {
      const account = await etherealMailer.provisionTestAccount();
      smtpHost = account.host;
      smtpPort = account.port;
      smtpUser = account.user;
      smtpPass = account.pass;
      emailAddress = emailAddress || account.user.toLowerCase();
    }

    if (!smtpUser || !smtpPass || !emailAddress) {
      throw new AppError(
        400,
        "MAILBOX_FIELDS_REQUIRED",
        "Provide SMTP credentials or set autoProvisionEthereal=true"
      );
    }

    const existingCount = await prisma.senderMailbox.count({ where: { userId } });

    try {
      return await prisma.senderMailbox.create({
        data: {
          userId,
          displayName: input.displayName.trim(),
          emailAddress,
          smtpHost,
          smtpPort,
          smtpUser,
          smtpPassEncrypted: encryptSecret(smtpPass),
          hourlyLimitOverride: input.hourlyLimitOverride ?? null,
          isDefault: existingCount === 0,
        },
        select: MAILBOX_PUBLIC_SELECT,
      });
    } catch (err) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === "P2002"
      ) {
        throw new AppError(
          409,
          "MAILBOX_ALREADY_EXISTS",
          `A sender mailbox for ${emailAddress} already exists`
        );
      }
      throw err;
    }
  }

  public async removeForUser(userId: string, mailboxId: string): Promise<void> {
    const mailbox = await prisma.senderMailbox.findFirst({
      where: { id: mailboxId, userId },
    });
    if (!mailbox) {
      throw new AppError(404, "MAILBOX_NOT_FOUND", "Sender mailbox not found");
    }

    const total = await prisma.senderMailbox.count({ where: { userId } });
    if (total <= 1) {
      throw new AppError(
        400,
        "CANNOT_DELETE_LAST_MAILBOX",
        "At least one sender mailbox must remain configured"
      );
    }

    await prisma.$transaction(async (tx) => {
      await tx.senderMailbox.delete({ where: { id: mailbox.id } });

      if (mailbox.isDefault) {
        const nextDefault = await tx.senderMailbox.findFirst({
          where: { userId },
          orderBy: { createdAt: "asc" },
          select: { id: true },
        });
        if (nextDefault) {
          await tx.senderMailbox.update({
            where: { id: nextDefault.id },
            data: { isDefault: true },
          });
        }
      }
    });
  }
}

export const mailboxService = new MailboxService();
