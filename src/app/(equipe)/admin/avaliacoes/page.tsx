import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { classesBotaoPequeno } from "@/components/Botao";
import { CLASSES_CAMPO } from "@/components/Campo";
import { FormularioDeAcao } from "@/components/FormularioDeAcao";
import { lerTexto } from "@/features/agenda/periodo";
import { requireStaff } from "@/features/auth/http";
import { jaLigueiAvaliacaoAction } from "@/features/avaliacoes/actions";
import {
  pediramContato,
  respostasDoPeriodo,
  resumoDoPeriodo,
  type PedidoDeContato,
  type RespostaDaRecepcao,
} from "@/features/avaliacoes/recepcao";
import {
  NOME_DA_NOTA,
  ROTULO_DO_TEMA,
  formatarMedia,
  lerPeriodoDasAvaliacoes,
  type ContagemDeTema,
  type Nota,
  type PeriodoDasAvaliacoes,
} from "@/features/avaliacoes/regras";
import type { FeedbackTopic } from "@/generated/prisma/client";
import { formatDataCurta, formatDiaMesNumerico, formatHora } from "@/lib/datas";
import { formatPhoneDisplay } from "@/lib/telefone";

export const metadata: Metadata = { title: "Avaliações" };

const CELULA = "border-b border-borda px-3 py-2 text-left align-top";

const ROTULO_DA_PESSOA = { PACIENTE: "Paciente", RESPONSAVEL: "Responsável" } as const;
const ROTULO_DA_SITUACAO = {
  FALTOU: "Consulta marcada como falta",
  CANCELADA: "Consulta marcada como cancelada",
} as const;

const plural = (n: number, singular: string, pluralDe: string): string => `${n} ${n === 1 ? singular : pluralDe}`;
const textoDaNota = (nota: Nota | null): string => (nota === null ? "Sem nota" : `Nota ${nota}: ${NOME_DA_NOTA[nota]}`);
const textoDosTemas = (temas: readonly FeedbackTopic[]): string | null =>
  temas.length === 0 ? null : `Assuntos: ${temas.map((tema) => ROTULO_DO_TEMA[tema]).join(", ")}`;
const textoDaMedia = (media: number | null): string => (media === null ? "—" : formatarMedia(media));

function Comentario({ texto, apagado }: { texto: string | null; apagado: boolean }) {
  if (texto === null) return <span className="text-texto-suave">{apagado ? "Comentário apagado" : "Sem comentário"}</span>;
  return <span className="whitespace-pre-wrap break-words">{`"${texto}"`}</span>;
}

// Acima disto o comentário alarga a coluna; "Foi uma consulta bacana" continua aparecendo inteiro.
const LETRAS_DO_COMENTARIO_CURTO = 80;

const ehComentarioLongo = (texto: string): boolean => texto.length > LETRAS_DO_COMENTARIO_CURTO || texto.includes("\n");

/** Fechado mostra só o botão; aberto, o conteúdo numa largura fixa para não esticar a coluna. Sem JavaScript. */
function Recolhido({ ver, esconder, children }: { ver: string; esconder: string; children: ReactNode }) {
  return (
    <details className="group max-w-72">
      <summary className={classesBotaoPequeno("secundario", "cursor-pointer list-none")}>
        <span className="group-open:hidden">{ver}</span>
        <span className="hidden group-open:inline">{esconder}</span>
      </summary>
      <div className="mt-2">{children}</div>
    </details>
  );
}

function ComentarioNaTabela({ texto, apagado }: { texto: string | null; apagado: boolean }) {
  if (texto === null || !ehComentarioLongo(texto)) return <Comentario texto={texto} apagado={apagado} />;
  return (
    <Recolhido ver="Ver comentário" esconder="Esconder comentário">
      <Comentario texto={texto} apagado={apagado} />
    </Recolhido>
  );
}

function AssuntosNaTabela({ temas }: { temas: readonly FeedbackTopic[] }) {
  const [primeiro] = temas;
  if (primeiro === undefined) return "—";
  if (temas.length === 1) return ROTULO_DO_TEMA[primeiro];
  return (
    <Recolhido ver={`Ver ${temas.length} assuntos`} esconder="Esconder assuntos">
      <ul className="list-disc pl-5">
        {temas.map((tema) => (
          <li key={tema}>{ROTULO_DO_TEMA[tema]}</li>
        ))}
      </ul>
    </Recolhido>
  );
}

function ListaDeTemas({ titulo, temas }: { titulo: string; temas: readonly ContagemDeTema[] }) {
  return (
    <div>
      <h4 className="font-bold">{titulo}</h4>
      {temas.length === 0 ? (
        <p className="text-texto-suave">Nenhum assunto marcado.</p>
      ) : (
        <ul className="flex flex-col gap-1">
          {temas.map(({ tema, quantidade }) => (
            <li key={tema}>
              {ROTULO_DO_TEMA[tema]}: {quantidade}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function PedidoDeContatoCartao({ pedido }: { pedido: PedidoDeContato }) {
  const temas = textoDosTemas(pedido.temas);
  return (
    <li className="flex flex-col gap-2 rounded-xl border-2 border-borda p-3">
      <p className="font-bold">
        {pedido.quem} · {pedido.telefone ? formatPhoneDisplay(pedido.telefone) : "Sem celular"}
      </p>
      <p>
        Consulta de {formatDataCurta(pedido.startsAt)} às {formatHora(pedido.startsAt)}
      </p>
      <p>{textoDaNota(pedido.nota)}</p>
      {temas ? <p>{temas}</p> : null}
      <p>
        <Comentario texto={pedido.comentario} apagado={pedido.comentarioApagado} />
      </p>
      <FormularioDeAcao
        acao={jaLigueiAvaliacaoAction}
        rotuloDoBotao="Já liguei"
        rotuloEnviando="Registrando…"
        compacto
        className="flex flex-wrap items-center gap-3"
      >
        <input type="hidden" name="feedbackId" value={pedido.id} />
      </FormularioDeAcao>
    </li>
  );
}

function Resumo({ resumo }: { resumo: Awaited<ReturnType<typeof resumoDoPeriodo>> }) {
  const taxaDeResposta = (
    <p>
      {resumo.avaliadas} de {resumo.consultas} consultas tiveram pelo menos uma avaliação.
    </p>
  );
  if (resumo.total === 0) {
    return (
      <div className="flex flex-col gap-3">
        <p>Nenhuma nota neste período.</p>
        {taxaDeResposta}
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-3">
      <p className="text-xl font-bold">
        Média: {textoDaMedia(resumo.media)} de 5 ({plural(resumo.total, "nota", "notas")})
      </p>
      <p>
        Pacientes: {textoDaMedia(resumo.mediaPacientes)} · Responsáveis: {textoDaMedia(resumo.mediaResponsaveis)}
      </p>
      <p className="text-texto-suave">Cada pessoa que respondeu conta uma vez.</p>
      <ul className="flex flex-col gap-1">
        {resumo.distribuicao.map(({ nota, quantidade }) => (
          <li key={nota}>
            {plural(nota, "estrela", "estrelas")}, {NOME_DA_NOTA[nota]}: {quantidade}
          </li>
        ))}
      </ul>
      {taxaDeResposta}
      {resumo.temasEmNotasBoas.length + resumo.temasEmNotasBaixas.length > 0 ? (
        <div className="flex flex-col gap-3">
          <h3 className="font-bold">Assuntos mais marcados</h3>
          <ListaDeTemas titulo="O que foi bom (notas 4 e 5)" temas={resumo.temasEmNotasBoas} />
          <ListaDeTemas titulo="O que pode melhorar (notas 1 a 3)" temas={resumo.temasEmNotasBaixas} />
        </div>
      ) : null}
    </div>
  );
}

function LinhaDaResposta({ resposta }: { resposta: RespostaDaRecepcao }) {
  return (
    <tr>
      <th scope="row" className={`${CELULA} font-bold`}>
        {formatDataCurta(resposta.startsAt)} às {formatHora(resposta.startsAt)}
      </th>
      <td data-rotulo="Quem" className={CELULA}>
        {ROTULO_DA_PESSOA[resposta.respondent]}
      </td>
      <td data-rotulo="Nota" className={CELULA}>
        {textoDaNota(resposta.nota)}
        {resposta.situacao ? <span className="block text-texto-suave">{ROTULO_DA_SITUACAO[resposta.situacao]}</span> : null}
      </td>
      <td data-rotulo="Assuntos" className={CELULA}>
        <AssuntosNaTabela temas={resposta.temas} />
      </td>
      <td data-rotulo="Comentário" className={CELULA}>
        <ComentarioNaTabela texto={resposta.comentario} apagado={resposta.comentarioApagado} />
      </td>
      <td data-rotulo="Ligação" className={CELULA}>
        {resposta.ligouEm
          ? `Ligou em ${formatDiaMesNumerico(resposta.ligouEm)}${resposta.ligouQuem ? ` (${resposta.ligouQuem})` : ""}`
          : "—"}
      </td>
    </tr>
  );
}

const linkDaPagina = (periodo: PeriodoDasAvaliacoes, numero: number): string =>
  `/admin/avaliacoes?${new URLSearchParams({ desde: periodo.desde, ate: periodo.ate, pagina: String(numero) }).toString()}`;

function lerPagina(texto: string | undefined): number {
  const numero = Math.trunc(Number(texto ?? "1"));
  return Number.isSafeInteger(numero) && numero >= 1 ? numero : 1;
}

export default async function PaginaAvaliacoes({ searchParams }: PageProps<"/admin/avaliacoes">) {
  await requireStaff(["ADMIN"]);
  const parametros = await searchParams;
  const agora = new Date();
  const periodo = lerPeriodoDasAvaliacoes(parametros.desde, parametros.ate, agora);
  const pagina = lerPagina(lerTexto(parametros.pagina));
  const [pedidos, resumo, respostas] = await Promise.all([
    pediramContato(),
    resumoDoPeriodo(periodo, agora),
    respostasDoPeriodo(periodo, pagina),
  ]);

  return (
    <>
      <h1 className="text-2xl font-bold">Avaliações das consultas</h1>

      <form method="get" className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1">
          <label htmlFor="desde" className="font-bold">
            De
          </label>
          <input id="desde" name="desde" type="date" defaultValue={periodo.desde} className={`${CLASSES_CAMPO} min-h-11 py-1`} />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="ate" className="font-bold">
            Até
          </label>
          <input id="ate" name="ate" type="date" defaultValue={periodo.ate} className={`${CLASSES_CAMPO} min-h-11 py-1`} />
        </div>
        <button type="submit" className={classesBotaoPequeno("secundario")}>
          Mostrar
        </button>
      </form>

      <div className="flex flex-col gap-2">
        <a
          href={`/admin/avaliacoes/exportar?${new URLSearchParams({ desde: periodo.desde, ate: periodo.ate }).toString()}`}
          download
          className={`${classesBotaoPequeno("secundario")} self-start`}
        >
          Baixar planilha (CSV)
        </a>
        <p className="text-texto-suave">
          A planilha não tem nomes nem telefones. O comentário pode ter algo que identifique a pessoa: compartilhe só com quem precisa.
        </p>
      </div>

      <section aria-labelledby="contato" className="flex flex-col gap-3">
        <h2 id="contato" className="text-lg font-bold">
          Pediram contato ({pedidos.length})
        </h2>
        {pedidos.length === 0 ? (
          <p>Ninguém está esperando ligação.</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {pedidos.map((pedido) => (
              <PedidoDeContatoCartao key={pedido.id} pedido={pedido} />
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="resumo" className="flex flex-col gap-3">
        <h2 id="resumo" className="text-lg font-bold">
          Resumo do período
        </h2>
        <Resumo resumo={resumo} />
      </section>

      <section aria-labelledby="respostas" className="flex flex-col gap-3">
        <h2 id="respostas" className="text-lg font-bold">
          Respostas ({respostas.total})
        </h2>
        {respostas.itens.length === 0 ? (
          <p>Nenhuma resposta neste período.</p>
        ) : (
          <div className="relative overflow-x-auto">
            <table className="tabela-empilhada w-full border-collapse sm:min-w-[46rem]">
              <caption className="sr-only">Respostas do período</caption>
              <thead>
                <tr>
                  {["Consulta", "Quem", "Nota", "Assuntos", "Comentário", "Ligação"].map((titulo) => (
                    <th key={titulo} scope="col" className={`${CELULA} border-b-2 font-bold`}>
                      {titulo}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {respostas.itens.map((resposta) => (
                  <LinhaDaResposta key={resposta.id} resposta={resposta} />
                ))}
              </tbody>
            </table>
          </div>
        )}

        {respostas.paginas > 1 ? (
          <nav aria-label="Páginas" className="flex flex-wrap items-center gap-3">
            {pagina > 1 ? (
              <Link href={linkDaPagina(periodo, pagina - 1)} className={classesBotaoPequeno()}>
                ← Página anterior
              </Link>
            ) : null}
            <span>
              Página {pagina} de {respostas.paginas}
            </span>
            {pagina < respostas.paginas ? (
              <Link href={linkDaPagina(periodo, pagina + 1)} className={classesBotaoPequeno()}>
                Próxima página →
              </Link>
            ) : null}
          </nav>
        ) : null}
      </section>
    </>
  );
}
