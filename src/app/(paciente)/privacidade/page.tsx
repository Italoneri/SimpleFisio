import type { Metadata } from "next";
import { BotaoLink } from "@/components/Botao";
import { CascaPublica } from "@/components/CascaPublica";
import { obterClinica } from "@/features/configuracoes/clinica";
import { formatPhoneDisplay } from "@/lib/telefone";

export const metadata: Metadata = { title: "Privacidade" };

/** Página pública, em linguagem simples (RNF01): o que guardamos, por quê e como pedir exclusão. */
export default async function PaginaPrivacidade() {
  const clinica = await obterClinica();

  return (
    <CascaPublica>
      <h1 className="text-3xl font-bold">Privacidade</h1>

      <section aria-labelledby="o-que" className="flex flex-col gap-3">
        <h2 id="o-que" className="text-2xl font-bold">
          O que a clínica guarda sobre você
        </h2>
        <p className="text-lg">Guardamos só o necessário para marcar e lembrar suas consultas:</p>
        <ul className="flex list-disc flex-col gap-2 pl-6 text-lg">
          <li>do paciente: nome e celular;</li>
          <li>do responsável (opcional): nome e celular;</li>
          <li>os dias e horários das consultas;</li>
          <li>
            as avaliações das consultas, se você quiser responder: a nota, os assuntos marcados e o que você
            escrever.
          </li>
          <li>se a consulta foi realizada, se o paciente faltou ou se foi cancelada.</li>
        </ul>
      </section>

      <section aria-labelledby="responsavel" className="flex flex-col gap-3">
        <h2 id="responsavel" className="text-2xl font-bold">
          Responsável
        </h2>
        <p className="text-lg">
          Um familiar ou cuidador pode ser cadastrado como responsável, só com a autorização do paciente ou do
          responsável legal. Ele vê as consultas do paciente no aplicativo e recebe os mesmos avisos. Para tirar um
          responsável, fale com a recepção.
        </p>
      </section>

      <section aria-labelledby="nao-guarda" className="flex flex-col gap-3">
        <h2 id="nao-guarda" className="text-2xl font-bold">
          O que este aplicativo não guarda
        </h2>
        <p className="text-lg">
          Não guardamos CPF, endereço, data de nascimento, e-mail nem dados de banco. Não pedimos nada sobre
          sua saúde, seu tratamento ou seus exames. Se você escrever algo na avaliação, o texto é apagado
          depois de 12 meses.
        </p>
      </section>

      <section aria-labelledby="por-que" className="flex flex-col gap-3">
        <h2 id="por-que" className="text-2xl font-bold">
          Para que usamos
        </h2>
        <p className="text-lg">
          O celular serve para entrar no aplicativo com o código que a recepção entrega e para receber os
          lembretes de consulta. Seus dados não são vendidos nem passados para outras empresas.
        </p>
      </section>

      <section aria-labelledby="apagar" className="flex flex-col gap-3">
        <h2 id="apagar" className="text-2xl font-bold">
          Como pedir para ver ou apagar seus dados
        </h2>
        <p className="text-lg">
          Você pode pedir uma cópia dos seus dados ou pedir para apagar tudo. É só falar com a recepção,
          pessoalmente ou pelo telefone <strong>{formatPhoneDisplay(clinica.officialPhone)}</strong>.
        </p>
      </section>

      <BotaoLink href="/" variante="secundario">
        Voltar
      </BotaoLink>
    </CascaPublica>
  );
}
