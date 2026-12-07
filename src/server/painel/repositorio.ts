import "server-only";

import { ipDaRequisicaoAtual } from "@/server/api/ip-cliente";
import {
  ConfigInvalidaError,
  obterConfig,
  type PainelConfig,
} from "@/server/config";
import { criarPainelHttp } from "./painel-http";
import type { Painel } from "./portas";

// This file is the ONLY place allowed to import `@/server/demo` (ESLint
// `no-restricted-imports` and `no-restricted-syntax`, which also cover
// `import()` and `require()`, AC-2). The import is dynamic and sits behind a
// literal `process.env.NODE_ENV !== "production"` test so that Next replaces
// the test at build time and drops the demo chunk from production output.

/**
 * Chooses the panel implementation from the validated config. Demo in
 * production is refused here too (defense in depth: `lerConfig` already does).
 * `NODE_ENV` is read directly so the bundler can fold the check.
 */
export async function criarPainel(
  config: Pick<PainelConfig, "modo" | "apiBaseUrl" | "chaveIp">,
): Promise<Painel> {
  if (config.modo === "demo") {
    if (process.env.NODE_ENV !== "production") {
      const { criarPainelDemo } = await import("@/server/demo");
      return criarPainelDemo();
    }
    throw new ConfigInvalidaError([
      { variavel: "PAINEL_MODO", mensagem: "O modo demo não é permitido em produção." },
    ]);
  }
  const { apiBaseUrl, chaveIp } = config;
  // Defensive: `lerConfig` already refuses `api` mode without a backend URL.
  if (apiBaseUrl === undefined || apiBaseUrl === "") {
    throw new ConfigInvalidaError([
      { variavel: "REPARA_API_BASE_URL", mensagem: "Defina o endereço do backend." },
    ]);
  }
  return criarPainelHttp({ apiBaseUrl, chaveIp, ipDaRequisicao: ipDaRequisicaoAtual });
}

// The cached panel (and, in demo mode, its in-memory state and sessions) lives
// on `globalThis` so dev HMR, which re-evaluates this module, does not reset it.
// It is single-process and NOT persistent: another server instance or a restart
// starts from scratch.
const CHAVE_CACHE = Symbol.for("repara.painel.emCache");
type ComCache = typeof globalThis & { [CHAVE_CACHE]?: Promise<Painel> };
const globalComCache = globalThis as ComCache;

/**
 * Process-wide panel, created on first use from `process.env`.
 *
 * CONTRACT (`cacheComponents`): call this only AFTER dynamic data has been read
 * in the same render or action (`await cookies()` or `await connection()`).
 * Otherwise Next may try to prerender the call and bake the environment
 * (mode, secret checks) into the build. See `README.md` in this folder.
 */
export function obterPainel(): Promise<Painel> {
  const existente = globalComCache[CHAVE_CACHE];
  if (existente !== undefined) return existente;
  let criando: Promise<Painel>;
  try {
    criando = criarPainel(obterConfig());
  } catch (erro) {
    return Promise.reject(erro);
  }
  // A failed creation must not be cached forever.
  criando.catch(() => {
    if (globalComCache[CHAVE_CACHE] === criando) globalComCache[CHAVE_CACHE] = undefined;
  });
  globalComCache[CHAVE_CACHE] = criando;
  return criando;
}

/** Test hook: forgets the cached panel. */
export function reiniciarPainelParaTeste(): void {
  globalComCache[CHAVE_CACHE] = undefined;
}
