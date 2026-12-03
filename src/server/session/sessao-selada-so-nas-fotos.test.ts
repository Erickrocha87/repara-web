// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

/**
 * Guard (spec WD-A16, AC-8): `executarComSessaoSelada` skips `gestorAtual` in `api`
 * mode, which is only safe where the next backend call checks the same bearer. Only
 * the photo proxy may use it. Any mention in another code file counts, comments
 * included, so the check cannot be fooled by an import alias.
 */

const RAIZ_SRC = path.resolve(__dirname, "../..");
const IDENTIFICADOR = /\bexecutarComSessaoSelada\b/;
const DEFINICAO = "server/session/dal.ts";
const PERMITIDOS: readonly string[] = ["server/painel/fotos.ts"];

const CODIGO = /\.[cm]?[jt]sx?$/;
const TESTE = /\.test\.[cm]?[jt]sx?$/;

function listarCodigo(pasta: string): string[] {
  return readdirSync(pasta, { withFileTypes: true }).flatMap((entrada) => {
    const completo = path.join(pasta, entrada.name);
    if (entrada.isDirectory()) return listarCodigo(completo);
    return CODIGO.test(entrada.name) && !TESTE.test(entrada.name) ? [completo] : [];
  });
}

const relativo = (arquivo: string) => path.relative(RAIZ_SRC, arquivo).split(path.sep).join("/");

/** Files, other than the definition, that mention the identifier without being allowed to. */
function usosIndevidos(arquivos: ReadonlyMap<string, string>): string[] {
  return [...arquivos]
    .filter(([nome, codigo]) => nome !== DEFINICAO && !PERMITIDOS.includes(nome) && IDENTIFICADOR.test(codigo))
    .map(([nome]) => nome);
}

const fontes = new Map(listarCodigo(RAIZ_SRC).map((a) => [relativo(a), readFileSync(a, "utf8")]));

describe("executarComSessaoSelada is for the photo route only", () => {
  it("no other non-test file under src/ references it", () => {
    expect(usosIndevidos(fontes)).toEqual([]);
  });

  it("the scan sees the definition and the one allowed user", () => {
    for (const nome of [DEFINICAO, ...PERMITIDOS]) {
      expect(IDENTIFICADOR.test(fontes.get(nome) ?? ""), nome).toBe(true);
    }
  });

  it("the check fails for any other file, an aliased import included", () => {
    const arquivos = new Map([
      [DEFINICAO, "export function executarComSessaoSelada() {}"],
      ["server/painel/fotos.ts", "executarComSessaoSelada();"],
      ["features/x/actions.ts", 'import { executarComSessaoSelada as e } from "@/server/session/dal";'],
      ["features/x/outro.ts", "executarComSessao();"],
    ]);

    expect(usosIndevidos(arquivos)).toEqual(["features/x/actions.ts"]);
  });
});
