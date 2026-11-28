import { formatDiaMesNumerico } from "@/lib/datas";

export const AJUDA_DOS_LEMBRETES =
  "Ativado quer dizer que o paciente ou um responsável ligou os lembretes. Se desligar as notificações ou desinstalar o app, o registro continua até um envio falhar. No iPhone só funciona com o app na tela inicial.";

/** "Ativado em 12/11" ou "Não ativado", para a recepção saber para quem ligar. */
export function SituacaoDosLembretes({ ativadoEm }: { ativadoEm: Date | null }) {
  return ativadoEm ? (
    <strong>Ativado em {formatDiaMesNumerico(ativadoEm)}</strong>
  ) : (
    <strong className="text-perigo">Não ativado</strong>
  );
}
