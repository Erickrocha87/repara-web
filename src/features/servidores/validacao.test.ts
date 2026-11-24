import { describe, expect, it } from "vitest";

import type { Servidor } from "@/server/painel/dominio";

import { MSG_EMAIL_INVALIDO, MSG_EMAIL_VAZIO, MSG_PAPEL_INVALIDO } from "./estado";
import {
  ehLinhaDoGestor,
  ehUltimoAdministrador,
  emailValido,
  erroDeEmail,
  lerIdServidor,
  lerPapel,
  lerPedidoAutorizacao,
} from "./validacao";

function formulario(campos: Record<string, string | File>): FormData {
  const dados = new FormData();
  for (const [chave, valor] of Object.entries(campos)) dados.set(chave, valor);
  return dados;
}

describe("emailValido (regra do backend EmailGestor)", () => {
  it.each([
    "a@b",
    "maria.silva@exemplo.test",
    "a_b%c+d-e@sub.dominio-1.com.br",
    "A@B.C",
    "x@1.2",
    `${"a".repeat(150)}@b.co`,
  ])("aceita %s", (email) => {
    expect(emailValido(email)).toBe(true);
  });

  it.each([
    ["vazio", ""],
    ["sem arroba", "maria"],
    ["so arroba", "@"],
    ["sem parte local", "@exemplo.test"],
    ["sem dominio", "maria@"],
    ["dois arrobas", "a@b@c.co"],
    ["espaco no meio", "a b@c.co"],
    ["espaco no fim", "a@c.co "],
    ["tab", "a@c.co\t"],
    ["quebra de linha no fim", "a@c.co\n"],
    ["virgula", "a,b@c.co"],
    ["aspas", '"a"@c.co'],
    ["menor que", "a<b>@c.co"],
    ["acentuado", "josé@c.co"],
    ["letra parecida (cirilico)", "а@c.co"],
    ["dominio com sublinhado", "a@b_c.co"],
    ["dominio com mais", "a@b+c.co"],
    ["emoji", "a@\u{1F600}.co"],
    ["caractere de controle", "a\u0000@c.co"],
  ])("recusa %s", (_nome, email) => {
    expect(emailValido(email)).toBe(false);
  });

  it("160 caracteres e o limite (aceita 160, recusa 161)", () => {
    const base = "@b.co";
    expect(emailValido("a".repeat(160 - base.length) + base)).toBe(true);
    expect(emailValido("a".repeat(161 - base.length) + base)).toBe(false);
  });
});

describe("erroDeEmail", () => {
  it("vazio, invalido e ok", () => {
    expect(erroDeEmail("")).toBe(MSG_EMAIL_VAZIO);
    expect(erroDeEmail("x")).toBe(MSG_EMAIL_INVALIDO);
    expect(erroDeEmail("x@y.co")).toBeUndefined();
  });
});

describe("lerPapel", () => {
  it("aceita so os dois valores exatos", () => {
    expect(lerPapel("SERVIDOR_PUBLICO")).toBe("SERVIDOR_PUBLICO");
    expect(lerPapel("ADMINISTRADOR")).toBe("ADMINISTRADOR");
  });

  it.each(["USUARIO", "administrador", "Administrador", "", " ADMINISTRADOR", null, undefined, 1])(
    "recusa %s",
    (valor) => {
      expect(lerPapel(valor)).toBeUndefined();
    },
  );
});

describe("lerPedidoAutorizacao", () => {
  it("le e-mail e papel, aparando espacos nas pontas", () => {
    expect(lerPedidoAutorizacao(formulario({ email: "  ana@exemplo.test \n", papel: "ADMINISTRADOR" }))).toEqual({
      ok: true,
      pedido: { email: "ana@exemplo.test", papel: "ADMINISTRADOR" },
    });
  });

  it("so olha os dois campos conhecidos (o resto e ignorado)", () => {
    const r = lerPedidoAutorizacao(
      formulario({ email: "a@b.co", papel: "SERVIDOR_PUBLICO", usuarioId: "9", ativo: "false" }),
    );
    expect(r).toEqual({ ok: true, pedido: { email: "a@b.co", papel: "SERVIDOR_PUBLICO" } });
  });

  it("espaco no meio continua invalido (so as pontas sao aparadas)", () => {
    const r = lerPedidoAutorizacao(formulario({ email: "a b@c.co", papel: "SERVIDOR_PUBLICO" }));
    expect(r).toEqual({ ok: false, campos: { email: MSG_EMAIL_INVALIDO } });
  });

  it("e-mail ausente, vazio ou arquivo: pede o e-mail", () => {
    const arquivo = new File(["x"], "x.txt");
    for (const dados of [
      formulario({ papel: "SERVIDOR_PUBLICO" }),
      formulario({ email: "   ", papel: "SERVIDOR_PUBLICO" }),
      formulario({ email: arquivo, papel: "SERVIDOR_PUBLICO" }),
    ]) {
      expect(lerPedidoAutorizacao(dados)).toEqual({ ok: false, campos: { email: MSG_EMAIL_VAZIO } });
    }
  });

  it("papel ausente ou fora da lista (USUARIO) e erro do campo papel", () => {
    expect(lerPedidoAutorizacao(formulario({ email: "a@b.co" }))).toEqual({
      ok: false,
      campos: { papel: MSG_PAPEL_INVALIDO },
    });
    expect(lerPedidoAutorizacao(formulario({ email: "a@b.co", papel: "USUARIO" }))).toEqual({
      ok: false,
      campos: { papel: MSG_PAPEL_INVALIDO },
    });
  });

  it("os dois erros juntos", () => {
    expect(lerPedidoAutorizacao(formulario({ email: "x", papel: "?" }))).toEqual({
      ok: false,
      campos: { email: MSG_EMAIL_INVALIDO, papel: MSG_PAPEL_INVALIDO },
    });
  });
});

describe("lerIdServidor", () => {
  it.each([
    ["1", 1],
    ["42", 42],
    ["9007199254740", 9007199254740],
  ])("aceita %s", (texto, esperado) => {
    expect(lerIdServidor(texto)).toBe(esperado);
  });

  it.each(["", "0", "01", "-1", "+1", "1.5", "1e3", " 1", "1 ", "abc", "1/../2", "9".repeat(17), null, undefined, 5])(
    "recusa %s",
    (valor) => {
      expect(lerIdServidor(valor)).toBeUndefined();
    },
  );
});

function servidor(id: number, extra: Partial<Servidor> = {}): Servidor {
  return {
    id,
    nome: `Nome ${id}`,
    email: `p${id}@exemplo.test`,
    papel: "SERVIDOR_PUBLICO",
    ativo: true,
    vinculado: true,
    criadoEm: "2026-11-01T10:00:00Z",
    ...extra,
  };
}

describe("ehLinhaDoGestor", () => {
  it("reconhece a linha pelo nome quando ele e unico", () => {
    const lista = [servidor(1), servidor(2)];
    expect(ehLinhaDoGestor(lista, lista[0]!, "Nome 1")).toBe(true);
    expect(ehLinhaDoGestor(lista, lista[1]!, "Nome 1")).toBe(false);
  });

  it("nome repetido e ambiguo: ninguem e marcado (o backend decide com 409)", () => {
    const lista = [servidor(1, { nome: "Ana" }), servidor(2, { nome: "Ana" })];
    expect(ehLinhaDoGestor(lista, lista[0]!, "Ana")).toBe(false);
    expect(ehLinhaDoGestor(lista, lista[1]!, "Ana")).toBe(false);
  });

  it("sem nenhuma linha com o nome do gestor, ninguem e marcado", () => {
    const lista = [servidor(1)];
    expect(ehLinhaDoGestor(lista, lista[0]!, "Outra pessoa")).toBe(false);
  });
});

describe("ehUltimoAdministrador", () => {
  const admin = (id: number, extra: Partial<Servidor> = {}) => servidor(id, { papel: "ADMINISTRADOR", ...extra });

  it("o unico administrador ativo e o ultimo", () => {
    const lista = [admin(1), servidor(2)];
    expect(ehUltimoAdministrador(lista, lista[0]!)).toBe(true);
    expect(ehUltimoAdministrador(lista, lista[1]!)).toBe(false);
  });

  it("com outro administrador ativo, nenhum e o ultimo", () => {
    const lista = [admin(1), admin(2)];
    expect(ehUltimoAdministrador(lista, lista[0]!)).toBe(false);
  });

  it("um administrador desativado nao conta como ativo", () => {
    const lista = [admin(1), admin(2, { ativo: false })];
    expect(ehUltimoAdministrador(lista, lista[0]!)).toBe(true);
    expect(ehUltimoAdministrador(lista, lista[1]!)).toBe(false);
  });
});
