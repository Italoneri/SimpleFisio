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

/**
 * `expiresAt` é o prazo da sessão no banco, que é quem decide se ela vale.
 * `cookieExpiresAt` é a validade do cookie: para o paciente, longa e fixa, porque a página
 * não pode regravar o cookie ao renovar a sessão (cookie só é gravado em Server Action).
 */
export type NovaSessao = { token: string; expiresAt: Date; cookieExpiresAt: Date };

export const COOKIE_SESSAO = "sf_session";
export const STAFF_SESSION_HORAS = 8;
export const PENDENTE_VALIDADE_MIN = 10;
/** Dias sem abrir o aplicativo até a sessão do paciente vencer. */
const PATIENT_SESSION_DIAS_PADRAO = 180;
/** O máximo que os navegadores respeitam na validade de um cookie. */
const COOKIE_PACIENTE_DIAS = 400;
/** A sessão do paciente é renovada no máximo uma vez por este intervalo, para não gravar a cada página. */
const RENOVAR_APOS_HORAS = 24;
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
    data: {
      tokenHash: hashDoToken(token),
      kind: "PATIENT",
      patientId,
      verifiedPhone,
      expiresAt,
      lastSeenAt: agora,
      createdAt: agora,
    },
  });
  return { token, expiresAt, cookieExpiresAt: somarMinutos(agora, COOKIE_PACIENTE_DIAS * MINUTOS_POR_DIA) };
}

export async function createStaffSession(userId: string, agora: Date = new Date()): Promise<NovaSessao> {
  const token = novoToken();
  const expiresAt = somarMinutos(agora, STAFF_SESSION_HORAS * 60);
  await db.session.create({
    data: { tokenHash: hashDoToken(token), kind: "STAFF", userId, expiresAt, lastSeenAt: agora, createdAt: agora },
  });
  return { token, expiresAt, cookieExpiresAt: expiresAt };
}

/**
 * O prazo do paciente conta "dias sem abrir o aplicativo": quem volta depois de 24 horas ganha
 * o prazo inteiro de novo. A gravação é condicional, então várias páginas abertas ao mesmo tempo
 * renovam uma vez só. Na prática, "N dias sem abrir" vale entre N−1 e N dias.
 */
async function renovarSessaoDoPaciente(sessionId: string, lastSeenAt: Date, agora: Date): Promise<void> {
  const renovarAntesDe = somarMinutos(agora, -RENOVAR_APOS_HORAS * 60);
  if (lastSeenAt >= renovarAntesDe) return;

  const dias = await diasDaSessaoDoPaciente();
  await db.session.updateMany({
    where: { id: sessionId, lastSeenAt: { lt: renovarAntesDe } },
    data: { lastSeenAt: agora, expiresAt: somarMinutos(agora, dias * MINUTOS_POR_DIA) },
  });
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
    await renovarSessaoDoPaciente(sessao.id, sessao.lastSeenAt, agora);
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
