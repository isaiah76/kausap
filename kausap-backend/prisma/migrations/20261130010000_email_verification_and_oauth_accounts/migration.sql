-- Accounts that only use Facebook have no password.
ALTER TABLE "User" ALTER COLUMN "passwordHash" DROP NOT NULL;
ALTER TABLE "User" ADD COLUMN "emailVerifiedAt" TIMESTAMP(3);
ALTER TABLE "User" ADD COLUMN "tokenVersion" INTEGER NOT NULL DEFAULT 0;

-- Existing real addresses are grandfathered as verified. Placeholder
-- fb_<id>@kausap.ai addresses (Facebook gave no email) stay unverified.
UPDATE "User" SET "emailVerifiedAt" = NOW() WHERE "email" NOT LIKE 'fb\_%@kausap.ai';

-- Facebook sign-up stored a random password nobody knew. Those accounts are
-- Facebook-only from now on.
UPDATE "User" SET "passwordHash" = NULL WHERE "facebookId" IS NOT NULL;

-- Emails are compared case-insensitively. Lowercase them where that cannot
-- collide, then enforce it with a unique index (skipped if duplicates remain).
UPDATE "User" u SET "email" = lower(u."email")
WHERE u."email" <> lower(u."email")
  AND NOT EXISTS (
    SELECT 1 FROM "User" o WHERE lower(o."email") = lower(u."email") AND o."id" <> u."id"
  );

DO $$
BEGIN
  CREATE UNIQUE INDEX "User_email_lower_key" ON "User" (lower("email"));
EXCEPTION WHEN unique_violation THEN
  RAISE NOTICE 'Duplicate emails differing only by case exist; User_email_lower_key not created. Merge them and create the index by hand.';
END $$;

-- CreateEnum
CREATE TYPE "AuthTokenType" AS ENUM ('EMAIL_VERIFY', 'PASSWORD_RESET');

-- CreateTable
CREATE TABLE "AuthToken" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" "AuthTokenType" NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuthToken_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AuthToken_tokenHash_key" ON "AuthToken"("tokenHash");
CREATE INDEX "AuthToken_userId_type_idx" ON "AuthToken"("userId", "type");

-- AddForeignKey
ALTER TABLE "AuthToken" ADD CONSTRAINT "AuthToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
