import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { primeiroNome, somarMinutos } from "@/lib/datas";
import { db, type Tx } from "@/lib/db";
import { env } from "@/lib/env";
import { logger, mensagemDoErro } from "@/lib/logger";
import { maskPhoneForLog } from "@/lib/telefone";
import { consumeRateLimit, consumirLimitePorIp, LIMITES } from "./limites";
import { getSmsProvider } from "./sms";
import type { SmsProvider } from "./sms/SmsProvider";

export const OTP_VALIDADE_MIN = 10;
export const OTP_MAX_TENTATIVAS = 5;
export const CODIGO_CLINICA_VALIDADE_HORAS = 24;

const ORIGENS = ["SMS", "CLINICA"] as const;

export type PacienteDoNumero = { id: string; firstName: string };

export type RequestOtpResult = { status: "sent" } | { status: "rate_limited" };

export type VerifyOtpResult =
  | { status: "ok"; patients: PacienteDoNumero[] }
  | { status: "invalid"; attemptsLeft: number }
  | { status: "expired" }
  | { status: "locked" };

/** O código só existe aqui, na resposta: no banco fica apenas o hash. */
export type CodigoEmitido = { code: string; expiresAt: Date };

type DesafioAtivo = { id: string; codeHash: string; attempts: number };

type RequestDeps = { sms?: SmsProvider; agora?: Date; gerarCodigo?: () => string };

export function otpSmsText(clinicName: string, code: string): string {
  return `${clinicName}: seu código é ${code}. Nunca passe este código para ninguém, nem para quem diz ser da clínica.`;
}

const gerarCodigoAleatorio = (): string => String(randomInt(0, 1_000_000)).padStart(6, "0");

function hashDoCodigo(phone: string, code: string): string {
  return createHmac("sha256", env.OTP_PEPPER).update(`${phone}:${code}`).digest("hex");
}

function hashesIguais(a: string, b: string): boolean {
  const bufferA = Buffer.from(a, "hex");
  const bufferB = Buffer.from(b, "hex");
  return bufferA.length === bufferB.length && timingSafeEqual(bufferA, bufferB);
}

export async function pacientesDoTelefone(phone: string): Promise<PacienteDoNumero[]> {
  const pacientes = await db.patient.findMany({
    where: { phone, active: true, anonymizedAt: null },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
    take: 10,
  });
  return pacientes.map((p) => ({ id: p.id, firstName: primeiroNome(p.name ?? "") }));
}

async function enviarSms(sms: SmsProvider, phone: string, code: string): Promise<void> {
  const clinica = await db.clinicSettings.findUnique({ where: { id: "clinica" } });
  try {
    await sms.send(phone, otpSmsText(clinica?.clinicName ?? "", code));
  } catch (erro) {
    // A resposta ao usuário continua igual para não revelar se o número é de paciente.
    logger.error("auth.requestOtp.sms", { phone: maskPhoneForLog(phone), erro: mensagemDoErro(erro) });
  }
}

/**
 * Gera e envia o código de entrada.
 * Para um número que não é de paciente, tudo acontece igual (inclusive o registro do desafio),
 * menos o SMS: assim ninguém descobre, pela tela, se um telefone é de paciente da clínica.
 */
export async function requestOtp(
  input: { phone: string; ip: string | null },
  deps: RequestDeps = {},
): Promise<RequestOtpResult> {
  const agora = deps.agora ?? new Date();
  const dentroDoLimite =
    (await consumeRateLimit(`otp:phone:${input.phone}`, LIMITES.otpPorTelefone, agora)) &&
    (await consumirLimitePorIp("otp:ip", input.ip, LIMITES.otpPorIp, agora));
  if (!dentroDoLimite) {
    logger.warn("auth.requestOtp", { phone: maskPhoneForLog(input.phone), motivo: "rate_limited" });
    return { status: "rate_limited" };
  }

  const code = (deps.gerarCodigo ?? gerarCodigoAleatorio)();
  await db.$transaction([
    db.otpChallenge.updateMany({
      // O código gerado pela clínica continua valendo: só o SMS anterior é derrubado.
      where: { phone: input.phone, origin: "SMS", consumedAt: null },
      data: { consumedAt: agora },
    }),
    db.otpChallenge.create({
      data: {
        phone: input.phone,
        codeHash: hashDoCodigo(input.phone, code),
        expiresAt: somarMinutos(agora, OTP_VALIDADE_MIN),
        createdAt: agora,
      },
    }),
  ]);

  const ehDePaciente = (await pacientesDoTelefone(input.phone)).length > 0;
  if (ehDePaciente) await enviarSms(deps.sms ?? getSmsProvider(), input.phone, code);
  return { status: "sent" };
}

export async function invalidateClinicCodes(tx: Tx, phone: string, agora = new Date()): Promise<void> {
  await tx.otpChallenge.updateMany({
    where: { phone, origin: "CLINICA", consumedAt: null },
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
    data: {
      phone: input.phone,
      origin: "CLINICA",
      codeHash: hashDoCodigo(input.phone, code),
      expiresAt,
      createdAt: agora,
    },
  });
  return { code, expiresAt };
}

/** Diz se há um código da clínica que ainda pode ser usado, sem revelar o código. */
export async function clinicCodeStatus(phone: string, agora = new Date()): Promise<{ expiresAt: Date } | null> {
  const desafio = await db.otpChallenge.findFirst({
    where: { phone, origin: "CLINICA", consumedAt: null },
    orderBy: { createdAt: "desc" },
    select: { expiresAt: true, attempts: true },
  });
  if (!desafio || desafio.expiresAt <= agora || desafio.attempts >= OTP_MAX_TENTATIVAS) return null;
  return { expiresAt: desafio.expiresAt };
}

/** O desafio mais recente de cada origem que ainda não foi usado nem venceu. */
async function desafiosAtivos(phone: string, agora: Date): Promise<DesafioAtivo[]> {
  const recentes = await Promise.all(
    ORIGENS.map((origin) =>
      db.otpChallenge.findFirst({
        where: { phone, origin, consumedAt: null },
        orderBy: { createdAt: "desc" },
      }),
    ),
  );
  return recentes.filter((desafio) => desafio !== null).filter((desafio) => desafio.expiresAt > agora);
}

/**
 * Conta a tentativa e devolve só os desafios que esta requisição contou, já com o total atualizado.
 * O incremento condicional garante o limite mesmo com várias tentativas ao mesmo tempo:
 * o palpite nunca é comparado com um desafio que chegou ao limite por outra requisição.
 */
function contarTentativa(ativos: DesafioAtivo[]): Promise<DesafioAtivo[]> {
  return db.otpChallenge.updateManyAndReturn({
    where: { id: { in: ativos.map((desafio) => desafio.id) }, attempts: { lt: OTP_MAX_TENTATIVAS } },
    data: { attempts: { increment: 1 } },
    select: { id: true, codeHash: true, attempts: true },
  });
}

export async function verifyOtp(
  input: { phone: string; code: string },
  deps: { agora?: Date } = {},
): Promise<VerifyOtpResult> {
  const agora = deps.agora ?? new Date();
  const code = input.code.replace(/\s/g, "");

  const ativos = await desafiosAtivos(input.phone, agora);
  if (ativos.length === 0) return { status: "expired" };

  const contados = await contarTentativa(ativos);
  if (contados.length === 0) return { status: "locked" };

  const restantes = Math.max(...contados.map((desafio) => OTP_MAX_TENTATIVAS - desafio.attempts));
  const hashDigitado = hashDoCodigo(input.phone, code);
  const certo = contados.find((desafio) => hashesIguais(desafio.codeHash, hashDigitado));
  if (!certo) return restantes <= 0 ? { status: "locked" } : { status: "invalid", attemptsLeft: restantes };

  const consumido = await db.otpChallenge.updateMany({
    where: { id: certo.id, consumedAt: null },
    data: { consumedAt: agora },
  });
  const patients = consumido.count === 1 ? await pacientesDoTelefone(input.phone) : [];
  if (patients.length === 0) return { status: "invalid", attemptsLeft: restantes };

  logger.info("auth.verifyOtp", { phone: maskPhoneForLog(input.phone), resultado: "ok" });
  return { status: "ok", patients };
}
