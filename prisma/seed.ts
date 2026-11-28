// Dados fictícios para a demonstração. Nenhum nome ou telefone aqui é de uma pessoa real.
// Rodar de novo não apaga nada: se já houver pacientes, só garante configurações e admin.
import "dotenv/config";
import { z } from "zod";
import { hashPassword } from "../src/features/auth/senha";
import { deLocalParaUtc, diaDaSemana, diaLocal, somarDias, somarMinutos } from "../src/lib/datas";
import { db } from "../src/lib/db";
import type { AppointmentStatus } from "../src/generated/prisma/client";

const envSeed = z
  .object({
    SEED_ADMIN_EMAIL: z.email(),
    SEED_ADMIN_PASSWORD: z.string().min(10),
    // Sem isto o seed cria só as configurações e o admin: é o que se quer em produção.
    SEED_DEMO: z.enum(["true", "false"]).default("false"),
  })
  .parse(process.env);

const DURACAO_MIN = 50;
const SABADO = 6;
const DOMINGO = 0;

// Maria e José são um casal que usa o mesmo celular (mostra a tela "Quem é você?").
const PACIENTES = [
  { name: "Maria das Dores Silva", phone: "+5562900000001" },
  { name: "José Silva", phone: "+5562900000001" },
  { name: "Antônia Pereira", phone: "+5562900000002" },
  { name: "Sebastião Oliveira", phone: "+5562900000003" },
  { name: "Francisca Santos", phone: "+5562900000004" },
  { name: "Raimundo Costa", phone: "+5562900000005" },
  { name: "Terezinha Almeida", phone: "+5562900000006" },
  { name: "Geraldo Ribeiro", phone: "+5562900000007" },
];

const DIAS_PASSADOS = [-28, -21, -14, -7];
const STATUS_PASSADOS: AppointmentStatus[] = ["REALIZADA", "REALIZADA", "FALTOU", "CANCELADA"];
const DIAS_FUTUROS = [1, 3, 7, 14];

function diaUtil(dia: string): string {
  const semana = diaDaSemana(dia);
  if (semana === SABADO) return somarDias(dia, 2);
  if (semana === DOMINGO) return somarDias(dia, 1);
  return dia;
}

async function garantirConfiguracoes(): Promise<void> {
  await db.clinicSettings.upsert({
    where: { id: "clinica" },
    update: {},
    create: {
      clinicName: "Clínica-Escola de Fisioterapia",
      officialPhone: "+5562900000099",
      officialWhatsapp: "+5562900000099",
      whatsappGreeting: "Olá! Sou paciente da fisioterapia e gostaria de falar com a recepção.",
      patientSessionDays: 180,
      receptionDirections: "Bloco B, térreo, ao lado da entrada principal.",
    },
  });
}

async function garantirAdmin(passwordHash: string): Promise<{ id: string }> {
  return db.user.upsert({
    where: { email: envSeed.SEED_ADMIN_EMAIL },
    update: {},
    create: {
      name: "Recepção",
      email: envSeed.SEED_ADMIN_EMAIL,
      passwordHash,
      role: "ADMIN",
    },
    select: { id: true },
  });
}

type Slot = { patientId: string; startsAt: Date; status: AppointmentStatus };

/** Cada paciente num horário próprio: o mesmo paciente nunca fica em dois horários que se sobrepõem. */
function montarSlots(pacientes: { id: string }[]): Slot[] {
  const hoje = diaLocal(new Date());

  return pacientes.flatMap((paciente, indice) => {
    const hora = `${String(8 + indice).padStart(2, "0")}:00`;
    const em = (deslocamento: number, status: AppointmentStatus): Slot => ({
      patientId: paciente.id,
      startsAt: deLocalParaUtc(diaUtil(somarDias(hoje, deslocamento)), hora),
      status,
    });
    return [
      ...DIAS_PASSADOS.map((dias, i) => em(dias, STATUS_PASSADOS[(i + indice) % STATUS_PASSADOS.length])),
      ...DIAS_FUTUROS.map((dias) => em(dias, "AGENDADA")),
    ];
  });
}

async function criarDadosDeDemonstracao(adminId: string): Promise<number> {
  const pacientes = await db.patient.createManyAndReturn({ data: PACIENTES, select: { id: true } });

  const slots = montarSlots(pacientes);
  await db.appointment.createMany({
    data: slots.map((slot) => ({
      ...slot,
      endsAt: somarMinutos(slot.startsAt, DURACAO_MIN),
      createdById: adminId,
    })),
  });
  return slots.length;
}

async function main(): Promise<void> {
  const passwordHash = await hashPassword(envSeed.SEED_ADMIN_PASSWORD);
  await garantirConfiguracoes();
  const admin = await garantirAdmin(passwordHash);

  if (envSeed.SEED_DEMO !== "true") {
    console.log(`Seed concluído: configurações e admin ${envSeed.SEED_ADMIN_EMAIL}. Sem dados de demonstração (SEED_DEMO).`);
    return;
  }
  if ((await db.patient.count()) > 0) {
    console.log("Já existem pacientes no banco: dados de demonstração não foram recriados.");
    return;
  }

  const consultas = await criarDadosDeDemonstracao(admin.id);
  console.log(`Seed concluído: ${PACIENTES.length} pacientes e ${consultas} consultas.`);
  console.log(`Admin: ${envSeed.SEED_ADMIN_EMAIL} (senha em SEED_ADMIN_PASSWORD).`);
}

main()
  .catch((erro: unknown) => {
    console.error(erro);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
