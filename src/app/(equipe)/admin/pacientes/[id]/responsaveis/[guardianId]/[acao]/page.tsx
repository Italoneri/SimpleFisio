import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { VarianteBotao } from "@/components/Botao";
import { FormularioDeAcao } from "@/components/FormularioDeAcao";
import { requireStaff } from "@/features/auth/http";
import { encerrarSessoesDoResponsavelAction, removerResponsavelAction } from "@/features/pacientes/actions";
import { buscarPaciente } from "@/features/pacientes/cadastro";
import { listarResponsaveis } from "@/features/pacientes/responsaveis";
import type { AcaoDeFormulario } from "@/lib/formulario";

export const metadata: Metadata = { title: "Confirmar" };

type Confirmacao = {
  titulo: (responsavel: string, paciente: string) => string;
  explicacao: string[];
  botao: string;
  enviando: string;
  variante: VarianteBotao;
  acao: AcaoDeFormulario;
};

const CONFIRMACOES: Record<string, Confirmacao> = {
  encerrar: {
    titulo: (responsavel) => `Encerrar as sessões de ${responsavel}?`,
    explicacao: [
      "Use quando o responsável perdeu o celular ou entrou no aplicativo em um aparelho que não é dele.",
      "O aplicativo sai da conta nos aparelhos desse celular, em todos os pacientes que ele acompanha, e esses aparelhos param de receber os avisos.",
      "Ele continua como responsável. Para voltar a usar, gere um novo código para o celular dele.",
    ],
    botao: "Encerrar sessões deste responsável",
    enviando: "Encerrando…",
    variante: "primario",
    acao: encerrarSessoesDoResponsavelAction,
  },
  remover: {
    titulo: (responsavel, paciente) => `Remover ${responsavel} como responsável de ${paciente}?`,
    explicacao: [
      "O responsável deixa de ver as consultas deste paciente e de receber os avisos dele, na hora.",
      "Se ele acompanha outros pacientes, continua com eles.",
    ],
    botao: "Remover responsável",
    enviando: "Removendo…",
    variante: "perigo",
    acao: removerResponsavelAction,
  },
};

/** Confirmação em página própria, sem pop-up. */
export default async function PaginaConfirmarResponsavel({
  params,
}: PageProps<"/admin/pacientes/[id]/responsaveis/[guardianId]/[acao]">) {
  await requireStaff(["ADMIN"]);
  const { id, guardianId, acao } = await params;
  const confirmacao = Object.hasOwn(CONFIRMACOES, acao) ? CONFIRMACOES[acao] : undefined;
  const paciente = await buscarPaciente(id);
  if (!confirmacao || !paciente || paciente.anonymizedAt) notFound();
  const responsavel = (await listarResponsaveis(id)).find((r) => r.id === guardianId);
  if (!responsavel) notFound();

  return (
    <div className="flex max-w-2xl flex-col gap-5">
      <h1 className="text-2xl font-bold">{confirmacao.titulo(responsavel.name, paciente.name ?? "o paciente")}</h1>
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
        <input type="hidden" name="responsavel" value={responsavel.id} />
      </FormularioDeAcao>

      <Link href={`/admin/pacientes/${paciente.id}`} className="font-bold text-primaria-forte underline inline-flex min-h-11 items-center">
        Não fazer isso e voltar
      </Link>
    </div>
  );
}
