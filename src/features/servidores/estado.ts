/**
 * State and shared text of the staff administration page (spec AC-21, PW5). Kept outside the
 * `"use server"` file, which may only export async functions. Every message is app-owned pt-BR
 * text: never the server's `message`, a URL, a token or an e-mail the server echoed.
 */

import type { PapelAutorizavel } from "@/server/painel/dominio";

export const ROTULO_DO_PAPEL: Readonly<Record<PapelAutorizavel, string>> = {
  SERVIDOR_PUBLICO: "Servidor público",
  ADMINISTRADOR: "Administrador",
};

export type CampoAutorizacao = "email" | "papel";

/**
 * A link to copy, shown once (the e-mail did not go out). `link` may be relative (`/convite#…`):
 * the dialog completes it with the panel's own origin. `nome`: whose link it is.
 */
export type LinkParaCopiar = {
  link: string;
  expiraEm: string;
  tipo: "convite" | "redefinicao";
  nome: string;
};

export type EstadoAutorizacao =
  | { tipo: "inicial" }
  | { tipo: "sucesso"; mensagem: string; link?: LinkParaCopiar }
  | {
      tipo: "erro";
      /**
       * `campo`: shown on the field (focus goes to it); `conflito`: the e-mail already accepted
       * and is active; `geral`: any other failure.
       */
      causa: "campo" | "conflito" | "geral";
      mensagem: string;
      campos: Readonly<Partial<Record<CampoAutorizacao, string>>>;
    };

/** The row actions confirmed in a dialog. */
export type AcaoServidor = "desativar" | "reenviar" | "cancelar" | "redefinir" | "reconvidar";

export const ACOES_SERVIDOR: readonly AcaoServidor[] = [
  "desativar",
  "reenviar",
  "cancelar",
  "redefinir",
  "reconvidar",
];

export type EstadoAcaoServidor =
  | { tipo: "inicial" }
  | { tipo: "sucesso"; mensagem: string; link?: LinkParaCopiar }
  | {
      tipo: "erro";
      /** `conflito`: the row is no longer in a state for this action; `naoEncontrado`: gone. */
      causa: "conflito" | "naoEncontrado" | "geral";
      mensagem: string;
    };

/** @deprecated name kept for the deactivation: it is an `EstadoAcaoServidor`. */
export type EstadoDesativacao = EstadoAcaoServidor;

export const ESTADO_AUTORIZACAO_INICIAL: EstadoAutorizacao = { tipo: "inicial" };
export const ESTADO_ACAO_INICIAL: EstadoAcaoServidor = { tipo: "inicial" };
export const ESTADO_DESATIVACAO_INICIAL: EstadoDesativacao = ESTADO_ACAO_INICIAL;

export const MAX_EMAIL = 160;

export const MSG_REVISE = "Revise os campos indicados.";
export const MSG_EMAIL_VAZIO = "Informe o e-mail.";
export const MSG_EMAIL_INVALIDO =
  "Use um e-mail só com letras sem acento, números e os símbolos . _ % + - (até 160 caracteres).";
export const MSG_PAPEL_INVALIDO = "Escolha o papel.";
export const MSG_JA_AUTORIZADO = "Este e-mail já aceitou um convite e está ativo.";
export const MSG_CONVITE_ENVIADO =
  "Convite enviado para o e-mail da pessoa. O link vale 1 dia e só pode ser usado uma vez.";
export const MSG_CONVITE_PARA_COPIAR =
  "Convite criado, mas o e-mail não foi enviado. Copie o link e mande só para a pessoa.";
export const MSG_REDEFINICAO_ENVIADA =
  "Link de nova senha enviado por e-mail. A senha antiga e as sessões abertas foram encerradas.";
export const MSG_REDEFINICAO_PARA_COPIAR =
  "Link de nova senha criado, mas o e-mail não foi enviado. A senha antiga e as sessões abertas já foram encerradas. Copie o link e mande só para a pessoa.";
export const MSG_CONVITE_CANCELADO =
  "Convite cancelado. O link enviado não funciona mais; para chamar a pessoa de novo, use Convidar de novo.";
export const MSG_DESATIVADO =
  "Servidor desativado. As sessões e os links abertos dele foram encerrados.";
export const MSG_NAO_PODE_DESATIVAR =
  "Não é possível desativar a sua própria conta nem o último administrador.";
export const MSG_ESTADO_MUDOU = "A situação deste servidor mudou. A lista foi atualizada.";
export const MSG_NAO_ENCONTRADO = "Este servidor não existe mais. A lista foi atualizada.";
