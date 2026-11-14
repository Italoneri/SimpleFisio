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
  const equipe = { passwordHash };
  const admin = await db.user.create({
    data: { ...equipe, name: "Recepção", displayName: "a recepção", email: "admin@teste.local", role: "ADMIN" },
  });
  const profissional = await db.user.create({
    data: {
      ...equipe,
      name: "Ana Souza",
      displayName: "a fisioterapeuta Ana",
      email: "ana@teste.local",
      role: "PROFISSIONAL",
    },
  });
  const outroProfissional = await db.user.create({
    data: {
      ...equipe,
      name: "Bruno Lima",
      displayName: "o fisioterapeuta Bruno",
      email: "bruno@teste.local",
      role: "PROFISSIONAL",
    },
  });
  const sala = await db.room.create({ data: { name: "Sala 1" } });
  const [maria, jose, antonia] = await db.patient.createManyAndReturn({
    data: [
      { name: "Maria das Dores Silva", phone: TELEFONE_CASAL },
      { name: "José Silva", phone: TELEFONE_CASAL },
      { name: "Antônia Pereira", phone: TELEFONE_ANTONIA },
    ],
  });

  const proximaDaAntonia = process.argv.includes("--consultas")
    ? await criarConsultas({ adminId: admin.id, profissionalId: profissional.id, antoniaId: antonia.id, mariaId: maria.id })
    : null;

  console.log(
    JSON.stringify({
      proximaDaAntonia,
      adminId: admin.id,
      profissionalId: profissional.id,
      outroProfissionalId: outroProfissional.id,
      salaId: sala.id,
      mariaId: maria.id,
      joseId: jose.id,
      antoniaId: antonia.id,
    }),
  );
  await db.$disconnect();
}

type Ids = { adminId: string; profissionalId: string; antoniaId: string; mariaId: string };

/** Consultas da Antônia (uma futura e três passadas) e uma futura da Maria. Devolve o início da próxima da Antônia. */
async function criarConsultas(ids: Ids): Promise<string> {
  const { db } = await import("../src/lib/db");
  const { deLocalParaUtc, diaLocal, somarDias, somarMinutos } = await import("../src/lib/datas");

  const hoje = diaLocal(new Date());
  const base = { professionalId: ids.profissionalId, createdById: ids.adminId };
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
