import { db } from "@/lib/db";

export const AUDITORIA_POR_PAGINA = 50;

/** Nome que o admin lê na tela; ação sem rótulo aparece com o código mesmo. */
export const ROTULO_DA_ACAO: Record<string, string> = {
  "paciente.criar": "Cadastrou paciente",
  "paciente.atualizar": "Alterou dados de paciente",
  "paciente.gerar_codigo": "Gerou código de entrada",
  "paciente.exportar": "Exportou dados de paciente",
  "paciente.encerrar_sessoes": "Encerrou sessões de paciente",
  "paciente.anonimizar": "Anonimizou paciente",
  "paciente.excluir": "Excluiu paciente",
  "consulta.criar": "Marcou consulta",
  "consulta.remarcar": "Remarcou consulta",
  "consulta.cancelar": "Cancelou consulta",
  "consulta.status": "Mudou a situação da consulta",
  "serie.criar": "Marcou série de consultas",
  "usuario.criar": "Cadastrou pessoa da equipe",
  "usuario.atualizar": "Alterou pessoa da equipe",
  "usuario.redefinirSenha": "Redefiniu senha da equipe",
  "sala.criar": "Cadastrou sala",
  "configuracoes.atualizar": "Alterou as configurações",
};

export const ROTULO_DA_ENTIDADE: Record<string, string> = {
  Patient: "Paciente",
  Appointment: "Consulta",
  AppointmentSeries: "Série",
  User: "Equipe",
  Room: "Sala",
  ClinicSettings: "Configurações",
};

/** Quem fez o quê e quando (RNF01), do mais recente para o mais antigo. */
export async function listarAuditoria(filtro: { pagina: number }) {
  const [itens, total] = await Promise.all([
    db.auditLog.findMany({
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (Math.max(filtro.pagina, 1) - 1) * AUDITORIA_POR_PAGINA,
      take: AUDITORIA_POR_PAGINA,
      include: { actor: { select: { name: true } } },
    }),
    db.auditLog.count(),
  ]);
  return { itens, total, paginas: Math.max(Math.ceil(total / AUDITORIA_POR_PAGINA), 1) };
}
