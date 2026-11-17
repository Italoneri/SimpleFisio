import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { classesBotaoPequeno } from "@/components/Botao";
import { Campo } from "@/components/Campo";
import { CampoTelefone } from "@/components/CampoTelefone";
import { FormularioDeAcao } from "@/components/FormularioDeAcao";
import { requireStaff } from "@/features/auth/http";
import { clinicCodeStatus } from "@/features/auth/otp";
import { atualizarPacienteAction, gerarCodigoAction } from "@/features/pacientes/actions";
import { buscarPaciente } from "@/features/pacientes/cadastro";
import { formatDiaEHora } from "@/lib/datas";

export const metadata: Metadata = { title: "Paciente" };

const FERRAMENTAS = [
  {
    rotulo: "Exportar dados (JSON)",
    caminho: "exportar",
    variante: "secundario",
    explicacao: "Baixa tudo o que a clínica guarda sobre o paciente, para entregar a ele se pedir.",
  },
  {
    rotulo: "Encerrar sessões",
    caminho: "privacidade/encerrar-sessoes",
    variante: "secundario",
    explicacao: "Sai da conta em todos os aparelhos. Use se o celular foi perdido ou emprestado.",
  },
  {
    rotulo: "Anonimizar",
    caminho: "privacidade/anonimizar",
    variante: "perigo",
    explicacao: "Apaga o nome e o celular e mantém as consultas passadas, sem identificação.",
  },
  {
    rotulo: "Excluir de vez",
    caminho: "privacidade/excluir",
    variante: "perigo",
    explicacao: "Apaga o paciente e todas as consultas dele.",
  },
] as const;

async function CodigoDeEntrada({ paciente }: { paciente: { id: string; phone: string | null; active: boolean } }) {
  const ativo = paciente.phone ? await clinicCodeStatus(paciente.phone) : null;

  return (
    <section aria-labelledby="codigo" className="flex flex-col gap-3 rounded-xl border-2 border-borda p-4">
      <h2 id="codigo" className="text-lg font-bold">
        Código de entrada
      </h2>
      <p>
        O paciente digita o celular no aplicativo e depois este código. O código vale por 24 horas, só uma vez, para
        este celular. Quem divide o mesmo número usa o mesmo código.
      </p>
      {paciente.active ? (
        <>
          <p className="font-bold">
            {ativo ? `Há um código ativo, válido até ${formatDiaEHora(ativo.expiresAt)}.` : "Nenhum código ativo."}
          </p>
          <p>Não dá para ver de novo um código já gerado. Se o paciente perdeu, gere outro: o anterior deixa de valer.</p>
          <FormularioDeAcao
            acao={gerarCodigoAction}
            rotuloDoBotao="Gerar novo código"
            rotuloEnviando="Gerando…"
            variante="secundario"
          >
            <input type="hidden" name="id" value={paciente.id} />
          </FormularioDeAcao>
        </>
      ) : (
        <p className="font-bold">Paciente inativo não recebe código.</p>
      )}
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

  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <h1 className="text-2xl font-bold">{paciente.name}</h1>

      <section aria-labelledby="dados" className="flex flex-col gap-3 rounded-xl border-2 border-borda p-4">
        <h2 id="dados" className="text-lg font-bold">
          Dados do paciente
        </h2>
        <p>Se o celular mudar, o paciente precisa entrar de novo no aplicativo com o número novo.</p>
        <FormularioDeAcao acao={atualizarPacienteAction} rotuloDoBotao="Salvar" rotuloEnviando="Salvando…">
          <input type="hidden" name="id" value={paciente.id} />
          <Campo name="nome" rotulo="Nome completo" defaultValue={paciente.name ?? ""} autoComplete="off" required />
          <CampoTelefone rotulo="Celular com DDD" valorInicial={(paciente.phone ?? "").replace("+55", "")} />
        </FormularioDeAcao>
      </section>

      <CodigoDeEntrada paciente={paciente} />

      <section aria-labelledby="privacidade" className="flex flex-col gap-3 rounded-xl border-2 border-borda p-4">
        <h2 id="privacidade" className="text-lg font-bold">
          Privacidade (LGPD)
        </h2>
        <ul className="flex flex-col gap-4">
          {FERRAMENTAS.map((ferramenta) => (
            <li key={ferramenta.rotulo} className="flex flex-col items-start gap-1">
              {/* O arquivo é baixado por uma rota, não por uma página: por isso <a>, e não <Link>. */}
              <a
                href={`/admin/pacientes/${paciente.id}/${ferramenta.caminho}`}
                className={classesBotaoPequeno(ferramenta.variante)}
              >
                {ferramenta.rotulo}
              </a>
              <span>{ferramenta.explicacao}</span>
            </li>
          ))}
        </ul>
      </section>

      <Link href="/admin/pacientes" className="font-bold text-primaria-forte underline inline-flex min-h-11 items-center">
        Voltar para pacientes
      </Link>
    </div>
  );
}
