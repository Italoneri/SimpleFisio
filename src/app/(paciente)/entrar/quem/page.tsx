import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Botao } from "@/components/Botao";
import { CascaPublica } from "@/components/CascaPublica";
import { escolherPaciente } from "@/features/auth/actions";
import { getPendingPhone, getSession, ROTA_ENTRAR_PACIENTE } from "@/features/auth/http";
import { pacientesDoTelefone } from "@/features/auth/otp";

export const metadata: Metadata = { title: "Quem é você?" };

/** Telefone confirmado: o da sessão (trocar de pessoa) ou o que acabou de passar pelo código. */
async function telefoneConfirmado(): Promise<string | null> {
  const session = await getSession();
  if (session?.kind === "PATIENT") return session.verifiedPhone;
  return getPendingPhone();
}

export default async function PaginaQuem() {
  const telefone = await telefoneConfirmado();
  if (!telefone) redirect(ROTA_ENTRAR_PACIENTE);

  const pacientes = await pacientesDoTelefone(telefone);
  if (pacientes.length === 0) redirect(ROTA_ENTRAR_PACIENTE);

  return (
    <CascaPublica>
      <div className="flex flex-col gap-3">
        <h1 className="text-3xl font-bold">Quem é você?</h1>
        <p className="text-lg">Mais de uma pessoa usa este celular. Toque no seu nome.</p>
      </div>

      <ul className="flex flex-col gap-4">
        {pacientes.map((paciente) => (
          <li key={paciente.id}>
            <form action={escolherPaciente}>
              <input type="hidden" name="patientId" value={paciente.id} />
              <Botao className="text-2xl">{paciente.firstName}</Botao>
            </form>
          </li>
        ))}
      </ul>
    </CascaPublica>
  );
}
