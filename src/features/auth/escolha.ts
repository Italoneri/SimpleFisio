import type { PacienteDoNumero } from "./otp";

export type OpcaoDaEscolha = { id: string; rotulo: string };

/**
 * Botões da tela "Quem é você?". Primeiro nome, ou o nome completo quando o primeiro nome se repete
 * (comum para o cuidador de muitos pacientes), e "— você acompanha" para quem o número acompanha.
 */
export function rotulosDaEscolha(pacientes: readonly PacienteDoNumero[]): OpcaoDaEscolha[] {
  const repetidos = new Set(
    pacientes
      .map((p) => p.firstName)
      .filter((nome, indice, nomes) => nomes.indexOf(nome) !== indice),
  );
  return pacientes.map((p) => {
    const nome = repetidos.has(p.firstName) ? p.fullName : p.firstName;
    return { id: p.id, rotulo: p.acompanha ? `${nome} — você acompanha` : nome };
  });
}

export function tituloDaEscolha(pacientes: readonly PacienteDoNumero[]): string {
  return pacientes.some((p) => p.acompanha) ? "De quem você quer ver as consultas?" : "Quem é você?";
}
