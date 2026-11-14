import { err, ok, type Result } from "./result";

export type PhoneError = "incompleto" | "invalido";

const NATIONAL_LENGTH = 11;
const MOBILE_NATIONAL = /^[1-9][1-9]9\d{8}$/;
const MOBILE_E164 = /^\+55(\d{2})(9)(\d{4})(\d{4})$/;

function stripPrefixes(digits: string): string {
  if (digits.length === 13 && digits.startsWith("55")) return digits.slice(2);
  if (digits.length === 12 && digits.startsWith("0")) return digits.slice(1);
  return digits;
}

/** Aceita o celular do jeito que a pessoa digitar e devolve E.164 (+55DDDNÚMERO). */
export function parsePhoneBR(input: string): Result<string, PhoneError> {
  const digits = input.replace(/\D/g, "");
  if (digits.length === 0) return err(input.trim() === "" ? "incompleto" : "invalido");

  const national = stripPrefixes(digits);
  if (national.length < NATIONAL_LENGTH) return err("incompleto");
  if (!MOBILE_NATIONAL.test(national)) return err("invalido");
  return ok(`+55${national}`);
}

export function maskPhoneForLog(e164: string): string {
  const match = MOBILE_E164.exec(e164);
  if (!match) return "(telefone inválido)";
  return `(${match[1]}) 9****-${match[4]}`;
}

export function formatPhoneDisplay(e164: string): string {
  const match = MOBILE_E164.exec(e164);
  if (!match) return e164;
  return `(${match[1]}) ${match[2]}${match[3]}-${match[4]}`;
}

/** (62) 99999-1234, montado conforme a pessoa digita. */
export function mascararTelefone(valor: string): string {
  const digitos = valor.replace(/\D/g, "").slice(0, NATIONAL_LENGTH);
  if (digitos.length <= 2) return digitos.length === 0 ? "" : `(${digitos}`;
  if (digitos.length <= 7) return `(${digitos.slice(0, 2)}) ${digitos.slice(2)}`;
  return `(${digitos.slice(0, 2)}) ${digitos.slice(2, 7)}-${digitos.slice(7)}`;
}
