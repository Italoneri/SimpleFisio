-- Sem SMS: o único código de entrada é o que a recepção gera e entrega em mãos.
-- Os códigos pedidos por SMS que ainda existirem deixam de valer (os dados atuais são fictícios).
DELETE FROM "OtpChallenge" WHERE "origin" = 'SMS';

-- DropIndex
DROP INDEX "OtpChallenge_phone_origin_createdAt_idx";

-- AlterTable
ALTER TABLE "OtpChallenge" DROP COLUMN "origin";

-- DropEnum
DROP TYPE "OtpOrigin";

-- CreateIndex
CREATE INDEX "OtpChallenge_phone_createdAt_idx" ON "OtpChallenge"("phone", "createdAt");

-- O WhatsApp da clínica é opcional: sem número, nenhuma tela mostra WhatsApp.
ALTER TABLE "ClinicSettings" ALTER COLUMN "officialWhatsapp" DROP NOT NULL,
ALTER COLUMN "whatsappGreeting" DROP NOT NULL;
