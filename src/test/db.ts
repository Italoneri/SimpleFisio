import { db } from "@/lib/db";
import { env } from "@/lib/env";

const TABELAS = [
  "Reminder",
  "PushSubscription",
  "Session",
  "OtpChallenge",
  "RateLimitEvent",
  "AuditLog",
  "Appointment",
  "AppointmentSeries",
  "Patient",
  "Room",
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
      displayName: `a recepcionista Admin ${n}`,
      email: `admin${n}@teste.local`,
      passwordHash: "x",
      role: "ADMIN",
    },
    select: { id: true },
  });
}

export async function criarProfissional(nome = "Ana"): Promise<{ id: string }> {
  const n = proximo();
  return db.user.create({
    data: {
      name: `${nome} ${n}`,
      displayName: `a fisioterapeuta ${nome}`,
      email: `prof${n}@teste.local`,
      passwordHash: "x",
      role: "PROFISSIONAL",
    },
    select: { id: true },
  });
}

export async function criarPaciente(
  nome = "Maria das Dores",
  phone = "+5562900000001",
): Promise<{ id: string }> {
  return db.patient.create({ data: { name: nome, phone }, select: { id: true } });
}

export async function criarSala(nome?: string): Promise<{ id: string }> {
  return db.room.create({ data: { name: nome ?? `Sala ${proximo()}` }, select: { id: true } });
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
