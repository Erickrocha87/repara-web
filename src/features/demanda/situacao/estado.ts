import type { StatusDemanda } from "@/server/painel/dominio";

/**
 * State returned by the `alterarSituacao` Server Action for `useActionState` (spec AC-21).
 * Kept outside the `"use server"` file, which may only export async functions. Every
 * message is app-owned pt-BR text: never the server's `message`, a URL or a token.
 */

/** Fields of the form that can carry an error. */
export type CampoSituacao = "status" | "numeroProtocolo";

export type EstadoSituacao =
  | { tipo: "inicial" }
  | { tipo: "sucesso"; status: StatusDemanda; mensagem: string }
  | {
      tipo: "erro";
      /**
       * `campo`: shown on the field(s); `conflito`: the demanda changed meanwhile (the page
       * data is refreshed); `geral`: any other failure.
       */
      causa: "campo" | "conflito" | "geral";
      mensagem: string;
      /** Field-level messages (only with `causa: "campo"`). */
      campos: Readonly<Partial<Record<CampoSituacao, string>>>;
    };

export const ESTADO_SITUACAO_INICIAL: EstadoSituacao = { tipo: "inicial" };

/** Official protocol length (spec AC-21, column size V3). */
export const MAX_PROTOCOLO = 50;

export const MSG_CONFLITO = "Esta demanda mudou enquanto você editava.";
export const MSG_ENCERRADA = "Demanda encerrada.";
export const MSG_NAO_ENCONTRADA = "Demanda não encontrada.";
export const MSG_STATUS_INVALIDO = "Escolha uma das situações disponíveis.";
export const MSG_PROTOCOLO_OBRIGATORIO = "Informe o protocolo oficial (1 a 50 caracteres).";
export const MSG_REVISE = "Revise os campos indicados.";

export function mensagemDeSucesso(rotulo: string): string {
  return `Situação alterada para ${rotulo}.`;
}
