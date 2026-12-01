-- Link do Google Maps da clínica, para o botão "Ver no Maps" no Início do paciente. Opcional.
ALTER TABLE "ClinicSettings" ADD COLUMN "mapsUrl" VARCHAR(500);
