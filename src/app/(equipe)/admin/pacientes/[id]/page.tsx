import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { classesBotaoPequeno } from "@/components/Botao";
import { Campo } from "@/components/Campo";
import { CampoTelefone } from "@/components/CampoTelefone";
import { FormularioDeAcao } from "@/components/FormularioDeAcao";
import { requireStaff } from "@/features/auth/http";
import { clinicCodeStatus } from "@/features/auth/otp";
import {
  adicionarResponsavelAction,
  atualizarPacienteAction,
  atualizarResponsavelAction,
  gerarCodigoAction,
} from "@/features/pacientes/actions";
import { buscarPaciente, lembretesAtivadosEm } from "@/features/pacientes/cadastro";
import { AJUDA_DOS_LEMBRETES, SituacaoDosLembretes } from "@/components/SituacaoDosLembretes";
import { listarResponsaveis, MAX_RESPONSAVEIS } from "@/features/pacientes/responsaveis";
import { formatDiaEHora } from "@/lib/datas";
import { formatPhoneDisplay } from "@/lib/telefone";

export const metadata: Metadata = { title: "Paciente" };

const semDdi = (telefone: string | null): string => (telefone ?? "").replace("+55", "");

type Ferramenta = {
  rotulo: string;
  caminho: string;
  variante: "secundario" | "perigo";
  explicacao: string;
  precisaDeCelular?: boolean;
};

const FERRAMENTAS: readonly Ferramenta[] = [
  {
    rotulo: "Exportar dados (JSON)",
    caminho: "exportar",
    variante: "secundario",
    explicacao: "Baixa tudo o que a clínica guarda sobre o paciente e os responsáveis, para entregar se pedirem.",
  },
  {
    rotulo: "Encerrar sessões",
    caminho: "privacidade/encerrar-sessoes",
    variante: "secundario",
    explicacao:
      "Sai da conta nos aparelhos do celular próprio do paciente. Use se o celular foi perdido ou emprestado. Os responsáveis continuam.",
    precisaDeCelular: true,
  },
  {
    rotulo: "Anonimizar",
    caminho: "privacidade/anonimizar",
    variante: "perigo",
    explicacao: "Apaga o nome, o celular e os responsáveis, e mantém as consultas passadas, sem identificação.",
  },
  {
    rotulo: "Excluir de vez",
    caminho: "privacidade/excluir",
    variante: "perigo",
    explicacao: "Apaga o paciente, os responsáveis e todas as consultas.",
  },
];

type Numero = { para: string; rotulo: string; phone: string };

/** Código de entrada de um número: diz se há código ativo e deixa gerar outro, sem mostrar o atual. */
async function CodigoDoNumero({ patientId, numero }: { patientId: string; numero: Numero }) {
  const ativo = await clinicCodeStatus(numero.phone);
  return (
    <li className="flex flex-col gap-2 border-t-2 border-borda pt-3 first:border-t-0 first:pt-0">
      <p className="font-bold">
        {numero.rotulo} · {formatPhoneDisplay(numero.phone)}
      </p>
      <p>{ativo ? `Há um código ativo, válido até ${formatDiaEHora(ativo.expiresAt)}.` : "Nenhum código ativo."}</p>
      <FormularioDeAcao
        acao={gerarCodigoAction}
        rotuloDoBotao="Gerar novo código"
        rotuloEnviando="Gerando…"
        variante="secundario"
      >
        <input type="hidden" name="id" value={patientId} />
        <input type="hidden" name="para" value={numero.para} />
      </FormularioDeAcao>
    </li>
  );
}

function CodigosDeEntrada({ patientId, ativo, numeros }: { patientId: string; ativo: boolean; numeros: Numero[] }) {
  return (
    <section aria-labelledby="codigo" className="flex flex-col gap-3 rounded-xl border-2 border-borda p-4">
      <h2 id="codigo" className="text-lg font-bold">
        Códigos de entrada
      </h2>
      <p>
        Cada pessoa digita o próprio celular no aplicativo e depois o código daquele número. O código vale por 24
        horas, só uma vez. Quem divide o mesmo número usa o mesmo código. Não dá para ver de novo um código já
        gerado: se a pessoa perdeu, gere outro e o anterior deixa de valer.
      </p>
      {ativo ? (
        <ul className="flex flex-col gap-3">
          {numeros.map((numero) => (
            <CodigoDoNumero key={numero.para} patientId={patientId} numero={numero} />
          ))}
        </ul>
      ) : (
        <p className="font-bold">Paciente inativo não recebe código.</p>
      )}
    </section>
  );
}

type Responsavel = { id: string; name: string; phone: string };

function Responsaveis({ patientId, responsaveis }: { patientId: string; responsaveis: Responsavel[] }) {
  return (
    <section aria-labelledby="responsaveis" className="flex flex-col gap-4 rounded-xl border-2 border-borda p-4">
      <h2 id="responsaveis" className="text-lg font-bold">
        Responsáveis
      </h2>
      <p>
        Familiar ou cuidador que vê as consultas e recebe os avisos do paciente (até {MAX_RESPONSAVEIS}). Cadastre o
        responsável só com a autorização do paciente ou do responsável legal.
      </p>
      {responsaveis.length === 0 ? <p>Nenhum responsável cadastrado.</p> : null}
      <ul className="flex flex-col gap-5">
        {responsaveis.map((responsavel) => (
          <li key={responsavel.id} className="flex flex-col gap-3 border-t-2 border-borda pt-4 first:border-t-0 first:pt-0">
            <h3 className="font-bold">{responsavel.name}</h3>
            <FormularioDeAcao acao={atualizarResponsavelAction} rotuloDoBotao="Salvar responsável" rotuloEnviando="Salvando…">
              <input type="hidden" name="id" value={patientId} />
              <input type="hidden" name="responsavel" value={responsavel.id} />
              <Campo
                name="nome"
                id={`responsavel-${responsavel.id}-nome`}
                rotulo={`Nome do responsável ${responsavel.name}`}
                defaultValue={responsavel.name}
                autoComplete="off"
                required
              />
              <CampoTelefone
                id={`responsavel-${responsavel.id}-telefone`}
                rotulo={`Celular do responsável ${responsavel.name}`}
                valorInicial={semDdi(responsavel.phone)}
              />
            </FormularioDeAcao>
            <div className="flex flex-wrap gap-2">
              <Link
                href={`/admin/pacientes/${patientId}/responsaveis/${responsavel.id}/encerrar`}
                className={classesBotaoPequeno("secundario")}
              >
                Encerrar sessões deste responsável<span className="sr-only">: {responsavel.name}</span>
              </Link>
              <Link
                href={`/admin/pacientes/${patientId}/responsaveis/${responsavel.id}/remover`}
                className={classesBotaoPequeno("perigo")}
              >
                Remover responsável<span className="sr-only">: {responsavel.name}</span>
              </Link>
            </div>
          </li>
        ))}
      </ul>
      {responsaveis.length < MAX_RESPONSAVEIS ? (
        <div className="flex flex-col gap-3 border-t-2 border-borda pt-4">
          <h3 className="font-bold">Adicionar responsável</h3>
          <p>Ao adicionar, aparece o código de entrada do celular do responsável.</p>
          <FormularioDeAcao acao={adicionarResponsavelAction} rotuloDoBotao="Adicionar responsável" rotuloEnviando="Adicionando…">
            <input type="hidden" name="id" value={patientId} />
            <Campo name="nome" id="novo-responsavel-nome" rotulo="Nome do novo responsável" autoComplete="off" required />
            <CampoTelefone id="novo-responsavel-telefone" rotulo="Celular do novo responsável" />
          </FormularioDeAcao>
        </div>
      ) : null}
    </section>
  );
}

function Privacidade({ patientId, temCelular }: { patientId: string; temCelular: boolean }) {
  const ferramentas = FERRAMENTAS.filter((ferramenta) => temCelular || !ferramenta.precisaDeCelular);
  return (
    <section aria-labelledby="privacidade" className="flex flex-col gap-3 rounded-xl border-2 border-borda p-4">
      <h2 id="privacidade" className="text-lg font-bold">
        Privacidade (LGPD)
      </h2>
      {temCelular ? null : (
        <p>Sem celular próprio: para tirar a conta de um aparelho, use “Encerrar sessões deste responsável”.</p>
      )}
      <ul className="flex flex-col gap-4">
        {ferramentas.map((ferramenta) => (
          <li key={ferramenta.rotulo} className="flex flex-col items-start gap-1">
            {/* O arquivo é baixado por uma rota, não por uma página: por isso <a>, e não <Link>. */}
            <a href={`/admin/pacientes/${patientId}/${ferramenta.caminho}`} className={classesBotaoPequeno(ferramenta.variante)}>
              {ferramenta.rotulo}
            </a>
            <span>{ferramenta.explicacao}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default async function PaginaPaciente({ params }: PageProps<"/admin/pacientes/[id]">) {
  await requireStaff(["ADMIN"]);
  const { id } = await params;
  const paciente = await buscarPaciente(id);
  if (!paciente) notFound();

  if (paciente.anonymizedAt) {
    return (
      <div className="flex max-w-2xl flex-col gap-4">
        <h1 className="text-2xl font-bold">Paciente anonimizado</h1>
        <p>O nome e o celular deste paciente foram apagados. As consultas ficaram, sem identificação.</p>
        <p>
          <Link href={`/admin/pacientes/${paciente.id}/privacidade/excluir`} className={classesBotaoPequeno("perigo")}>
            Excluir de vez
          </Link>
        </p>
        <Link href="/admin/pacientes" className="font-bold text-primaria-forte underline inline-flex min-h-11 items-center">
          Voltar para pacientes
        </Link>
      </div>
    );
  }

  const [responsaveis, ativadoEm] = await Promise.all([
    listarResponsaveis(paciente.id),
    lembretesAtivadosEm(paciente.id),
  ]);
  const numeros: Numero[] = [
    ...(paciente.phone ? [{ para: "paciente", rotulo: "Celular do paciente", phone: paciente.phone }] : []),
    ...responsaveis.map((r) => ({ para: r.id, rotulo: `Responsável: ${r.name}`, phone: r.phone })),
  ];

  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <h1 className="text-2xl font-bold">{paciente.name}</h1>
      <div className="flex flex-col gap-1">
        <p>
          Lembretes no celular: <SituacaoDosLembretes ativadoEm={ativadoEm} />
        </p>
        <p className="text-texto-suave">{AJUDA_DOS_LEMBRETES}</p>
      </div>

      <section aria-labelledby="dados" className="flex flex-col gap-3 rounded-xl border-2 border-borda p-4">
        <h2 id="dados" className="text-lg font-bold">
          Dados do paciente
        </h2>
        <p>
          Se o celular mudar, o número antigo perde o acesso a este paciente e o paciente precisa entrar de novo com o
          número novo. O celular pode ficar vazio se houver responsável.
        </p>
        <FormularioDeAcao acao={atualizarPacienteAction} rotuloDoBotao="Salvar" rotuloEnviando="Salvando…">
          <input type="hidden" name="id" value={paciente.id} />
          <Campo name="nome" rotulo="Nome completo" defaultValue={paciente.name ?? ""} autoComplete="off" required />
          <CampoTelefone rotulo="Celular com DDD" valorInicial={semDdi(paciente.phone)} obrigatorio={false} />
        </FormularioDeAcao>
      </section>

      <CodigosDeEntrada patientId={paciente.id} ativo={paciente.active} numeros={numeros} />
      <Responsaveis patientId={paciente.id} responsaveis={responsaveis} />
      <Privacidade patientId={paciente.id} temCelular={paciente.phone !== null} />

      <Link href="/admin/pacientes" className="font-bold text-primaria-forte underline inline-flex min-h-11 items-center">
        Voltar para pacientes
      </Link>
    </div>
  );
}
