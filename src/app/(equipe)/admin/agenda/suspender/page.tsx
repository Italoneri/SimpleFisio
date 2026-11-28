import type { Metadata } from "next";
import Link from "next/link";
import { classesBotao, classesBotaoPequeno } from "@/components/Botao";
import { Campo } from "@/components/Campo";
import { lerDia, lerTexto } from "@/features/agenda/periodo";
import { requireStaff } from "@/features/auth/http";
import { ATALHOS_DE_HORARIO } from "@/features/suspensao/regras";

export const metadata: Metadata = { title: "Suspender atendimento" };

/** Escolha do intervalo. A confirmação, com a lista do que será cancelado, fica em página própria. */
export default async function PaginaSuspender({ searchParams }: PageProps<"/admin/agenda/suspender">) {
  await requireStaff(["ADMIN"]);
  const parametros = await searchParams;
  const dia = lerDia(parametros.dia);
  const atalho = ATALHOS_DE_HORARIO.find((a) => a.rotulo === parametros.atalho);
  const das = atalho?.das ?? lerTexto(parametros.das);
  const as = atalho?.as ?? lerTexto(parametros.as);

  return (
    <div className="flex max-w-2xl flex-col gap-5">
      <h1 className="text-2xl font-bold">Suspender atendimento</h1>
      <p>
        As consultas deste horário que ainda não começaram são canceladas, e cada paciente recebe um aviso. Antes de
        confirmar, você vê a lista do que será cancelado.
      </p>

      {/* GET: a página de confirmação só mostra a prévia; nada é gravado até o próximo botão. */}
      <form method="get" action="/admin/agenda/suspender/confirmar" className="flex flex-col gap-4">
        <Campo name="dia" rotulo="Dia" type="date" defaultValue={dia} required />
        <Campo name="das" rotulo="Das" type="time" defaultValue={das} required />
        <Campo name="as" rotulo="Às" type="time" defaultValue={as} required />

        <button type="submit" className={classesBotao("primario")}>
          Ver o que será cancelado
        </button>

        {/* Depois do botão principal: o Enter num campo usa o primeiro botão do formulário. O atalho
            recarrega esta página com o dia escolhido e os horários dele, sem JavaScript. */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-bold">Atalho:</span>
          {ATALHOS_DE_HORARIO.map((atalho) => (
            <button
              key={atalho.rotulo}
              type="submit"
              formAction="/admin/agenda/suspender"
              formNoValidate
              name="atalho"
              value={atalho.rotulo}
              className={classesBotaoPequeno("secundario")}
            >
              {atalho.rotulo}
            </button>
          ))}
        </div>
      </form>

      <Link
        href={`/admin/agenda?dia=${dia}`}
        className="inline-flex min-h-11 items-center font-bold text-primaria-forte underline"
      >
        Voltar para a agenda
      </Link>
    </div>
  );
}
