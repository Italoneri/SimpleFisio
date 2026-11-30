import type { Metadata } from "next";
import { BotaoLink } from "@/components/Botao";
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
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Novo paciente</h1>
        <div className="ml-auto">
          <BotaoLink href="/admin/pacientes" variante="secundario">
            <span aria-hidden="true" className="mr-2">
              ←
            </span>
            Voltar para pacientes
          </BotaoLink>
        </div>
      </div>
      <div className="flex max-w-xl flex-col gap-5">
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
      </div>
    </div>
  );
}
