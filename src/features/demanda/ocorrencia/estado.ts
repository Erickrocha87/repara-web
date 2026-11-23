/**
 * State and shared text of the per-occurrence actions "Separar em nova demanda" and "Corrigir
 * categoria" (spec AC-23, AC-24, T13). Kept outside the `"use server"` file, which may only
 * export async functions. Every message is app-owned pt-BR text: never the server's `message`,
 * a URL or a token.
 */

/** Fields of the forms that can carry an error. */
export type CampoOcorrencia = "categoriaId";

export type EstadoOcorrencia =
  | { tipo: "inicial" }
  | {
      tipo: "sucesso";
      mensagem: string;
      /** Only for a split: the demanda the occurrence moved to (the notice links to it). */
      demandaNovaId?: number;
    }
  | {
      tipo: "erro";
      /**
       * `campo`: shown on the field; `conflito`: the demanda changed meanwhile (page data is
       * refreshed); `geral`: any other failure.
       */
      causa: "campo" | "conflito" | "geral";
      mensagem: string;
      campos: Readonly<Partial<Record<CampoOcorrencia, string>>>;
    };

export const ESTADO_OCORRENCIA_INICIAL: EstadoOcorrencia = { tipo: "inicial" };

export const MSG_CONFLITO = "Esta demanda mudou enquanto você editava.";
export const MSG_ENCERRADA = "Demanda encerrada.";
export const MSG_NAO_ENCONTRADA = "Demanda não encontrada.";
export const MSG_OCORRENCIA_AUSENTE = "Esta ocorrência não está mais nesta demanda.";
export const MSG_BUSCA_INCOMPLETA =
  "Não foi possível confirmar que a ocorrência é desta demanda: a busca foi interrompida. Tente novamente.";
export const MSG_UNICA = "Esta é a única ocorrência da demanda e não pode ser separada.";
export const MSG_CATEGORIA_INVALIDA = "Escolha uma das categorias da lista.";
export const MSG_CATEGORIA_ATUAL = "Escolha uma categoria diferente da atual.";
export const MSG_REVISE = "Revise o campo indicado.";
export const MSG_SEM_CATEGORIAS = "Categorias indisponíveis no momento.";

export function mensagemDeSeparar(demandaNovaId: number): string {
  return `Ocorrência separada na nova demanda ${demandaNovaId}.`;
}

export function mensagemDeCategoria(nome: string): string {
  return `Categoria corrigida para ${nome}. A ocorrência saiu desta demanda e foi agrupada de novo.`;
}

/** "Com a categoria X, esta ocorrência sai desta demanda e é agrupada de novo..." (AC-24). */
export function textoDeCategoria(nome: string): string {
  return `Com a categoria ${nome}, esta ocorrência sai desta demanda e é agrupada de novo com demandas de ${nome} próximas.`;
}
