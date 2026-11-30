import type { ComponentProps, ReactNode } from "react";

export const CLASSES_CAMPO =
  "min-h-14 w-full rounded-xl border-2 border-borda bg-superficie px-4 py-3 text-xl text-texto";

type CampoProps = ComponentProps<"input"> & {
  rotulo: string;
  ajuda?: string;
  name: string;
  /** Botão que fica dentro do campo, no canto direito (ex.: mostrar a senha). */
  acessorio?: ReactNode;
};

/**
 * Campo de texto com rótulo sempre visível (nunca só placeholder). O `id` é o `name`, a menos que
 * a página tenha dois campos com o mesmo nome (vários formulários): aí cada um recebe um `id`.
 */
export function Campo({ rotulo, ajuda, name, id = name, className, acessorio, ...resto }: CampoProps) {
  const idAjuda = ajuda ? `${id}-ajuda` : undefined;
  const entrada = (
    <input
      id={id}
      name={name}
      aria-describedby={idAjuda}
      className={`${CLASSES_CAMPO} ${acessorio ? "pr-16" : ""} ${className ?? ""}`.trim()}
      {...resto}
    />
  );

  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-lg font-bold">
        {rotulo}
      </label>
      {ajuda ? (
        <p id={idAjuda} className="text-base text-texto-suave">
          {ajuda}
        </p>
      ) : null}
      {acessorio ? (
        <div className="relative">
          {entrada}
          {acessorio}
        </div>
      ) : (
        entrada
      )}
    </div>
  );
}

type SelecaoProps = ComponentProps<"select"> & { rotulo: string; name: string };

/** Lista de escolha com rótulo sempre visível. */
export function Selecao({ rotulo, name, className, children, ...resto }: SelecaoProps) {
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={name} className="text-lg font-bold">
        {rotulo}
      </label>
      <select id={name} name={name} className={`${CLASSES_CAMPO} ${className ?? ""}`.trim()} {...resto}>
        {children}
      </select>
    </div>
  );
}

/** Mensagem de erro ou de confirmação de um formulário, lida em voz alta por leitores de tela. */
export function MensagemFormulario({ erro, aviso }: { erro?: string; aviso?: string }) {
  if (erro) {
    return (
      <p role="alert" className="rounded-lg border-2 border-perigo bg-perigo-claro px-4 py-3 text-lg font-semibold text-perigo">
        {erro}
      </p>
    );
  }
  if (aviso) {
    return (
      <p role="status" className="whitespace-pre-line rounded-lg border-2 border-primaria-forte bg-primaria-clara px-4 py-3 text-lg font-semibold text-primaria-forte">
        {aviso}
      </p>
    );
  }
  return null;
}
