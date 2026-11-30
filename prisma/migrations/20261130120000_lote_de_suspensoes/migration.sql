-- Suspensões confirmadas juntas (vários dias de uma vez) dividem o mesmo lote.
-- As que já existem formam, cada uma, um lote próprio.
ALTER TABLE "ServiceSuspension" ADD COLUMN "loteId" TEXT;
UPDATE "ServiceSuspension" SET "loteId" = "id";
ALTER TABLE "ServiceSuspension" ALTER COLUMN "loteId" SET NOT NULL;

CREATE INDEX "ServiceSuspension_loteId_idx" ON "ServiceSuspension"("loteId");
