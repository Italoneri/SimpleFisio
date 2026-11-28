-- A recepção opera tudo: saem profissionais, salas e o limite de pacientes por horário.
-- Os dados atuais são fictícios; esta migration apaga em vez de preservar.
-- A ordem importa (ver o spec de 2026-11-27, etapa 3).

-- 1. A nova restrição recusaria o mesmo paciente em dois horários que se sobrepõem (antes era
--    permitido com profissionais diferentes). Fica o agendamento mais antigo de cada choque.
DELETE FROM "Appointment" AS mais_novo
USING "Appointment" AS mais_antigo
WHERE mais_novo."patientId" = mais_antigo."patientId"
  AND mais_novo.id <> mais_antigo.id
  AND mais_novo.status <> 'CANCELADA'
  AND mais_antigo.status <> 'CANCELADA'
  AND tstzrange(mais_novo."startsAt", mais_novo."endsAt", '[)') && tstzrange(mais_antigo."startsAt", mais_antigo."endsAt", '[)')
  AND (
    mais_novo."createdAt" > mais_antigo."createdAt"
    OR (mais_novo."createdAt" = mais_antigo."createdAt" AND mais_novo.id > mais_antigo.id)
  );

-- 2. Profissional e sala saem da consulta (as chaves estrangeiras caem junto com as colunas).
ALTER TABLE "Appointment" DROP CONSTRAINT appointment_patient_professional_no_overlap;
DROP INDEX "Appointment_professionalId_startsAt_idx";
ALTER TABLE "Appointment" DROP COLUMN "professionalId",
DROP COLUMN "roomId";
DROP TABLE "Room";

-- 3. O que os profissionais criaram é apagado, sem reatribuir. Depois, os próprios profissionais
--    (as sessões saem em cascata e a autoria na auditoria vira nula).
DELETE FROM "Appointment" WHERE "createdById" IN (SELECT id FROM "User" WHERE role = 'PROFISSIONAL');
DELETE FROM "AppointmentSeries" WHERE "createdById" IN (SELECT id FROM "User" WHERE role = 'PROFISSIONAL');
DELETE FROM "User" WHERE role = 'PROFISSIONAL';

-- 4. O Postgres não remove valor de enum: recria o tipo só com ADMIN.
ALTER TYPE "Role" RENAME TO "Role_old";
CREATE TYPE "Role" AS ENUM ('ADMIN');
ALTER TABLE "User" ALTER COLUMN "role" TYPE "Role" USING ("role"::text::"Role");
DROP TYPE "Role_old";

-- 5. O banco impede o mesmo paciente em dois horários que se sobrepõem.
ALTER TABLE "Appointment"
  ADD CONSTRAINT appointment_patient_no_overlap
  EXCLUDE USING gist (
    "patientId" WITH =,
    tstzrange("startsAt", "endsAt", '[)') WITH &&
  )
  WHERE (status <> 'CANCELADA');

-- Sem "como o paciente lê o nome" do profissional e sem lotação por horário.
ALTER TABLE "User" DROP COLUMN "displayName";
ALTER TABLE "ClinicSettings" DROP COLUMN "maxPatientsPerSlot",
ADD COLUMN "receptionDirections" VARCHAR(200);
