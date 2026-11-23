// @vitest-environment node
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

/**
 * Guard against the "the layout already checks" mistake (spec AC-8): a layout is
 * not re-rendered on client navigations, so EVERY page under `(painel)` must
 * call the data access layer itself, either directly or in a component it
 * imports directly. Server Actions and Route Handlers are covered by the DAL
 * tests (`executarComSessao` / `sessaoParaAcao`).
 */

const RAIZ_SRC = path.resolve(__dirname, "../..");
const RAIZ_PAINEL = __dirname;

/** Calls that count as "the page checks the session". `sessaoOuTela` wraps `getGestorAtual`. */
const CHAMADAS_DO_DAL = /\b(?:getGestorAtual|executarComSessao|sessaoParaAcao|sessaoOuTela)\s*\(/;

/**
 * Explicit exceptions, relative to `src/app/(painel)` with forward slashes. Each
 * one needs a written reason: a page listed here is NOT checked. Keep it empty
 * unless a page truly needs no session (the panel has none today: `/entrar` is
 * outside `(painel)`).
 */
const EXCECOES: Readonly<Record<string, string>> = {};

function semComentarios(codigo: string): string {
  return codigo.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
}

function resolverImportLocal(origem: string, especificador: string): string | undefined {
  let base: string;
  if (especificador.startsWith("@/")) base = path.join(RAIZ_SRC, especificador.slice(2));
  else if (especificador.startsWith(".")) base = path.resolve(path.dirname(origem), especificador);
  else return undefined;
  const candidatos = [`${base}.tsx`, `${base}.ts`, path.join(base, "index.tsx"), path.join(base, "index.ts")];
  return candidatos.find((c) => existsSync(c));
}

function importsLocais(arquivo: string, codigo: string): string[] {
  const achados: string[] = [];
  for (const m of codigo.matchAll(/(?:from|import)\s*\(?\s*["']([^"']+)["']/g)) {
    const alvo = resolverImportLocal(arquivo, m[1] ?? "");
    if (alvo !== undefined) achados.push(alvo);
  }
  return achados;
}

type Leitor = (arquivo: string) => string;

/** True when the page, or a local module it imports directly, calls the DAL. */
function paginaChamaODal(pagina: string, ler: Leitor = (a) => readFileSync(a, "utf8")): boolean {
  const codigo = semComentarios(ler(pagina));
  if (CHAMADAS_DO_DAL.test(codigo)) return true;
  return importsLocais(pagina, codigo).some((alvo) =>
    CHAMADAS_DO_DAL.test(semComentarios(ler(alvo))),
  );
}

function listarPaginas(pasta: string): string[] {
  const achados: string[] = [];
  for (const nome of readdirSync(pasta)) {
    const completo = path.join(pasta, nome);
    if (statSync(completo).isDirectory()) achados.push(...listarPaginas(completo));
    else if (nome === "page.tsx") achados.push(completo);
  }
  return achados;
}

const relativo = (arquivo: string) => path.relative(RAIZ_PAINEL, arquivo).split(path.sep).join("/");

describe("toda pagina do painel chama o DAL", () => {
  const paginas = listarPaginas(RAIZ_PAINEL);

  it("encontra as paginas do painel", () => {
    expect(paginas.length).toBeGreaterThan(0);
  });

  it.each(paginas.map((p) => [relativo(p), p] as const))(
    "%s chama getGestorAtual()/executarComSessao() (ou um componente importado por ela chama)",
    (rel, pagina) => {
      if (rel in EXCECOES) return;
      expect(paginaChamaODal(pagina), `${rel} nao chama o DAL`).toBe(true);
    },
  );

  it("as excecoes apontam para paginas que existem e tem motivo", () => {
    const existentes = new Set(paginas.map(relativo));
    for (const [rel, motivo] of Object.entries(EXCECOES)) {
      expect(existentes.has(rel), `${rel} nao existe`).toBe(true);
      expect(motivo.trim().length, `${rel} sem motivo`).toBeGreaterThan(0);
    }
  });

  it("sessaoOuTela, aceito como chamada do DAL, de fato chama getGestorAtual()", () => {
    const arquivo = path.join(RAIZ_SRC, "features/shell/sessao-ou-tela.tsx");
    expect(/\bgetGestorAtual\s*\(/.test(semComentarios(readFileSync(arquivo, "utf8")))).toBe(true);
  });
});

describe("o verificador", () => {
  const raiz = path.join(RAIZ_PAINEL, "x");
  const pagina = path.join(raiz, "page.tsx");
  const lerDe = (arquivos: Record<string, string>): Leitor => (a) => {
    const codigo = arquivos[a];
    if (codigo === undefined) throw new Error(`arquivo inesperado: ${a}`);
    return codigo;
  };

  it("falha para uma pagina que nao chama o DAL", () => {
    expect(paginaChamaODal(pagina, lerDe({ [pagina]: "export default function P(){return null}" }))).toBe(false);
  });

  it("nao aceita a chamada que so aparece em comentario", () => {
    const codigo = '// getGestorAtual()\n/* executarComSessao() */\nexport default function P(){return null}';
    expect(paginaChamaODal(pagina, lerDe({ [pagina]: codigo }))).toBe(false);
  });

  it("aceita a chamada direta na pagina", () => {
    const codigo = "export default async function P(){ await getGestorAtual(); return null }";
    expect(paginaChamaODal(pagina, lerDe({ [pagina]: codigo }))).toBe(true);
  });

  it("aceita a chamada em um componente importado diretamente", () => {
    const componente = path.join(RAIZ_SRC, "features/demandas/FilaDemandas.tsx");
    const mapa = {
      [pagina]: 'import { FilaDemandas } from "@/features/demandas/FilaDemandas";\nexport default function P(){return null}',
      [componente]: "export async function FilaDemandas(){ await sessaoOuTela(); }",
    };
    expect(paginaChamaODal(pagina, lerDe(mapa))).toBe(true);
  });

  it("um componente importado que nao chama o DAL nao basta", () => {
    const componente = path.join(RAIZ_SRC, "features/demandas/FilaDemandas.tsx");
    const mapa = {
      [pagina]: 'import { FilaDemandas } from "@/features/demandas/FilaDemandas";\nexport default function P(){return null}',
      [componente]: "export function FilaDemandas(){ return null }",
    };
    expect(paginaChamaODal(pagina, lerDe(mapa))).toBe(false);
  });
});
