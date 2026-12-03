import type { Papel, TokenSessao } from "@/server/painel/dominio";
import { criarPainelHttp } from "@/server/painel/painel-http";
import type { Painel } from "@/server/painel/portas";

import { ambiente } from "./ambiente";
import { resultadoDe } from "./sigilo";

/**
 * Shared state of one WD8 run (spec "Panel under test", "Sessions and budgets"): the panel built
 * by `criarPainelHttp` over a counting `fetch`, and the registry of staff sessions the run opened.
 * The suite runs with `isolate: false`, so every test file of a run shares this module.
 */

/** One request the panel sent: route with ids as `{id}`, no query, body or header values. */
export type PedidoRegistrado = {
  metodo: string;
  rota: string;
  status?: number;
  /** Whether `X-Repara-Cliente-Ip` / `X-Repara-Painel-Chave` were present (never their values). */
  comIp: boolean;
  comChave: boolean;
};

const pedidos: PedidoRegistrado[] = [];

function rotaDe(entrada: Parameters<typeof fetch>[0]): string {
  const bruto =
    typeof entrada === "string" ? entrada : entrada instanceof URL ? entrada.href : entrada.url;
  const caminho = new URL(bruto).pathname;
  return caminho
    .split("/")
    .map((segmento) => (/^[0-9]+$/.test(segmento) ? "{id}" : segmento))
    .join("/");
}

/** Wraps the global `fetch`: counts and records every request of the panel under test. */
const fetchContado: typeof fetch = async (entrada, init) => {
  const cabecalhos = new Headers(init?.headers);
  const registro: PedidoRegistrado = {
    metodo: (init?.method ?? "GET").toUpperCase(),
    rota: rotaDe(entrada),
    comIp: cabecalhos.has("X-Repara-Cliente-Ip"),
    comChave: cabecalhos.has("X-Repara-Painel-Chave"),
  };
  pedidos.push(registro);
  const resposta = await globalThis.fetch(entrada, init);
  registro.status = resposta.status;
  return resposta;
};

let painel: Painel | undefined;

/** The panel under test (`api` mode adapters), built once per run. */
export function painelDoTeste(): Painel {
  if (painel === undefined) {
    const { apiBaseUrl, chavePainel } = ambiente();
    painel = criarPainelHttp(
      { apiBaseUrl, ...(chavePainel === undefined ? {} : { chaveIp: chavePainel }) },
      fetchContado,
    );
  }
  return painel;
}

/** How many requests the panel has sent so far ("refused with no request" checks). */
export function totalDePedidos(): number {
  return pedidos.length;
}

/** Requests from index `desde` on (a copy). */
export function pedidosDesde(desde: number): readonly PedidoRegistrado[] {
  return pedidos.slice(desde);
}

/** Prints the route template list of the requests from `desde` on, as `METHOD route status xN`. */
export function imprimirPedidos(titulo: string, desde: number): void {
  const contagem = new Map<string, number>();
  for (const pedido of pedidos.slice(desde)) {
    const chave = `${pedido.metodo} ${pedido.rota} ${pedido.status ?? "sem-resposta"}`;
    contagem.set(chave, (contagem.get(chave) ?? 0) + 1);
  }
  const linhas = [...contagem].map(([chave, vezes]) => `  ${chave} x${vezes}`);
  console.log([`[wd8] pedidos do painel: ${titulo}`, ...linhas].join("\n"));
}

/** A staff session opened by the run (its token is never printed). */
export type SessaoAberta = {
  rotulo: string;
  token: TokenSessao;
  papel: Papel;
  /** Staff name: compare as a boolean only. */
  nome: string;
};

const abertas = new Map<string, SessaoAberta>();

export function registrarSessao(sessao: SessaoAberta): void {
  abertas.set(sessao.rotulo, sessao);
}

/** Forgets a session the test already closed (or the backend revoked). */
export function esquecerSessao(rotulo: string): void {
  abertas.delete(rotulo);
}

/** Closes every session still registered (AC-13); prints only labels and outcomes. */
export async function encerrarSessoes(): Promise<void> {
  if (abertas.size === 0) return;
  const { autenticacao } = painelDoTeste();
  for (const sessao of [...abertas.values()]) {
    const resultado = await autenticacao.encerrar(sessao.token);
    console.log(`[wd8] encerrar sessão ${sessao.rotulo}: ${resultadoDe(resultado)}`);
    abertas.delete(sessao.rotulo);
  }
}
