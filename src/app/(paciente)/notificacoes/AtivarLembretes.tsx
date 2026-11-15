"use client";

import { useEffect, useState } from "react";
import { Botao } from "@/components/Botao";

type Estado =
  | "verificando"
  | "pronto"
  | "ativando"
  | "ativado"
  | "bloqueado"
  | "iphone_fora_da_tela_de_inicio"
  | "sem_suporte"
  | "erro";

const ROTA_DE_INSCRICAO = "/api/push/inscricao";
const TIMEOUT_MS = 10_000;

const temSuporte = (): boolean =>
  "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

const ehIphone = (): boolean => /iPad|iPhone|iPod/.test(navigator.userAgent);

const estaNaTelaDeInicio = (): boolean => window.matchMedia("(display-mode: standalone)").matches;

async function guardarNoServidor(inscricao: PushSubscription): Promise<boolean> {
  const resposta = await fetch(ROTA_DE_INSCRICAO, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(inscricao.toJSON()),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  return resposta.ok;
}

async function verificar(): Promise<Estado> {
  if (!temSuporte()) {
    return ehIphone() && !estaNaTelaDeInicio() ? "iphone_fora_da_tela_de_inicio" : "sem_suporte";
  }
  if (Notification.permission === "denied") return "bloqueado";
  if (Notification.permission === "default") return "pronto";

  const registro = await navigator.serviceWorker.getRegistration();
  const inscricao = await registro?.pushManager.getSubscription();
  if (!inscricao) return "pronto";
  // O celular pode ser de duas pessoas: guarda de novo, agora para quem está usando.
  return (await guardarNoServidor(inscricao)) ? "ativado" : "pronto";
}

async function ativar(chavePublica: string): Promise<Estado> {
  const permissao = await Notification.requestPermission();
  if (permissao === "denied") return "bloqueado";
  if (permissao !== "granted") return "pronto";

  const registro = await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
  await navigator.serviceWorker.ready;
  const inscricao = await registro.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: chavePublica,
  });
  return (await guardarNoServidor(inscricao)) ? "ativado" : "erro";
}

const CAIXA = "rounded-lg border-2 px-4 py-3 text-lg";
const CAIXA_BOA = `${CAIXA} border-primaria-forte bg-primaria-clara font-semibold text-primaria-forte`;
const CAIXA_DE_AVISO = `${CAIXA} border-aviso-texto bg-aviso text-aviso-texto`;

function Orientacao({ estado }: { estado: Estado }) {
  if (estado === "ativado") {
    return (
      <p role="status" className={CAIXA_BOA}>
        Lembretes ativados neste celular. Você vai receber um aviso antes de cada consulta.
      </p>
    );
  }
  if (estado === "bloqueado") {
    return (
      <div role="status" className={CAIXA_DE_AVISO}>
        <p className="font-bold">Os avisos estão bloqueados neste celular.</p>
        <p className="mt-2">
          Para liberar: abra as configurações do celular, toque em Notificações, procure este aplicativo
          e ligue a chave. Depois, abra esta tela de novo.
        </p>
        <p className="mt-2">Se preferir, peça ajuda na recepção da clínica.</p>
      </div>
    );
  }
  if (estado === "iphone_fora_da_tela_de_inicio") {
    return (
      <p role="status" className={CAIXA_DE_AVISO}>
        No iPhone, primeiro coloque o aplicativo na tela de início: toque em Compartilhar e depois em
        Adicionar à Tela de Início.
      </p>
    );
  }
  if (estado === "sem_suporte") {
    return (
      <p role="status" className={CAIXA_DE_AVISO}>
        Este celular não consegue receber os lembretes pelo aplicativo. Anote o dia da consulta ou
        ligue para a clínica para confirmar.
      </p>
    );
  }
  if (estado === "erro") {
    return (
      <p role="alert" className={CAIXA_DE_AVISO}>
        Não foi possível ativar agora. Confira a internet do celular e toque em Ativar lembretes de novo.
      </p>
    );
  }
  return null;
}

const MOSTRA_BOTAO: readonly Estado[] = ["pronto", "ativando", "erro"];

export function AtivarLembretes({ chavePublica }: { chavePublica: string }) {
  const [estado, setEstado] = useState<Estado>("verificando");

  useEffect(() => {
    let ativo = true;
    verificar()
      .catch((erro: unknown): Estado => {
        console.error("lembretes.verificar", erro);
        return "pronto";
      })
      .then((resultado) => {
        if (ativo) setEstado(resultado);
      });
    return () => {
      ativo = false;
    };
  }, []);

  async function aoAtivar(): Promise<void> {
    setEstado("ativando");
    try {
      setEstado(await ativar(chavePublica));
    } catch (erro) {
      console.error("lembretes.ativar", erro);
      setEstado("erro");
    }
  }

  if (estado === "verificando") return <p className="text-lg">Verificando este celular…</p>;

  return (
    <>
      <Orientacao estado={estado} />
      {MOSTRA_BOTAO.includes(estado) ? (
        <Botao type="button" onClick={aoAtivar} disabled={estado === "ativando"}>
          {estado === "ativando" ? "Ativando…" : "Ativar lembretes"}
        </Botao>
      ) : null}
    </>
  );
}
