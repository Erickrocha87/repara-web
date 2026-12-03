import { describe, expect, it } from "vitest";

import { lerCredenciais } from "./validacao";

describe("lerCredenciais", () => {
  it("aceita e-mail e senha validos e apara so o e-mail", () => {
    expect(lerCredenciais("  ana@exemplo.test ", " senha com espaco ")).toEqual({
      ok: true,
      valor: { email: "ana@exemplo.test", senha: " senha com espaco " },
    });
  });

  it.each([[null], [""], ["   "], ["sem-arroba"], ["a@"], ["@"], ["a".repeat(155) + "@b.test"]])(
    "recusa o e-mail %j sem eco do valor",
    (email) => {
      const resultado = lerCredenciais(email, "senha");
      expect(resultado).toMatchObject({
        ok: false,
        estado: { causa: "validacao", campo: "email", mensagem: "Informe um e-mail válido." },
      });
    },
  );

  it("aceita o e-mail de 160 caracteres e recusa o de 161", () => {
    const base = "@b.test";
    expect(lerCredenciais("a".repeat(160 - base.length) + base, "s").ok).toBe(true);
    expect(lerCredenciais("a".repeat(161 - base.length) + base, "s").ok).toBe(false);
  });

  it.each([[null], [""]])("recusa a senha vazia (%j)", (senha) => {
    expect(lerCredenciais("a@b.test", senha)).toMatchObject({
      ok: false,
      estado: { campo: "senha", mensagem: "Informe a senha." },
    });
  });

  it("aceita a senha de 128 e recusa a de 129 caracteres", () => {
    expect(lerCredenciais("a@b.test", "x".repeat(128)).ok).toBe(true);
    const longa = lerCredenciais("a@b.test", "x".repeat(129));
    expect(longa).toMatchObject({ ok: false, estado: { campo: "senha" } });
    expect(JSON.stringify(longa)).not.toContain("xxxx");
  });

  it("um arquivo (File) no lugar de texto e recusado", () => {
    expect(lerCredenciais(new File(["x"], "x.txt"), "s").ok).toBe(false);
    expect(lerCredenciais("a@b.test", new File(["x"], "x.txt")).ok).toBe(false);
  });
});
