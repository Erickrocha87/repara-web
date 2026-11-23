// @vitest-environment node
import { describe, expect, it } from "vitest";

import type { Papel } from "@/server/painel/dominio";

import {
  abrir,
  MAX_VALOR_ACEITO,
  MAX_VALOR_EMITIDO,
  selar,
  SessaoGrandeDemaisError,
  type ConteudoSessao,
} from "./selo";

const CHAVE = new Uint8Array(32).fill(7);
const OUTRA_CHAVE = new Uint8Array(32).fill(8);
const AGORA = new Date("2026-11-22T12:00:00Z");
const EXPIRA = Math.floor(AGORA.getTime() / 1000) + 3600;
const TOKEN_SENTINELA = "tok-sentinela-9f3a1c";

function conteudo(sobrescrever: Partial<ConteudoSessao> = {}): ConteudoSessao {
  return {
    token: TOKEN_SENTINELA,
    expiraEmSeg: EXPIRA,
    gestor: { nome: "Gestora Fictícia", papel: "SERVIDOR_PUBLICO" },
    ...sobrescrever,
  };
}

/** Flips one bit of the byte at `indice` of the decoded value. */
function adulterar(valor: string, indice: number): string {
  const bytes = Buffer.from(valor, "base64url");
  bytes[indice] = (bytes[indice] ?? 0) ^ 0x01;
  return bytes.toString("base64url");
}

describe("selar / abrir", () => {
  it("abre o que selou, com token, expiracao e gestor", () => {
    const valor = selar(conteudo(), CHAVE);
    expect(abrir(valor, CHAVE, AGORA)).toEqual({ ok: true, conteudo: conteudo() });
  });

  it("nao deixa o token nem o nome em claro no valor do cookie", () => {
    const valor = selar(conteudo(), CHAVE);
    const bytes = Buffer.from(valor, "base64url").toString("latin1");
    expect(valor).not.toContain(TOKEN_SENTINELA);
    expect(bytes).not.toContain(TOKEN_SENTINELA);
    expect(bytes).not.toContain("Gestora");
    expect(valor).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it("usa um IV novo a cada selo", () => {
    expect(selar(conteudo(), CHAVE)).not.toBe(selar(conteudo(), CHAVE));
  });

  it("aceita um segredo maior que 32 bytes", () => {
    const longa = new Uint8Array(48).fill(3);
    expect(abrir(selar(conteudo(), longa), longa, AGORA).ok).toBe(true);
  });
});

describe("adulteracao", () => {
  const valor = selar(conteudo(), CHAVE);
  const tamanho = Buffer.from(valor, "base64url").length;

  it.each([
    ["versao", 0],
    ["iv", 1],
    ["tag", 13],
    ["texto cifrado", tamanho - 1],
    ["texto cifrado (meio)", 30],
  ])("um bit alterado em %s vira invalida", (_nome, indice) => {
    expect(abrir(adulterar(valor, indice), CHAVE, AGORA)).toEqual({
      ok: false,
      motivo: "invalida",
    });
  });

  it("valor truncado ou com bytes extras vira invalida", () => {
    expect(abrir(valor.slice(0, -4), CHAVE, AGORA).ok).toBe(false);
    expect(abrir(`${valor}AAAA`, CHAVE, AGORA).ok).toBe(false);
    expect(abrir(valor.slice(0, 20), CHAVE, AGORA).ok).toBe(false);
  });

  it.each([undefined, "", "   ", "nao e base64url!", "a.b.c", "AAAA"])(
    "lixo %j vira invalida",
    (lixo) => {
      expect(abrir(lixo, CHAVE, AGORA)).toEqual({ ok: false, motivo: "invalida" });
    },
  );
});

describe("chave", () => {
  it("chave diferente (por exemplo, apos rotacao) vira invalida", () => {
    const valor = selar(conteudo(), CHAVE);
    expect(abrir(valor, OUTRA_CHAVE, AGORA)).toEqual({ ok: false, motivo: "invalida" });
  });
});

describe("expiracao", () => {
  const valor = selar(conteudo(), CHAVE);

  it("um segundo antes do vencimento ainda abre", () => {
    expect(abrir(valor, CHAVE, new Date((EXPIRA - 1) * 1000)).ok).toBe(true);
  });

  it("no instante do vencimento e depois vira expirada", () => {
    expect(abrir(valor, CHAVE, new Date(EXPIRA * 1000))).toEqual({
      ok: false,
      motivo: "expirada",
    });
    expect(abrir(valor, CHAVE, new Date((EXPIRA + 86_400) * 1000))).toEqual({
      ok: false,
      motivo: "expirada",
    });
  });

  it("adulteracao de um valor vencido continua invalida, nao expirada", () => {
    const adulterado = adulterar(valor, 40);
    expect(abrir(adulterado, CHAVE, new Date((EXPIRA + 10) * 1000))).toEqual({
      ok: false,
      motivo: "invalida",
    });
  });
});

describe("tamanho", () => {
  it("recusa selar um valor que nao cabe num cookie, sem vazar o conteudo", () => {
    const token = "x".repeat(MAX_VALOR_EMITIDO);
    expect(() => selar(conteudo({ token }), CHAVE)).toThrow(SessaoGrandeDemaisError);
    try {
      selar(conteudo({ token }), CHAVE);
    } catch (erro) {
      expect(String(erro)).not.toContain("xxxx");
    }
  });

  it("um token grande, mas dentro do limite, ainda faz o ciclo completo", () => {
    const token = "t".repeat(2000);
    const valor = selar(conteudo({ token }), CHAVE);
    expect(valor.length).toBeLessThanOrEqual(MAX_VALOR_EMITIDO);
    expect(abrir(valor, CHAVE, AGORA)).toMatchObject({ ok: true, conteudo: { token } });
  });

  it("nao tenta decodificar um valor acima do maximo aceito", () => {
    expect(abrir("A".repeat(MAX_VALOR_ACEITO + 1), CHAVE, AGORA)).toEqual({
      ok: false,
      motivo: "invalida",
    });
  });
});

describe("conteudo autentico mas malformado", () => {
  it("papel desconhecido vira invalida", () => {
    const valor = selar(
      conteudo({ gestor: { nome: "X", papel: "ADMIN" as unknown as Papel } }),
      CHAVE,
    );
    expect(abrir(valor, CHAVE, AGORA)).toEqual({ ok: false, motivo: "invalida" });
  });

  it("token vazio ou expiracao nao positiva vira invalida", () => {
    expect(abrir(selar(conteudo({ token: "" }), CHAVE), CHAVE, AGORA).ok).toBe(false);
    expect(abrir(selar(conteudo({ expiraEmSeg: 0 }), CHAVE), CHAVE, AGORA).ok).toBe(false);
    expect(abrir(selar(conteudo({ expiraEmSeg: 1.5 }), CHAVE), CHAVE, AGORA).ok).toBe(false);
  });
});
