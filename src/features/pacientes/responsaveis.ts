import type { Ator } from "@/features/agenda/consultas";
import { registrarAuditoria } from "@/features/auditoria/registrar";
import {
  invalidateClinicCodes,
  issueClinicCode,
  issueSharedClinicCode,
  pacientesDoTelefone,
  type CodigoEmitido,
} from "@/features/auth/otp";
import { MAX_RESPONSAVEIS } from "@/features/pacientes/limiteDeResponsaveis";
import { db, type Tx } from "@/lib/db";
import { err, ok, type Result } from "@/lib/result";

// Responsáveis: familiar ou cuidador que vê as consultas do paciente e recebe os avisos dele.
// Do responsável guardamos só nome e celular (RNF01).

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

/** Chave fixa da trava dos vínculos e dos códigos (pg_advisory_xact_lock). */
const CHAVE_DOS_VINCULOS = 4_242_002;

/**
 * Enfileira, até o fim da transação, quem liga números a pacientes ou emite códigos. Sem a trava,
 * duas gravações ao mesmo tempo classificariam o mesmo número sem ver o vínculo da outra, e um
 * número que já alcança outro paciente poderia receber o código compartilhado.
 */
export async function travarVinculos(tx: Tx): Promise<void> {
  // O ::text existe porque o Prisma não sabe ler o retorno void da função.
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(${CHAVE_DOS_VINCULOS}::bigint)::text`;
}

/**
 * Dos números, os que alcançam algum paciente ativo além deste: a mesma regra de
 * `pacientesDoTelefone`, numa consulta por tabela para todos os números de uma vez.
 */
async function numerosQueAlcancamOutros(
  tx: Tx,
  patientId: string,
  phones: readonly string[],
): Promise<ReadonlySet<string>> {
  if (phones.length === 0) return new Set();
  const outroPaciente = { id: { not: patientId }, active: true, anonymizedAt: null };
  const [comoPaciente, comoResponsavel] = await Promise.all([
    tx.patient.groupBy({ by: ["phone"], where: { ...outroPaciente, phone: { in: [...phones] } } }),
    tx.patientGuardian.groupBy({ by: ["phone"], where: { phone: { in: [...phones] }, patient: outroPaciente } }),
  ]);
  return new Set([...comoPaciente, ...comoResponsavel].flatMap(({ phone }) => (phone ? [phone] : [])));
}

/**
 * Número que acabou de ganhar um vínculo e alcança mais de um paciente: as sessões dele terminam.
 * Quem entrou pelo celular de outro responsável com o código compartilhado trocaria de paciente,
 * pela sessão, até os outros pacientes desse número. Só os caminhos que gravam vínculo chamam
 * isto; emitir ou gerar código nunca mexe em `Session`. Devolve os números encerrados.
 */
export async function encerrarSessoesDeQuemAlcancaOutros(
  tx: Tx,
  patientId: string,
  phones: readonly string[],
): Promise<ReadonlySet<string>> {
  const encerrados = await numerosQueAlcancamOutros(tx, patientId, phones);
  if (encerrados.size > 0) {
    await tx.session.deleteMany({ where: { kind: "PATIENT", verifiedPhone: { in: [...encerrados] } } });
  }
  return encerrados;
}

/** Código de quem tem outro cadastro na clínica: só dele, porque o número alcança outros pacientes. */
export type CodigoSeparado = { nome: string; phone: string; codigo: CodigoEmitido; sessoesEncerradas: boolean };

export type CodigosDosResponsaveis = { compartilhado: CodigoEmitido | null; separados: readonly CodigoSeparado[] };

/** Todos os códigos de uma emissão vencem no mesmo instante. */
export const validadeDosCodigos = ({ compartilhado, separados }: CodigosDosResponsaveis): Date | null =>
  (compartilhado ?? separados[0]?.codigo)?.expiresAt ?? null;

type ResponsavelClassificado = DadosDoResponsavel & { temOutroCadastro: boolean };

/** Mesma regra da entrada (`pacientesDoTelefone`), já com o vínculo novo gravado nesta transação. */
async function classificar(
  tx: Tx,
  patientId: string,
  responsaveis: readonly DadosDoResponsavel[],
): Promise<ResponsavelClassificado[]> {
  const alcancamOutros = await numerosQueAlcancamOutros(tx, patientId, responsaveis.map((r) => r.phone));
  return responsaveis.map((responsavel) => ({ ...responsavel, temOutroCadastro: alcancamOutros.has(responsavel.phone) }));
}

/**
 * Os responsáveis que só acompanham este paciente dividem um código. Quem alcança outro paciente
 * recebe um código só dele: com o código compartilhado, outro responsável digitaria o celular dele
 * e entraria nos outros pacientes. Qualquer vínculo novo com esse número gera outro código nele,
 * e isso derruba o compartilhado. O anterior de cada número deixa de valer.
 */
export async function emitirCodigosDosResponsaveis(
  tx: Tx,
  patientId: string,
  responsaveis: readonly DadosDoResponsavel[],
  agora: Date,
): Promise<CodigosDosResponsaveis> {
  const classificados = await classificar(tx, patientId, responsaveis);
  const [primeiro, ...resto] = classificados.filter((r) => !r.temOutroCadastro).map((r) => r.phone);
  const compartilhado =
    primeiro === undefined ? null : await issueSharedClinicCode(tx, { phones: [primeiro, ...resto], agora });

  const separados: CodigoSeparado[] = [];
  for (const { name, phone } of classificados.filter((r) => r.temOutroCadastro)) {
    separados.push({ nome: name, phone, codigo: await issueClinicCode(tx, { phone, agora }), sessoesEncerradas: false });
  }
  return { compartilhado, separados };
}

/** Marca quem teve as sessões encerradas, para o aviso pedir que essa pessoa entre de novo. */
export const marcarSessoesEncerradas = (
  codigos: CodigosDosResponsaveis,
  encerrados: ReadonlySet<string>,
): CodigosDosResponsaveis => ({
  ...codigos,
  separados: codigos.separados.map((separado) => ({ ...separado, sessoesEncerradas: encerrados.has(separado.phone) })),
});

export function listarResponsaveis(patientId: string) {
  return db.patientGuardian.findMany({
    where: { patientId },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { id: true, name: true, phone: true },
    take: MAX_RESPONSAVEIS,
  });
}

type PacienteComResponsaveis = {
  id: string;
  phone: string | null;
  guardians: { id: string; name: string; phone: string }[];
};

function pacienteComResponsaveis(tx: Tx, patientId: string): Promise<PacienteComResponsaveis | null> {
  return tx.patient.findFirst({
    where: { id: patientId, active: true, anonymizedAt: null },
    select: { id: true, phone: true, guardians: { select: { id: true, name: true, phone: true } } },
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
): Promise<Result<{ guardianId: string; codigos: CodigosDosResponsaveis }, ErroDeResponsavel>> {
  if (actor.role !== "ADMIN") return err("proibido");

  return db.$transaction(async (tx) => {
    await travarVinculos(tx);
    const paciente = await pacienteComResponsaveis(tx, patientId);
    if (!paciente) return err("nao_encontrado");
    const erro = validarContatos(paciente.phone, [...paciente.guardians, dados]);
    if (erro) return err(erro);

    const criado = await tx.patientGuardian.create({ data: { patientId, ...dados }, select: { id: true } });
    const encerrados = await encerrarSessoesDeQuemAlcancaOutros(tx, patientId, [dados.phone]);
    const emitidos = await emitirCodigosDosResponsaveis(tx, patientId, [dados, ...paciente.guardians], agora);
    const codigos = marcarSessoesEncerradas(emitidos, encerrados);
    await auditar(tx, {
      actor,
      patientId,
      action: "paciente.responsavel.adicionar",
      details: { responsaveis: paciente.guardians.length + 1 },
    });
    return ok({ guardianId: criado.id, codigos });
  });
}

/** Troca nome ou celular. Celular novo: o antigo perde o acesso e todos recebem um novo código dos responsáveis. */
export async function atualizarResponsavel(
  actor: Ator,
  patientId: string,
  guardianId: string,
  dados: DadosDoResponsavel,
  agora: Date = new Date(),
): Promise<Result<{ codigos: CodigosDosResponsaveis | null }, ErroDeResponsavel>> {
  if (actor.role !== "ADMIN") return err("proibido");

  return db.$transaction(async (tx) => {
    await travarVinculos(tx);
    const paciente = await pacienteComResponsaveis(tx, patientId);
    const atual = paciente?.guardians.find((g) => g.id === guardianId);
    if (!paciente || !atual) return err("nao_encontrado");
    const depois = paciente.guardians.map((g) => (g.id === guardianId ? dados : g));
    const erro = validarContatos(paciente.phone, depois);
    if (erro) return err(erro);

    await tx.patientGuardian.update({ where: { id: guardianId }, data: dados });
    const telefoneMudou = atual.phone !== dados.phone;
    const codigos = telefoneMudou ? await trocarNumero(tx, { patientId, antigo: atual.phone, depois, novo: dados.phone, agora }) : null;
    await auditar(tx, { actor, patientId, action: "paciente.responsavel.atualizar", details: { telefoneMudou } });
    return ok({ codigos });
  });
}

type TrocaDeNumero = {
  patientId: string;
  antigo: string;
  novo: string;
  depois: readonly DadosDoResponsavel[];
  agora: Date;
};

/** O número antigo perde o acesso; o novo encerra as sessões se alcança outros; todos recebem um código novo. */
async function trocarNumero(tx: Tx, { patientId, antigo, novo, depois, agora }: TrocaDeNumero): Promise<CodigosDosResponsaveis> {
  await retirarAcessoDoNumero(tx, patientId, antigo, agora);
  const encerrados = await encerrarSessoesDeQuemAlcancaOutros(tx, patientId, [novo]);
  return marcarSessoesEncerradas(await emitirCodigosDosResponsaveis(tx, patientId, depois, agora), encerrados);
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
