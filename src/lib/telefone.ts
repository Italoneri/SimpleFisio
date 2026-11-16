import { err, ok, type Result } from "./result";

export type PhoneError = "incompleto" | "invalido";

const NATIONAL_LENGTH = 11;
const LANDLINE_LENGTH = 10;
const MOBILE_NATIONAL = /^[1-9][1-9]9\d{8}$/;
const LANDLINE_NATIONAL = /^[1-9][1-9][2-5]\d{7}$/;
const MOBILE_E164 = /^\+55(\d{2})(9)(\d{4})(\d{4})$/;
const BR_E164 = /^\+55(\d{2})(\d{4,5})(\d{4})$/;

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

function stripClinicPrefixes(digits: string): string {
  const comZero = digits.startsWith("0") && digits.length > LANDLINE_LENGTH;
  if (comZero) return digits.slice(1);
  const comDdi = digits.startsWith("55") && digits.length > NATIONAL_LENGTH;
  return comDdi ? digits.slice(2) : digits;
}

/** Telefone oficial da clínica: pode ser fixo (recepção) ou celular. O do paciente é sempre celular. */
export function parseClinicPhoneBR(input: string): Result<string, PhoneError> {
  const national = stripClinicPrefixes(input.replace(/\D/g, ""));
  if (national.length < LANDLINE_LENGTH) return err("incompleto");
  if (!MOBILE_NATIONAL.test(national) && !LANDLINE_NATIONAL.test(national)) return err("invalido");
  return ok(`+55${national}`);
}

export function maskPhoneForLog(e164: string): string {
  const match = MOBILE_E164.exec(e164);
  if (!match) return "(telefone inválido)";
  return `(${match[1]}) 9****-${match[4]}`;
}

export function formatPhoneDisplay(e164: string): string {
  const match = BR_E164.exec(e164);
  if (!match) return e164;
  return `(${match[1]}) ${match[2]}-${match[3]}`;
}

/** Tira o que muita gente digita antes do DDD: o zero ("062…") e o código do país ("+55 62…"). */
function digitosNacionais(valor: string): string {
  const digitos = valor.replace(/\D/g, "");
  const semZero = digitos.startsWith("0") ? digitos.slice(1) : digitos;
  const comDdi = semZero.startsWith("55") && semZero.length > NATIONAL_LENGTH;
  return comDdi ? semZero.slice(2) : semZero;
}

/** (62) 99999-1234 ou, para telefone fixo, (62) 3946-1000, montado conforme a pessoa digita. */
export function mascararTelefone(valor: string): string {
  const nacionais = digitosNacionais(valor);
  const ehFixo = /^[2-5]$/.test(nacionais.charAt(2));
  const digitos = nacionais.slice(0, ehFixo ? LANDLINE_LENGTH : NATIONAL_LENGTH);
  const fimDoPrefixo = ehFixo ? 6 : 7;

  if (digitos.length <= 2) return digitos.length === 0 ? "" : `(${digitos}`;
  if (digitos.length <= fimDoPrefixo) return `(${digitos.slice(0, 2)}) ${digitos.slice(2)}`;
  return `(${digitos.slice(0, 2)}) ${digitos.slice(2, fimDoPrefixo)}-${digitos.slice(fimDoPrefixo)}`;
}
