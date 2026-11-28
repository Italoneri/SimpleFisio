// Gera o código de entrada da clínica para um celular, pelo mesmo caminho do admin (issueClinicCode).
// Roda em processo separado (tsx) e escreve só o código na última linha da saída padrão.
// Uso: pnpm exec tsx e2e/codigo.ts +5562900000002
import { config } from "dotenv";

config({ path: ".env.test", quiet: true });

async function main(): Promise<void> {
  const telefone = process.argv[2];
  if (!telefone?.startsWith("+55")) throw new Error("Informe o celular em E.164, por exemplo +5562900000002");

  // Importação tardia: o cliente do banco só pode ser carregado depois do .env.test.
  const { db } = await import("../src/lib/db");
  const { issueClinicCode } = await import("../src/features/auth/otp");

  const { code } = await db.$transaction((tx) => issueClinicCode(tx, { phone: telefone }));
  console.log(code);
  await db.$disconnect();
}

main().catch((erro: unknown) => {
  console.error(erro);
  process.exit(1);
});
