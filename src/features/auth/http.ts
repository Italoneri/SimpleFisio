// Borda entre a sessão (sessao.ts) e o Next: cookies, cabeçalhos e redirecionamentos.
// Toda página, action e rota protegida começa chamando requirePatient() ou requireStaff().
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { env } from "@/lib/env";
import { logger } from "@/lib/logger";
import { ipDoCliente } from "./limites";
import {
  PENDENTE_VALIDADE_MIN,
  readPendingPhone,
  resolveSession,
  signPendingPhone,
  type NovaSessao,
  type PatientSession,
  type SessionData,
  type StaffSession,
} from "./sessao";

const COOKIE_SESSAO = "sf_session";
const COOKIE_PENDENTE = "sf_pendente";
const COOKIE_TELEFONE_OTP = "sf_otp_fone";
const TELEFONE_OTP_VALIDADE_MIN = 30;

export const ROTA_ENTRAR_PACIENTE = "/entrar";
export const ROTA_ENTRAR_EQUIPE = "/equipe/entrar";

const INICIO_POR_PERFIL = {
  ADMIN: "/admin/agenda",
  PROFISSIONAL: "/profissional/agenda",
} as const;

const opcoesDeCookie = {
  httpOnly: true,
  secure: env.NODE_ENV === "production",
  sameSite: "lax",
  path: "/",
} as const;

/** Sessão da requisição atual. O `cache` evita repetir a consulta ao banco na mesma página. */
export const getSession = cache(async (): Promise<SessionData | null> => {
  const token = (await cookies()).get(COOKIE_SESSAO)?.value;
  return resolveSession(token);
});

export function inicioDaSessao(session: SessionData): string {
  return session.kind === "PATIENT" ? "/inicio" : INICIO_POR_PERFIL[session.role];
}

export async function requirePatient(): Promise<PatientSession> {
  const session = await getSession();
  if (session?.kind !== "PATIENT") redirect(ROTA_ENTRAR_PACIENTE);
  return session;
}

export async function requireStaff(perfis: readonly StaffSession["role"][]): Promise<StaffSession> {
  const session = await getSession();
  if (session?.kind !== "STAFF") redirect(ROTA_ENTRAR_EQUIPE);
  if (!perfis.includes(session.role)) redirect(INICIO_POR_PERFIL[session.role]);
  return session;
}

export async function setSessionCookie(sessao: NovaSessao): Promise<void> {
  (await cookies()).set(COOKIE_SESSAO, sessao.token, { ...opcoesDeCookie, expires: sessao.expiresAt });
}

export async function clearSessionCookie(): Promise<void> {
  (await cookies()).delete(COOKIE_SESSAO);
}

/** Telefone para o qual o código foi pedido (ainda não confirmado). */
export async function setOtpPhoneCookie(phone: string): Promise<void> {
  (await cookies()).set(COOKIE_TELEFONE_OTP, phone, {
    ...opcoesDeCookie,
    maxAge: TELEFONE_OTP_VALIDADE_MIN * 60,
  });
}

export async function getOtpPhoneCookie(): Promise<string | undefined> {
  return (await cookies()).get(COOKIE_TELEFONE_OTP)?.value;
}

/** Telefone já confirmado por OTP, aguardando a escolha em "Quem é você?". */
export async function setPendingPhoneCookie(phone: string): Promise<void> {
  const jar = await cookies();
  jar.delete(COOKIE_TELEFONE_OTP);
  jar.set(COOKIE_PENDENTE, signPendingPhone(phone), {
    ...opcoesDeCookie,
    maxAge: PENDENTE_VALIDADE_MIN * 60,
  });
}

export async function getPendingPhone(): Promise<string | null> {
  return readPendingPhone((await cookies()).get(COOKIE_PENDENTE)?.value);
}

export async function clearLoginCookies(): Promise<void> {
  const jar = await cookies();
  jar.delete(COOKIE_PENDENTE);
  jar.delete(COOKIE_TELEFONE_OTP);
}

/** IP de quem fez a requisição, para limitar tentativas. Nulo quando não é confiável (ver ipDoCliente). */
export async function clientIp(): Promise<string | null> {
  const ip = ipDoCliente((await headers()).get("x-forwarded-for"), env.TRUSTED_PROXY_HOPS);
  if (ip === null && env.NODE_ENV === "production") {
    logger.warn("auth.clientIp", { motivo: "IP desconhecido; confira TRUSTED_PROXY_HOPS" });
  }
  return ip;
}
