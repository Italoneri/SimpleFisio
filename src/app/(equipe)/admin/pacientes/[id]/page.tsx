import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Campo } from "@/components/Campo";
import { CampoTelefone } from "@/components/CampoTelefone";
import { FormularioDeAcao } from "@/components/FormularioDeAcao";
import { requireStaff } from "@/features/auth/http";
import { atualizarPacienteAction } from "@/features/pacientes/actions";
import { buscarPaciente } from "@/features/pacientes/cadastro";

export const metadata: Metadata = { title: "Paciente" };

export default async function PaginaPaciente({ params }: PageProps<"/admin/pacientes/[id]">) {
  await requireStaff(["ADMIN"]);
  const { id } = await params;
  const paciente = await buscarPaciente(id);
  if (!paciente) notFound();

  if (paciente.anonymizedAt) {
    return (
      <div className="flex max-w-2xl flex-col gap-4">
        <h1 className="text-2xl font-bold">Paciente anonimizado</h1>
        <p>O nome e o celular deste paciente foram apagados. As consultas ficaram, sem identificação.</p>
        <Link href="/admin/pacientes" className="font-bold text-primaria-forte underline">
          Voltar para pacientes
        </Link>
      </div>
    );
  }

  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <h1 className="text-2xl font-bold">{paciente.name}</h1>

      <section aria-labelledby="dados" className="flex flex-col gap-3 rounded-xl border-2 border-borda p-4">
        <h2 id="dados" className="text-lg font-bold">
          Dados do paciente
        </h2>
        <p>Se o celular mudar, o paciente precisa entrar de novo no aplicativo com o número novo.</p>
        <FormularioDeAcao acao={atualizarPacienteAction} rotuloDoBotao="Salvar" rotuloEnviando="Salvando…">
          <input type="hidden" name="id" value={paciente.id} />
          <Campo name="nome" rotulo="Nome completo" defaultValue={paciente.name ?? ""} autoComplete="off" required />
          <CampoTelefone rotulo="Celular com DDD" valorInicial={(paciente.phone ?? "").replace("+55", "")} />
        </FormularioDeAcao>
      </section>

      <Link href="/admin/pacientes" className="font-bold text-primaria-forte underline">
        Voltar para pacientes
      </Link>
    </div>
  );
}
