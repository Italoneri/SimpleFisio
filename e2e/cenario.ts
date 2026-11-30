// Esvazia o banco de testes e cria o cenário básico dos testes de ponta a ponta.
// Roda em processo separado (tsx) e devolve os ids em JSON na saída padrão.
import { config } from "dotenv";

config({ path: ".env.test", quiet: true });

const SENHA_EQUIPE = "senha-de-teste-123";
const TELEFONE_CASAL = "+5562900000001";
const TELEFONE_ANTONIA = "+5562900000002";

async function main(): Promise<void> {
  // Importação tardia: o cliente do banco só pode ser carregado depois do .env.test.
  const { db } = await import("../src/lib/db");
  const { resetDb, criarConfiguracoes } = await import("../src/test/db");
  const { hashPassword } = await import("../src/features/auth/senha");

  await resetDb();
  await criarConfiguracoes();
  const passwordHash = await hashPassword(SENHA_EQUIPE);
  const admin = await db.user.create({
    data: { passwordHash, name: "Recepção", email: "admin@teste.local", role: "ADMIN" },
  });
  const [maria, jose, antonia] = await db.patient.createManyAndReturn({
    data: [
      { name: "Maria das Dores Silva", phone: TELEFONE_CASAL },
      { name: "José Silva", phone: TELEFONE_CASAL },
      { name: "Antônia Pereira", phone: TELEFONE_ANTONIA },
    ],
  });

  // Maria ativou os lembretes no celular (para o filtro "Só quem não ativou").
  if (process.argv.includes("--lembretes")) {
    await db.pushSubscription.create({
      data: {
        patientId: maria.id,
        endpoint: "https://fcm.googleapis.com/fcm/send/aparelho-da-maria",
        p256dh: "chave",
        auth: "segredo",
        viaPhone: TELEFONE_CASAL,
      },
    });
  }

  const proximaDaAntonia = process.argv.includes("--consultas")
    ? await criarConsultas({ adminId: admin.id, antoniaId: antonia.id, mariaId: maria.id })
    : null;

  const avaliacaoDaAntonia = process.argv.includes("--avaliacao")
    ? await criarAvaliavel(admin.id, antonia.id)
    : null;

  const suspensaoId = process.argv.includes("--suspensao") ? await criarSuspensao(admin.id) : null;

  console.log(
    JSON.stringify({
      proximaDaAntonia,
      avaliacaoDaAntonia,
      suspensaoId,
      adminId: admin.id,
      mariaId: maria.id,
      joseId: jose.id,
      antoniaId: antonia.id,
    }),
  );
  await db.$disconnect();
}

type Ids = { adminId: string; antoniaId: string; mariaId: string };

/** Consultas da Antônia (uma futura e três passadas) e uma futura da Maria. Devolve o início da próxima da Antônia. */
async function criarConsultas(ids: Ids): Promise<string> {
  const { db } = await import("../src/lib/db");
  const { deLocalParaUtc, diaLocal, somarDias, somarMinutos } = await import("../src/lib/datas");

  const hoje = diaLocal(new Date());
  const base = { createdById: ids.adminId };
  const em = (dias: number, hora: string) => {
    const startsAt = deLocalParaUtc(somarDias(hoje, dias), hora);
    return { startsAt, endsAt: somarMinutos(startsAt, 50) };
  };
  const proxima = em(2, "14:00");
  await db.appointment.createMany({
    data: [
      { ...base, patientId: ids.antoniaId, ...proxima },
      { ...base, patientId: ids.antoniaId, ...em(9, "14:00") },
      { ...base, patientId: ids.antoniaId, ...em(-8, "14:00"), status: "REALIZADA" },
      { ...base, patientId: ids.antoniaId, ...em(-14, "14:00"), status: "FALTOU" },
      { ...base, patientId: ids.antoniaId, ...em(-21, "14:00"), status: "CANCELADA" },
      { ...base, patientId: ids.mariaId, ...em(3, "09:30") },
      { ...base, patientId: ids.mariaId, ...em(-8, "09:30"), status: "REALIZADA" },
    ],
  });
  return proxima.startsAt.toISOString();
}

/** Consulta REALIZADA da Antônia ontem às 14h, e a responsável Ana Pereira, para a avaliação. Devolve o id da consulta. */
async function criarAvaliavel(adminId: string, antoniaId: string): Promise<string> {
  const { db } = await import("../src/lib/db");
  const { deLocalParaUtc, diaLocal, somarDias, somarMinutos } = await import("../src/lib/datas");

  await db.patientGuardian.create({ data: { patientId: antoniaId, name: "Ana Pereira", phone: "+5562900000031" } });
  const startsAt = deLocalParaUtc(somarDias(diaLocal(new Date()), -1), "14:00");
  const consulta = await db.appointment.create({
    data: {
      patientId: antoniaId,
      startsAt,
      endsAt: somarMinutos(startsAt, 50),
      status: "REALIZADA",
      createdById: adminId,
    },
  });
  return consulta.id;
}

type AvisoFixo = {
  nome: string;
  phone: string;
  status: "SEM_DESTINO" | "FALHOU" | "ENVIADO" | "IGNORADO";
  visto?: boolean;
  responsavel?: { name: string; phone: string };
};

/**
 * Suspensão daqui a 5 dias, das 8h às 12h, com um paciente em cada situação do aviso, gravados
 * direto no banco (pendência 15.A do spec): o canal console marcaria tudo como enviado.
 */
async function criarSuspensao(adminId: string): Promise<string> {
  const { db } = await import("../src/lib/db");
  const { deLocalParaUtc, diaLocal, somarDias, somarMinutos } = await import("../src/lib/datas");
  const { chaveSuspensao } = await import("../src/features/lembretes/fila");

  const dia = somarDias(diaLocal(new Date()), 5);
  const suspensao = await db.serviceSuspension.create({
    data: {
      startsAt: deLocalParaUtc(dia, "08:00"),
      endsAt: deLocalParaUtc(dia, "12:00"),
      createdById: adminId,
      loteId: "lote-do-cenario",
    },
  });
  const avisos: AvisoFixo[] = [
    { nome: "Benedita Souza", phone: "+5562900000011", status: "SEM_DESTINO" },
    {
      nome: "Carlos Mendes",
      phone: "+5562900000012",
      status: "FALHOU",
      responsavel: { name: "Lúcia Mendes", phone: "+5562900000021" },
    },
    { nome: "Dalva Ramos", phone: "+5562900000013", status: "ENVIADO" },
    { nome: "Ester Lima", phone: "+5562900000014", status: "ENVIADO", visto: true },
    { nome: "Fausto Rocha", phone: "+5562900000015", status: "IGNORADO" },
  ];
  const agora = new Date();
  const startsAt = deLocalParaUtc(dia, "09:00");

  for (const aviso of avisos) {
    const paciente = await db.patient.create({
      data: {
        name: aviso.nome,
        phone: aviso.phone,
        guardians: aviso.responsavel ? { create: aviso.responsavel } : undefined,
      },
    });
    await db.appointment.create({
      data: {
        patientId: paciente.id,
        startsAt,
        endsAt: somarMinutos(startsAt, 50),
        status: "CANCELADA",
        suspensionId: suspensao.id,
        createdById: adminId,
      },
    });
    await db.reminder.create({
      data: {
        kind: "ATENDIMENTO_SUSPENSO",
        dedupeKey: chaveSuspensao(suspensao.id, paciente.id),
        patientId: paciente.id,
        suspensionId: suspensao.id,
        scheduledFor: agora,
        status: aviso.status,
        sentAt: aviso.status === "ENVIADO" ? agora : null,
        seenAt: aviso.visto ? agora : null,
        error: aviso.status === "IGNORADO" ? "paciente removido" : null,
      },
    });
  }
  return suspensao.id;
}

main().catch((erro: unknown) => {
  console.error(erro);
  process.exit(1);
});
