import type { Metadata } from "next";
import { Campo, CLASSES_CAMPO } from "@/components/Campo";
import { CampoTelefone } from "@/components/CampoTelefone";
import { FormularioDeAcao } from "@/components/FormularioDeAcao";
import { requireStaff } from "@/features/auth/http";
import { atualizarClinicaAction } from "@/features/configuracoes/actions";
import { obterClinica } from "@/features/configuracoes/clinica";
import { LIMITE_DO_LINK_DO_MAPA } from "@/features/configuracoes/mapa";

export const metadata: Metadata = { title: "Configurações" };

const MINUTOS_POR_HORA = 60;
const semDdi = (telefone: string): string => telefone.replace("+55", "");

export default async function PaginaConfiguracoes() {
  await requireStaff(["ADMIN"]);
  const clinica = await obterClinica();
  const antecedencias = clinica.reminderOffsetsMinutes.map((minutos) => minutos / MINUTOS_POR_HORA).join(", ");

  return (
    <div className="flex max-w-2xl flex-col gap-5">
      <h1 className="text-2xl font-bold">Configurações</h1>

      <FormularioDeAcao acao={atualizarClinicaAction} rotuloDoBotao="Salvar configurações" rotuloEnviando="Salvando…">
        <Campo
          name="nome"
          rotulo="Nome da clínica"
          ajuda="Aparece nas mensagens e no aplicativo do paciente."
          defaultValue={clinica.clinicName}
          required
        />
        <CampoTelefone
          name="telefone"
          rotulo="Telefone oficial (botão “Ligar para a clínica”)"
          valorInicial={semDdi(clinica.officialPhone)}
        />
        <CampoTelefone
          name="whatsapp"
          rotulo="WhatsApp oficial (opcional, botão “Falar no WhatsApp”)"
          valorInicial={semDdi(clinica.officialWhatsapp ?? "")}
          obrigatorio={false}
        />
        {/* Área de texto e não campo de uma linha: no celular a frase inteira não cabia e ficava cortada. */}
        <div className="flex flex-col gap-2">
          <label htmlFor="mensagemWhatsapp" className="text-lg font-bold">
            Mensagem inicial do WhatsApp (opcional)
          </label>
          <p id="mensagemWhatsapp-ajuda" className="text-base text-texto-suave">
            Texto que já vem escrito quando o paciente abre a conversa. Sem número de WhatsApp, nenhuma tela mostra
            o WhatsApp.
          </p>
          <textarea
            id="mensagemWhatsapp"
            name="mensagemWhatsapp"
            aria-describedby="mensagemWhatsapp-ajuda"
            rows={3}
            maxLength={200}
            defaultValue={clinica.whatsappGreeting ?? ""}
            className={CLASSES_CAMPO}
          />
        </div>
        <Campo
          name="antecedencias"
          rotulo="Antecedência dos lembretes, em horas"
          ajuda="Separe por vírgula. Exemplo: 24, 2 envia um lembrete 24 horas antes e outro 2 horas antes."
          defaultValue={antecedencias}
          inputMode="numeric"
          required
        />
        <Campo
          name="duracao"
          rotulo="Duração de cada consulta, em minutos"
          type="number"
          min={10}
          max={240}
          defaultValue={clinica.defaultDurationMinutes}
          required
        />
        <Campo
          name="comoChegar"
          rotulo="Como chegar à recepção (opcional)"
          ajuda="Aparece no Início do paciente, abaixo de “Venha à recepção da Fisioterapia”. Exemplo: Bloco B, térreo."
          defaultValue={clinica.receptionDirections ?? ""}
          maxLength={200}
        />
        <Campo
          name="linkDoMapa"
          rotulo="Link do Google Maps (opcional)"
          ajuda="No Google Maps, abra o local da recepção, toque em Compartilhar e cole o link aqui. Com o link, o Início do paciente mostra o botão “Ver no Maps”."
          defaultValue={clinica.mapsUrl ?? ""}
          type="url"
          inputMode="url"
          maxLength={LIMITE_DO_LINK_DO_MAPA}
        />
        <Campo
          name="diasDeSessao"
          rotulo="Dias sem abrir o aplicativo até pedir um novo código"
          ajuda="Se o paciente ficar esse tempo sem abrir o aplicativo, a recepção precisa gerar um novo código para ele."
          type="number"
          min={1}
          max={365}
          defaultValue={clinica.patientSessionDays}
          required
        />
      </FormularioDeAcao>
    </div>
  );
}
