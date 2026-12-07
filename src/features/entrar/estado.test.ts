import { describe, expect, it } from "vitest";

import type { PainelFailure } from "@/server/api/falhas";

import { estadoDeFalhaDeSenha, estadoDeValidacao, mensagemDeLimite, MSG_INDISPONIVEL } from "./estado";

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
});
