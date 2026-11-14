import type { z } from "zod";

/** Resposta de uma Server Action para o formulário que a chamou. */
export type EstadoFormulario = { erro?: string; aviso?: string };

export type AcaoDeFormulario = (anterior: EstadoFormulario, formData: FormData) => Promise<EstadoFormulario>;

export function texto(formData: FormData, campo: string): string {
  const valor = formData.get(campo);
  return typeof valor === "string" ? valor.trim() : "";
}

export function textos(formData: FormData, campo: string): string[] {
  return formData.getAll(campo).filter((valor): valor is string => typeof valor === "string");
}

/** Primeira mensagem de erro de validação, já escrita para a pessoa que preencheu. */
export function primeiroErro(erro: z.ZodError): string {
  return erro.issues[0]?.message ?? "Confira os campos e tente de novo.";
}
