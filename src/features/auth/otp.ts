import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { primeiroNome, somarMinutos } from "@/lib/datas";
import { db, type Tx } from "@/lib/db";
import { env } from "@/lib/env";
import { logger } from "@/lib/logger";
import { maskPhoneForLog } from "@/lib/telefone";
import { cabeNoLimitePorIp, consumirLimitePorIp, LIMITES } from "./limites";

// O único jeito de entrar é o código que a recepção gera e entrega em mãos (sem SMS).

export const OTP_MAX_TENTATIVAS = 5;
export const CODIGO_CLINICA_VALIDADE_HORAS = 24;

const PREFIXO_DO_LIMITE = "codigo:ip";

export type PacienteDoNumero = { id: string; firstName: string; fullName: string; acompanha: boolean };

export type VerifyOtpResult =
  | { status: "ok"; patients: PacienteDoNumero[] }
  | { status: "invalid"; attemptsLeft: number }
  | { status: "expired" }
  | { status: "locked" }
  | { status: "rate_limited" };

/** O código só existe aqui, na resposta: no banco fica apenas o hash. */
export type CodigoEmitido = { code: string; expiresAt: Date };

type DesafioAtivo = { id: string; codeHash: string; attempts: number };

const gerarCodigoAleatorio = (): string => String(randomInt(0, 1_000_000)).padStart(6, "0");

function hashDoCodigo(phone: string, code: string): string {
  return createHmac("sha256", env.OTP_PEPPER).update(`${phone}:${code}`).digest("hex");
}

function hashesIguais(a: string, b: string): boolean {
  const bufferA = Buffer.from(a, "hex");
  const bufferB = Buffer.from(b, "hex");
  return bufferA.length === bufferB.length && timingSafeEqual(bufferA, bufferB);
}

/** Um cuidador pode acompanhar muitos pacientes: nenhum pode ficar de fora da lista. */
const MAX_PACIENTES_DO_NUMERO = 50;

/**
 * Pacientes ativos que o número alcança: os que têm este celular e os que têm um responsável com
 * este celular. `acompanha` diz que o número é de responsável, e não o celular do próprio paciente.
 * `exceto` serve para saber se o número ainda alcança alguém além de um paciente.
 */
export async function pacientesDoTelefone(
  phone: string,
  opcoes: { tx?: Tx; exceto?: string } = {},
): Promise<PacienteDoNumero[]> {
  const pacientes = await (opcoes.tx ?? db).patient.findMany({
    where: {
      id: opcoes.exceto ? { not: opcoes.exceto } : undefined,
      active: true,
      anonymizedAt: null,
      OR: [{ phone }, { guardians: { some: { phone } } }],
    },
    select: { id: true, name: true, phone: true },
    orderBy: [{ name: "asc" }, { id: "asc" }],
    take: MAX_PACIENTES_DO_NUMERO,
  });
  return pacientes.map((p) => ({
    id: p.id,
    firstName: primeiroNome(p.name ?? ""),
    fullName: p.name ?? "",
    acompanha: p.phone !== phone,
  }));
}

export async function invalidateClinicCodes(tx: Tx, phone: string, agora = new Date()): Promise<void> {
  await tx.otpChallenge.updateMany({
    where: { phone, consumedAt: null },
    data: { consumedAt: agora },
  });
}

/** Gera o código que a clínica entrega em mãos. O anterior, se houver, deixa de valer. */
export async function issueClinicCode(
  tx: Tx,
  input: { phone: string; agora?: Date; gerarCodigo?: () => string },
): Promise<CodigoEmitido> {
  const agora = input.agora ?? new Date();
  const code = (input.gerarCodigo ?? gerarCodigoAleatorio)();
  const expiresAt = somarMinutos(agora, CODIGO_CLINICA_VALIDADE_HORAS * 60);

  await invalidateClinicCodes(tx, input.phone, agora);
  await tx.otpChallenge.create({
    data: { phone: input.phone, codeHash: hashDoCodigo(input.phone, code), expiresAt, createdAt: agora },
  });
  return { code, expiresAt };
}

/**
 * Um código só para vários celulares (os responsáveis de um paciente): sorteado uma vez e gravado
 * como hash em cada número, todos com a mesma validade. Cada celular usa o código uma vez.
 */
export async function issueSharedClinicCode(
  tx: Tx,
  input: { phones: readonly [string, ...string[]]; agora?: Date; gerarCodigo?: () => string },
): Promise<CodigoEmitido> {
  const agora = input.agora ?? new Date();
  const code = (input.gerarCodigo ?? gerarCodigoAleatorio)();
  const [primeiro, ...resto] = input.phones;

  const emitido = await issueClinicCode(tx, { phone: primeiro, agora, gerarCodigo: () => code });
  for (const phone of resto) await issueClinicCode(tx, { phone, agora, gerarCodigo: () => code });
  return emitido;
}

/** Diz se há um código da clínica que ainda pode ser usado, sem revelar o código. */
export async function clinicCodeStatus(phone: string, agora = new Date()): Promise<{ expiresAt: Date } | null> {
  const desafio = await db.otpChallenge.findFirst({
    where: { phone, consumedAt: null },
    orderBy: { createdAt: "desc" },
    select: { expiresAt: true, attempts: true },
  });
  if (!desafio || desafio.expiresAt <= agora || desafio.attempts >= OTP_MAX_TENTATIVAS) return null;
  return { expiresAt: desafio.expiresAt };
}

/** O código mais recente do telefone que ainda não foi usado nem venceu. */
async function desafioAtivo(phone: string, agora: Date): Promise<DesafioAtivo | null> {
  const recente = await db.otpChallenge.findFirst({
    where: { phone, consumedAt: null },
    orderBy: { createdAt: "desc" },
    select: { id: true, codeHash: true, attempts: true, expiresAt: true },
  });
  return recente && recente.expiresAt > agora ? recente : null;
}

/**
 * Conta a tentativa e devolve o desafio já com o total atualizado, ou nulo se ele chegou ao limite.
 * O incremento condicional garante o limite mesmo com várias tentativas ao mesmo tempo:
 * o palpite nunca é comparado com um desafio que chegou ao limite por outra requisição.
 */
async function contarTentativa(ativo: DesafioAtivo): Promise<DesafioAtivo | null> {
  const [contado] = await db.otpChallenge.updateManyAndReturn({
    where: { id: ativo.id, attempts: { lt: OTP_MAX_TENTATIVAS } },
    data: { attempts: { increment: 1 } },
    select: { id: true, codeHash: true, attempts: true },
  });
  return contado ?? null;
}

async function conferirCodigo(phone: string, code: string, agora: Date): Promise<VerifyOtpResult> {
  const ativo = await desafioAtivo(phone, agora);
  if (!ativo) return { status: "expired" };

  const contado = await contarTentativa(ativo);
  if (!contado) return { status: "locked" };

  const restantes = OTP_MAX_TENTATIVAS - contado.attempts;
  if (!hashesIguais(contado.codeHash, hashDoCodigo(phone, code))) {
    return restantes <= 0 ? { status: "locked" } : { status: "invalid", attemptsLeft: restantes };
  }

  const consumido = await db.otpChallenge.updateMany({
    where: { id: contado.id, consumedAt: null },
    data: { consumedAt: agora },
  });
  const patients = consumido.count === 1 ? await pacientesDoTelefone(phone) : [];
  if (patients.length === 0) return { status: "invalid", attemptsLeft: restantes };
  return { status: "ok", patients };
}

/**
 * Confere o código digitado. O limite por IP conta só as tentativas erradas: no Wi-Fi da clínica
 * todos os pacientes saem pelo mesmo IP, e quem acerta não pode gastar a vez dos outros.
 */
export async function verifyOtp(
  input: { phone: string; code: string; ip: string | null },
  deps: { agora?: Date } = {},
): Promise<VerifyOtpResult> {
  const agora = deps.agora ?? new Date();
  if (!(await cabeNoLimitePorIp(PREFIXO_DO_LIMITE, input.ip, LIMITES.codigoPorIp, agora))) {
    logger.warn("auth.verifyOtp", { phone: maskPhoneForLog(input.phone), resultado: "rate_limited" });
    return { status: "rate_limited" };
  }

  const resultado = await conferirCodigo(input.phone, input.code.replace(/\s/g, ""), agora);
  if (resultado.status !== "ok") {
    await consumirLimitePorIp(PREFIXO_DO_LIMITE, input.ip, LIMITES.codigoPorIp, agora);
    return resultado;
  }

  logger.info("auth.verifyOtp", { phone: maskPhoneForLog(input.phone), resultado: "ok" });
  return resultado;
}
