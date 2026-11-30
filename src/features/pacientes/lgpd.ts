import type { Ator } from "@/features/agenda/consultas";
import { registrarAuditoria } from "@/features/auditoria/registrar";
import { pacientesDoTelefone } from "@/features/auth/otp";
import type { FeedbackTopic } from "@/generated/prisma/client";
import { diaLocal } from "@/lib/datas";
import { db, type Tx } from "@/lib/db";
import { err, ok, type Result } from "@/lib/result";
import type { ErroDeCadastro } from "./cadastro";
import { retirarAcessoDoNumero } from "./responsaveis";

// Ferramentas de LGPD do painel (RNF01): exportar, encerrar sessões, anonimizar e excluir.
// Só o admin usa; tudo fica na auditoria, sempre sem telefone.

const LIMITE_DA_EXPORTACAO = 5000;
const ENTIDADE = "Patient";

export type ExportacaoPaciente = {
  geradoEm: string;
  paciente: { id: string; nome: string | null; telefone: string | null; ativo: boolean; cadastradoEm: string };
  responsaveis: { nome: string; telefone: string }[];
  consultas: {
    inicio: string;
    fim: string;
    status: string;
    respostaDoPaciente: string | null;
  }[];
  avaliacoes: {
    diaDaConsulta: string;
    quemRespondeu: string;
    nota: number | null;
    temas: FeedbackTopic[];
    comentario: string | null;
    pediuContato: boolean;
    respondidaEm: string;
  }[];
  lembretes: {
    tipo: string;
    situacao: string;
    canal: string | null;
    previstoPara: string;
    enviadoEm: string | null;
  }[];
};

type Removidos = { sessoes: number; aparelhos: number };

type Auditavel = { actor: Ator; id: string; action: string; details?: Record<string, number> };

function auditar(tx: Tx, { actor, id, action, details }: Auditavel): Promise<void> {
  return registrarAuditoria(tx, { actorUserId: actor.userId, action, entityType: ENTIDADE, entityId: id, details });
}

/** Celular próprio e celulares dos responsáveis: todos os números que alcançam o paciente. */
async function numerosDoPaciente(tx: Tx, id: string): Promise<{ proprio: string | null; todos: string[] } | null> {
  const paciente = await tx.patient.findUnique({
    where: { id },
    select: { phone: true, anonymizedAt: true, guardians: { select: { phone: true } } },
  });
  if (!paciente) return null;
  const responsaveis = paciente.guardians.map((g) => g.phone);
  return { proprio: paciente.phone, todos: paciente.phone ? [paciente.phone, ...responsaveis] : responsaveis };
}

/**
 * Antes de apagar a identidade, cada número perde o acesso a este paciente pela regra de
 * `retirarAcessoDoNumero`: quem acompanha outros pacientes continua com eles. Depois, os códigos
 * de um número que não serve mais a ninguém são apagados, porque guardam o telefone.
 */
async function retirarTodosOsNumeros(tx: Tx, id: string, numeros: string[], agora: Date): Promise<Removidos> {
  const total: Removidos = { sessoes: 0, aparelhos: 0 };
  for (const phone of numeros) {
    const removidos = await retirarAcessoDoNumero(tx, id, phone, agora);
    total.sessoes += removidos.sessoes;
    total.aparelhos += removidos.aparelhos;
    const aindaServe = (await pacientesDoTelefone(phone, { tx, exceto: id })).length > 0;
    if (!aindaServe) await tx.otpChallenge.deleteMany({ where: { phone } });
  }
  return total;
}

function quemRespondeu(respondentKey: string, nomeDoResponsavel: string | undefined): string {
  if (respondentKey === "paciente") return "paciente";
  return nomeDoResponsavel ?? "responsável removido";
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
      guardians: { orderBy: { createdAt: "asc" } },
      appointments: { orderBy: { startsAt: "asc" }, take: LIMITE_DA_EXPORTACAO },
      reminders: { orderBy: { scheduledFor: "asc" }, take: LIMITE_DA_EXPORTACAO },
      feedbacks: {
        orderBy: { createdAt: "asc" },
        take: LIMITE_DA_EXPORTACAO,
        include: { appointment: { select: { startsAt: true } }, guardian: { select: { name: true } } },
      },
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
    responsaveis: paciente.guardians.map((responsavel) => ({ nome: responsavel.name, telefone: responsavel.phone })),
    consultas: paciente.appointments.map((consulta) => ({
      inicio: consulta.startsAt.toISOString(),
      fim: consulta.endsAt.toISOString(),
      status: consulta.status,
      respostaDoPaciente: consulta.patientResponse,
    })),
    avaliacoes: paciente.feedbacks.map((avaliacao) => ({
      diaDaConsulta: diaLocal(avaliacao.appointment.startsAt),
      quemRespondeu: quemRespondeu(avaliacao.respondentKey, avaliacao.guardian?.name),
      nota: avaliacao.rating,
      temas: avaliacao.topics,
      comentario: avaliacao.comment,
      pediuContato: avaliacao.wantsContact,
      respondidaEm: avaliacao.createdAt.toISOString(),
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

/**
 * Celular próprio perdido ou emprestado: derruba as sessões desse número (quem divide o celular
 * cai junto, porque é o mesmo aparelho) e os aparelhos inscritos por ele para este paciente.
 * Os responsáveis continuam; para eles existe "Encerrar sessões deste responsável".
 */
export async function encerrarSessoes(actor: Ator, id: string): Promise<Result<Removidos, ErroDeCadastro>> {
  if (actor.role !== "ADMIN") return err("proibido");

  return db.$transaction(async (tx) => {
    const paciente = await tx.patient.findFirst({ where: { id, anonymizedAt: null }, select: { phone: true } });
    if (!paciente?.phone) return err("nao_encontrado");

    const sessoes = await tx.session.deleteMany({ where: { kind: "PATIENT", verifiedPhone: paciente.phone } });
    const aparelhos = await tx.pushSubscription.deleteMany({ where: { patientId: id, viaPhone: paciente.phone } });
    const removidos = { sessoes: sessoes.count, aparelhos: aparelhos.count };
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
    const numeros = await numerosDoPaciente(tx, id);
    const ativo = await tx.patient.count({ where: { id, anonymizedAt: null } });
    if (!numeros || ativo === 0) return err("nao_encontrado");

    const removidos = await retirarTodosOsNumeros(tx, id, numeros.todos, agora);
    await tx.patient.update({ where: { id }, data: { name: null, phone: null, active: false, anonymizedAt: agora } });
    // Comentário é texto livre e pode citar nomes: some. Nota e temas ficam para a estatística.
    // Antes de apagar os responsáveis, para a ligação com eles sair junto.
    await tx.appointmentFeedback.updateMany({
      where: { patientId: id, comment: { not: null } },
      data: { comment: null, commentErasedAt: agora },
    });
    await tx.appointmentFeedback.updateMany({
      where: { patientId: id },
      data: { wantsContact: false, guardianId: null },
    });
    // Anonimizar é um update: o cascata do banco não roda, então responsáveis e aparelhos saem aqui.
    await tx.patientGuardian.deleteMany({ where: { patientId: id } });
    const aparelhos = await tx.pushSubscription.deleteMany({ where: { patientId: id } });
    // Consulta futura de alguém sem identidade só ocuparia a agenda.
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
      details: {
        sessoes: removidos.sessoes,
        aparelhos: removidos.aparelhos + aparelhos.count,
        consultasCanceladas: canceladas.count,
      },
    });
    return ok(undefined);
  });
}

/** Apaga o paciente e tudo ligado a ele. Sobra uma linha de auditoria, só com o id. */
export async function excluirPaciente(
  actor: Ator,
  id: string,
  agora: Date = new Date(),
): Promise<Result<void, ErroDeCadastro>> {
  if (actor.role !== "ADMIN") return err("proibido");

  return db.$transaction(async (tx) => {
    const numeros = await numerosDoPaciente(tx, id);
    if (!numeros) return err("nao_encontrado");

    // Antes do delete: as sessões saem em cascata, e a de um responsável seria apagada em vez de
    // ir para outro paciente que ele acompanha.
    await retirarTodosOsNumeros(tx, id, numeros.todos, agora);
    // Consultas, lembretes, avaliações, responsáveis, sessões e aparelhos saem junto, por cascata no banco.
    await tx.patient.delete({ where: { id } });
    await tx.auditLog.deleteMany({ where: { entityType: ENTIDADE, entityId: id } });
    await auditar(tx, { actor, id, action: "paciente.excluir" });
    return ok(undefined);
  });
}
