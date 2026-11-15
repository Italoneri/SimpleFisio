import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { somarMinutos } from "@/lib/datas";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { err, ok, type Result } from "@/lib/result";

export type PatientSession = {
  kind: "PATIENT";
  sessionId: string;
  patientId: string;
  verifiedPhone: string;
};

export type StaffSession = {
  kind: "STAFF";
  sessionId: string;
  userId: string;
  role: "ADMIN" | "PROFISSIONAL";
};

export type SessionData = PatientSession | StaffSession;

export type NovaSessao = { token: string; expiresAt: Date };

export const COOKIE_SESSAO = "sf_session";
export const STAFF_SESSION_HORAS = 8;
export const PENDENTE_VALIDADE_MIN = 10;
const PATIENT_SESSION_DIAS_PADRAO = 90;
const MINUTOS_POR_DIA = 24 * 60;

const hashDoToken = (token: string): string => createHash("sha256").update(token).digest("hex");

const novoToken = (): string => randomBytes(32).toString("base64url");

async function diasDaSessaoDoPaciente(): Promise<number> {
  const clinica = await db.clinicSettings.findUnique({
    where: { id: "clinica" },
    select: { patientSessionDays: true },
  });
  return clinica?.patientSessionDays ?? PATIENT_SESSION_DIAS_PADRAO;
}

export async function createPatientSession(
  patientId: string,
  verifiedPhone: string,
  agora: Date = new Date(),
): Promise<NovaSessao> {
  const token = novoToken();
  const expiresAt = somarMinutos(agora, (await diasDaSessaoDoPaciente()) * MINUTOS_POR_DIA);
  await db.session.create({
    data: { tokenHash: hashDoToken(token), kind: "PATIENT", patientId, verifiedPhone, expiresAt },
  });
  return { token, expiresAt };
}

export async function createStaffSession(userId: string, agora: Date = new Date()): Promise<NovaSessao> {
  const token = novoToken();
  const expiresAt = somarMinutos(agora, STAFF_SESSION_HORAS * 60);
  await db.session.create({
    data: { tokenHash: hashDoToken(token), kind: "STAFF", userId, expiresAt },
  });
  return { token, expiresAt };
}

/** Devolve a sessão só se ela existir, não tiver vencido e o dono continuar ativo. */
export async function resolveSession(
  token: string | undefined,
  agora: Date = new Date(),
): Promise<SessionData | null> {
  if (!token) return null;

  const sessao = await db.session.findUnique({
    where: { tokenHash: hashDoToken(token) },
    include: {
      patient: { select: { active: true, anonymizedAt: true } },
      user: { select: { active: true, role: true } },
    },
  });
  if (!sessao || sessao.expiresAt <= agora) return null;

  const pacienteValido = sessao.patient?.active === true && sessao.patient.anonymizedAt === null;
  if (sessao.kind === "PATIENT" && sessao.patientId && sessao.verifiedPhone && pacienteValido) {
    return {
      kind: "PATIENT",
      sessionId: sessao.id,
      patientId: sessao.patientId,
      verifiedPhone: sessao.verifiedPhone,
    };
  }
  if (sessao.kind === "STAFF" && sessao.userId && sessao.user?.active === true) {
    return { kind: "STAFF", sessionId: sessao.id, userId: sessao.userId, role: sessao.user.role };
  }
  return null;
}

export async function destroySession(sessionId: string): Promise<void> {
  await db.session.deleteMany({ where: { id: sessionId } });
}

export async function revokePatientSessions(patientId: string): Promise<number> {
  const { count } = await db.session.deleteMany({ where: { patientId } });
  return count;
}

/** Troca o paciente da sessão, só entre pacientes ativos do telefone confirmado por OTP. */
export async function switchPatient(
  session: PatientSession,
  patientId: string,
): Promise<Result<void, "forbidden">> {
  const destino = await db.patient.findFirst({
    where: { id: patientId, phone: session.verifiedPhone, active: true, anonymizedAt: null },
    select: { id: true },
  });
  if (!destino) return err("forbidden");

  await db.session.update({ where: { id: session.sessionId }, data: { patientId: destino.id } });
  return ok(undefined);
}

// --- Telefone confirmado por OTP, aguardando a escolha em "Quem é você?" ---

const assinar = (conteudo: string): string =>
  createHmac("sha256", env.SESSION_SECRET).update(conteudo).digest("base64url");

export function signPendingPhone(phone: string, agora: Date = new Date()): string {
  const conteudo = `${phone}.${somarMinutos(agora, PENDENTE_VALIDADE_MIN).getTime()}`;
  return `${conteudo}.${assinar(conteudo)}`;
}

export function readPendingPhone(valor: string | undefined, agora: Date = new Date()): string | null {
  const partes = valor?.split(".") ?? [];
  if (partes.length !== 3) return null;

  const [phone, expira, assinatura] = partes;
  const esperada = Buffer.from(assinar(`${phone}.${expira}`));
  const recebida = Buffer.from(assinatura);
  const assinaturaValida = esperada.length === recebida.length && timingSafeEqual(esperada, recebida);
  if (!assinaturaValida || Number(expira) <= agora.getTime()) return null;
  return phone;
}
