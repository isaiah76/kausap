// Lists accounts whose emails differ only by case, with what each one owns, so a
// human can decide which to keep. Once none remain, --create-index adds the
// unique index the migration skipped.
//
//   npx tsx scripts/duplicate-emails.ts
//   npx tsx scripts/duplicate-emails.ts --create-index
import "dotenv/config";
import { prisma } from "../src/lib/prisma.js";

const dupes = await prisma.$queryRaw<
  { id: string; email: string; createdAt: Date; facebookId: string | null; verified: boolean; pages: bigint; docs: bigint; sessions: bigint }[]
>`
  SELECT u."id", u."email", u."createdAt", u."facebookId", u."emailVerifiedAt" IS NOT NULL AS verified,
    (SELECT count(*) FROM "ConnectedPage" p WHERE p."workspaceId" = u."workspaceId") AS pages,
    (SELECT count(*) FROM "Document" d WHERE d."workspaceId" = u."workspaceId") AS docs,
    (SELECT count(*) FROM "ChatSession" c WHERE c."workspaceId" = u."workspaceId") AS sessions
  FROM "User" u
  WHERE lower(u."email") IN (
    SELECT lower("email") FROM "User" GROUP BY lower("email") HAVING count(*) > 1
  )
  ORDER BY lower(u."email"), u."createdAt"
`;

if (dupes.length) {
  console.log("Accounts sharing an email (ignoring case). Delete or re-email all but one:\n");
  for (const d of dupes) {
    console.log(
      `${d.email.toLowerCase()}  id=${d.id}  as-typed=${d.email}  created=${d.createdAt.toISOString()}  ` +
        `facebook=${d.facebookId ? "yes" : "no"}  verified=${d.verified}  ` +
        `pages=${d.pages} docs=${d.docs} chats=${d.sessions}`,
    );
  }
  console.log("\nNo changes made. Fix the rows above, then run again.");
} else if (process.argv.includes("--create-index")) {
  await prisma.$executeRawUnsafe(
    `CREATE UNIQUE INDEX IF NOT EXISTS "User_email_lower_key" ON "User" (lower("email"))`,
  );
  console.log("Created unique index User_email_lower_key.");
} else {
  console.log("No duplicate emails. Run with --create-index to make sure the index exists.");
}

await prisma.$disconnect();
