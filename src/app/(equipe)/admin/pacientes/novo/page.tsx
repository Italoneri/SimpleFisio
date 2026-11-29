import type { Metadata } from "next";
import Link from "next/link";
import { Campo } from "@/components/Campo";
import { CampoTelefone } from "@/components/CampoTelefone";
import { FormularioDeAcao } from "@/components/FormularioDeAcao";
import { requireStaff } from "@/features/auth/http";
import { criarPacienteAction } from "@/features/pacientes/actions";
import { ResponsaveisDoCadastro } from "./ResponsaveisDoCadastro";

export const metadata: Metadata = { title: "Novo paciente" };

export default async function PaginaNovoPaciente() {
  await requireStaff(["ADMIN"]);

  return (
    <div className="flex max-w-xl flex-col gap-5">
      <h1 className="text-2xl font-bold">Novo paciente</h1>
      <p>
        Guardamos apenas o nome e o celular. O paciente entra no aplicativo com este número. Ao cadastrar, aparecem
        os códigos de entrada: um do paciente e um dos responsáveis, o mesmo para todos eles. Quem tem outro cadastro
        na clínica recebe um código só dele(a).
      </p>
      <FormularioDeAcao acao={criarPacienteAction} rotuloDoBotao="Cadastrar" rotuloEnviando="Cadastrando…" limparAoConcluir>
        <Campo name="nome" rotulo="Nome completo" autoComplete="off" required />
        <CampoTelefone rotulo="Celular com DDD (pode ficar vazio se houver responsável)" obrigatorio={false} />
        <ResponsaveisDoCadastro />
      </FormularioDeAcao>
      <Link href="/admin/pacientes" className="font-bold text-primaria-forte underline inline-flex min-h-11 items-center">
        Voltar para pacientes
      </Link>
    </div>
  );
}
