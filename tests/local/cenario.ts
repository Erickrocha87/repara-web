import { randomUUID } from "node:crypto";

import type { PainelRepositorio } from "@/server/painel/portas";

import { ambiente, iniciarRodada } from "./ambiente";
import { esquecerSessao, painelDoTeste } from "./contexto";
import { ADMIN, abrirSessao } from "./login";
import { exigirOk, registrarSentinela, resultadoDe } from "./sigilo";

/**
 * Synthetic scenario of a WD8 run (spec AC-4), created through the citizen API of the backend
 * contract (`POST /session/anonymous`, multipart `POST /ocorrencia`, `POST /ocorrencia/consulta`)
 * in the region lat `-18.5 - 0.1*(N-1)`, lng `-47.9 + 0.01*i` (point i), with the themes and the
 * layout of `SmokePainel.preparar` (same point and theme: ASSOCIADA; same point, other theme:
 * EM_REVISAO). Ids are resolved through the panel adapters with a setup admin session that is
 * closed at the end. Only step names, keys and statuses are printed.
 */

export type Chave =
  | "sit"
  | "a1"
  | "a2"
  | "b1"
  | "b2"
  | "r1"
  | "r2"
  | "c1"
  | "c2"
  | "d1"
  | "e1"
  | "e2"
  | "e3"
  | "unis"
  | "unia"
  | "unic";

type StatusFinal = "NOVA_DEMANDA" | "ASSOCIADA" | "EM_REVISAO";
type CodigoCategoria = "BURACO" | "ESGOTO" | "DEJETO" | "POSTE_CAIDO";

type Relato = {
  chave: Chave;
  categoria: CodigoCategoria;
  ponto: number;
  tema: string;
  onda: 1 | 2;
  esperado: StatusFinal;
};

/**
 * - `sit`: single-report demanda for the status change.
 * - `a1`+`a2`, `b1`+`b2`, `r1`+`r2`: `a2`, `b2`, `r2` under review (ASSOCIAR, NOVA_DEMANDA, REPROCESSAR).
 * - `c1`+`c2`: two-occurrence demanda (split).
 * - `d1`: single-occurrence demanda; `e1`+`e2`: two-occurrence demanda; `e3`: ESGOTO demanda at the
 *   point of `e` (category correction, as `SmokePainel` P-14).
 * - `unis`, `unia`, `unic`: three BURACO demandas for the union (`unic` is closed by the union checks).
 */
export const RELATOS: readonly Relato[] = [
  { chave: "sit", categoria: "BURACO", ponto: 1, tema: "t7sit", onda: 1, esperado: "NOVA_DEMANDA" },
  { chave: "a1", categoria: "BURACO", ponto: 2, tema: "t7rev1", onda: 1, esperado: "NOVA_DEMANDA" },
  { chave: "b1", categoria: "ESGOTO", ponto: 3, tema: "t7rev3", onda: 1, esperado: "NOVA_DEMANDA" },
  { chave: "c1", categoria: "DEJETO", ponto: 4, tema: "t7sep", onda: 1, esperado: "NOVA_DEMANDA" },
  { chave: "d1", categoria: "POSTE_CAIDO", ponto: 5, tema: "t7catf", onda: 1, esperado: "NOVA_DEMANDA" },
  { chave: "e1", categoria: "BURACO", ponto: 6, tema: "t7catv", onda: 1, esperado: "NOVA_DEMANDA" },
  { chave: "e3", categoria: "ESGOTO", ponto: 6, tema: "t7catz", onda: 1, esperado: "NOVA_DEMANDA" },
  { chave: "unis", categoria: "BURACO", ponto: 7, tema: "t7unis", onda: 1, esperado: "NOVA_DEMANDA" },
  { chave: "unia", categoria: "BURACO", ponto: 8, tema: "t7unia", onda: 1, esperado: "NOVA_DEMANDA" },
  { chave: "unic", categoria: "BURACO", ponto: 9, tema: "sinal", onda: 1, esperado: "NOVA_DEMANDA" },
  { chave: "r1", categoria: "POSTE_CAIDO", ponto: 10, tema: "luz", onda: 1, esperado: "NOVA_DEMANDA" },
  { chave: "a2", categoria: "BURACO", ponto: 2, tema: "t7rev2", onda: 2, esperado: "EM_REVISAO" },
  { chave: "b2", categoria: "ESGOTO", ponto: 3, tema: "t7rev4", onda: 2, esperado: "EM_REVISAO" },
  { chave: "r2", categoria: "POSTE_CAIDO", ponto: 10, tema: "ponte", onda: 2, esperado: "EM_REVISAO" },
  { chave: "c2", categoria: "DEJETO", ponto: 4, tema: "t7sep", onda: 2, esperado: "ASSOCIADA" },
  { chave: "e2", categoria: "BURACO", ponto: 6, tema: "t7catv", onda: 2, esperado: "ASSOCIADA" },
];

export type ItemCenario = {
  chave: Chave;
  /** Tracking code: a read capability. Sentinel; compare as a boolean only; never print. */
  codigo: string;
  /** Citizen description sent (synthetic). Sentinel; never print. */
  descricao: string;
  categoria: CodigoCategoria;
  /** Final matching status observed through the citizen lookup. */
  statusOcorrencia: StatusFinal;
  /** Demanda of the occurrence; absent while under review. */
  demandaId?: number;
  ocorrenciaId: number;
  imagemIds: readonly string[];
};

export type Cenario = {
  rodada: number;
  /** ISO instant taken before the first report. */
  inicio: string;
  categorias: Readonly<Record<CodigoCategoria, number>>;
  itens: Readonly<Record<Chave, ItemCenario>>;
};

/** Small synthetic JPEG (32x24, generated with `ImageIO`); the server re-encodes it anyway. */
const JPEG_BASE64 =
  "/9j/4AAQSkZJRgABAgAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAAYACADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwCnV/S9F1HWpZI9PtWmaMbnOQoX05JAz7ex9KoV6R8Pdf0y00ubT7qaG1mWQy75G2rICAOpONwxjHHGOvJrx6UIzlaTscMIpuzOL1Tw7q2ixRy6hZtDHIdqtuVhn0ypOD9fQ+lZdeq+OfEOlS+GprK3vYbie5KhRA4fbtYMSxB4HH6/XHlVOtCMJWi7jnFRdkFFFFZEBRRRQB//2Q==";

export const JPEG_CENARIO: Uint8Array<ArrayBuffer> = Uint8Array.from(Buffer.from(JPEG_BASE64, "base64"));

const CODIGO_RASTREIO = /^[0-9A-HJKMNP-TV-Z]{8}$/;
const FINAIS: ReadonlySet<string> = new Set(["NOVA_DEMANDA", "ASSOCIADA", "EM_REVISAO"]);
const ESPERA_ONDA_MS = 90_000;
/** `POST /ocorrencia/consulta` allows 20/min per IP: one lookup every 3.2 s stays under it. */
const INTERVALO_CONSULTA_MS = 3_200;
const DISPOSITIVOS = 4;

export const pausa = (ms: number) => new Promise<void>((resolver) => setTimeout(resolver, ms));

/** The demanda of a scenario item; throws (with the key only) for an item under review. */
export function demandaDoItem(cenario: Cenario, chave: Chave): number {
  const id = cenario.itens[chave].demandaId;
  if (id === undefined) throw new Error(`cenário: ${chave} sem demanda`);
  return id;
}

function ehObjeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === "object" && valor !== null && !Array.isArray(valor);
}

function latitudeBase(rodada: number): number {
  return -18.5 - 0.1 * (rodada - 1);
}

function coordenadas(rodada: number, ponto: number): { latitude: string; longitude: string } {
  return {
    latitude: (latitudeBase(rodada) + 0.00013).toFixed(6),
    longitude: (-47.9 + 0.01 * ponto + 0.00021).toFixed(6),
  };
}

/** Citizen HTTP call: fixed loopback origin, no redirect, JSON answer or `undefined`. */
async function cidadao(
  passo: string,
  caminho: string,
  init: RequestInit,
): Promise<{ status: number; json: unknown }> {
  let resposta: Response;
  try {
    resposta = await globalThis.fetch(`${ambiente().apiBaseUrl}${caminho}`, {
      ...init,
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(60_000),
    });
  } catch {
    throw new Error(`cenário: ${passo} sem resposta`);
  }
  const texto = await resposta.text();
  let json: unknown;
  try {
    json = texto === "" ? undefined : JSON.parse(texto);
  } catch {
    json = undefined;
  }
  return { status: resposta.status, json };
}

async function criarDispositivo(indice: number): Promise<string> {
  const installationId = randomUUID();
  registrarSentinela(installationId);
  const { status, json } = await cidadao("POST /session/anonymous", "/session/anonymous", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ installationId, plataforma: "linux" }),
  });
  const token = ehObjeto(json) ? json.accessToken : undefined;
  if (status !== 201 || typeof token !== "string" || token === "") {
    throw new Error(`cenário: POST /session/anonymous (dispositivo ${indice}) -> ${status}`);
  }
  registrarSentinela(token, ehObjeto(json) && typeof json.refreshToken === "string" ? json.refreshToken : undefined);
  return token;
}

async function enviarRelato(
  relato: Relato,
  descricao: string,
  token: string,
  categoriaId: number,
): Promise<string> {
  const { latitude, longitude } = coordenadas(ambiente().rodada, relato.ponto);
  const formulario = new FormData();
  formulario.append("categoriaId", String(categoriaId));
  formulario.append("latitude", latitude);
  formulario.append("longitude", longitude);
  formulario.append("descricao", descricao);
  formulario.append("fotos", new Blob([JPEG_CENARIO], { type: "image/jpeg" }), "foto.jpg");
  const { status, json } = await cidadao(`POST /ocorrencia ${relato.chave}`, "/ocorrencia", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: formulario,
  });
  const codigo = ehObjeto(json) ? json.codigoRastreio : undefined;
  if (status !== 201 || typeof codigo !== "string" || !CODIGO_RASTREIO.test(codigo)) {
    throw new Error(`cenário: POST /ocorrencia ${relato.chave} -> ${status}`);
  }
  registrarSentinela(codigo);
  console.log(`[wd8] cenário: POST /ocorrencia ${relato.chave} -> 201`);
  return codigo;
}

let ultimaConsulta = 0;

async function consultar(codigo: string, token: string, chave: Chave): Promise<string | undefined> {
  const espera = ultimaConsulta + INTERVALO_CONSULTA_MS - Date.now();
  if (espera > 0) await pausa(espera);
  ultimaConsulta = Date.now();
  const { status, json } = await cidadao(`POST /ocorrencia/consulta ${chave}`, "/ocorrencia/consulta", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ codigo }),
  });
  if (status !== 200) {
    throw new Error(`cenário: POST /ocorrencia/consulta ${chave} -> ${status}`);
  }
  const situacao = ehObjeto(json) ? json.statusOcorrencia : undefined;
  return typeof situacao === "string" ? situacao : undefined;
}

type Enviado = { relato: Relato; codigo: string; descricao: string; token: string };

/** Polls each report of a wave until it reaches a final status, at most 90 s for the wave. */
async function esperarOnda(onda: number, enviados: readonly Enviado[]): Promise<Map<Chave, StatusFinal>> {
  const finais = new Map<Chave, StatusFinal>();
  const limite = Date.now() + ESPERA_ONDA_MS;
  await pausa(3_000);
  while (finais.size < enviados.length) {
    if (Date.now() > limite) {
      const pendentes = enviados.filter((e) => !finais.has(e.relato.chave)).map((e) => e.relato.chave);
      throw new Error(`cenário: onda ${onda} sem status final em 90 s: ${pendentes.join(", ")}`);
    }
    for (const enviado of enviados) {
      if (finais.has(enviado.relato.chave) || Date.now() > limite) continue;
      const situacao = await consultar(enviado.codigo, enviado.token, enviado.relato.chave);
      if (situacao !== undefined && FINAIS.has(situacao)) {
        finais.set(enviado.relato.chave, situacao as StatusFinal);
        console.log(`[wd8] cenário: onda ${onda} ${enviado.relato.chave} -> ${situacao}`);
      }
    }
  }
  for (const enviado of enviados) {
    const obtido = finais.get(enviado.relato.chave);
    if (obtido !== enviado.relato.esperado) {
      throw new Error(
        `cenário: onda ${onda} ${enviado.relato.chave} esperado ${enviado.relato.esperado}, obtido ${obtido ?? "nenhum"}`,
      );
    }
  }
  return finais;
}

async function resolverNaDemanda(
  repositorio: PainelRepositorio,
  enviado: Enviado,
): Promise<{ demandaId: number; ocorrenciaId: number; imagemIds: readonly string[] }> {
  const chave = enviado.relato.chave;
  const { id: demandaId } = exigirOk(
    await repositorio.demandaPorCodigo(enviado.codigo),
    `cenário: demandaPorCodigo ${chave}`,
  );
  const pagina = exigirOk(
    await repositorio.ocorrencias(demandaId, { pagina: 1, tamanho: 100 }),
    `cenário: ocorrencias ${chave}`,
  );
  const ocorrencia = pagina.itens.find((item) => item.descricao === enviado.descricao);
  if (ocorrencia === undefined) {
    throw new Error(`cenário: ocorrência de ${chave} não listada na sua demanda`);
  }
  return { demandaId, ocorrenciaId: ocorrencia.id, imagemIds: ocorrencia.imagens.map((i) => i.id) };
}

/** Finds the review items of the run among the newest of the review queue (oldest first). */
async function resolverRevisoes(
  repositorio: PainelRepositorio,
  enviados: readonly Enviado[],
  inicioMs: number,
): Promise<Map<Chave, { ocorrenciaId: number; imagemIds: readonly string[] }>> {
  const encontrados = new Map<Chave, { ocorrenciaId: number; imagemIds: readonly string[] }>();
  const primeira = exigirOk(await repositorio.revisoes({ pagina: 1, tamanho: 1 }), "cenário: revisoes (total)");
  const ultima = Math.max(1, Math.ceil(primeira.total / 100));
  if ((ultima - 1) * 100 > 10_000) {
    throw new Error("cenário: fila de revisão além do deslocamento 10 000");
  }
  const paginas = ultima > 1 ? [ultima, ultima - 1] : [ultima];
  let leiturasDeDetalhe = 0;
  for (const numero of paginas) {
    const pagina = exigirOk(
      await repositorio.revisoes({ pagina: numero, tamanho: 100 }),
      "cenário: revisoes (última página)",
    );
    const recentes = pagina.itens.filter((item) => Date.parse(item.criadoEm) >= inicioMs - 60_000);
    for (const item of [...recentes].reverse()) {
      if (encontrados.size === enviados.length) break;
      if (leiturasDeDetalhe >= 20) throw new Error("cenário: revisões do cenário não encontradas em 20 leituras");
      leiturasDeDetalhe += 1;
      const detalhe = exigirOk(await repositorio.revisao(item.ocorrenciaId), "cenário: revisao (detalhe)");
      const enviado = enviados.find((e) => e.codigo === detalhe.ocorrencia.codigoRastreio);
      if (enviado !== undefined) {
        encontrados.set(enviado.relato.chave, {
          ocorrenciaId: detalhe.ocorrencia.id,
          imagemIds: detalhe.ocorrencia.imagens.map((i) => i.id),
        });
      }
    }
  }
  const faltam = enviados.filter((e) => !encontrados.has(e.relato.chave)).map((e) => e.relato.chave);
  if (faltam.length > 0) throw new Error(`cenário: revisões não encontradas: ${faltam.join(", ")}`);
  return encontrados;
}

async function criarCenario(): Promise<Cenario> {
  // Already done by the calling file's `beforeAll`; memoized, so this is a no-op then.
  iniciarRodada();
  const { rodada } = ambiente();
  const tag = `wd8r${rodada}-${Date.now().toString(36)}`;
  const inicioMs = Date.now();
  const inicio = new Date(inicioMs).toISOString();
  console.log(`[wd8] cenário: rodada ${rodada}, região lat ${latitudeBase(rodada).toFixed(1)} lng -47.9`);

  const sessao = await abrirSessao(ADMIN, "cenario");
  try {
    const repositorio = painelDoTeste().repositorioPara(sessao.token);
    const lista = exigirOk(await repositorio.categorias(), "cenário: categorias");
    const categorias = {} as Record<CodigoCategoria, number>;
    for (const codigo of ["BURACO", "ESGOTO", "DEJETO", "POSTE_CAIDO"] as const) {
      const categoria = lista.find((c) => c.codigo === codigo);
      if (categoria === undefined) throw new Error(`cenário: categoria ${codigo} ausente`);
      categorias[codigo] = categoria.id;
    }

    const tokens: string[] = [];
    for (let i = 0; i < DISPOSITIVOS; i += 1) tokens.push(await criarDispositivo(i + 1));

    const enviados: Enviado[] = [];
    const statusFinais = new Map<Chave, StatusFinal>();
    for (const onda of [1, 2] as const) {
      const daOnda: Enviado[] = [];
      for (const relato of RELATOS.filter((r) => r.onda === onda)) {
        const descricao = `[[tema:${relato.tema}]] relato ${tag} ${relato.chave}`;
        registrarSentinela(descricao);
        const token = tokens[enviados.length % DISPOSITIVOS];
        const codigo = await enviarRelato(relato, descricao, token, categorias[relato.categoria]);
        const enviado = { relato, codigo, descricao, token };
        daOnda.push(enviado);
        enviados.push(enviado);
      }
      for (const [chave, situacao] of await esperarOnda(onda, daOnda)) statusFinais.set(chave, situacao);
    }

    const itens = {} as Record<Chave, ItemCenario>;
    const emRevisao = enviados.filter((e) => e.relato.esperado === "EM_REVISAO");
    const revisoes = await resolverRevisoes(repositorio, emRevisao, inicioMs);
    for (const enviado of enviados) {
      const { chave } = enviado.relato;
      const base = {
        chave,
        codigo: enviado.codigo,
        descricao: enviado.descricao,
        categoria: enviado.relato.categoria,
        statusOcorrencia: statusFinais.get(chave) ?? enviado.relato.esperado,
      };
      const revisao = revisoes.get(chave);
      itens[chave] =
        revisao === undefined
          ? { ...base, ...(await resolverNaDemanda(repositorio, enviado)) }
          : { ...base, ...revisao };
    }
    console.log(`[wd8] cenário: ${enviados.length} relatos resolvidos`);
    return { rodada, inicio, categorias, itens };
  } finally {
    // Closes only the setup session; the others stay with their test files (AC-13).
    const resultado = await painelDoTeste().autenticacao.encerrar(sessao.token);
    esquecerSessao(sessao.rotulo);
    console.log(`[wd8] encerrar sessão ${sessao.rotulo}: ${resultadoDe(resultado)}`);
  }
}

let cenario: Promise<Cenario> | undefined;

/** The run's scenario, created once per run (memoized across files: `isolate: false`). */
export function obterCenario(): Promise<Cenario> {
  cenario ??= criarCenario();
  return cenario;
}
