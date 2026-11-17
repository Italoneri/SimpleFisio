-- Vários pacientes podem ser atendidos no mesmo horário.
-- O limite por profissional é configurável e, por ser uma contagem, é checado pela aplicação
-- (restrição de exclusão só sabe dizer "nenhum", não "até N").

ALTER TABLE "ClinicSettings" ADD COLUMN "maxPatientsPerSlot" INTEGER NOT NULL DEFAULT 4;

ALTER TABLE "Appointment" DROP CONSTRAINT appointment_professional_no_overlap;
ALTER TABLE "Appointment" DROP CONSTRAINT appointment_room_no_overlap;

-- O que o banco continua garantindo: o mesmo paciente não entra duas vezes
-- no mesmo horário do mesmo profissional.
ALTER TABLE "Appointment"
  ADD CONSTRAINT appointment_patient_professional_no_overlap
  EXCLUDE USING gist (
    "professionalId" WITH =,
    "patientId" WITH =,
    tstzrange("startsAt", "endsAt", '[)') WITH &&
  )
  WHERE (status <> 'CANCELADA');
