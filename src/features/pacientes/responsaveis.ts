import type { Ator } from "@/features/agenda/consultas";
import { registrarAuditoria } from "@/features/auditoria/registrar";
import {
  invalidateClinicCodes,
  issueSharedClinicCode,
  pacientesDoTelefone,
  type CodigoEmitido,
} from "@/features/auth/otp";
import { MAX_RESPONSAVEIS } from "@/features/pacientes/limiteDeResponsaveis";
import { db, type Tx } from "@/lib/db";
import { err, ok, type Result } from "@/lib/result";

// Responsáveis: familiar ou cuidador que vê as consultas do paciente e recebe os avisos dele.
// Do responsável guardamos só nome e celular (RNF01).

export { MAX_RESPONSAVEIS };

export type DadosDoResponsavel = { name: string; phone: string };

/** Regras de contato do paciente, valem no cadastro, na edição e ao remover um responsável. */
export type ErroDeContato = "sem_contato" | "limite" | "mesmo_numero_do_paciente" | "ja_cadastrado";

export type ErroDeResponsavel = "proibido" | "nao_encontrado" | ErroDeContato;

/**
 * Paciente ativo precisa de celular próprio ou de pelo menos um responsável; no máximo 3
 * responsáveis, com números diferentes entre si e diferentes do celular do paciente.
 */
export function validarContatos(phone: string | null, responsaveis: readonly { phone: string }[]): ErroDeContato | null {
  if (!phone && responsaveis.length === 0) return "sem_contato";
  if (responsaveis.length > MAX_RESPONSAVEIS) return "limite";
  if (responsaveis.some((r) => r.phone === phone)) return "mesmo_numero_do_paciente";
  const numeros = responsaveis.map((r) => r.phone);
  if (new Set(numeros).size !== numeros.length) return "ja_cadastrado";
  return null;
}

/**
 * "Número que perde o acesso a um paciente". A sessão aponta para um paciente de cada vez, mas o
 * número pode alcançar vários: apagar a sessão só porque ela aponta para este paciente derrubaria
 * o responsável também nos outros que ele acompanha. Por isso, na mesma transação:
 *  1. a sessão deste número neste paciente é levada para outro paciente que o número ainda alcança,
 *     ou apagada se ele não alcança mais ninguém;
 *  2. o código de entrada pendente do número só deixa de valer quando ele não alcança mais ninguém;
 *  3. os aparelhos inscritos por este número deixam de receber os avisos deste paciente.
 * Funciona antes ou depois de desfazer o vínculo, porque ignora este paciente ao procurar os outros.
 */
export async function retirarAcessoDoNumero(
  tx: Tx,
  patientId: string,
  phone: string,
  agora: Date = new Date(),
): Promise<{ sessoes: number; aparelhos: number }> {
  const [outro] = await pacientesDoTelefone(phone, { tx, exceto: patientId });
  const daqui = { patientId, verifiedPhone: phone };

  const sessoes = outro
    ? await tx.session.updateMany({ where: daqui, data: { patientId: outro.id } })
    : await tx.session.deleteMany({ where: daqui });
  if (!outro) await invalidateClinicCodes(tx, phone, agora);

  const aparelhos = await tx.pushSubscription.deleteMany({ where: { patientId, viaPhone: phone } });
  return { sessoes: sessoes.count, aparelhos: aparelhos.count };
}

/** O código único dos responsáveis: o mesmo em todos os celulares, e o anterior deixa de valer. */
export async function emitirCodigoDosResponsaveis(
  tx: Tx,
  phones: readonly string[],
  agora: Date,
): Promise<CodigoEmitido | null> {
  const [primeiro, ...resto] = phones;
  if (primeiro === undefined) return null;
  return issueSharedClinicCode(tx, { phones: [primeiro, ...resto], agora });
}

export function listarResponsaveis(patientId: string) {
  return db.patientGuardian.findMany({
    where: { patientId },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { id: true, name: true, phone: true },
    take: MAX_RESPONSAVEIS,
  });
}

type PacienteComResponsaveis = { id: string; phone: string | null; guardians: { id: string; phone: string }[] };

function pacienteComResponsaveis(tx: Tx, patientId: string): Promise<PacienteComResponsaveis | null> {
  return tx.patient.findFirst({
    where: { id: patientId, active: true, anonymizedAt: null },
    select: { id: true, phone: true, guardians: { select: { id: true, phone: true } } },
  });
}

type Auditoria = { actor: Ator; patientId: string; action: string; details?: Record<string, number | boolean> };

const auditar = (tx: Tx, { actor, patientId, action, details }: Auditoria): Promise<void> =>
  registrarAuditoria(tx, { actorUserId: actor.userId, action, entityType: "Patient", entityId: patientId, details });

/** Acrescenta um responsável e gera um novo código dos responsáveis, para todos (mostrado uma vez só). */
export async function adicionarResponsavel(
  actor: Ator,
  patientId: string,
  dados: DadosDoResponsavel,
  agora: Date = new Date(),
): Promise<Result<{ guardianId: string; codigo: CodigoEmitido }, ErroDeResponsavel>> {
  if (actor.role !== "ADMIN") return err("proibido");

  return db.$transaction(async (tx) => {
    const paciente = await pacienteComResponsaveis(tx, patientId);
    if (!paciente) return err("nao_encontrado");
    const erro = validarContatos(paciente.phone, [...paciente.guardians, dados]);
    if (erro) return err(erro);

    const criado = await tx.patientGuardian.create({ data: { patientId, ...dados }, select: { id: true } });
    const codigo = await issueSharedClinicCode(tx, {
      phones: [dados.phone, ...paciente.guardians.map((g) => g.phone)],
      agora,
    });
    await auditar(tx, {
      actor,
      patientId,
      action: "paciente.responsavel.adicionar",
      details: { responsaveis: paciente.guardians.length + 1 },
    });
    return ok({ guardianId: criado.id, codigo });
  });
}

/** Troca nome ou celular. Celular novo: o antigo perde o acesso e todos recebem um novo código dos responsáveis. */
export async function atualizarResponsavel(
  actor: Ator,
  patientId: string,
  guardianId: string,
  dados: DadosDoResponsavel,
  agora: Date = new Date(),
): Promise<Result<{ codigo: CodigoEmitido | null }, ErroDeResponsavel>> {
  if (actor.role !== "ADMIN") return err("proibido");

  return db.$transaction(async (tx) => {
    const paciente = await pacienteComResponsaveis(tx, patientId);
    const atual = paciente?.guardians.find((g) => g.id === guardianId);
    if (!paciente || !atual) return err("nao_encontrado");
    const depois = paciente.guardians.map((g) => (g.id === guardianId ? { phone: dados.phone } : g));
    const erro = validarContatos(paciente.phone, depois);
    if (erro) return err(erro);

    await tx.patientGuardian.update({ where: { id: guardianId }, data: dados });
    const telefoneMudou = atual.phone !== dados.phone;
    if (telefoneMudou) await retirarAcessoDoNumero(tx, patientId, atual.phone, agora);
    const outros = paciente.guardians.filter((g) => g.id !== guardianId).map((g) => g.phone);
    const codigo = telefoneMudou ? await issueSharedClinicCode(tx, { phones: [dados.phone, ...outros], agora }) : null;
    await auditar(tx, { actor, patientId, action: "paciente.responsavel.atualizar", details: { telefoneMudou } });
    return ok({ codigo });
  });
}

/** Tira o responsável do paciente. Ele perde, na hora, as consultas e os avisos deste paciente. */
export async function removerResponsavel(
  actor: Ator,
  patientId: string,
  guardianId: string,
  agora: Date = new Date(),
): Promise<Result<void, ErroDeResponsavel>> {
  if (actor.role !== "ADMIN") return err("proibido");

  return db.$transaction(async (tx) => {
    const paciente = await pacienteComResponsaveis(tx, patientId);
    const atual = paciente?.guardians.find((g) => g.id === guardianId);
    if (!paciente || !atual) return err("nao_encontrado");
    const erro = validarContatos(paciente.phone, paciente.guardians.filter((g) => g.id !== guardianId));
    if (erro) return err(erro);

    await tx.patientGuardian.delete({ where: { id: guardianId } });
    const removidos = await retirarAcessoDoNumero(tx, patientId, atual.phone, agora);
    await auditar(tx, { actor, patientId, action: "paciente.responsavel.remover", details: removidos });
    return ok(undefined);
  });
}

/**
 * Responsável que perdeu o celular: derruba as sessões e os aparelhos desse número em todos os
 * pacientes que ele acompanha. Os vínculos continuam; ele entra de novo com um código novo.
 */
export async function encerrarSessoesDoResponsavel(
  actor: Ator,
  patientId: string,
  guardianId: string,
): Promise<Result<{ sessoes: number; aparelhos: number }, ErroDeResponsavel>> {
  if (actor.role !== "ADMIN") return err("proibido");

  return db.$transaction(async (tx) => {
    const responsavel = await tx.patientGuardian.findFirst({
      where: { id: guardianId, patientId, patient: { anonymizedAt: null } },
      select: { phone: true },
    });
    if (!responsavel) return err("nao_encontrado");

    const sessoes = await tx.session.deleteMany({ where: { kind: "PATIENT", verifiedPhone: responsavel.phone } });
    const aparelhos = await tx.pushSubscription.deleteMany({ where: { viaPhone: responsavel.phone } });
    const removidos = { sessoes: sessoes.count, aparelhos: aparelhos.count };
    await auditar(tx, { actor, patientId, action: "paciente.responsavel.encerrar_sessoes", details: removidos });
    return ok(removidos);
  });
}
