import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { encryptSecret } from "../src/config/crypto";
import { etherealMailer } from "../src/engines/smtp/ethereal-mailer";
import { hashPassword } from "../src/modules/auth/password";

const prisma = new PrismaClient();

async function resolveEtherealPair(
  envUser: string | undefined,
  envPass: string | undefined,
  label: string
): Promise<{ user: string; pass: string }> {
  if (envUser && envPass) {
    return { user: envUser, pass: envPass };
  }
  const account = await etherealMailer.provisionTestAccount();
  console.log(`[seed] Provisioned Ethereal test mailbox (${label}): ${account.user}`);
  return { user: account.user, pass: account.pass };
}

async function main() {
  const demoEmail = "oliver.brown@cadencebox.demo";
  const passwordHash = hashPassword("CadenceDemo#2026");

  const user = await prisma.user.upsert({
    where: { email: demoEmail },
    update: { name: "Oliver Brown" },
    create: {
      email: demoEmail,
      name: "Oliver Brown",
      passwordHash,
      avatarUrl: "https://api.dicebear.com/9.x/initials/svg?seed=Oliver%20Brown",
    },
  });

  const existingMailboxes = await prisma.senderMailbox.count({
    where: { userId: user.id },
  });

  if (existingMailboxes === 0) {
    const primary = await resolveEtherealPair(
      process.env.ETHEREAL_DEFAULT_USER,
      process.env.ETHEREAL_DEFAULT_PASS,
      "Primary"
    );
    const secondary = await resolveEtherealPair(
      process.env.ETHEREAL_SECOND_USER,
      process.env.ETHEREAL_SECOND_PASS,
      "Secondary"
    );

    await prisma.senderMailbox.createMany({
      data: [
        {
          userId: user.id,
          displayName: "Oliver Brown",
          emailAddress: primary.user,
          smtpHost: "smtp.ethereal.email",
          smtpPort: 587,
          smtpUser: primary.user,
          smtpPassEncrypted: encryptSecret(primary.pass),
          isDefault: true,
        },
        {
          userId: user.id,
          displayName: "Oliver Outreach",
          emailAddress: secondary.user,
          smtpHost: "smtp.ethereal.email",
          smtpPort: 587,
          smtpUser: secondary.user,
          smtpPassEncrypted: encryptSecret(secondary.pass),
          isDefault: false,
        },
      ],
    });
  }

  console.log(`[seed] Ready demo user: ${user.email}`);
}

main()
  .catch((err) => {
    console.error("[seed] Failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
