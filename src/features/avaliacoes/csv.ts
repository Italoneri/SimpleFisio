import { ROTULO_DO_STATUS } from "@/features/agenda/rotulos";
import type { AppointmentStatus, FeedbackRespondent, FeedbackTopic } from "@/generated/prisma/client";
import { diaLocal, horaLocal } from "@/lib/datas";
import { ROTULO_DO_TEMA, type Nota } from "./regras";

export const CABECALHO_DO_CSV = [
  "data_da_consulta",
  "hora",
  "quem_respondeu",
  "nota",
  "temas",
  "comentario",
  "pediu_contato",
  "situacao_da_consulta",
] as const;

export type LinhaDoCsv = {
  startsAt: Date;
  respondent: FeedbackRespondent;
  nota: Nota;
  temas: FeedbackTopic[];
  comentario: string | null;
  pediuContato: boolean;
  status: AppointmentStatus;
};

const BOM = "\uFEFF";
const SEPARADOR = ";";
const FIM_DE_LINHA = "\r\n";
const COMECA_COMO_FORMULA = /^[=+\-@\t\r]/;
const ROTULO_DA_PESSOA = { PACIENTE: "Paciente", RESPONSAVEL: "Responsável" } satisfies Record<FeedbackRespondent, string>;

/** Planilhas executam texto que começa como fórmula: o `'` na frente a transforma em texto. */
export function celulaDoCsv(valor: string): string {
  const seguro = COMECA_COMO_FORMULA.test(valor) ? `'${valor}` : valor;
  return `"${seguro.replaceAll('"', '""')}"`;
}

/** "20/11/2026", no dia local de São Paulo. */
function dataLocal(data: Date): string {
  const [ano, mes, dia] = diaLocal(data).split("-");
  return `${dia}/${mes}/${ano}`;
}

const linhaDoCsv = (linha: readonly string[]): string => linha.map(celulaDoCsv).join(SEPARADOR);

export function montarCsv(linhas: readonly LinhaDoCsv[]): string {
  const corpo = linhas.map((l) =>
    linhaDoCsv([
      dataLocal(l.startsAt),
      horaLocal(l.startsAt),
      ROTULO_DA_PESSOA[l.respondent],
      String(l.nota),
      l.temas.map((tema) => ROTULO_DO_TEMA[tema]).join(" | "),
      l.comentario ?? "",
      l.pediuContato ? "Sim" : "Não",
      ROTULO_DO_STATUS[l.status],
    ]),
  );
  return BOM + [linhaDoCsv(CABECALHO_DO_CSV), ...corpo].join(FIM_DE_LINHA);
}
