// @vitest-environment node
import { describe, expect, it } from "vitest";

import {
  MENSAGEM_RESULTADO_INCERTO,
  resultadoIncerto,
  type FalhaTipo,
  type PainelFailure,
} from "./falhas";

/** A record over every kind, so a new one does not compile until it is classified here. */
const INCERTO: Record<FalhaTipo, boolean> = {
  naoAutenticado: false,
  tokenGoogleInvalido: false,
  gestorNaoAutorizado: false,
  credenciaisInvalidas: false,
  conviteInvalido: false,
  acessoNegado: false,
  naoEncontrado: false,
  conflito: false,
  requisicaoInvalida: false,
  limiteExcedido: false,
  servicoIndisponivel: false,
  servidor: true,
  semConexao: true,
  tempoEsgotado: true,
  respostaInvalida: true,
  desconhecida: true,
};

describe("resultadoIncerto", () => {
  it.each(Object.entries(INCERTO) as [FalhaTipo, boolean][])("%s: %s", (tipo, esperado) => {
    const falha = (
      tipo === "requisicaoInvalida" ? { tipo, campos: [] } : { tipo }
    ) as PainelFailure;

    expect(resultadoIncerto(falha)).toBe(esperado);
  });

  it("the message asks to check before trying again", () => {
    expect(MENSAGEM_RESULTADO_INCERTO).toBe(
      "Não foi possível confirmar se a alteração foi salva. A tela foi atualizada: confira antes de tentar de novo.",
    );
  });
});
