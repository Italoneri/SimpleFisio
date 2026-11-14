import type { Ator } from "@/features/agenda/consultas";
import { registrarAuditoria } from "@/features/auditoria/registrar";
import { db } from "@/lib/db";
import { err, ok, type Result } from "@/lib/result";
import { maskPhoneForLog } from "@/lib/telefone";

/** Tudo o que guardamos de um paciente (RNF01). Não acrescente campos sem perguntar ao grupo. */
export type DadosDoPaciente = { name: string; phone: string };

export type ErroDeCadastro = "proibido" | "nao_encontrado";

export const PACIENTES_POR_PAGINA = 20;

export async function criarPaciente(
  actor: Ator,
  dados: DadosDoPaciente,
): Promise<Result<{ id: string }, ErroDeCadastro>> {
  if (actor.role !== "ADMIN") return err("proibido");

  const paciente = await db.$transaction(async (tx) => {
    const criado = await tx.patient.create({
      data: { name: dados.name, phone: dados.phone },
      select: { id: true },
    });
    await registrarAuditoria(tx, {
      actorUserId: actor.userId,
      action: "paciente.criar",
      entityType: "Patient",
      entityId: criado.id,
      details: { telefone: maskPhoneForLog(dados.phone) },
    });
    return criado;
  });
  return ok(paciente);
}

export async function atualizarPaciente(
  actor: Ator,
  id: string,
  dados: DadosDoPaciente,
): Promise<Result<void, ErroDeCadastro>> {
  if (actor.role !== "ADMIN") return err("proibido");

  const atual = await db.patient.findFirst({ where: { id, anonymizedAt: null } });
  if (!atual) return err("nao_encontrado");

  const telefoneMudou = atual.phone !== dados.phone;
  await db.$transaction(async (tx) => {
    await tx.patient.update({ where: { id }, data: { name: dados.name, phone: dados.phone } });
    // A sessão guarda o telefone confirmado por código; se o telefone muda, ela deixa de valer.
    if (telefoneMudou) await tx.session.deleteMany({ where: { patientId: id } });
    await registrarAuditoria(tx, {
      actorUserId: actor.userId,
      action: "paciente.atualizar",
      entityType: "Patient",
      entityId: id,
      details: { telefoneMudou, telefone: maskPhoneForLog(dados.phone) },
    });
  });
  return ok(undefined);
}

export type FiltroDePacientes = { pagina: number; busca?: string };

export async function listarPacientes(filtro: FiltroDePacientes) {
  const where = {
    anonymizedAt: null,
    name: filtro.busca ? { contains: filtro.busca, mode: "insensitive" as const } : undefined,
  };
  const [itens, total] = await Promise.all([
    db.patient.findMany({
      where,
      orderBy: { name: "asc" },
      skip: (Math.max(filtro.pagina, 1) - 1) * PACIENTES_POR_PAGINA,
      take: PACIENTES_POR_PAGINA,
      select: { id: true, name: true, phone: true, active: true },
    }),
    db.patient.count({ where }),
  ]);
  return { itens, total, paginas: Math.max(Math.ceil(total / PACIENTES_POR_PAGINA), 1) };
}

/** Pacientes que podem receber consulta, para os campos de seleção da agenda. */
export function pacientesParaAgendar() {
  return db.patient.findMany({
    where: { active: true, anonymizedAt: null },
    orderBy: { name: "asc" },
    select: { id: true, name: true },
    take: 1000,
  });
}

export function buscarPaciente(id: string) {
  return db.patient.findUnique({ where: { id } });
}
