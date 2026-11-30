-- CreateEnum
CREATE TYPE "FeedbackTopic" AS ENUM ('HORARIO_E_ESPERA', 'ATENDIMENTO', 'RECEPCAO', 'ORIENTACOES', 'ACESSO', 'OUTRO');

-- CreateEnum
CREATE TYPE "FeedbackRespondent" AS ENUM ('PACIENTE', 'RESPONSAVEL');

-- CreateTable
CREATE TABLE "AppointmentFeedback" (
    "id" TEXT NOT NULL,
    "appointmentId" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "respondent" "FeedbackRespondent" NOT NULL,
    "respondentKey" TEXT NOT NULL,
    "guardianId" TEXT,
    "rating" INTEGER,
    "topics" "FeedbackTopic"[],
    "comment" VARCHAR(500),
    "wantsContact" BOOLEAN NOT NULL DEFAULT false,
    "detailsAt" TIMESTAMPTZ(3),
    "commentErasedAt" TIMESTAMPTZ(3),
    "calledAt" TIMESTAMPTZ(3),
    "calledById" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AppointmentFeedback_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AppointmentFeedback_patientId_respondentKey_createdAt_idx" ON "AppointmentFeedback"("patientId", "respondentKey", "createdAt");

-- CreateIndex
CREATE INDEX "AppointmentFeedback_createdAt_idx" ON "AppointmentFeedback"("createdAt");

-- CreateIndex
CREATE INDEX "AppointmentFeedback_wantsContact_calledAt_idx" ON "AppointmentFeedback"("wantsContact", "calledAt");

-- CreateIndex
CREATE UNIQUE INDEX "AppointmentFeedback_appointmentId_respondentKey_key" ON "AppointmentFeedback"("appointmentId", "respondentKey");

-- AddForeignKey
ALTER TABLE "AppointmentFeedback" ADD CONSTRAINT "AppointmentFeedback_appointmentId_fkey" FOREIGN KEY ("appointmentId") REFERENCES "Appointment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AppointmentFeedback" ADD CONSTRAINT "AppointmentFeedback_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AppointmentFeedback" ADD CONSTRAINT "AppointmentFeedback_guardianId_fkey" FOREIGN KEY ("guardianId") REFERENCES "PatientGuardian"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AppointmentFeedback" ADD CONSTRAINT "AppointmentFeedback_calledById_fkey" FOREIGN KEY ("calledById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "AppointmentFeedback"
  ADD CONSTRAINT "AppointmentFeedback_rating_check" CHECK ("rating" IS NULL OR "rating" BETWEEN 1 AND 5);
