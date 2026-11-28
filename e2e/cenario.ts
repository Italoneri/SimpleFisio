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

  console.log(
    JSON.stringify({
      proximaDaAntonia,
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
      { ...base, patientId: ids.antoniaId, ...em(-7, "14:00"), status: "REALIZADA" },
      { ...base, patientId: ids.antoniaId, ...em(-14, "14:00"), status: "FALTOU" },
      { ...base, patientId: ids.antoniaId, ...em(-21, "14:00"), status: "CANCELADA" },
      { ...base, patientId: ids.mariaId, ...em(3, "09:30") },
      { ...base, patientId: ids.mariaId, ...em(-7, "09:30"), status: "REALIZADA" },
    ],
  });
  return proxima.startsAt.toISOString();
}

main().catch((erro: unknown) => {
  console.error(erro);
  process.exit(1);
});
