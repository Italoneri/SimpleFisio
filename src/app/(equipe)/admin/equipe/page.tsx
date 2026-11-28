import type { Metadata } from "next";
import Link from "next/link";
import { classesBotaoPequeno } from "@/components/Botao";
import { Campo } from "@/components/Campo";
import { FormularioDeAcao } from "@/components/FormularioDeAcao";
import { requireStaff } from "@/features/auth/http";
import { criarUsuarioAction } from "@/features/equipe/actions";
import { listarUsuarios } from "@/features/equipe/cadastro";

export const metadata: Metadata = { title: "Equipe" };

const CELULA = "border-b border-borda px-3 py-2 text-left";

export default async function PaginaEquipe() {
  await requireStaff(["ADMIN"]);
  const usuarios = await listarUsuarios();

  return (
    <>
      <h1 className="text-2xl font-bold">Equipe</h1>
      <p>Contas de quem usa o painel da recepção.</p>

      <section aria-labelledby="nova" className="flex max-w-xl flex-col gap-3 rounded-xl border-2 border-borda p-4">
        <h2 id="nova" className="text-lg font-bold">
          Criar conta
        </h2>
        <FormularioDeAcao acao={criarUsuarioAction} rotuloDoBotao="Criar conta" rotuloEnviando="Criando…">
          <Campo name="nome" rotulo="Nome completo" autoComplete="off" required />
          <Campo name="email" rotulo="E-mail" type="email" autoComplete="off" required />
          <Campo
            name="senha"
            rotulo="Senha inicial"
            ajuda="Pelo menos 10 caracteres. Entregue pessoalmente."
            type="password"
            autoComplete="new-password"
            required
          />
        </FormularioDeAcao>
      </section>

      <section aria-labelledby="lista" className="flex flex-col gap-3">
        <h2 id="lista" className="text-lg font-bold">
          Contas ({usuarios.length})
        </h2>
        <div className="relative overflow-x-auto">
          <table className="tabela-empilhada w-full border-collapse sm:min-w-[32rem]">
            <caption className="sr-only">Contas da equipe</caption>
            <thead>
              <tr>
                {["Nome", "E-mail", "Situação", "Ações"].map((titulo) => (
                  <th key={titulo} scope="col" className={`${CELULA} border-b-2`}>
                    {titulo}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {usuarios.map((usuario) => (
                <tr key={usuario.id}>
                  <th scope="row" className={`${CELULA} font-bold`}>
                    {usuario.name}
                  </th>
                  <td data-rotulo="E-mail" className={CELULA}>{usuario.email}</td>
                  <td data-rotulo="Situação" className={CELULA}>{usuario.active ? "Ativa" : "Desativada"}</td>
                  <td className={CELULA}>
                    <Link href={`/admin/equipe/${usuario.id}`} className={classesBotaoPequeno("secundario")}>
                      Abrir<span className="sr-only">: {usuario.name}</span>
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
