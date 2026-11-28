import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { VarianteBotao } from "@/components/Botao";
import { FormularioDeAcao } from "@/components/FormularioDeAcao";
import { requireStaff } from "@/features/auth/http";
import {
  anonimizarPacienteAction,
  encerrarSessoesAction,
  excluirPacienteAction,
} from "@/features/pacientes/actions";
import { buscarPaciente } from "@/features/pacientes/cadastro";
import type { AcaoDeFormulario } from "@/lib/formulario";

export const metadata: Metadata = { title: "Confirmar" };

type Confirmacao = {
  titulo: (nome: string) => string;
  explicacao: string[];
  botao: string;
  enviando: string;
  variante: VarianteBotao;
  acao: AcaoDeFormulario;
  valeParaAnonimizado: boolean;
};

const CONFIRMACOES: Record<string, Confirmacao> = {
  "encerrar-sessoes": {
    titulo: (nome) => `Encerrar as sessões de ${nome}?`,
    explicacao: [
      "Use quando o paciente perdeu o celular ou entrou no aplicativo em um aparelho que não é dele.",
      "O aplicativo sai da conta nos aparelhos do celular próprio do paciente, e esses aparelhos param de receber os lembretes dele. O cadastro e as consultas continuam iguais.",
      "Quem divide o mesmo celular com o paciente também sai da conta. Os responsáveis continuam: para eles, use “Encerrar sessões deste responsável”.",
      "Para voltar a usar, cada um entra de novo com o código; o paciente ativa os lembretes outra vez.",
    ],
    botao: "Encerrar sessões",
    enviando: "Encerrando…",
    variante: "primario",
    acao: encerrarSessoesAction,
    valeParaAnonimizado: false,
  },
  anonimizar: {
    titulo: (nome) => `Anonimizar ${nome}?`,
    explicacao: [
      "O nome, o celular e os responsáveis são apagados. Ninguém consegue mais ver as consultas dele no aplicativo nem recebe lembretes dele. Responsáveis que acompanham outros pacientes continuam com eles.",
      "As consultas passadas ficam, sem identificação, para a estatística de faltas. As consultas futuras são canceladas, sem aviso ao paciente.",
      "Esta ação não pode ser desfeita.",
    ],
    botao: "Anonimizar paciente",
    enviando: "Anonimizando…",
    variante: "perigo",
    acao: anonimizarPacienteAction,
    valeParaAnonimizado: false,
  },
  excluir: {
    titulo: (nome) => `Excluir ${nome} de vez?`,
    explicacao: [
      "O paciente e tudo ligado a ele são apagados: responsáveis, consultas, lembretes, sessões e aparelhos. Responsáveis que acompanham outros pacientes continuam com eles.",
      "Na auditoria fica só o registro de que um paciente foi excluído, sem nome e sem celular.",
      "Esta ação não pode ser desfeita. Se o paciente pediu uma cópia dos dados, exporte antes.",
    ],
    botao: "Excluir paciente de vez",
    enviando: "Excluindo…",
    variante: "perigo",
    acao: excluirPacienteAction,
    valeParaAnonimizado: true,
  },
};

/** Confirmação em página própria, sem pop-up, para as ações de LGPD que não têm volta. */
export default async function PaginaConfirmarPrivacidade({
  params,
}: PageProps<"/admin/pacientes/[id]/privacidade/[acao]">) {
  await requireStaff(["ADMIN"]);
  const { id, acao } = await params;
  const confirmacao = Object.hasOwn(CONFIRMACOES, acao) ? CONFIRMACOES[acao] : undefined;
  const paciente = await buscarPaciente(id);
  if (!confirmacao || !paciente) notFound();
  if (paciente.anonymizedAt && !confirmacao.valeParaAnonimizado) notFound();
  // Sem celular próprio não há sessão do paciente a encerrar: só as dos responsáveis.
  if (acao === "encerrar-sessoes" && !paciente.phone) notFound();

  return (
    <div className="flex max-w-2xl flex-col gap-5">
      <h1 className="text-2xl font-bold">{confirmacao.titulo(paciente.name ?? "o paciente anonimizado")}</h1>
      {confirmacao.explicacao.map((paragrafo) => (
        <p key={paragrafo}>{paragrafo}</p>
      ))}

      <FormularioDeAcao
        acao={confirmacao.acao}
        rotuloDoBotao={confirmacao.botao}
        rotuloEnviando={confirmacao.enviando}
        variante={confirmacao.variante}
      >
        <input type="hidden" name="id" value={paciente.id} />
      </FormularioDeAcao>

      <Link href={`/admin/pacientes/${paciente.id}`} className="font-bold text-primaria-forte underline inline-flex min-h-11 items-center">
        Não fazer isso e voltar
      </Link>
    </div>
  );
}
