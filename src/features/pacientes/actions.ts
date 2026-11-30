"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireStaff } from "@/features/auth/http";
import type { CodigoEmitido } from "@/features/auth/otp";
import { formatDiaEHora } from "@/lib/datas";
import { primeiroErro, texto, type EstadoFormulario } from "@/lib/formulario";
import { parsePhoneBR } from "@/lib/telefone";
import {
  atualizarPaciente,
  criarPaciente,
  gerarCodigoDeAcesso,
  type CodigoGerado,
  type CodigosDoCadastro,
  type ErroDeCodigo,
  type ErroDePaciente,
  type ParaQuem,
} from "./cadastro";
import { anonimizarPaciente, encerrarSessoes, excluirPaciente } from "./lgpd";
import { MAX_RESPONSAVEIS } from "./limiteDeResponsaveis";
import {
  adicionarResponsavel,
  atualizarResponsavel,
  encerrarSessoesDoResponsavel,
  removerResponsavel,
  type CodigosDosResponsaveis,
  type CodigoSeparado,
  type DadosDoResponsavel,
  type ErroDeResponsavel,
} from "./responsaveis";

const nome = z
  .string()
  .min(2, "Digite o nome do paciente.")
  .max(80, "O nome está muito longo (máximo de 80 letras).");

const nomeDoResponsavel = z
  .string()
  .min(2, "Digite o nome do responsável.")
  .max(80, "O nome do responsável está muito longo (máximo de 80 letras).");

const ERRO_TELEFONE = "Confira o celular: DDD e número, por exemplo (62) 99999-1234.";

const NAO_ENCONTRADO = "Paciente não encontrado. Volte para a lista de pacientes.";

const ERRO_DE_RESPONSAVEL: Record<ErroDeResponsavel, string> = {
  proibido: "Você não tem permissão para fazer isso.",
  nao_encontrado: "Responsável não encontrado. Atualize a página.",
  sem_contato: "O paciente precisa ter celular próprio ou pelo menos um responsável.",
  limite: `Cada paciente pode ter até ${MAX_RESPONSAVEIS} responsáveis.`,
  mesmo_numero_do_paciente: "Este número já é o do paciente.",
  ja_cadastrado: "Este responsável já está cadastrado.",
};

const ERRO_DE_PACIENTE: Record<ErroDePaciente, string> = { ...ERRO_DE_RESPONSAVEL, nao_encontrado: NAO_ENCONTRADO };

// No iPhone, o aplicativo instalado não divide o login com o Safari, e o código é de uso único:
// quem entra pelo Safari e só depois instala precisaria de um código novo.
const ROTEIRO_DA_RECEPCAO = [
  "1) Peça para o paciente instalar o aplicativo na tela inicial.",
  "2) Peça para abrir o aplicativo pelo ícone.",
  "3) Só então digitar o celular e o código.",
] as const;

const legivel = (code: string): string => `${code.slice(0, 3)} ${code.slice(3)}`;

type Frase = { texto: string; codigo: CodigoEmitido };

const frase = (rotulo: string, codigo: CodigoEmitido): Frase => ({ texto: `${rotulo}: ${legivel(codigo.code)}.`, codigo });

const ENTRAR_DE_NOVO = " Se já estava conectado(a), precisa entrar de novo com esse código.";

function fraseDoSeparado({ nome, codigo, sessoesEncerradas }: CodigoSeparado): Frase {
  const { texto } = frase(`${nome} tem outro cadastro na clínica e usa um código só dele(a)`, codigo);
  return { texto: sessoesEncerradas ? `${texto}${ENTRAR_DE_NOVO}` : texto, codigo };
}

/**
 * A recepção só vê os códigos aqui, uma vez. Depois disso, só gerando outros. Os códigos de uma
 * vez vencem no mesmo instante: uma validade só. Uma linha por código e uma por passo do roteiro;
 * com um código só, a validade vai na mesma linha dele.
 */
function avisoDosCodigos(frases: readonly Frase[], depoisDaValidade = ""): string {
  const [primeira, ...demais] = frases;
  if (!primeira) return "";
  const validade = formatDiaEHora(primeira.codigo.expiresAt);
  const linhasDosCodigos =
    demais.length === 0
      ? [`${primeira.texto} Vale até ${validade}.`]
      : [...frases.map((f) => f.texto), `Valem até ${validade}.`];
  return [...linhasDosCodigos, depoisDaValidade, ...ROTEIRO_DA_RECEPCAO]
    .filter((linha) => linha !== "")
    .join("\n");
}

const avisoDoCodigo = (codigo: CodigoEmitido): string => avisoDosCodigos([frase("Código de entrada", codigo)]);

const frasesDosResponsaveis = (rotulo: string, { compartilhado, separados }: CodigosDosResponsaveis): Frase[] => [
  ...(compartilhado ? [frase(rotulo, compartilhado)] : []),
  ...separados.map(fraseDoSeparado),
];

/** Gerar outro não desconecta quem já entrou. */
const avisoDoCodigoDosResponsaveis = (codigos: CodigosDosResponsaveis): string =>
  avisoDosCodigos(
    frasesDosResponsaveis("Novo código dos responsáveis", codigos),
    "O código anterior deixou de valer para quem ainda não entrou. Quem já entrou continua conectado.",
  );

function avisoDoCadastro({ paciente, responsaveis }: CodigosDoCadastro): string {
  const dosResponsaveis = responsaveis
    ? frasesDosResponsaveis("Código dos responsáveis (o mesmo para todos)", responsaveis)
    : [];
  const rotuloDoPaciente = dosResponsaveis.length > 0 ? "Código do paciente" : "Código de entrada";
  return avisoDosCodigos([...(paciente ? [frase(rotuloDoPaciente, paciente)] : []), ...dosResponsaveis]);
}

const avisoDoCodigoGerado = (gerado: CodigoGerado): string =>
  gerado.para === "paciente" ? avisoDoCodigo(gerado.codigo) : avisoDoCodigoDosResponsaveis(gerado.codigos);

type Lido<T> = { ok: true; dados: T } | { ok: false; erro: string };

/** Celular vazio vira nulo: o paciente pode não ter celular próprio se tiver responsável. */
function lerTelefoneOpcional(valor: string): Lido<string | null> {
  if (valor === "") return { ok: true, dados: null };
  const phone = parsePhoneBR(valor);
  return phone.ok ? { ok: true, dados: phone.value } : { ok: false, erro: ERRO_TELEFONE };
}

function lerResponsavel(name: string, telefone: string): Lido<DadosDoResponsavel> {
  const nomeValido = nomeDoResponsavel.safeParse(name);
  if (!nomeValido.success) return { ok: false, erro: primeiroErro(nomeValido.error) };
  const phone = parsePhoneBR(telefone);
  if (!phone.ok) return { ok: false, erro: `Confira o celular do responsável ${nomeValido.data}: DDD e número.` };
  return { ok: true, dados: { name: nomeValido.data, phone: phone.value } };
}

/** As linhas de responsável do cadastro; linha toda vazia é ignorada. */
function lerResponsaveisDoCadastro(formData: FormData): Lido<DadosDoResponsavel[]> {
  const responsaveis: DadosDoResponsavel[] = [];
  for (let linha = 1; linha <= MAX_RESPONSAVEIS; linha += 1) {
    const name = texto(formData, `responsavelNome${linha}`);
    const telefone = texto(formData, `responsavelTelefone${linha}`);
    if (name === "" && telefone === "") continue;
    const lido = lerResponsavel(name, telefone);
    if (!lido.ok) return lido;
    responsaveis.push(lido.dados);
  }
  return { ok: true, dados: responsaveis };
}

function lerPaciente(formData: FormData): Lido<{ name: string; phone: string | null }> {
  const name = nome.safeParse(texto(formData, "nome"));
  if (!name.success) return { ok: false, erro: primeiroErro(name.error) };
  const phone = lerTelefoneOpcional(texto(formData, "telefone"));
  if (!phone.ok) return phone;
  return { ok: true, dados: { name: name.data, phone: phone.dados } };
}

function lerId(formData: FormData, campo = "id"): string {
  const id = z.string().min(1).max(40).safeParse(texto(formData, campo));
  if (!id.success) redirect("/admin/pacientes");
  return id.data;
}

const plural = (quantidade: number, um: string, varios: string): string =>
  `${quantidade} ${quantidade === 1 ? um : varios}`;

const textoDosRemovidos = ({ sessoes, aparelhos }: { sessoes: number; aparelhos: number }): string =>
  `${plural(sessoes, "sessão encerrada", "sessões encerradas")} e ${plural(aparelhos, "aparelho removido", "aparelhos removidos")} dos lembretes.`;

export async function criarPacienteAction(
  _anterior: EstadoFormulario,
  formData: FormData,
): Promise<EstadoFormulario> {
  const session = await requireStaff(["ADMIN"]);
  const paciente = lerPaciente(formData);
  if (!paciente.ok) return { erro: paciente.erro };
  const responsaveis = lerResponsaveisDoCadastro(formData);
  if (!responsaveis.ok) return { erro: responsaveis.erro };

  const resultado = await criarPaciente(session, { ...paciente.dados, responsaveis: responsaveis.dados });
  if (!resultado.ok) return { erro: ERRO_DE_PACIENTE[resultado.error] };

  revalidatePath("/admin/pacientes");
  return { aviso: `${paciente.dados.name} foi cadastrado(a). ${avisoDoCadastro(resultado.value.codigos)}` };
}

const DADOS_SALVOS_COM_NUMERO_NOVO =
  "Dados salvos. Para entrar com o novo número, gere um novo código do paciente. Se esse número já estava conectado ou tinha um código ainda não usado, isso deixou de valer.";

export async function atualizarPacienteAction(
  _anterior: EstadoFormulario,
  formData: FormData,
): Promise<EstadoFormulario> {
  const session = await requireStaff(["ADMIN"]);
  const id = lerId(formData);
  const lido = lerPaciente(formData);
  if (!lido.ok) return { erro: lido.erro };

  const resultado = await atualizarPaciente(session, id, lido.dados);
  if (!resultado.ok) return { erro: ERRO_DE_PACIENTE[resultado.error] };

  revalidatePath(`/admin/pacientes/${id}`);
  return { aviso: resultado.value.numeroNovo ? DADOS_SALVOS_COM_NUMERO_NOVO : "Dados salvos." };
}

const ERRO_DE_CODIGO: Record<ErroDeCodigo, string> = {
  proibido: "Você não tem permissão para gerar código.",
  nao_encontrado: NAO_ENCONTRADO,
  inativo: "Este paciente está inativo e não pode receber código.",
};

const paraQuem = z.enum(["paciente", "responsaveis"]) satisfies z.ZodType<ParaQuem>;

export async function gerarCodigoAction(_anterior: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  const session = await requireStaff(["ADMIN"]);
  const id = lerId(formData);
  const para = paraQuem.safeParse(texto(formData, "para"));
  if (!para.success) return { erro: "Não foi possível gerar o código. Atualize a página." };

  const resultado = await gerarCodigoDeAcesso(session, id, para.data);
  if (!resultado.ok) return { erro: ERRO_DE_CODIGO[resultado.error] };

  revalidatePath(`/admin/pacientes/${id}`);
  return { aviso: avisoDoCodigoGerado(resultado.value) };
}

export async function adicionarResponsavelAction(
  _anterior: EstadoFormulario,
  formData: FormData,
): Promise<EstadoFormulario> {
  const session = await requireStaff(["ADMIN"]);
  const id = lerId(formData);
  const lido = lerResponsavel(texto(formData, "nome"), texto(formData, "telefone"));
  if (!lido.ok) return { erro: lido.erro };

  const resultado = await adicionarResponsavel(session, id, lido.dados);
  if (!resultado.ok) return { erro: ERRO_DE_RESPONSAVEL[resultado.error] };

  revalidatePath(`/admin/pacientes/${id}`);
  return { aviso: `${lido.dados.name} agora acompanha este paciente. ${avisoDoCodigoDosResponsaveis(resultado.value.codigos)}` };
}

export async function atualizarResponsavelAction(
  _anterior: EstadoFormulario,
  formData: FormData,
): Promise<EstadoFormulario> {
  const session = await requireStaff(["ADMIN"]);
  const id = lerId(formData);
  const guardianId = lerId(formData, "responsavel");
  const lido = lerResponsavel(texto(formData, "nome"), texto(formData, "telefone"));
  if (!lido.ok) return { erro: lido.erro };

  const resultado = await atualizarResponsavel(session, id, guardianId, lido.dados);
  if (!resultado.ok) return { erro: ERRO_DE_RESPONSAVEL[resultado.error] };

  revalidatePath(`/admin/pacientes/${id}`);
  const { codigos } = resultado.value;
  return {
    aviso: codigos ? `Dados salvos. O número antigo perdeu o acesso. ${avisoDoCodigoDosResponsaveis(codigos)}` : "Dados salvos.",
  };
}

export async function removerResponsavelAction(
  _anterior: EstadoFormulario,
  formData: FormData,
): Promise<EstadoFormulario> {
  const session = await requireStaff(["ADMIN"]);
  const id = lerId(formData);
  const resultado = await removerResponsavel(session, id, lerId(formData, "responsavel"));
  if (!resultado.ok) return { erro: ERRO_DE_RESPONSAVEL[resultado.error] };

  revalidatePath(`/admin/pacientes/${id}`);
  redirect(`/admin/pacientes/${id}`);
}

export async function encerrarSessoesDoResponsavelAction(
  _anterior: EstadoFormulario,
  formData: FormData,
): Promise<EstadoFormulario> {
  const session = await requireStaff(["ADMIN"]);
  const id = lerId(formData);
  const resultado = await encerrarSessoesDoResponsavel(session, id, lerId(formData, "responsavel"));
  if (!resultado.ok) return { erro: ERRO_DE_RESPONSAVEL[resultado.error] };

  return {
    aviso: `${textoDosRemovidos(resultado.value)} O responsável precisa entrar de novo com um código novo.`,
  };
}

export async function encerrarSessoesAction(
  _anterior: EstadoFormulario,
  formData: FormData,
): Promise<EstadoFormulario> {
  const session = await requireStaff(["ADMIN"]);
  const resultado = await encerrarSessoes(session, lerId(formData));
  if (!resultado.ok) return { erro: NAO_ENCONTRADO };

  return { aviso: `${textoDosRemovidos(resultado.value)} O paciente precisa entrar de novo com o código.` };
}

export async function anonimizarPacienteAction(
  _anterior: EstadoFormulario,
  formData: FormData,
): Promise<EstadoFormulario> {
  const session = await requireStaff(["ADMIN"]);
  const id = lerId(formData);
  const resultado = await anonimizarPaciente(session, id);
  if (!resultado.ok) return { erro: NAO_ENCONTRADO };

  revalidatePath("/admin/pacientes");
  redirect(`/admin/pacientes/${id}`);
}

export async function excluirPacienteAction(
  _anterior: EstadoFormulario,
  formData: FormData,
): Promise<EstadoFormulario> {
  const session = await requireStaff(["ADMIN"]);
  const resultado = await excluirPaciente(session, lerId(formData));
  if (!resultado.ok) return { erro: NAO_ENCONTRADO };

  revalidatePath("/admin/pacientes");
  redirect("/admin/pacientes");
}
