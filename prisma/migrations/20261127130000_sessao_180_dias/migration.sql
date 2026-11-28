-- A sessão do paciente passa a contar "dias sem abrir o aplicativo", renovada a cada uso.
ALTER TABLE "ClinicSettings" ALTER COLUMN "patientSessionDays" SET DEFAULT 180;

-- Os dados atuais são fictícios: quem ainda está no padrão antigo vai para o novo.
UPDATE "ClinicSettings" SET "patientSessionDays" = 180 WHERE "patientSessionDays" = 90;
