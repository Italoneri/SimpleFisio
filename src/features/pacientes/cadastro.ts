import type { Ator } from "@/features/agenda/consultas";
import { registrarAuditoria } from "@/features/auditoria/registrar";
import { issueClinicCode, type CodigoEmitido } from "@/features/auth/otp";
import { db, type Tx } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import { escaparParaLike } from "@/lib/busca";
import { err, ok, type Result } from "@/lib/result";
import { maskPhoneForLog } from "@/lib/telefone";
import { retirarAcessoDoNumero, validarContatos, type DadosDoResponsavel, type ErroDeContato } from "./responsaveis";

/**
 * Tudo o que guardamos de um paciente (RNF01). Não acrescente campos sem perguntar ao grupo.
 * O celular pode faltar quando há responsável: o paciente muito idoso que não usa mais celular.
 */
export type DadosDoPaciente = { name: string; phone: string | null };

export type NovoPaciente = DadosDoPaciente & { responsaveis: DadosDoResponsavel[] };

export type ErroDeCadastro = "proibido" | "nao_encontrado";

export type ErroDePaciente = ErroDeCadastro | ErroDeContato;

export type ErroDeCodigo = ErroDeCadastro | "inativo";

/** Código de um número, com o nome de quem vai recebê-lo. Aparece para a recepção uma vez só. */
export type CodigoDoNumero = { para: string; codigo: CodigoEmitido };

/** Para quem gerar um código: o celular do próprio paciente ou o de um responsável. */
export type ParaQuem = "paciente" | { guardianId: string };

export const PACIENTES_POR_PAGINA = 20;

const telefoneNaAuditoria = (phone: string | null): string | null => (phone ? maskPhoneForLog(phone) : null);

export async function criarPaciente(
  actor: Ator,
  dados: NovoPaciente,
  agora: Date = new Date(),
): Promise<Result<{ id: string; codigos: CodigoDoNumero[] }, ErroDePaciente>> {
  if (actor.role !== "ADMIN") return err("proibido");
  const erro = validarContatos(dados.phone, dados.responsaveis);
  if (erro) return err(erro);

  const numeros = [
    ...(dados.phone ? [{ para: dados.name, phone: dados.phone }] : []),
    ...dados.responsaveis.map((r) => ({ para: r.name, phone: r.phone })),
  ];
  const criado = await db.$transaction(async (tx) => {
    const paciente = await tx.patient.create({
      data: { name: dados.name, phone: dados.phone, guardians: { create: dados.responsaveis } },
      select: { id: true },
    });
    const codigos: CodigoDoNumero[] = [];
    for (const numero of numeros) {
      codigos.push({ para: numero.para, codigo: await issueClinicCode(tx, { phone: numero.phone, agora }) });
    }
    await registrarAuditoria(tx, {
      actorUserId: actor.userId,
      action: "paciente.criar",
      entityType: "Patient",
      entityId: paciente.id,
      details: {
        telefone: telefoneNaAuditoria(dados.phone),
        responsaveis: dados.responsaveis.length,
        codigoValidoAte: codigos[0]?.codigo.expiresAt.toISOString() ?? null,
      },
    });
    return { id: paciente.id, codigos };
  });
  return ok(criado);
}

async function telefoneDoCodigo(tx: Tx, patientId: string, para: ParaQuem): Promise<string | null> {
  if (para === "paciente") {
    const paciente = await tx.patient.findUnique({ where: { id: patientId }, select: { phone: true } });
    return paciente?.phone ?? null;
  }
  const responsavel = await tx.patientGuardian.findFirst({
    where: { id: para.guardianId, patientId },
    select: { phone: true },
  });
  return responsavel?.phone ?? null;
}

/** Gera um novo código de entrada para um dos números do paciente. O anterior deixa de valer. */
export async function gerarCodigoDeAcesso(
  actor: Ator,
  patientId: string,
  para: ParaQuem = "paciente",
  deps: { agora?: Date } = {},
): Promise<Result<CodigoEmitido, ErroDeCodigo>> {
  if (actor.role !== "ADMIN") return err("proibido");

  const paciente = await db.patient.findFirst({
    where: { id: patientId, anonymizedAt: null },
    select: { id: true, active: true },
  });
  if (!paciente) return err("nao_encontrado");
  if (!paciente.active) return err("inativo");

  return db.$transaction(async (tx) => {
    const phone = await telefoneDoCodigo(tx, patientId, para);
    if (!phone) return err("nao_encontrado");

    const emitido = await issueClinicCode(tx, { phone, agora: deps.agora });
    await registrarAuditoria(tx, {
      actorUserId: actor.userId,
      action: "paciente.gerar_codigo",
      entityType: "Patient",
      entityId: paciente.id,
      details: { validoAte: emitido.expiresAt.toISOString(), para: para === "paciente" ? "paciente" : "responsavel" },
    });
    return ok(emitido);
  });
}

export async function atualizarPaciente(
  actor: Ator,
  id: string,
  dados: DadosDoPaciente,
  agora: Date = new Date(),
): Promise<Result<void, ErroDePaciente>> {
  if (actor.role !== "ADMIN") return err("proibido");

  const atual = await db.patient.findFirst({
    where: { id, anonymizedAt: null },
    select: { phone: true, guardians: { select: { phone: true } } },
  });
  if (!atual) return err("nao_encontrado");
  const erro = validarContatos(dados.phone, atual.guardians);
  if (erro) return err(erro);

  const telefoneMudou = atual.phone !== dados.phone;
  const antigo = atual.phone;
  await db.$transaction(async (tx) => {
    await tx.patient.update({ where: { id }, data: { name: dados.name, phone: dados.phone } });
    // O número antigo perde o acesso a este paciente; quem divide esse número continua com o dele.
    if (telefoneMudou && antigo) await retirarAcessoDoNumero(tx, id, antigo, agora);
    await registrarAuditoria(tx, {
      actorUserId: actor.userId,
      action: "paciente.atualizar",
      entityType: "Patient",
      entityId: id,
      details: { telefoneMudou, telefone: telefoneNaAuditoria(dados.phone) },
    });
  });
  return ok(undefined);
}

export type FiltroDePacientes = { pagina: number; busca?: string; soSemLembretes?: boolean };

/** A inscrição mais recente decide a data de "Ativado em". */
const INSCRICAO_MAIS_RECENTE = {
  orderBy: { createdAt: "desc" },
  take: 1,
  select: { createdAt: true },
} as const satisfies Prisma.Patient$pushSubscriptionsArgs;

/** Teto de nomes que uma busca devolve; uma clínica não chega perto disso. */
export const LIMITE_DA_BUSCA = 1000;

/** O unaccent roda no banco para não guardarmos uma cópia do nome sem acento (LGPD). */
async function idsComNome(busca: string): Promise<string[]> {
  const padrao = `%${escaparParaLike(busca.trim())}%`;
  const linhas = await db.$queryRaw<{ id: string }[]>`
    SELECT id FROM "Patient"
    WHERE "anonymizedAt" IS NULL AND unaccent(name) ILIKE unaccent(${padrao}::text) ESCAPE '\\'
    LIMIT ${LIMITE_DA_BUSCA}`;
  return linhas.map((l) => l.id);
}

/**
 * "Ativado" é o paciente ter alguma inscrição de push, inclusive as que chegaram pelo celular de
 * um responsável. A inscrição só some quando um envio falha (aplicativo desinstalado, permissão
 * retirada), então "ativado" pode durar um pouco mais do que a realidade.
 */
export async function listarPacientes(filtro: FiltroDePacientes) {
  const where = {
    anonymizedAt: null,
    id: filtro.busca ? { in: await idsComNome(filtro.busca) } : undefined,
    pushSubscriptions: filtro.soSemLembretes ? { none: {} } : undefined,
  } satisfies Prisma.PatientWhereInput;
  const [linhas, total] = await Promise.all([
    db.patient.findMany({
      where,
      orderBy: { name: "asc" },
      skip: (Math.max(filtro.pagina, 1) - 1) * PACIENTES_POR_PAGINA,
      take: PACIENTES_POR_PAGINA,
      select: {
        id: true,
        name: true,
        phone: true,
        active: true,
        _count: { select: { guardians: true } },
        pushSubscriptions: INSCRICAO_MAIS_RECENTE,
      },
    }),
    db.patient.count({ where }),
  ]);
  const itens = linhas.map(({ pushSubscriptions, ...paciente }) => ({
    ...paciente,
    lembretesAtivadosEm: pushSubscriptions[0]?.createdAt ?? null,
  }));
  return { itens, total, paginas: Math.max(Math.ceil(total / PACIENTES_POR_PAGINA), 1) };
}

/** Data da inscrição de push mais recente do paciente, ou nulo se ninguém ativou os lembretes. */
export async function lembretesAtivadosEm(patientId: string): Promise<Date | null> {
  const recente = await db.pushSubscription.findFirst({
    where: { patientId },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true },
  });
  return recente?.createdAt ?? null;
}

/** Pacientes que podem receber consulta, para os campos de seleção da agenda. */
export function pacientesParaAgendar() {
  return db.patient.findMany({
    where: { active: true, anonymizedAt: null },
    orderBy: { name: "asc" },
    select: { id: true, name: true },
    take: 1000,
  });
}

export function buscarPaciente(id: string) {
  return db.patient.findUnique({ where: { id } });
}
