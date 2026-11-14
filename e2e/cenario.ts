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

  console.log(
    JSON.stringify({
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

main().catch((erro: unknown) => {
  console.error(erro);
  process.exit(1);
});
