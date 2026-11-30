import { db } from "@/lib/db";
import { env } from "@/lib/env";

const TABELAS = [
  "Reminder",
  "ServiceSuspension",
  "PushSubscription",
  "Session",
  "OtpChallenge",
  "RateLimitEvent",
  "AuditLog",
  "AppointmentFeedback",
  "Appointment",
  "AppointmentSeries",
  "PatientGuardian",
  "Patient",
  "User",
  "ClinicSettings",
];

/** Esvazia o banco de testes. Recusa rodar em qualquer outro banco. */
export async function resetDb(): Promise<void> {
  if (!env.DATABASE_URL.includes("simplefisio_test")) {
    throw new Error("resetDb só pode rodar no banco simplefisio_test");
  }
  const lista = TABELAS.map((t) => `"${t}"`).join(", ");
  await db.$executeRawUnsafe(`TRUNCATE ${lista} RESTART IDENTITY CASCADE`);
}

let contador = 0;
const proximo = (): number => (contador += 1);

export async function criarAdmin(): Promise<{ id: string }> {
  const n = proximo();
  return db.user.create({
    data: {
      name: `Admin ${n}`,
      email: `admin${n}@teste.local`,
      passwordHash: "x",
      role: "ADMIN",
    },
    select: { id: true },
  });
}

export async function criarPaciente(
  nome = "Maria das Dores",
  phone: string | null = "+5562900000001",
): Promise<{ id: string }> {
  return db.patient.create({ data: { name: nome, phone }, select: { id: true } });
}

export async function criarConfiguracoes(): Promise<void> {
  await db.clinicSettings.create({
    data: {
      clinicName: "Clínica Teste",
      officialPhone: "+5562900000099",
      officialWhatsapp: "+5562900000099",
      whatsappGreeting: "Olá, sou paciente da clínica.",
    },
  });
}
