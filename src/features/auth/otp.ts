import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { primeiroNome, somarMinutos } from "@/lib/datas";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { logger, mensagemDoErro } from "@/lib/logger";
import { maskPhoneForLog } from "@/lib/telefone";
import { consumeRateLimit, consumirLimitePorIp, LIMITES } from "./limites";
import { getSmsProvider } from "./sms";
import type { SmsProvider } from "./sms/SmsProvider";

export const OTP_VALIDADE_MIN = 10;
export const OTP_MAX_TENTATIVAS = 5;

export type PacienteDoNumero = { id: string; firstName: string };

export type RequestOtpResult = { status: "sent" } | { status: "rate_limited" };

export type VerifyOtpResult =
  | { status: "ok"; patients: PacienteDoNumero[] }
  | { status: "invalid"; attemptsLeft: number }
  | { status: "expired" }
  | { status: "locked" };

type RequestDeps = { sms?: SmsProvider; agora?: Date; gerarCodigo?: () => string };

export function otpSmsText(clinicName: string, code: string): string {
  return `Clínica de Fisioterapia ${clinicName}: seu código é ${code}. Nunca passe este código para ninguém, nem para quem diz ser da clínica.`;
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
      where: { phone: input.phone, consumedAt: null },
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

export async function verifyOtp(
  input: { phone: string; code: string },
  deps: { agora?: Date } = {},
): Promise<VerifyOtpResult> {
  const agora = deps.agora ?? new Date();
  const code = input.code.replace(/\s/g, "");

  const desafio = await db.otpChallenge.findFirst({
    where: { phone: input.phone, consumedAt: null },
    orderBy: { createdAt: "desc" },
  });
  if (!desafio || desafio.expiresAt <= agora) return { status: "expired" };

  // O incremento condicional garante o limite mesmo com várias tentativas ao mesmo tempo.
  const contada = await db.otpChallenge.updateMany({
    where: { id: desafio.id, attempts: { lt: OTP_MAX_TENTATIVAS } },
    data: { attempts: { increment: 1 } },
  });
  if (contada.count === 0) return { status: "locked" };

  const tentativas = desafio.attempts + 1;
  if (!hashesIguais(desafio.codeHash, hashDoCodigo(input.phone, code))) {
    const restantes = OTP_MAX_TENTATIVAS - tentativas;
    return restantes <= 0 ? { status: "locked" } : { status: "invalid", attemptsLeft: restantes };
  }

  const consumido = await db.otpChallenge.updateMany({
    where: { id: desafio.id, consumedAt: null },
    data: { consumedAt: agora },
  });
  const patients = consumido.count === 1 ? await pacientesDoTelefone(input.phone) : [];
  if (patients.length === 0) return { status: "invalid", attemptsLeft: OTP_MAX_TENTATIVAS - tentativas };

  logger.info("auth.verifyOtp", { phone: maskPhoneForLog(input.phone), resultado: "ok" });
  return { status: "ok", patients };
}
