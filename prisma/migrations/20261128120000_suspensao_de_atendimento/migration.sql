-- Suspender atendimento por um intervalo: cancela as consultas que ainda não começaram, avisa os
-- pacientes (um aviso por paciente) e mostra à recepção quem ela precisa ligar.

-- AlterEnum
ALTER TYPE "ReminderKind" ADD VALUE 'ATENDIMENTO_SUSPENSO';

-- CreateTable
CREATE TABLE "ServiceSuspension" (
    "id" TEXT NOT NULL,
    "startsAt" TIMESTAMPTZ(3) NOT NULL,
    "endsAt" TIMESTAMPTZ(3) NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reopenedAt" TIMESTAMPTZ(3),
    "reopenedById" TEXT,

    CONSTRAINT "ServiceSuspension_pkey" PRIMARY KEY ("id"),
    CONSTRAINT service_suspension_range_valid CHECK ("endsAt" > "startsAt")
);

CREATE INDEX "ServiceSuspension_startsAt_idx" ON "ServiceSuspension"("startsAt");

ALTER TABLE "ServiceSuspension" ADD CONSTRAINT "ServiceSuspension_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ServiceSuspension" ADD CONSTRAINT "ServiceSuspension_reopenedById_fkey" FOREIGN KEY ("reopenedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AlterTable
ALTER TABLE "Appointment" ADD COLUMN "suspensionId" TEXT;
CREATE INDEX "Appointment_suspensionId_idx" ON "Appointment"("suspensionId");
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_suspensionId_fkey" FOREIGN KEY ("suspensionId") REFERENCES "ServiceSuspension"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AlterTable
ALTER TABLE "Reminder" ADD COLUMN "suspensionId" TEXT,
ADD COLUMN "seenAt" TIMESTAMPTZ(3),
ADD COLUMN "calledAt" TIMESTAMPTZ(3),
ADD COLUMN "calledById" TEXT;
CREATE INDEX "Reminder_suspensionId_idx" ON "Reminder"("suspensionId");
ALTER TABLE "Reminder" ADD CONSTRAINT "Reminder_suspensionId_fkey" FOREIGN KEY ("suspensionId") REFERENCES "ServiceSuspension"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Reminder" ADD CONSTRAINT "Reminder_calledById_fkey" FOREIGN KEY ("calledById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
