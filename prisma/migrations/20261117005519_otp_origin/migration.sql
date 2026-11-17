-- CreateEnum
CREATE TYPE "OtpOrigin" AS ENUM ('SMS', 'CLINICA');

-- DropIndex
DROP INDEX "OtpChallenge_phone_createdAt_idx";

-- AlterTable
ALTER TABLE "OtpChallenge" ADD COLUMN     "origin" "OtpOrigin" NOT NULL DEFAULT 'SMS';

-- CreateIndex
CREATE INDEX "OtpChallenge_phone_origin_createdAt_idx" ON "OtpChallenge"("phone", "origin", "createdAt");
