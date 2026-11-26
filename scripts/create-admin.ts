/**
 * Creates the first administrator, or promotes an existing account to admin.
 *
 *   npm run admin:create -- admin@example.com "Admin Name"
 *   (password is read from ADMIN_PASSWORD, or prompted if unset)
 */
import "dotenv/config";
import { createInterface } from "node:readline/promises";
import { auth } from "../src/lib/auth";
import { prisma } from "../src/lib/prisma";

async function main() {
  const [email, name = "Administrator"] = process.argv.slice(2);
  if (!email) throw new Error('usage: npm run admin:create -- <email> ["Full Name"]');
  const normalized = email.trim().toLowerCase();

  const existing = await prisma.user.findUnique({ where: { email: normalized } });
  if (!existing) {
    let password = process.env.ADMIN_PASSWORD;
    if (!password) {
      const rl = createInterface({ input: process.stdin, output: process.stdout });
      password = await rl.question("Password for the new admin (min 8 chars): ");
      rl.close();
    }
    if (!password || password.length < 8) throw new Error("Password must be at least 8 characters.");
    await auth.api.signUpEmail({ body: { email: normalized, password, name } });
  }
  const user = await prisma.user.update({ where: { email: normalized }, data: { role: "ADMIN", isActive: true } });
  console.log(`${existing ? "Promoted" : "Created"} admin: ${user.email}`);
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
