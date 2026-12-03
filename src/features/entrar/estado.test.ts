import { describe, expect, it } from "vitest";

import type { PainelFailure } from "@/server/api/falhas";

import {
  causaDeFalhaDeEntrada,
  destinoDeErro,
  erroDaUrl,
  estadoDeErro,
  estadoDeFalhaDeEntrada,
  estadoDeFalhaDeSenha,
  estadoDeValidacao,
  mensagemDeLimite,
  MSG_INDISPONIVEL,
  MSG_NAO_AUTORIZADO,
  MSG_TENTE_NOVAMENTE,
} from "./estado";

describe("causaDeFalhaDeEntrada (AC-19)", () => {
  it.each<[PainelFailure, string]>([
    [{ tipo: "gestorNaoAutorizado" }, "naoAutorizado"],
    [{ tipo: "tokenGoogleInvalido" }, "tenteNovamente"],
    [{ tipo: "naoAutenticado" }, "tenteNovamente"],
    [{ tipo: "acessoNegado" }, "tenteNovamente"],
    [{ tipo: "requisicaoInvalida", campos: ["vinculo"] }, "tenteNovamente"],
    [{ tipo: "limiteExcedido" }, "limite"],
    [{ tipo: "limiteExcedido", segundos: 60 }, "limite"],
    [{ tipo: "servicoIndisponivel" }, "indisponivel"],
    [{ tipo: "servidor" }, "indisponivel"],
    [{ tipo: "semConexao" }, "indisponivel"],
    [{ tipo: "tempoEsgotado" }, "indisponivel"],
    [{ tipo: "respostaInvalida" }, "indisponivel"],
    [{ tipo: "desconhecida", status: 418 }, "indisponivel"],
  ])("%j vira %s", (falha, causa) => {
    expect(causaDeFalhaDeEntrada(falha).causa).toBe(causa);
  });

  it("guarda a espera do 429", () => {
    expect(causaDeFalhaDeEntrada({ tipo: "limiteExcedido", segundos: 90 })).toEqual({
      causa: "limite",
      segundos: 90,
    });
  });
});

describe("estadoDeFalhaDeEntrada", () => {
  it("usa so texto do app", () => {
    expect(estadoDeFalhaDeEntrada({ tipo: "gestorNaoAutorizado" })).toEqual({
      tipo: "erro",
      causa: "naoAutorizado",
      mensagem: MSG_NAO_AUTORIZADO,
    });
    expect(estadoDeFalhaDeEntrada({ tipo: "tokenGoogleInvalido" })).toMatchObject({
      mensagem: MSG_TENTE_NOVAMENTE,
    });
    expect(estadoDeFalhaDeEntrada({ tipo: "servidor" })).toMatchObject({ mensagem: MSG_INDISPONIVEL });
    expect(estadoDeFalhaDeEntrada({ tipo: "limiteExcedido", segundos: 120 })).toMatchObject({
      mensagem: "Muitas tentativas. Tente de novo em 2 min.",
    });
  });

  it("a mensagem de conta nao autorizada e a do contrato", () => {
    expect(MSG_NAO_AUTORIZADO).toBe("Sua conta Google não tem acesso ao painel. Peça a um administrador.");
  });
});

describe("mensagemDeLimite", () => {
  it.each([
    [120, "Muitas tentativas. Tente de novo em 2 min."],
    [30, "Muitas tentativas. Tente de novo em 1 min."],
    [61, "Muitas tentativas. Tente de novo em 2 min."],
    [undefined, "Muitas tentativas. Tente de novo em alguns minutos."],
    [0, "Muitas tentativas. Tente de novo em alguns minutos."],
    [Number.NaN, "Muitas tentativas. Tente de novo em alguns minutos."],
  ])("%s", (segundos, mensagem) => {
    expect(mensagemDeLimite(segundos)).toBe(mensagem);
  });
});

describe("destinoDeErro e erroDaUrl", () => {
  it.each(["naoAutorizado", "tenteNovamente", "indisponivel"] as const)("ida e volta de %s", (causa) => {
    const url = new URL(destinoDeErro(causa), "https://x.test");
    expect(url.pathname).toBe("/entrar");
    expect(erroDaUrl(url.searchParams.get("erro") ?? undefined, undefined)).toEqual(estadoDeErro(causa));
  });

  it("limite leva a espera e ela volta, com teto de 1 hora", () => {
    const url = new URL(destinoDeErro("limite", 120.2), "https://x.test");
    expect(url.searchParams.get("espera")).toBe("121");
    expect(
      erroDaUrl(url.searchParams.get("erro") ?? undefined, url.searchParams.get("espera") ?? undefined),
    ).toEqual(estadoDeErro("limite", 121));
    expect(new URL(destinoDeErro("limite", 99999), "https://x.test").searchParams.get("espera")).toBe("3600");
    expect(erroDaUrl("limite", "9999")).toEqual(estadoDeErro("limite", 3600));
  });

  it("sem espera valida nao leva o parametro", () => {
    expect(destinoDeErro("limite")).toBe("/entrar?erro=limite");
    expect(destinoDeErro("limite", 0)).toBe("/entrar?erro=limite");
    expect(destinoDeErro("naoAutorizado", 50)).toBe("/entrar?erro=naoAutorizado");
  });

  it.each([undefined, "", "access_denied", "GESTOR_NAO_AUTORIZADO", "naoautorizado", "<b>x</b>"])(
    "erro %j fora do conjunto fechado e ignorado",
    (erro) => {
      expect(erroDaUrl(erro, undefined)).toBeUndefined();
    },
  );

  it("usa o primeiro valor repetido e ignora espera nao numerica ou fora do limite", () => {
    expect(erroDaUrl(["tenteNovamente", "indisponivel"], undefined)).toEqual(estadoDeErro("tenteNovamente"));
    expect(erroDaUrl("limite", "abc")).toEqual(estadoDeErro("limite"));
    expect(erroDaUrl("limite", "-5")).toEqual(estadoDeErro("limite"));
    expect(erroDaUrl("limite", "99999")).toEqual(estadoDeErro("limite"));
    expect(erroDaUrl("tenteNovamente", "120")).toEqual(estadoDeErro("tenteNovamente"));
  });
});

describe("estadoDeFalhaDeSenha (login e-mail/senha AC-15)", () => {
  it("credenciaisInvalidas e a mensagem unica de e-mail ou senha incorretos", () => {
    expect(estadoDeFalhaDeSenha({ tipo: "credenciaisInvalidas" })).toEqual({
      tipo: "erro",
      causa: "credenciais",
      mensagem: "E-mail ou senha incorretos.",
    });
  });

  it("limiteExcedido mostra a espera em minutos", () => {
    expect(estadoDeFalhaDeSenha({ tipo: "limiteExcedido", segundos: 600 })).toMatchObject({
      mensagem: "Muitas tentativas. Tente de novo em 10 min.",
    });
    expect(estadoDeFalhaDeSenha({ tipo: "limiteExcedido" })).toMatchObject({ causa: "limite" });
  });

  it.each<PainelFailure>([
    { tipo: "servicoIndisponivel" },
    { tipo: "semConexao" },
    { tipo: "tempoEsgotado" },
    { tipo: "respostaInvalida" },
    { tipo: "servidor" },
    { tipo: "requisicaoInvalida", campos: ["senha"] },
    { tipo: "naoAutenticado" },
  ])("%j vira Nao foi possivel entrar agora", (falha) => {
    expect(estadoDeFalhaDeSenha(falha)).toMatchObject({ causa: "indisponivel", mensagem: MSG_INDISPONIVEL });
  });

  it("estadoDeValidacao carrega o campo e a mensagem", () => {
    expect(estadoDeValidacao("senha", "Informe a senha.")).toEqual({
      tipo: "erro",
      causa: "validacao",
      mensagem: "Informe a senha.",
      campo: "senha",
    });
  });

  it("as causas de senha nao vem da URL", () => {
    expect(erroDaUrl("credenciais", undefined)).toBeUndefined();
    expect(erroDaUrl("validacao", undefined)).toBeUndefined();
  });
});
