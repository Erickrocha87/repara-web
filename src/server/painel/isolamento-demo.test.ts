// @vitest-environment node
import path from "node:path";

import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

// Lints with the project's real config (spec AC-2): the demo may only be
// reached from src/server/painel/repositorio.ts, by any import form.

const RAIZ = path.resolve(__dirname, "../../..");
const REGRAS = ["no-restricted-imports", "no-restricted-syntax"];

async function violacoes(codigo: string, arquivo: string): Promise<string[]> {
  const eslint = new ESLint({ cwd: RAIZ });
  const [resultado] = await eslint.lintText(codigo, {
    filePath: path.join(RAIZ, arquivo),
  });
  return (resultado?.messages ?? [])
    .filter((m) => m.ruleId !== null && REGRAS.includes(m.ruleId))
    .map((m) => m.ruleId ?? "");
}

describe("isolamento do demo (lint)", () => {
  const timeout = 60_000;

  it("recusa import estatico", async () => {
    const r = await violacoes(
      'import { criarPainelDemo } from "@/server/demo";\nexport const x = criarPainelDemo;\n',
      "src/app/exemplo.ts",
    );
    expect(r).toContain("no-restricted-imports");
  }, timeout);

  it("recusa import dinamico", async () => {
    const r = await violacoes(
      'export async function f() { return import("@/server/demo"); }\n',
      "src/app/exemplo.ts",
    );
    expect(r).toContain("no-restricted-syntax");
  }, timeout);

  it("recusa export from", async () => {
    const r = await violacoes(
      'export { criarPainelDemo } from "@/server/demo";\n',
      "src/app/exemplo.ts",
    );
    expect(r).toContain("no-restricted-imports");
  }, timeout);

  it("recusa caminho relativo para o demo dentro de src/server", async () => {
    const estatico = await violacoes(
      'import { criarPainelDemo } from "../demo";\nexport const x = criarPainelDemo;\n',
      "src/server/painel/outro.ts",
    );
    expect(estatico).toContain("no-restricted-imports");
    const dinamico = await violacoes(
      'export async function f() { return import("../demo/painel-demo"); }\n',
      "src/server/painel/outro.ts",
    );
    expect(dinamico).toContain("no-restricted-syntax");
  }, timeout);

  it("recusa caminho relativo que atravessa server/demo de fora", async () => {
    const r = await violacoes(
      'import { criarPainelDemo } from "../../server/demo";\nexport const x = criarPainelDemo;\n',
      "src/features/shell/x.ts",
    );
    expect(r).toContain("no-restricted-imports");
  }, timeout);

  it("recusa require e template literal no import()", async () => {
    const req = await violacoes(
      'const d = require("@/server/demo");\nexport default d;\n',
      "src/app/exemplo.ts",
    );
    expect(req).toContain("no-restricted-syntax");
    const tpl = await violacoes(
      "export async function f() { return import(`@/server/demo`); }\n",
      "src/app/exemplo.ts",
    );
    expect(tpl).toContain("no-restricted-syntax");
  }, timeout);

  it("nao bloqueia uma pasta demo que nao e o demo do servidor", async () => {
    const r = await violacoes(
      'import { x } from "./demo/exemplo";\nexport const y = x;\n',
      "src/features/shell/x.ts",
    );
    expect(r).toEqual([]);
  }, timeout);

  it("permite o ponto de selecao (repositorio.ts)", async () => {
    const eslint = new ESLint({ cwd: RAIZ });
    const [resultado] = await eslint.lintFiles(["src/server/painel/repositorio.ts"]);
    const regras = (resultado?.messages ?? [])
      .map((m) => m.ruleId)
      .filter((id) => id !== null && REGRAS.includes(id));
    expect(regras).toEqual([]);
  }, timeout);
});
