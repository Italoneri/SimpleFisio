-- Responsáveis: familiar ou cuidador que acompanha as consultas do paciente.
CREATE TABLE "PatientGuardian" (
    "id" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PatientGuardian_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "PatientGuardian_phone_idx" ON "PatientGuardian"("phone");

CREATE UNIQUE INDEX "PatientGuardian_patientId_phone_key" ON "PatientGuardian"("patientId", "phone");

ALTER TABLE "PatientGuardian" ADD CONSTRAINT "PatientGuardian_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Cada aparelho passa a guardar por qual celular foi inscrito. As inscrições atuais são fictícias e
-- não têm essa informação: saem, e o aparelho se inscreve de novo na próxima abertura do Início.
DELETE FROM "PushSubscription";

ALTER TABLE "PushSubscription" ADD COLUMN "viaPhone" TEXT NOT NULL;
