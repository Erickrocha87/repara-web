import {
  appendFileSync,
  existsSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Environment guard of the WD8 suite (spec `docs/specs/2026-11-28-wd8-ponta-a-ponta-local.md`,
 * AC-2, A3, A5). The suite runs only with `WD8_API_BASE_URL`, `WD8_BE0_DIR` and `WD8_RODADA`;
 * without them every test is skipped with one reason line. A set but invalid value fails the
 * suite at load, before any request. Values read here are never printed: the panel key only
 * goes to the panel client, the base URL and directories are not echoed in errors.
 */

export type Ambiente = {
  /** Loopback base URL of the BE-0 backend, without trailing slash. */
  apiBaseUrl: string;
  /** BE-0 scratch directory (sentinels, rodadas, StubGoogle files). */
  be0Dir: string;
  /** Run number 1..9: picks the scenario region. */
  rodada: number;
  /** Backend repository root: cwd of `java tools/be0/StubGoogle.java token`. */
  backendDir: string;
  /** First key of `REPARA_PAINEL_CHAVES` in `<BE0>/segredos.env` (A3). Never printed. */
  chavePainel?: string;
  /** Documentation-range IP sent on the login routes when the key is present. */
  ipCliente?: string;
};

export type EstadoAmbiente =
  | { ativo: true; ambiente: Ambiente }
  | { ativo: false; motivo: string };

const VARIAVEIS = ["WD8_API_BASE_URL", "WD8_BE0_DIR", "WD8_RODADA"] as const;
/** Only the IPv4 loopback literal: `localhost` may resolve elsewhere (hosts file, IPv6). */
const HOST_LOCAL = "127.0.0.1";
const BACKEND_PADRAO = "C:/repara/backend/repara-backend";
export const ARQUIVO_RODADAS = "wd8-rodadas.txt";
/** Root of this repository (`tests/local/` is two levels below it). */
const RAIZ_REPOSITORIO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
/** StubGoogle files left by an interrupted run (`login.ts`, `mintarIdToken`). */
const SOBRAS_LOGIN = /^wd8-(idtoken|nonce)-[0-9a-f-]+\.txt$/;

/** Real, case-folded path of an existing directory (Windows paths compare case-insensitively). */
function caminhoReal(diretorio: string): string {
  const real = realpathSync.native(path.resolve(diretorio));
  return process.platform === "win32" ? real.toLowerCase() : real;
}

function dentroDe(filho: string, pai: string): boolean {
  const relativo = path.relative(pai, filho);
  return relativo === "" || (!relativo.startsWith("..") && !path.isAbsolute(relativo));
}

/**
 * Whether `diretorio` lies inside this repository or inside any git work tree (an ancestor, or
 * itself, holding `.git`), as `tools/be0/app-start.sh` refuses for `BE0_DIR`: the BE-0 directory
 * holds secrets, keys, sentinels and logs that must never land in a work tree.
 */
function dentroDeArvoreGit(diretorio: string): boolean {
  const real = caminhoReal(diretorio);
  if (existsSync(RAIZ_REPOSITORIO) && dentroDe(real, caminhoReal(RAIZ_REPOSITORIO))) return true;
  let atual = real;
  for (;;) {
    if (existsSync(path.join(atual, ".git"))) return true;
    const pai = path.dirname(atual);
    if (pai === atual) return false;
    atual = pai;
  }
}

/** Refuses anything but `http(s)://127.0.0.1[:port]` with no path, query or credentials. */
export function validarBaseUrl(valor: string): string {
  let url: URL;
  try {
    url = new URL(valor);
  } catch {
    throw new Error("WD8_API_BASE_URL recusada: não é uma URL (nenhum pedido feito)");
  }
  const protocoloOk = url.protocol === "http:" || url.protocol === "https:";
  const semExtras =
    url.username === "" && url.password === "" && url.search === "" && url.hash === "";
  const semCaminho = url.pathname === "/" || url.pathname === "";
  if (!protocoloOk || url.hostname !== HOST_LOCAL || !semExtras || !semCaminho) {
    throw new Error(
      "WD8_API_BASE_URL recusada: só http(s)://127.0.0.1, sem caminho (nenhum pedido feito)",
    );
  }
  return url.origin;
}

function rodadasUsadas(be0Dir: string): readonly string[] {
  const arquivo = path.join(be0Dir, ARQUIVO_RODADAS);
  if (!existsSync(arquivo)) return [];
  return readFileSync(arquivo, "utf8")
    .split(/\r?\n/)
    .map((linha) => linha.trim())
    .filter((linha) => linha !== "");
}

/** Reads one variable of `segredos.env` (format of `GerarSegredos.java`). Never printed. */
function lerSegredo(be0Dir: string, nome: string): string | undefined {
  const arquivo = path.join(be0Dir, "segredos.env");
  if (!existsSync(arquivo)) return undefined;
  for (const linha of readFileSync(arquivo, "utf8").split(/\r?\n/)) {
    if (!linha.startsWith(`${nome}=`)) continue;
    let valor = linha.slice(nome.length + 1).trim();
    if (valor.length >= 2 && valor.startsWith("'") && valor.endsWith("'")) {
      valor = valor.slice(1, -1);
    }
    return valor;
  }
  return undefined;
}

/** Names of the required variables that are not set (also used by `vitest.local.config.ts`). */
export function variaveisAusentes(): readonly string[] {
  return VARIAVEIS.filter((nome) => (process.env[nome] ?? "").trim() === "");
}

function avaliar(): EstadoAmbiente {
  const ausentes = variaveisAusentes();
  if (ausentes.length > 0) {
    return { ativo: false, motivo: `variáveis ausentes: ${ausentes.join(", ")}` };
  }
  const apiBaseUrl = validarBaseUrl((process.env.WD8_API_BASE_URL ?? "").trim());

  const be0Dir = (process.env.WD8_BE0_DIR ?? "").trim();
  if (!existsSync(be0Dir) || !statSync(be0Dir).isDirectory()) {
    throw new Error("WD8_BE0_DIR recusado: não é um diretório existente (nenhum pedido feito)");
  }
  if (dentroDeArvoreGit(be0Dir)) {
    throw new Error(
      "WD8_BE0_DIR recusado: está dentro de um repositório git; use um diretório de rascunho fora dele (nenhum pedido feito)",
    );
  }

  const textoRodada = (process.env.WD8_RODADA ?? "").trim();
  if (!/^[1-9]$/.test(textoRodada)) {
    throw new Error("WD8_RODADA recusada: use um inteiro de 1 a 9 (nenhum pedido feito)");
  }
  if (rodadasUsadas(be0Dir).includes(textoRodada)) {
    throw new Error(
      `WD8_RODADA ${textoRodada} já usada (${ARQUIVO_RODADAS}): escolha outra (nenhum pedido feito)`,
    );
  }
  const rodada = Number(textoRodada);

  const backendDir = (process.env.WD8_BACKEND_DIR ?? "").trim() || BACKEND_PADRAO;
  if (!existsSync(path.join(backendDir, "tools", "be0", "StubGoogle.java"))) {
    throw new Error("WD8_BACKEND_DIR recusado: StubGoogle.java não encontrado (nenhum pedido feito)");
  }

  const chave = (lerSegredo(be0Dir, "REPARA_PAINEL_CHAVES") ?? "").split(",")[0]?.trim() ?? "";
  const chavePainel = chave === "" ? undefined : chave;
  return {
    ativo: true,
    ambiente: {
      apiBaseUrl,
      be0Dir,
      rodada,
      backendDir,
      ...(chavePainel === undefined
        ? {}
        : { chavePainel, ipCliente: `192.0.2.${rodada}` }),
    },
  };
}

let estado: EstadoAmbiente | undefined;

/**
 * Evaluated once per process (the suite runs with `isolate: false`). The skip reason line is
 * printed by `vitest.local.config.ts`: a skipped file's console output is not shown.
 */
export function estadoDoAmbiente(): EstadoAmbiente {
  estado ??= avaliar();
  return estado;
}

/** The active environment; throws when the suite is not active (callers run inside `skipIf`). */
export function ambiente(): Ambiente {
  const atual = estadoDoAmbiente();
  if (!atual.ativo) throw new Error("ambiente WD8 inativo");
  return atual.ambiente;
}

/** Deletes StubGoogle token and nonce files an interrupted run left in `<BE0>` (never read). */
function apagarSobrasDeLogin(be0Dir: string): number {
  let apagados = 0;
  for (const nome of readdirSync(be0Dir)) {
    if (!SOBRAS_LOGIN.test(nome)) continue;
    rmSync(path.join(be0Dir, nome), { force: true });
    apagados += 1;
  }
  return apagados;
}

let rodadaIniciada = false;

/**
 * Start of a run, once per process (memoized; the suite runs with `isolate: false`): deletes
 * leftover StubGoogle files, then records this run's N in `<BE0>/wd8-rodadas.txt` (A5). Every
 * test file calls it first in its `beforeAll`, before any request that writes, so N is spent
 * even when a later step fails; `obterCenario` goes through it too.
 */
export function iniciarRodada(): void {
  if (rodadaIniciada) return;
  const { be0Dir, rodada } = ambiente();
  const apagados = apagarSobrasDeLogin(be0Dir);
  if (apagados > 0) console.log(`[wd8] arquivos de login de uma rodada interrompida apagados: ${apagados}`);
  appendFileSync(path.join(be0Dir, ARQUIVO_RODADAS), `${rodada}\n`, "utf8");
  rodadaIniciada = true;
  console.log(`[wd8] rodada ${rodada} registrada em ${ARQUIVO_RODADAS}`);
}
