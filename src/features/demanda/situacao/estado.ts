import type { StatusDemanda } from "@/server/painel/dominio";

/**
 * State returned by the `alterarSituacao` Server Action for `useActionState` (spec AC-21).
 * Kept outside the `"use server"` file, which may only export async functions. Every
 * message is app-owned pt-BR text: never the server's `message`, a URL or a token.
 */

/** Fields of the form that can carry an error. */
export type CampoSituacao = "status" | "numeroProtocolo" | "motivo";

export type EstadoSituacao =
  | { tipo: "inicial" }
  | { tipo: "sucesso"; status: StatusDemanda; mensagem: string }
  | {
      tipo: "erro";
      /**
       * `campo`: shown on the field(s); `conflito`: the screen is stale, because the demanda
       * changed meanwhile (the page data is refreshed); `geral`: any other failure.
       */
      causa: "campo" | "conflito" | "geral";
      mensagem: string;
      /** Field-level messages (only with `causa: "campo"`). */
      campos: Readonly<Partial<Record<CampoSituacao, string>>>;
    };

export const ESTADO_SITUACAO_INICIAL: EstadoSituacao = { tipo: "inicial" };

/** Official protocol length, in code points of the canonical form (spec AC-21, WD3). */
export const MAX_PROTOCOLO = 50;
/** Reopening reason length, in code points (WD3). */
export const MAX_MOTIVO = 500;

export const MSG_CONFLITO = "Esta demanda mudou enquanto você editava.";
export const MSG_ENCERRADA = "Demanda encerrada.";
export const MSG_SEM_OPCOES = "Nenhuma alteração de situação disponível.";
export const MSG_NAO_ENCONTRADA = "Demanda não encontrada.";
export const MSG_STATUS_INVALIDO = "Escolha uma das situações disponíveis.";
export const MSG_TRANSICAO_INVALIDA = "Esta mudança de situação não é mais permitida.";
export const MSG_PROTOCOLO_OBRIGATORIO = "Informe o protocolo oficial (1 a 50 caracteres).";
export const MSG_PROTOCOLO_INVALIDO =
  "Protocolo inválido. Use de 1 a 50 caracteres, em uma só linha, sem caracteres invisíveis.";
export const MSG_PROTOCOLO_EM_USO = "Este protocolo já está em uso em outra demanda.";
export const MSG_PROTOCOLO_DEFINIDO = "Esta demanda já tem um protocolo oficial.";
export const MSG_MOTIVO_OBRIGATORIO = "Informe o motivo da reabertura (1 a 500 caracteres).";
export const MSG_MOTIVO_INVALIDO =
  "Motivo inválido. Use de 1 a 500 caracteres, em uma só linha, sem caracteres invisíveis.";
export const MSG_REVISE = "Revise os campos indicados.";

export function mensagemDeSucesso(rotulo: string): string {
  return `Situação alterada para ${rotulo}.`;
}
