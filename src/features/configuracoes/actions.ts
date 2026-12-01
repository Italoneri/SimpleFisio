"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireStaff } from "@/features/auth/http";
import { primeiroErro, texto, type EstadoFormulario } from "@/lib/formulario";
import { parseClinicPhoneBR, parsePhoneBR } from "@/lib/telefone";
import { atualizarClinica } from "./atualizar";
import { lerLinkDoMapa } from "./mapa";

const MINUTOS_POR_HORA = 60;
const MAX_HORAS_DE_ANTECEDENCIA = 168;

/** "24, 2" → [1440, 120]. Devolve nulo se algum item não for um número de horas válido. */
function lerAntecedencias(valor: string): number[] | null {
  const horas = valor
    .split(",")
    .map((parte) => parte.trim())
    .filter((parte) => parte !== "")
    .map(Number);
  const validas = horas.every((h) => Number.isInteger(h) && h >= 1 && h <= MAX_HORAS_DE_ANTECEDENCIA);
  if (horas.length === 0 || horas.length > 4 || !validas) return null;
  return [...new Set(horas)].sort((a, b) => b - a).map((h) => h * MINUTOS_POR_HORA);
}

const vazioComoNulo = (valor: string): string | null => (valor === "" ? null : valor);

/** O WhatsApp da clínica é opcional: os dois campos vazios tiram o WhatsApp de todas as telas. */
function lerWhatsapp(formData: FormData): { ok: true; numero: string | null } | { ok: false } {
  const digitado = texto(formData, "whatsapp");
  if (digitado === "") return { ok: true, numero: null };
  const whatsapp = parsePhoneBR(digitado);
  return whatsapp.ok ? { ok: true, numero: whatsapp.value } : { ok: false };
}

const esquema = z.object({
  clinicName: z.string().min(2, "Digite o nome da clínica.").max(80),
  whatsappGreeting: z
    .string()
    .max(200, "A mensagem inicial do WhatsApp tem no máximo 200 letras.")
    .transform(vazioComoNulo)
    .refine((valor) => valor === null || valor.length >= 2, "A mensagem inicial do WhatsApp está muito curta."),
  patientSessionDays: z.coerce.number().int().min(1, "A sessão do paciente dura pelo menos 1 dia.").max(365),
  defaultDurationMinutes: z.coerce.number().int().min(10, "A consulta dura pelo menos 10 minutos.").max(240),
  receptionDirections: z
    .string()
    .max(200, "“Como chegar à recepção” tem no máximo 200 letras.")
    .transform(vazioComoNulo),
});

export async function atualizarClinicaAction(
  _anterior: EstadoFormulario,
  formData: FormData,
): Promise<EstadoFormulario> {
  const session = await requireStaff(["ADMIN"]);
  const dados = esquema.safeParse({
    clinicName: texto(formData, "nome"),
    whatsappGreeting: texto(formData, "mensagemWhatsapp"),
    patientSessionDays: texto(formData, "diasDeSessao"),
    defaultDurationMinutes: texto(formData, "duracao"),
    receptionDirections: texto(formData, "comoChegar"),
  });
  if (!dados.success) return { erro: primeiroErro(dados.error) };

  const telefone = parseClinicPhoneBR(texto(formData, "telefone"));
  const whatsapp = lerWhatsapp(formData);
  if (!telefone.ok || !whatsapp.ok) {
    return {
      erro: "Confira os números oficiais, com DDD. O telefone pode ser fixo ou celular; o WhatsApp, se tiver, precisa ser celular.",
    };
  }
  const antecedencias = lerAntecedencias(texto(formData, "antecedencias"));
  if (!antecedencias) {
    return { erro: "Antecedência dos lembretes: digite horas inteiras separadas por vírgula, por exemplo 24, 2." };
  }
  const linkDoMapa = lerLinkDoMapa(texto(formData, "linkDoMapa"));
  if (!linkDoMapa.ok) {
    return { erro: "Link do Google Maps: abra a clínica no Maps, toque em Compartilhar e cole o link que começa com https://." };
  }

  const resultado = await atualizarClinica(session, {
    ...dados.data,
    officialPhone: telefone.value,
    officialWhatsapp: whatsapp.numero,
    reminderOffsetsMinutes: antecedencias,
    mapsUrl: linkDoMapa.value,
  });
  if (!resultado.ok) return { erro: "Você não tem permissão para fazer isso." };

  revalidatePath("/", "layout");
  return { aviso: "Configurações salvas." };
}
