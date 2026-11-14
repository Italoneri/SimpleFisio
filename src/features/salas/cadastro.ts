import type { Ator } from "@/features/agenda/consultas";
import { registrarAuditoria } from "@/features/auditoria/registrar";
import { db } from "@/lib/db";
import { err, ok, type Result } from "@/lib/result";

export type ErroDeSala = "proibido" | "nome_em_uso" | "nao_encontrada";

export async function criarSala(actor: Ator, nome: string): Promise<Result<{ id: string }, ErroDeSala>> {
  if (actor.role !== "ADMIN") return err("proibido");
  if ((await db.room.count({ where: { name: nome } })) > 0) return err("nome_em_uso");

  const sala = await db.$transaction(async (tx) => {
    const criada = await tx.room.create({ data: { name: nome }, select: { id: true } });
    await registrarAuditoria(tx, {
      actorUserId: actor.userId,
      action: "sala.criar",
      entityType: "Room",
      entityId: criada.id,
      details: { nome },
    });
    return criada;
  });
  return ok(sala);
}

export async function definirSalaAtiva(
  actor: Ator,
  id: string,
  active: boolean,
): Promise<Result<void, ErroDeSala>> {
  if (actor.role !== "ADMIN") return err("proibido");
  if ((await db.room.count({ where: { id } })) === 0) return err("nao_encontrada");

  await db.$transaction(async (tx) => {
    await tx.room.update({ where: { id }, data: { active } });
    await registrarAuditoria(tx, {
      actorUserId: actor.userId,
      action: active ? "sala.ativar" : "sala.desativar",
      entityType: "Room",
      entityId: id,
    });
  });
  return ok(undefined);
}

export function listarSalas() {
  return db.room.findMany({ orderBy: [{ active: "desc" }, { name: "asc" }], take: 200 });
}

export function salasAtivas() {
  return db.room.findMany({ where: { active: true }, orderBy: { name: "asc" }, take: 200 });
}
