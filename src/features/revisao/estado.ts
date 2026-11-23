/**
 * State and shared text of "Revisão de agrupamento" (spec AC-25 to AC-27, T14). Kept outside the
 * `"use server"` file, which may only export async functions. Every message is app-owned pt-BR
 * text: never the server's `message`, a URL or a token.
 */

/** Form fields that can carry an error. */
export type CampoRevisao = "demandaId";

export type DecisaoDaTela = "ASSOCIAR" | "NAO_ASSOCIAR";

export type EstadoRevisao =
  | { tipo: "inicial" }
  | {
      tipo: "sucesso";
      mensagem: string;
      /** The demanda the occurrence ended up in (the notice links to it). */
      demandaId: number;
    }
  | {
      tipo: "erro";
      /**
       * `campo`: shown on the candidate selector; `conflito`: another manager already decided
       * (the screen shows a notice and moves on); `geral`: any other failure.
       */
      causa: "campo" | "conflito" | "geral";
      mensagem: string;
      campos: Readonly<Partial<Record<CampoRevisao, string>>>;
    };

export const ESTADO_REVISAO_INICIAL: EstadoRevisao = { tipo: "inicial" };

export const MSG_DECIDIDA = "Outra pessoa já decidiu esta ocorrência.";
export const MSG_REVISE = "Revise o campo indicado.";
export const MSG_CANDIDATA_INVALIDA = "Escolha uma das candidatas da lista.";
export const MSG_CANDIDATA_ENCERRADA = "Esta demanda foi encerrada. Escolha outra candidata.";

export function mensagemDeAssociada(demandaId: number): string {
  return `Ocorrência associada à demanda ${demandaId}.`;
}

export function mensagemDeNova(demandaId: number): string {
  return `Nova demanda ${demandaId} criada a partir da ocorrência.`;
}
