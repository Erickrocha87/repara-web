import { ConfigInvalidaError } from "@/server/config";

import { AdaptadorIndisponivelError } from "./repositorio";

/**
 * Typed, pt-BR description of the errors `obterPainel()` can reject with, for
 * the configuration error page (AC-1; mounted by T5/T7). It carries variable
 * NAMES and app-owned text only, never values or stack traces. Returns
 * `undefined` for any other error: callers must rethrow it (it is not a
 * configuration problem).
 */
export type ErroDeConfiguracaoPainel = {
  tipo: "configInvalida" | "adaptadorIndisponivel";
  titulo: string;
  mensagem: string;
  detalhes: readonly { variavel: string; mensagem: string }[];
};

export function descreverErroDeConfiguracao(
  erro: unknown,
): ErroDeConfiguracaoPainel | undefined {
  if (erro instanceof ConfigInvalidaError) {
    return {
      tipo: "configInvalida",
      titulo: "Configuração inválida",
      mensagem:
        "Corrija as variáveis de ambiente listadas e reinicie o painel.",
      detalhes: erro.erros.map((e) => ({ variavel: e.variavel, mensagem: e.mensagem })),
    };
  }
  if (erro instanceof AdaptadorIndisponivelError) {
    return {
      tipo: "adaptadorIndisponivel",
      titulo: "Painel ainda não conectado ao backend",
      mensagem:
        "A integração com o backend ainda não está disponível. Fora de produção, use PAINEL_MODO=demo.",
      detalhes: [],
    };
  }
  return undefined;
}
