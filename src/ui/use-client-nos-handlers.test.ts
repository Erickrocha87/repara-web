// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

/**
 * Guard against the "Event handlers cannot be passed to Client Component props"
 * error (spec AC-3): a file under `src/ui` that attaches a JSX event handler
 * (`onClick={...}`) must start with the `"use client"` directive, because
 * Server Components render these components and React refuses function props
 * across that boundary. A file without a handler needs no directive.
 */

const RAIZ_UI = __dirname;

/** Matches a JSX event-handler attribute such as `onClick={`. Comments are stripped first. */
const HANDLER_JSX = /\son[A-Z][A-Za-z]*=\{/;

/**
 * Explicit exceptions, relative to `src/ui` with forward slashes. Each one needs
 * a written reason. Keep the map as small as possible.
 */
const EXCECOES: Readonly<Record<string, string>> = {
  "States.tsx":
    "ErrorState so tem handler (onClick={onRetry}) quando um chamador Client passa onRetry; os chamadores Server usam so EmptyState com Link, sem handler. Ver spec erros-dev-button-e-data, Context.",
};

function semComentarios(codigo: string): string {
  return codigo.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
}

function temDiretivaUseClient(codigo: string): boolean {
  return /^\s*(["'])use client\1\s*;?/.test(semComentarios(codigo));
}

function temHandler(codigo: string): boolean {
  return HANDLER_JSX.test(semComentarios(codigo));
}

/** Non-test `.tsx` files directly under `src/ui`. */
function listarComponentes(pasta: string): string[] {
  return readdirSync(pasta)
    .filter((nome) => nome.endsWith(".tsx") && !nome.endsWith(".test.tsx"))
    .map((nome) => path.join(pasta, nome));
}

/** Returns the problem with a file, or undefined when it passes. */
function problema(rel: string, codigo: string): string | undefined {
  if (rel in EXCECOES) return undefined;
  if (temHandler(codigo) && !temDiretivaUseClient(codigo)) {
    return `${rel} tem handler de evento e nao comeca com "use client"`;
  }
  return undefined;
}

const relativo = (arquivo: string) => path.relative(RAIZ_UI, arquivo).split(path.sep).join("/");

describe("componentes de src/ui com handler de evento sao Client Components", () => {
  const componentes = listarComponentes(RAIZ_UI);

  it("encontra os componentes de src/ui", () => {
    expect(componentes.length).toBeGreaterThan(0);
  });

  it.each(componentes.map((c) => [relativo(c), c] as const))(
    "%s com handler de evento comeca com \"use client\"",
    (rel, arquivo) => {
      const codigo = readFileSync(arquivo, "utf8");
      expect(problema(rel, codigo)).toBeUndefined();
    },
  );

  it("as excecoes apontam para arquivos que existem, tem motivo e ainda tem handler", () => {
    const existentes = new Set(componentes.map(relativo));
    for (const [rel, motivo] of Object.entries(EXCECOES)) {
      expect(existentes.has(rel), `${rel} nao existe`).toBe(true);
      expect(motivo.trim().length, `${rel} sem motivo`).toBeGreaterThan(0);
      const codigo = readFileSync(path.join(RAIZ_UI, rel), "utf8");
      expect(temHandler(codigo), `${rel} nao tem mais handler; remova a excecao`).toBe(true);
    }
  });
});

describe("o verificador", () => {
  it("falha para um handler sem a diretiva", () => {
    const codigo = 'export function B() { return <button onClick={() => {}} />; }';
    expect(problema("x.tsx", codigo)).toBeDefined();
  });

  it("ignora handler que so aparece em comentario", () => {
    const codigo = '// <button onClick={f} />\n/* <button onClick={f} /> */\nexport const x = 1;';
    expect(problema("x.tsx", codigo)).toBeUndefined();
  });

  it("aceita arquivo com a diretiva e handler", () => {
    const codigo = '"use client";\nexport function B() { return <button onClick={() => {}} />; }';
    expect(problema("x.tsx", codigo)).toBeUndefined();
  });

  it("aceita a diretiva com aspas simples e comentario antes", () => {
    const codigo = "// comentario\n'use client';\nexport function B() { return <button onClick={() => {}} />; }";
    expect(problema("x.tsx", codigo)).toBeUndefined();
  });

  it("aceita arquivo sem handler mesmo sem a diretiva", () => {
    const codigo = "export function B() { return <span>oi</span>; }";
    expect(problema("x.tsx", codigo)).toBeUndefined();
  });

  it("a diretiva precisa ser a primeira instrucao", () => {
    const codigo = 'import x from "y";\n"use client";\nexport function B() { return <button onClick={f} />; }';
    expect(problema("x.tsx", codigo)).toBeDefined();
  });

  it("a excecao so vale para o arquivo listado", () => {
    const codigo = "export function B() { return <button onClick={f} />; }";
    expect(problema("Outro.tsx", codigo)).toBeDefined();
  });
});
