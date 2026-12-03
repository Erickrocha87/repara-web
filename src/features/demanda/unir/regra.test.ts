import { describe, expect, it } from "vitest";

import type { StatusDemanda } from "@/server/painel/dominio";

import {
  bloqueioDeUniao,
  mensagemDeBloqueio,
  podeInverter,
  type BloqueioDeUniao,
  type DemandaDaRegra,
} from "./regra";

type Forma = "aberta" | "aberta+P" | "andamento" | "andamento+P";

function demanda(id: number, forma: Forma): DemandaDaRegra {
  return {
    id,
    status: forma.startsWith("aberta") ? "ABERTA" : "EM_ANDAMENTO",
    ...(forma.endsWith("+P") ? { numeroProtocolo: `P-${id}` } : {}),
  };
}

describe("bloqueioDeUniao / podeInverter: full truth table of the open demandas", () => {
  // [survivor, absorbed, block, reverse direction allowed]
  it.each<[Forma, Forma, BloqueioDeUniao | undefined, boolean]>([
    ["aberta", "aberta", undefined, true],
    ["aberta", "aberta+P", "protocolo", true],
    ["aberta", "andamento", "maisAvancada", true],
    ["aberta", "andamento+P", "protocolo", true],
    ["aberta+P", "aberta", undefined, false],
    ["aberta+P", "aberta+P", "protocolo", false],
    ["aberta+P", "andamento", "maisAvancada", false],
    ["aberta+P", "andamento+P", "protocolo", false],
    ["andamento", "aberta", undefined, false],
    ["andamento", "aberta+P", "protocolo", false],
    ["andamento", "andamento", undefined, true],
    ["andamento", "andamento+P", "protocolo", true],
    ["andamento+P", "aberta", undefined, false],
    ["andamento+P", "aberta+P", "protocolo", false],
    ["andamento+P", "andamento", undefined, false],
    ["andamento+P", "andamento+P", "protocolo", false],
  ])("survivor %s, absorbed %s -> %s, reverse %s", (sobrevivente, absorvida, bloqueio, inversa) => {
    const a = demanda(42, sobrevivente);
    const b = demanda(7, absorvida);

    expect(bloqueioDeUniao(a, b)).toBe(bloqueio);
    expect(podeInverter(a, b)).toBe(inversa);
  });

  it.each<StatusDemanda>(["RESOLVIDA", "REJEITADA"])(
    "a closed status (%s) is not ranked: only the protocol blocks",
    (status) => {
      const aberta = demanda(42, "aberta");
      const fechada: DemandaDaRegra = { id: 7, status };

      expect(bloqueioDeUniao(aberta, fechada)).toBeUndefined();
      expect(bloqueioDeUniao(fechada, aberta)).toBeUndefined();
      expect(bloqueioDeUniao(aberta, { ...fechada, numeroProtocolo: "P" })).toBe("protocolo");
    },
  );
});

describe("mensagemDeBloqueio", () => {
  it("protocol, with the reverse direction available", () => {
    expect(mensagemDeBloqueio("protocolo", 7, true)).toBe(
      "A demanda 7 tem protocolo. Para quem a acompanha não perder o protocolo, faça a união a partir da demanda 7.",
    );
  });

  it("more advanced, with the reverse direction available", () => {
    expect(mensagemDeBloqueio("maisAvancada", 7, true)).toBe(
      "A demanda 7 está em andamento e esta está aberta. Para quem a acompanha não ver a situação voltar, faça a união a partir da demanda 7.",
    );
  });

  it.each<BloqueioDeUniao>(["protocolo", "maisAvancada"])(
    "neither direction works (%s)",
    (bloqueio) => {
      expect(mensagemDeBloqueio(bloqueio, 7, false)).toBe(
        "Não é possível unir estas demandas pelo painel: nos dois sentidos, quem acompanha uma delas perderia o protocolo ou veria a situação voltar.",
      );
    },
  );
});
