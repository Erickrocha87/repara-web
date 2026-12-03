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
      /**
       * The change was sent and its outcome is unknown (WD7): it may have been applied. Set only
       * by the action; the screen keys on this flag, never on the message text.
       */
      incerto?: true;
    };

export const ESTADO_OCORRENCIA_INICIAL: EstadoOcorrencia = { tipo: "inicial" };

export const MSG_CONFLITO = "Esta demanda mudou enquanto você editava.";
export const MSG_ENCERRADA = "Demanda encerrada.";
export const MSG_NAO_ENCONTRADA = "Demanda não encontrada.";
export const MSG_OCORRENCIA_AUSENTE = "Esta ocorrência não está mais nesta demanda.";
export const MSG_UNICA = "Esta é a única ocorrência da demanda e não pode ser separada.";
export const MSG_CATEGORIA_INVALIDA = "Escolha uma das categorias da lista.";
export const MSG_CATEGORIA_ATUAL = "Escolha uma categoria diferente da atual.";
export const MSG_REVISE = "Revise o campo indicado.";
export const MSG_SEM_CATEGORIAS = "Categorias indisponíveis no momento.";

export function mensagemDeSeparar(demandaNovaId: number): string {
  return `Ocorrência separada na nova demanda ${demandaNovaId}.`;
}

/** `reavaliacao` is the backend's answer: whether the occurrence left to be matched again. */
export function mensagemDeCategoria(nome: string, reavaliacao: boolean): string {
  const efeito = reavaliacao
    ? "A ocorrência saiu desta demanda e passa de novo pelo agrupamento automático."
    : "A demanda inteira passou para essa categoria.";
  return `Categoria corrigida para ${nome}. ${efeito}`;
}

/**
 * Preview under the category panel, before saving (spec AC-7). `unica` is the screen's view: the
 * demanda has a single occurrence, so the whole demanda changes category (the backend's answer
 * decides the real effect after saving).
 */
export function textoDeCategoria(nome: string, unica: boolean): string {
  if (unica) return `Com a categoria ${nome}, a demanda inteira passa para ${nome}.`;
  return `Com a categoria ${nome}, esta ocorrência sai desta demanda e passa de novo pelo agrupamento automático com demandas de ${nome}.`;
}
