// @vitest-environment node
import { describe, expect, it } from "vitest";

import { abrirLogin, selarLogin, type ConteudoLogin } from "./selo-login";
import { selar } from "./selo";

const SEGREDO = new Uint8Array(32).fill(3);
const OUTRO_SEGREDO = new Uint8Array(32).fill(4);
const AGORA = new Date("2026-11-23T12:00:00Z");
const FUTURO = Math.floor(AGORA.getTime() / 1000) + 600;

const CONTEUDO: ConteudoLogin = {
  state: "STATE-SENTINELA",
  verificador: "VERIFICADOR-SENTINELA".padEnd(43, "x"),
  vinculo: "VINCULO-SENTINELA".padEnd(43, "y"),
  expiraEmSeg: FUTURO,
};

describe("selo do cookie de login", () => {
  it("ida e volta devolve o conteudo", () => {
    const valor = selarLogin(CONTEUDO, SEGREDO);
    expect(abrirLogin(valor, SEGREDO, AGORA)).toEqual({ ok: true, conteudo: CONTEUDO });
  });

  it("o valor selado nao mostra state, verificador nem vinculo", () => {
    const valor = selarLogin(CONTEUDO, SEGREDO);
    for (const segredo of [CONTEUDO.state, CONTEUDO.verificador, CONTEUDO.vinculo]) {
      expect(valor).not.toContain(segredo);
      expect(Buffer.from(valor, "base64url").toString("utf8")).not.toContain(segredo);
    }
  });

  it("dois selos do mesmo conteudo diferem (iv aleatorio)", () => {
    expect(selarLogin(CONTEUDO, SEGREDO)).not.toBe(selarLogin(CONTEUDO, SEGREDO));
  });

  it("outra chave, adulteracao e lixo sao invalidos", () => {
    const valor = selarLogin(CONTEUDO, SEGREDO);
    expect(abrirLogin(valor, OUTRO_SEGREDO, AGORA)).toEqual({ ok: false, motivo: "invalido" });

    const bytes = Buffer.from(valor, "base64url");
    bytes[bytes.length - 1] = (bytes[bytes.length - 1] ?? 0) ^ 1;
    expect(abrirLogin(bytes.toString("base64url"), SEGREDO, AGORA)).toEqual({
      ok: false,
      motivo: "invalido",
    });

    for (const lixo of [undefined, "", "lixo", "a".repeat(5000), "***", valor.slice(0, 20)]) {
      expect(abrirLogin(lixo, SEGREDO, AGORA)).toEqual({ ok: false, motivo: "invalido" });
    }
  });

  it("vencido e expirado, e no instante exato tambem", () => {
    const valor = selarLogin(CONTEUDO, SEGREDO);
    expect(abrirLogin(valor, SEGREDO, new Date(FUTURO * 1000))).toEqual({
      ok: false,
      motivo: "expirado",
    });
    expect(abrirLogin(valor, SEGREDO, new Date(FUTURO * 1000 - 1000)).ok).toBe(true);
  });

  it("um cookie de sessao nao abre como cookie de login", () => {
    const sessao = selar(
      { token: "t", expiraEmSeg: FUTURO, gestor: { nome: "N", papel: "SERVIDOR_PUBLICO" } },
      SEGREDO,
    );
    expect(abrirLogin(sessao, SEGREDO, AGORA)).toEqual({ ok: false, motivo: "invalido" });
  });

  it("campo vazio ou expiracao invalida no conteudo selado e invalido", () => {
    expect(abrirLogin(selarLogin({ ...CONTEUDO, state: "" }, SEGREDO), SEGREDO, AGORA).ok).toBe(false);
    expect(abrirLogin(selarLogin({ ...CONTEUDO, vinculo: "" }, SEGREDO), SEGREDO, AGORA).ok).toBe(false);
    expect(abrirLogin(selarLogin({ ...CONTEUDO, expiraEmSeg: 0 }, SEGREDO), SEGREDO, AGORA).ok).toBe(false);
  });
});
