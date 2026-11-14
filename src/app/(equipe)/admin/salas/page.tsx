import type { Metadata } from "next";
import { classesBotaoPequeno } from "@/components/Botao";
import { Campo } from "@/components/Campo";
import { FormularioDeAcao } from "@/components/FormularioDeAcao";
import { requireStaff } from "@/features/auth/http";
import { criarSalaAction, definirSalaAtivaAction } from "@/features/salas/actions";
import { listarSalas } from "@/features/salas/cadastro";

export const metadata: Metadata = { title: "Salas" };

export default async function PaginaSalas() {
  await requireStaff(["ADMIN"]);
  const salas = await listarSalas();

  return (
    <>
      <h1 className="text-2xl font-bold">Salas</h1>
      <p>Salas são opcionais. Quando a consulta tem sala, o sistema não deixa marcar duas no mesmo horário.</p>

      <section aria-labelledby="nova" className="flex max-w-xl flex-col gap-3 rounded-xl border-2 border-borda p-4">
        <h2 id="nova" className="text-lg font-bold">
          Criar sala
        </h2>
        <FormularioDeAcao acao={criarSalaAction} rotuloDoBotao="Criar sala" rotuloEnviando="Criando…">
          <Campo name="nome" rotulo="Nome da sala" autoComplete="off" required />
        </FormularioDeAcao>
      </section>

      <section aria-labelledby="lista" className="flex flex-col gap-3">
        <h2 id="lista" className="text-lg font-bold">
          Salas cadastradas ({salas.length})
        </h2>
        {salas.length === 0 ? <p>Nenhuma sala cadastrada.</p> : null}
        <ul className="flex max-w-xl flex-col gap-2">
          {salas.map((sala) => (
            <li
              key={sala.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-borda px-3 py-2"
            >
              <span>
                <strong>{sala.name}</strong> · {sala.active ? "ativa" : "desativada"}
              </span>
              <form action={definirSalaAtivaAction}>
                <input type="hidden" name="id" value={sala.id} />
                <input type="hidden" name="ativa" value={sala.active ? "nao" : "sim"} />
                <button type="submit" className={classesBotaoPequeno("secundario")}>
                  {sala.active ? "Desativar" : "Ativar"}
                  <span className="sr-only">: {sala.name}</span>
                </button>
              </form>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
