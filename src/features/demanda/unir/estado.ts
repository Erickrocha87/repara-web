import type { StatusDemanda } from "@/server/painel/dominio";

/**
 * State and shared text of "Unir demandas" (spec AC-22, T12). Kept outside the `"use server"`
 * file, which may only export async functions. Every message is app-owned pt-BR text: never
 * the server's `message`, a URL or a token.
 */

/** Fields of the form that can carry an error. */
export type CampoUniao = "origemId";

export type EstadoUniao =
  | { tipo: "inicial" }
  | { tipo: "sucesso"; origemId: number; mensagem: string }
  | {
      tipo: "erro";
      /**
       * `campo`: shown on the choice; `conflito`: the demanda changed meanwhile (page data and
       * candidates are refreshed); `geral`: any other failure.
       */
      causa: "campo" | "conflito" | "geral";
      mensagem: string;
      campos: Readonly<Partial<Record<CampoUniao, string>>>;
    };

export const ESTADO_UNIAO_INICIAL: EstadoUniao = { tipo: "inicial" };

/** What the browser gets about a candidate: display fields only. */
export type CandidataVista = {
  id: number;
  endereco?: string;
  distanciaMetros: number;
  relatos: number;
  status: StatusDemanda;
};

export type ResultadoBusca =
  | { tipo: "ok"; candidatas: readonly CandidataVista[] }
  | { tipo: "erro"; mensagem: string }
  /**
   * The backend refused the session. The action does not `redirect()` here: the client calls it
   * as a function inside a `try`, which would report the redirect as a failed search. The client
   * navigates itself (`navegar.ts`).
   */
  | { tipo: "sessaoExpirada" };

/** The search text is bounded (code points). */
export const MAX_BUSCA = 100;

export const MSG_CONFLITO = "Esta demanda mudou enquanto você editava.";
export const MSG_ENCERRADA = "Demanda encerrada.";
export const MSG_NAO_ENCONTRADA = "Demanda não encontrada.";
export const MSG_ORIGEM_INVALIDA = "Escolha uma das demandas da lista.";
export const MSG_ORIGEM_ENCERRADA = "A demanda escolhida está encerrada. Escolha outra.";
export const MSG_REVISE = "Revise o campo indicado.";
export const MSG_BUSCA_INVALIDA = "Busca inválida. Use até 100 caracteres, sem caracteres de controle.";
export const MSG_BUSCA_FALHOU = "Não foi possível buscar as demandas. Tente novamente.";

export function mensagemDeSucesso(origemId: number, demandaId: number): string {
  return `Demandas unidas: a demanda ${origemId} foi incorporada à demanda ${demandaId}.`;
}
