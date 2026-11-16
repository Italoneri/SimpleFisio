import type { Ator } from "@/features/agenda/consultas";
import { registrarAuditoria } from "@/features/auditoria/registrar";
import { db, type Tx } from "@/lib/db";
import { err, ok, type Result } from "@/lib/result";
import type { ErroDeCadastro } from "./cadastro";

// Ferramentas de LGPD do painel (RNF01): exportar, encerrar sessões, anonimizar e excluir.
// Só o admin usa; tudo fica na auditoria, sempre sem telefone.

const LIMITE_DA_EXPORTACAO = 5000;
const ENTIDADE = "Patient";

export type ExportacaoPaciente = {
  geradoEm: string;
  paciente: { id: string; nome: string | null; telefone: string | null; ativo: boolean; cadastradoEm: string };
  consultas: {
    inicio: string;
    fim: string;
    status: string;
    respostaDoPaciente: string | null;
    profissional: string;
    sala: string | null;
  }[];
  lembretes: {
    tipo: string;
    situacao: string;
    canal: string | null;
    previstoPara: string;
    enviadoEm: string | null;
  }[];
};

type Auditavel = { actor: Ator; id: string; action: string; details?: Record<string, number> };

function auditar(tx: Tx, { actor, id, action, details }: Auditavel): Promise<void> {
  return registrarAuditoria(tx, { actorUserId: actor.userId, action, entityType: ENTIDADE, entityId: id, details });
}

/** Sessões e aparelhos inscritos: tudo o que deixa alguém ver ou receber dados do paciente. */
async function removerAcessos(
  tx: Tx,
  patientId: string,
  celularCompartilhado: string | null = null,
): Promise<{ sessoes: number; aparelhos: number }> {
  // Sessão de outra pessoa no mesmo celular pode "Trocar de pessoa" sem novo código; cai junto.
  const doMesmoCelular = celularCompartilhado ? [{ verifiedPhone: celularCompartilhado }] : [];
  const sessoes = await tx.session.deleteMany({ where: { OR: [{ patientId }, ...doMesmoCelular] } });
  const aparelhos = await tx.pushSubscription.deleteMany({ where: { patientId } });
  return { sessoes: sessoes.count, aparelhos: aparelhos.count };
}

async function removerCodigosDeEntrada(tx: Tx, phone: string | null): Promise<void> {
  if (phone) await tx.otpChallenge.deleteMany({ where: { phone } });
}

export async function exportarPaciente(
  actor: Ator,
  id: string,
  agora: Date = new Date(),
): Promise<Result<ExportacaoPaciente, ErroDeCadastro>> {
  if (actor.role !== "ADMIN") return err("proibido");

  const paciente = await db.patient.findFirst({
    where: { id, anonymizedAt: null },
    include: {
      appointments: {
        orderBy: { startsAt: "asc" },
        take: LIMITE_DA_EXPORTACAO,
        include: { professional: { select: { name: true } }, room: { select: { name: true } } },
      },
      reminders: { orderBy: { scheduledFor: "asc" }, take: LIMITE_DA_EXPORTACAO },
    },
  });
  if (!paciente) return err("nao_encontrado");

  await auditar(db, { actor, id, action: "paciente.exportar" });
  return ok({
    geradoEm: agora.toISOString(),
    paciente: {
      id: paciente.id,
      nome: paciente.name,
      telefone: paciente.phone,
      ativo: paciente.active,
      cadastradoEm: paciente.createdAt.toISOString(),
    },
    consultas: paciente.appointments.map((consulta) => ({
      inicio: consulta.startsAt.toISOString(),
      fim: consulta.endsAt.toISOString(),
      status: consulta.status,
      respostaDoPaciente: consulta.patientResponse,
      profissional: consulta.professional.name,
      sala: consulta.room?.name ?? null,
    })),
    lembretes: paciente.reminders.map((lembrete) => ({
      tipo: lembrete.kind,
      situacao: lembrete.status,
      canal: lembrete.channel,
      previstoPara: lembrete.scheduledFor.toISOString(),
      enviadoEm: lembrete.sentAt?.toISOString() ?? null,
    })),
  });
}

/** Derruba o acesso em todos os aparelhos (celular perdido ou emprestado). O cadastro continua. */
export async function encerrarSessoes(
  actor: Ator,
  id: string,
): Promise<Result<{ sessoes: number; aparelhos: number }, ErroDeCadastro>> {
  if (actor.role !== "ADMIN") return err("proibido");

  return db.$transaction(async (tx) => {
    const paciente = await tx.patient.findFirst({ where: { id, anonymizedAt: null }, select: { phone: true } });
    if (!paciente) return err("nao_encontrado");

    const removidos = await removerAcessos(tx, id, paciente.phone);
    await auditar(tx, { actor, id, action: "paciente.encerrar_sessoes", details: removidos });
    return ok(removidos);
  });
}

/** Apaga a identidade e mantém as consultas passadas, sem nome, para a estatística de faltas. */
export async function anonimizarPaciente(
  actor: Ator,
  id: string,
  agora: Date = new Date(),
): Promise<Result<void, ErroDeCadastro>> {
  if (actor.role !== "ADMIN") return err("proibido");

  return db.$transaction(async (tx) => {
    const paciente = await tx.patient.findFirst({ where: { id, anonymizedAt: null }, select: { phone: true } });
    if (!paciente) return err("nao_encontrado");

    await tx.patient.update({ where: { id }, data: { name: null, phone: null, active: false, anonymizedAt: agora } });
    const removidos = await removerAcessos(tx, id);
    await removerCodigosDeEntrada(tx, paciente.phone);
    // Consulta futura de alguém sem identidade só ocuparia o horário do profissional.
    const canceladas = await tx.appointment.updateMany({
      where: { patientId: id, startsAt: { gt: agora }, status: { in: ["AGENDADA", "CONFIRMADA"] } },
      data: { status: "CANCELADA" },
    });
    // As linhas antigas guardavam o telefone mascarado; depois de anonimizar, nem isso fica.
    await tx.auditLog.updateMany({ where: { entityType: ENTIDADE, entityId: id }, data: { details: {} } });
    await auditar(tx, {
      actor,
      id,
      action: "paciente.anonimizar",
      details: { ...removidos, consultasCanceladas: canceladas.count },
    });
    return ok(undefined);
  });
}

/** Apaga o paciente e tudo ligado a ele. Sobra uma linha de auditoria, só com o id. */
export async function excluirPaciente(actor: Ator, id: string): Promise<Result<void, ErroDeCadastro>> {
  if (actor.role !== "ADMIN") return err("proibido");

  return db.$transaction(async (tx) => {
    const paciente = await tx.patient.findUnique({ where: { id }, select: { phone: true } });
    if (!paciente) return err("nao_encontrado");

    await removerCodigosDeEntrada(tx, paciente.phone);
    // Consultas, lembretes, sessões e aparelhos saem junto, por cascata no banco.
    await tx.patient.delete({ where: { id } });
    await tx.auditLog.deleteMany({ where: { entityType: ENTIDADE, entityId: id } });
    await auditar(tx, { actor, id, action: "paciente.excluir" });
    return ok(undefined);
  });
}
