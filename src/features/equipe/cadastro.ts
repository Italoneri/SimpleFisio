import type { Ator } from "@/features/agenda/consultas";
import { registrarAuditoria } from "@/features/auditoria/registrar";
import { hashPassword } from "@/features/auth/senha";
import { db } from "@/lib/db";
import { err, ok, type Result } from "@/lib/result";
import type { Role } from "@/generated/prisma/client";

export type ErroDeEquipe = "proibido" | "email_em_uso" | "nao_encontrado" | "propria_conta";

export type NovoUsuario = {
  name: string;
  /** Como o paciente lê: "a fisioterapeuta Ana". */
  displayName: string;
  email: string;
  password: string;
  role: Role;
};

export type EdicaoDeUsuario = { name: string; displayName: string; role: Role; active: boolean };

const existeUsuario = async (id: string): Promise<boolean> =>
  (await db.user.count({ where: { id } })) === 1;

export async function criarUsuario(
  actor: Ator,
  dados: NovoUsuario,
): Promise<Result<{ id: string }, ErroDeEquipe>> {
  if (actor.role !== "ADMIN") return err("proibido");

  const email = dados.email.trim().toLowerCase();
  if ((await db.user.count({ where: { email } })) > 0) return err("email_em_uso");

  const passwordHash = await hashPassword(dados.password);
  const usuario = await db.$transaction(async (tx) => {
    const criado = await tx.user.create({
      data: { name: dados.name, displayName: dados.displayName, email, passwordHash, role: dados.role },
      select: { id: true },
    });
    await registrarAuditoria(tx, {
      actorUserId: actor.userId,
      action: "usuario.criar",
      entityType: "User",
      entityId: criado.id,
      details: { role: dados.role },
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
  // Evita que o único admin se tranque para fora do sistema.
  const perdeAcesso = !dados.active || dados.role !== "ADMIN";
  if (id === actor.userId && perdeAcesso) return err("propria_conta");
  if (!(await existeUsuario(id))) return err("nao_encontrado");

  await db.$transaction(async (tx) => {
    await tx.user.update({ where: { id }, data: dados });
    if (!dados.active) await tx.session.deleteMany({ where: { userId: id } });
    await registrarAuditoria(tx, {
      actorUserId: actor.userId,
      action: "usuario.atualizar",
      entityType: "User",
      entityId: id,
      details: { role: dados.role, active: dados.active },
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

const CAMPOS_PUBLICOS = {
  id: true,
  name: true,
  displayName: true,
  email: true,
  role: true,
  active: true,
} as const;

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

export function profissionaisAtivos() {
  return db.user.findMany({
    where: { role: "PROFISSIONAL", active: true },
    orderBy: { name: "asc" },
    select: { id: true, name: true },
    take: 500,
  });
}
