/**
 * State returned by the `buscarDemanda` Server Action for `useActionState`
 * (spec AC-15). Kept outside the `"use server"` file, which may only export
 * async functions. Field names of the form: `q` plus the current filters.
 */

export type EstadoBusca =
  | { tipo: "inicial" }
  | {
      tipo: "erro";
      /** App-owned pt-BR text. */
      mensagem: string;
      /** The text the user typed, so the field can be refilled. */
      q: string;
    };

export const ESTADO_BUSCA_INICIAL: EstadoBusca = { tipo: "inicial" };

export const MSG_CODIGO_NAO_ENCONTRADO =
  "Nenhuma demanda para este código. Se for um protocolo, busque só uma parte dele.";

export const MSG_CODIGO_NO_TEXTO =
  "Para buscar pelo código de rastreio, digite só o código (RPR-XXXX-XXXX).";
