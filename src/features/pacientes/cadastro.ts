import type { Ator } from "@/features/agenda/consultas";
import { registrarAuditoria } from "@/features/auditoria/registrar";
import { invalidateClinicCodes, issueClinicCode, type CodigoEmitido } from "@/features/auth/otp";
import { db, type Tx } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import { escaparParaLike } from "@/lib/busca";
import { err, ok, type Result } from "@/lib/result";
import { maskPhoneForLog } from "@/lib/telefone";
import { MAX_RESPONSAVEIS } from "./limiteDeResponsaveis";
import {
  emitirCodigosDosResponsaveis,
  encerrarSessoesDeQuemAlcancaOutros,
  marcarSessoesEncerradas,
  retirarAcessoDoNumero,
  travarVinculos,
  validadeDosCodigos,
  validarContatos,
  type CodigosDosResponsaveis,
  type DadosDoResponsavel,
  type ErroDeContato,
} from "./responsaveis";

/**
 * Tudo o que guardamos de um paciente (RNF01). Não acrescente campos sem perguntar ao grupo.
 * O celular pode faltar quando há responsável: o paciente muito idoso que não usa mais celular.
 */
export type DadosDoPaciente = { name: string; phone: string | null };

export type NovoPaciente = DadosDoPaciente & { responsaveis: DadosDoResponsavel[] };

export type ErroDeCadastro = "proibido" | "nao_encontrado";

export type ErroDePaciente = ErroDeCadastro | ErroDeContato;

export type ErroDeCodigo = ErroDeCadastro | "inativo";

/** Os dois códigos de entrada: o do celular do paciente e um só para todos os responsáveis. */
export type CodigosDoCadastro = { paciente: CodigoEmitido | null; responsaveis: CodigosDosResponsaveis | null };

/** Para quem gerar um código: o celular do próprio paciente ou todos os responsáveis. */
export type ParaQuem = "paciente" | "responsaveis";

export type CodigoGerado =
  | { para: "paciente"; codigo: CodigoEmitido }
  | { para: "responsaveis"; codigos: CodigosDosResponsaveis };

export const PACIENTES_POR_PAGINA = 20;

const telefoneNaAuditoria = (phone: string | null): string | null => (phone ? maskPhoneForLog(phone) : null);

export async function criarPaciente(
  actor: Ator,
  dados: NovoPaciente,
  agora: Date = new Date(),
): Promise<Result<{ id: string; codigos: CodigosDoCadastro }, ErroDePaciente>> {
  if (actor.role !== "ADMIN") return err("proibido");
  const erro = validarContatos(dados.phone, dados.responsaveis);
  if (erro) return err(erro);

  const criado = await db.$transaction(async (tx) => {
    await travarVinculos(tx);
    const criadoNoBanco = await tx.patient.create({
      data: { name: dados.name, phone: dados.phone, guardians: { create: dados.responsaveis } },
      select: { id: true },
    });
    const numeros = [...(dados.phone ? [dados.phone] : []), ...dados.responsaveis.map((r) => r.phone)];
    const encerrados = await encerrarSessoesDeQuemAlcancaOutros(tx, criadoNoBanco.id, numeros);
    const paciente = dados.phone ? await issueClinicCode(tx, { phone: dados.phone, agora }) : null;
    const responsaveis =
      dados.responsaveis.length > 0
        ? marcarSessoesEncerradas(await emitirCodigosDosResponsaveis(tx, criadoNoBanco.id, dados.responsaveis, agora), encerrados)
        : null;
    const validade = paciente?.expiresAt ?? (responsaveis ? validadeDosCodigos(responsaveis) : null);
    await registrarAuditoria(tx, {
      actorUserId: actor.userId,
      action: "paciente.criar",
      entityType: "Patient",
      entityId: criadoNoBanco.id,
      details: {
        telefone: telefoneNaAuditoria(dados.phone),
        responsaveis: dados.responsaveis.length,
        codigoValidoAte: validade?.toISOString() ?? null,
      },
    });
    return { id: criadoNoBanco.id, codigos: { paciente, responsaveis } };
  });
  return ok(criado);
}

type Emissao = { gerado: CodigoGerado; details: Record<string, string | number | null> };

async function emitirCodigoDoPaciente(tx: Tx, patientId: string, agora: Date): Promise<Emissao | null> {
  const paciente = await tx.patient.findUnique({ where: { id: patientId }, select: { phone: true } });
  if (!paciente?.phone) return null;
  const codigo = await issueClinicCode(tx, { phone: paciente.phone, agora });
  return { gerado: { para: "paciente", codigo }, details: { para: "paciente", validoAte: codigo.expiresAt.toISOString() } };
}

/** Quem já entrou continua: o código novo não mexe em nenhuma sessão. */
async function emitirNovoCodigoDosResponsaveis(tx: Tx, patientId: string, agora: Date): Promise<Emissao | null> {
  const responsaveis = await tx.patientGuardian.findMany({
    where: { patientId },
    select: { name: true, phone: true },
    take: MAX_RESPONSAVEIS,
  });
  if (responsaveis.length === 0) return null;
  const codigos = await emitirCodigosDosResponsaveis(tx, patientId, responsaveis, agora);
  return {
    gerado: { para: "responsaveis", codigos },
    details: {
      para: "responsaveis",
      validoAte: validadeDosCodigos(codigos)?.toISOString() ?? null,
      responsaveis: responsaveis.length,
    },
  };
}

const EMISSAO_PARA: Record<ParaQuem, (tx: Tx, patientId: string, agora: Date) => Promise<Emissao | null>> = {
  paciente: emitirCodigoDoPaciente,
  responsaveis: emitirNovoCodigoDosResponsaveis,
};

/** Gera um novo código do paciente ou dos responsáveis. O anterior deixa de valer. */
export async function gerarCodigoDeAcesso(
  actor: Ator,
  patientId: string,
  para: ParaQuem = "paciente",
  deps: { agora?: Date } = {},
): Promise<Result<CodigoGerado, ErroDeCodigo>> {
  if (actor.role !== "ADMIN") return err("proibido");

  const paciente = await db.patient.findFirst({
    where: { id: patientId, anonymizedAt: null },
    select: { id: true, active: true },
  });
  if (!paciente) return err("nao_encontrado");
  if (!paciente.active) return err("inativo");

  return db.$transaction(async (tx) => {
    await travarVinculos(tx);
    const emissao = await EMISSAO_PARA[para](tx, patientId, deps.agora ?? new Date());
    if (!emissao) return err("nao_encontrado");

    await registrarAuditoria(tx, {
      actorUserId: actor.userId,
      action: "paciente.gerar_codigo",
      entityType: "Patient",
      entityId: paciente.id,
      details: emissao.details,
    });
    return ok(emissao.gerado);
  });
}

export async function atualizarPaciente(
  actor: Ator,
  id: string,
  dados: DadosDoPaciente,
  agora: Date = new Date(),
): Promise<Result<{ numeroNovo: boolean }, ErroDePaciente>> {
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
  const novo = telefoneMudou ? dados.phone : null;
  await db.$transaction(async (tx) => {
    await travarVinculos(tx);
    await tx.patient.update({ where: { id }, data: { name: dados.name, phone: dados.phone } });
    // O número antigo perde o acesso a este paciente; quem divide esse número continua com o dele.
    if (telefoneMudou && antigo) await retirarAcessoDoNumero(tx, id, antigo, agora);
    // O número novo passa a alcançar este paciente: um código pendente nele (o compartilhado dos
    // responsáveis de outro paciente, por exemplo) abriria este paciente para quem o conhece.
    if (novo) {
      await invalidateClinicCodes(tx, novo, agora);
      await encerrarSessoesDeQuemAlcancaOutros(tx, id, [novo]);
    }
    await registrarAuditoria(tx, {
      actorUserId: actor.userId,
      action: "paciente.atualizar",
      entityType: "Patient",
      entityId: id,
      details: { telefoneMudou, telefone: telefoneNaAuditoria(dados.phone) },
    });
  });
  return ok({ numeroNovo: novo !== null });
}

export type FiltroDePacientes = { pagina: number; busca?: string; soSemLembretes?: boolean };

/** A inscrição mais recente decide a data de "Ativado em". */
const INSCRICAO_MAIS_RECENTE = {
  orderBy: { createdAt: "desc" },
  take: 1,
  select: { createdAt: true },
} as const satisfies Prisma.Patient$pushSubscriptionsArgs;

/** Teto de nomes da busca da lista e do campo da agenda; uma clínica não chega perto disso. */
export const LIMITE_DA_BUSCA = 1000;

/** O unaccent roda no banco para não guardarmos uma cópia do nome sem acento (LGPD). */
async function idsComNome(busca: string): Promise<string[]> {
  const padrao = `%${escaparParaLike(busca.trim().replace(/\s+/g, " "))}%`;
  const linhas = await db.$queryRaw<{ id: string }[]>`
    SELECT id FROM "Patient"
    WHERE "anonymizedAt" IS NULL AND unaccent(name) ILIKE unaccent(${padrao}::text) ESCAPE '\\'
    ORDER BY name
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

/** Pacientes que podem receber consulta, para o campo de busca da agenda. */
export async function pacientesParaAgendar(): Promise<{ id: string; name: string }[]> {
  const pacientes = await db.patient.findMany({
    where: { active: true, anonymizedAt: null },
    orderBy: { name: "asc" },
    select: { id: true, name: true },
    take: LIMITE_DA_BUSCA,
  });
  return pacientes.flatMap(({ id, name }) => (name === null ? [] : [{ id, name }]));
}

export function buscarPaciente(id: string) {
  return db.patient.findUnique({ where: { id } });
}
