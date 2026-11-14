/** Envio de SMS do código de entrada. Troque a implementação pela variável SMS_PROVIDER. */
export interface SmsProvider {
  send(toE164: string, text: string): Promise<void>;
}
