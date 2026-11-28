import type { Ator } from "@/features/agenda/consultas";
import { registrarAuditoria } from "@/features/auditoria/registrar";
import { hashPassword } from "@/features/auth/senha";
import { db } from "@/lib/db";
import { err, ok, type Result } from "@/lib/result";

// Contas da equipe. Só a recepção usa o painel, então toda conta nasce como ADMIN.

export type ErroDeEquipe = "proibido" | "email_em_uso" | "nao_encontrado" | "propria_conta";

export type NovoUsuario = { name: string; email: string; password: string };

export type EdicaoDeUsuario = { name: string; email: string; active: boolean };

const normalizarEmail = (email: string): string => email.trim().toLowerCase();

const existeUsuario = async (id: string): Promise<boolean> => (await db.user.count({ where: { id } })) === 1;

const emailEmUso = async (email: string, exceto?: string): Promise<boolean> =>
  (await db.user.count({ where: { email, id: exceto ? { not: exceto } : undefined } })) > 0;

export async function criarUsuario(actor: Ator, dados: NovoUsuario): Promise<Result<{ id: string }, ErroDeEquipe>> {
  if (actor.role !== "ADMIN") return err("proibido");

  const email = normalizarEmail(dados.email);
  if (await emailEmUso(email)) return err("email_em_uso");

  const passwordHash = await hashPassword(dados.password);
  const usuario = await db.$transaction(async (tx) => {
    const criado = await tx.user.create({
      data: { name: dados.name, email, passwordHash, role: "ADMIN" },
      select: { id: true },
    });
    await registrarAuditoria(tx, {
      actorUserId: actor.userId,
      action: "usuario.criar",
      entityType: "User",
      entityId: criado.id,
    });
    return criado;
  });
  return ok(usuario);
}

export async function atualizarUsuario(
  actor: Ator,
  id: string,
  dados: EdicaoDeUsuario,
): Promise<Result<void, ErroDeEquipe>> {
  if (actor.role !== "ADMIN") return err("proibido");
  // Evita que a recepção se tranque para fora do sistema.
  if (id === actor.userId && !dados.active) return err("propria_conta");
  if (!(await existeUsuario(id))) return err("nao_encontrado");

  const email = normalizarEmail(dados.email);
  if (await emailEmUso(email, id)) return err("email_em_uso");

  await db.$transaction(async (tx) => {
    await tx.user.update({ where: { id }, data: { name: dados.name, email, active: dados.active } });
    if (!dados.active) await tx.session.deleteMany({ where: { userId: id } });
    await registrarAuditoria(tx, {
      actorUserId: actor.userId,
      action: "usuario.atualizar",
      entityType: "User",
      entityId: id,
      details: { active: dados.active },
    });
  });
  return ok(undefined);
}

export async function redefinirSenha(
  actor: Ator,
  id: string,
  novaSenha: string,
): Promise<Result<void, ErroDeEquipe>> {
  if (actor.role !== "ADMIN") return err("proibido");
  if (!(await existeUsuario(id))) return err("nao_encontrado");

  const passwordHash = await hashPassword(novaSenha);
  await db.$transaction(async (tx) => {
    await tx.user.update({ where: { id }, data: { passwordHash } });
    await tx.session.deleteMany({ where: { userId: id } });
    await registrarAuditoria(tx, {
      actorUserId: actor.userId,
      action: "usuario.redefinirSenha",
      entityType: "User",
      entityId: id,
    });
  });
  return ok(undefined);
}

const CAMPOS_PUBLICOS = { id: true, name: true, email: true, active: true } as const;

export function listarUsuarios() {
  return db.user.findMany({
    orderBy: [{ active: "desc" }, { name: "asc" }],
    select: CAMPOS_PUBLICOS,
    take: 500,
  });
}

export function buscarUsuario(id: string) {
  return db.user.findUnique({ where: { id }, select: CAMPOS_PUBLICOS });
}
