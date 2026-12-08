/**
 * State and shared text of "Revisão de agrupamento" (spec AC-25 to AC-27, T14; WD4). Kept
 * outside the `"use server"` file, which may only export async functions. Every message is
 * app-owned pt-BR text: never the server's `message`, a URL or a token.
 */

/** Form fields that can carry an error. */
export type CampoRevisao = "demandaId";

export type DecisaoDaTela = "ASSOCIAR" | "NOVA_DEMANDA" | "REPROCESSAR";

export type EstadoRevisao =
  | { tipo: "inicial" }
  | {
      tipo: "sucesso";
      mensagem: string;
      /**
       * The demanda the occurrence ended up in (the notice links to it); absent when the
       * occurrence was sent to be compared again.
       */
      demandaId?: number;
    }
  | {
      tipo: "erro";
      /**
       * `campo`: shown on the candidate selector; `conflito`: the item was decided or changed
       * (the screen shows a notice and moves on); `recarregar`: what was on screen is out of
       * date (the screen is refreshed and stays on the item); `geral`: any other failure.
       */
      causa: "campo" | "conflito" | "recarregar" | "geral";
      mensagem: string;
      campos: Readonly<Partial<Record<CampoRevisao, string>>>;
      /**
       * The decision was sent and its outcome is unknown (WD7): it may have been applied. Set
       * only by the action; the screen keys on this flag, never on the message text.
       */
      incerto?: true;
    };

export const ESTADO_REVISAO_INICIAL: EstadoRevisao = { tipo: "inicial" };

/** The occurrence is no longer waiting for review. */
export const MSG_DECIDIDA = "Outra pessoa já decidiu esta ocorrência.";
/** A plain conflict: already decided, another round or another category. */
export const MSG_CONFLITO =
  "Esta ocorrência já foi decidida ou mudou enquanto você revisava.";
export const MSG_RODADA_MUDOU =
  "As candidatas desta ocorrência mudaram. Confira de novo antes de decidir.";
export const MSG_CANDIDATA_INDISPONIVEL =
  "Esta candidata não está mais disponível. A lista foi atualizada; escolha de novo.";
export const MSG_REVISE = "Revise o campo indicado.";
/** The form sent no readable candidate id. */
export const MSG_CANDIDATA_INVALIDA = "Escolha uma das candidatas da lista.";
export const MSG_CANDIDATA_ENCERRADA = "Esta demanda foi encerrada. Escolha outra candidata.";
export const MSG_REPROCESSADA =
  "Ocorrência enviada para nova comparação automática.";

/**
 * Starts the page-level notice of an unknown outcome (WD7 W7-8): on `/revisao` it may sit above
 * the next item, so it says which decision it is about.
 */
export const PREFIXO_DECISAO_ANTERIOR = "Sobre a decisão anterior: ";

// "#" before the number, as in the demanda header (owner, 2026-12-07).
export function mensagemDeAssociada(demandaId: number): string {
  return `Ocorrência associada à demanda #${demandaId}.`;
}

export function mensagemDeNova(demandaId: number): string {
  return `Nova demanda #${demandaId} criada a partir da ocorrência.`;
}
