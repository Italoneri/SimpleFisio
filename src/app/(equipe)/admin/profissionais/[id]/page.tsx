import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Campo, Selecao } from "@/components/Campo";
import { FormularioDeAcao } from "@/components/FormularioDeAcao";
import { requireStaff } from "@/features/auth/http";
import { atualizarUsuarioAction, redefinirSenhaAction } from "@/features/equipe/actions";
import { buscarUsuario } from "@/features/equipe/cadastro";

export const metadata: Metadata = { title: "Conta da equipe" };

export default async function PaginaUsuario({ params }: PageProps<"/admin/profissionais/[id]">) {
  await requireStaff(["ADMIN"]);
  const { id } = await params;
  const usuario = await buscarUsuario(id);
  if (!usuario) notFound();

  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <h1 className="text-2xl font-bold">{usuario.name}</h1>
      <p>E-mail de entrada: {usuario.email}</p>

      <section aria-labelledby="dados" className="flex flex-col gap-3 rounded-xl border-2 border-borda p-4">
        <h2 id="dados" className="text-lg font-bold">
          Dados da conta
        </h2>
        <FormularioDeAcao acao={atualizarUsuarioAction} rotuloDoBotao="Salvar" rotuloEnviando="Salvando…">
          <input type="hidden" name="id" value={usuario.id} />
          <Campo name="nome" rotulo="Nome completo" defaultValue={usuario.name} autoComplete="off" required />
          <Campo
            name="nomeDeExibicao"
            rotulo="Como o paciente lê o nome"
            defaultValue={usuario.displayName}
            autoComplete="off"
            required
          />
          <Selecao name="perfil" rotulo="Perfil" defaultValue={usuario.role}>
            <option value="PROFISSIONAL">Profissional (vê a própria agenda)</option>
            <option value="ADMIN">Administração (recepção e coordenação)</option>
          </Selecao>
          <label className="flex min-h-11 items-center gap-3 text-lg font-bold">
            <input type="checkbox" name="ativo" defaultChecked={usuario.active} className="size-6" />
            Conta ativa (desmarque para impedir a entrada)
          </label>
        </FormularioDeAcao>
      </section>

      <section aria-labelledby="senha" className="flex flex-col gap-3 rounded-xl border-2 border-borda p-4">
        <h2 id="senha" className="text-lg font-bold">
          Trocar a senha
        </h2>
        <p>As sessões abertas desta conta são encerradas.</p>
        <FormularioDeAcao acao={redefinirSenhaAction} rotuloDoBotao="Trocar senha" rotuloEnviando="Trocando…">
          <input type="hidden" name="id" value={usuario.id} />
          <Campo
            name="senha"
            rotulo="Nova senha"
            ajuda="Pelo menos 10 caracteres."
            type="password"
            autoComplete="new-password"
            required
          />
        </FormularioDeAcao>
      </section>

      <Link href="/admin/profissionais" className="font-bold text-primaria-forte underline inline-flex min-h-11 items-center">
        Voltar para profissionais
      </Link>
    </div>
  );
}
