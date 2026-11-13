-- Bloqueio de conflito de horário feito pelo próprio banco.
-- O Prisma não consegue descrever restrições de exclusão, por isso este SQL é escrito à mão.
-- Vale mesmo com dois admins salvando ao mesmo tempo.

CREATE EXTENSION IF NOT EXISTS btree_gist;

-- O intervalo é semiaberto '[)': uma consulta que termina às 14h50 não conflita com outra que começa às 14h50.
ALTER TABLE "Appointment"
  ADD CONSTRAINT appointment_professional_no_overlap
  EXCLUDE USING gist (
    "professionalId" WITH =,
    tstzrange("startsAt", "endsAt", '[)') WITH &&
  )
  WHERE (status <> 'CANCELADA');

ALTER TABLE "Appointment"
  ADD CONSTRAINT appointment_room_no_overlap
  EXCLUDE USING gist (
    "roomId" WITH =,
    tstzrange("startsAt", "endsAt", '[)') WITH &&
  )
  WHERE (status <> 'CANCELADA' AND "roomId" IS NOT NULL);

ALTER TABLE "Appointment"
  ADD CONSTRAINT appointment_range_valid CHECK ("endsAt" > "startsAt");
