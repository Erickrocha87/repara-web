// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { falhou, ok, type PainelFailure } from "@/server/api/falhas";
import type { SessaoGestor } from "@/server/painel/dominio";
import type { Painel } from "@/server/painel/portas";
import { ENDPOINT_TOKEN } from "@/server/oauth/google";
import { abrir, selar } from "@/server/session/selo";
import { selarLogin } from "@/server/session/selo-login";

import { tratarRetornoGoogle, type EntradaDoRetorno } from "./retorno-google";

const mocks = vi.hoisted(() => ({ obterPainel: vi.fn(), after: vi.fn() }));

vi.mock("next/server", () => ({ after: mocks.after }));
vi.mock("@/server/painel/repositorio", async (importarOriginal) => {
  const real = await importarOriginal<typeof import("@/server/painel/repositorio")>();
  return { ...real, obterPainel: mocks.obterPainel };
});

const SEGREDO_BYTES = new Uint8Array(32).fill(5);
const SEGREDO_GOOGLE = "SEGREDO-SENTINELA-DO-CLIENTE";
const STATE = "STATE".padEnd(43, "s");
const VERIFICADOR = "VERIFICADOR".padEnd(43, "v");
const VINCULO = "VINCULO".padEnd(43, "b");
const CODE = "4/0AanRRrt-CODE_SENTINELA";
const CLIENT_ID = "cliente-1.apps.googleusercontent.test";
function jwtCom(carga: unknown): string {
  const parte = (v: unknown): string => Buffer.from(JSON.stringify(v)).toString("base64url");
  return `${parte({ alg: "RS256" })}.${parte(carga)}.c2lnbmF0dXJh`;
}
const ID_TOKEN = jwtCom({ sub: "SENTINELA", iss: "https://accounts.google.com", aud: CLIENT_ID });
const TOKEN_BACKEND = "token-backend-sentinela";
const TOKEN_ANTIGO = "token-antigo-sentinela";

function expiraEm(ms: number): string {
  return new Date(Date.now() + ms).toISOString();
}

function sessaoDoBackend(sobrescrever: Partial<SessaoGestor> = {}): SessaoGestor {
  return {
    token: TOKEN_BACKEND,
    expiraEm: expiraEm(8 * 3600 * 1000),
    gestor: { nome: "Gestora Fictícia", papel: "SERVIDOR_PUBLICO" },
    ...sobrescrever,
  };
}

function cookieDeLogin(sobrescrever: { expiraEmSeg?: number } = {}): string {
  return selarLogin(
    {
      state: STATE,
      verificador: VERIFICADOR,
      vinculo: VINCULO,
      expiraEmSeg: sobrescrever.expiraEmSeg ?? Math.floor(Date.now() / 1000) + 300,
    },
    SEGREDO_BYTES,
  );
}

function url(parametros: Record<string, string>): URL {
  const u = new URL("https://painel.exemplo.test/entrar/google/retorno");
  for (const [nome, valor] of Object.entries(parametros)) u.searchParams.set(nome, valor);
  return u;
}

function entrada(sobrescrever: Partial<EntradaDoRetorno> = {}): EntradaDoRetorno {
  return {
    url: url({ code: CODE, state: STATE }),
    cookieLogin: cookieDeLogin(),
    cookieSessao: undefined,
    cabecalhos: new Headers(),
    ...sobrescrever,
  };
}

type Falsos = { entrar: ReturnType<typeof vi.fn>; encerrar: ReturnType<typeof vi.fn> };
let falsos: Falsos;
let google: ReturnType<typeof vi.fn>;

function respostaDoGoogle(corpo: unknown = { id_token: ID_TOKEN, access_token: "ACCESS-SENTINELA" }, status = 200) {
  return () =>
    Promise.resolve(
      new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json" } }),
    );
}

async function retornar(sobrescrever: Partial<EntradaDoRetorno> = {}) {
  return tratarRetornoGoogle(entrada(sobrescrever), google as unknown as typeof fetch);
}

const ambienteAntes = { ...process.env };

beforeEach(() => {
  mocks.after.mockReset();
  falsos = {
    entrar: vi.fn().mockResolvedValue(ok(sessaoDoBackend())),
    encerrar: vi.fn().mockResolvedValue(ok(undefined)),
  };
  google = vi.fn(respostaDoGoogle());
  mocks.obterPainel.mockReset().mockResolvedValue({
    modo: "api",
    autenticacao: { ...falsos, iniciar: vi.fn(), gestorAtual: vi.fn() },
    repositorioPara: vi.fn(),
  } as unknown as Painel);
  vi.stubEnv("NODE_ENV", "development");
  process.env.PAINEL_MODO = "api";
  process.env.REPARA_API_BASE_URL = "https://backend.exemplo.test";
  process.env.PAINEL_SESSION_SECRET = Buffer.from(SEGREDO_BYTES).toString("base64");
  process.env.PAINEL_GOOGLE_CLIENT_ID = CLIENT_ID;
  process.env.PAINEL_GOOGLE_CLIENT_SECRET = SEGREDO_GOOGLE;
  process.env.PAINEL_URL_PUBLICA = "https://painel.exemplo.test";
});

afterEach(() => {
  vi.unstubAllEnvs();
  for (const k of Object.keys(process.env)) delete process.env[k];
  Object.assign(process.env, ambienteAntes);
});

function nadaFoiAdiante(): void {
  expect(google).not.toHaveBeenCalled();
  expect(falsos.entrar).not.toHaveBeenCalled();
}

describe("retorno do Google: sucesso", () => {
  it("troca o code com o verificador, entra no backend com idToken e vinculo e sela a sessao", async () => {
    const r = await retornar();

    expect(r.destino).toBe("/demandas");
    expect(google).toHaveBeenCalledTimes(1);
    const [alvo, init] = google.mock.calls[0] as [string, RequestInit];
    expect(alvo).toBe(ENDPOINT_TOKEN);
    const corpo = new URLSearchParams(String(init.body));
    expect(corpo.get("code")).toBe(CODE);
    expect(corpo.get("code_verifier")).toBe(VERIFICADOR);
    expect(corpo.get("client_secret")).toBe(SEGREDO_GOOGLE);
    expect(corpo.get("redirect_uri")).toBe("https://painel.exemplo.test/entrar/google/retorno");

    expect(falsos.entrar).toHaveBeenCalledWith({ idToken: ID_TOKEN, vinculo: VINCULO }, undefined);
    expect(r.sessao).toBeDefined();
    expect(r.sessao?.valor).not.toContain(TOKEN_BACKEND);
    expect(abrir(r.sessao?.valor, SEGREDO_BYTES)).toMatchObject({
      ok: true,
      conteudo: { token: TOKEN_BACKEND, gestor: { nome: "Gestora Fictícia", papel: "SERVIDOR_PUBLICO" } },
    });
  });

  it("Max-Age nao passa da expiracao do backend", async () => {
    falsos.entrar.mockResolvedValue(ok(sessaoDoBackend({ expiraEm: expiraEm(600_000) })));
    const r = await retornar();
    expect(r.sessao?.maxAge).toBeLessThanOrEqual(600);
    expect(r.sessao?.maxAge).toBeGreaterThan(590);
  });

  it("aceita ADMINISTRADOR", async () => {
    falsos.entrar.mockResolvedValue(ok(sessaoDoBackend({ gestor: { nome: "Admin", papel: "ADMINISTRADOR" } })));
    const r = await retornar();
    expect(r.destino).toBe("/demandas");
    expect(abrir(r.sessao?.valor, SEGREDO_BYTES)).toMatchObject({ conteudo: { gestor: { papel: "ADMINISTRADOR" } } });
  });

  it("revoga a sessao anterior ao entrar", async () => {
    const anterior = selar(
      { token: TOKEN_ANTIGO, expiraEmSeg: Math.floor(Date.now() / 1000) + 3600, gestor: { nome: "G", papel: "SERVIDOR_PUBLICO" } },
      SEGREDO_BYTES,
    );
    await retornar({ cookieSessao: anterior });
    expect(falsos.encerrar).toHaveBeenCalledWith(TOKEN_ANTIGO);
  });

  it("repassa o IP do x-forwarded-for ao backend com PAINEL_IP_CLIENTE=vercel", async () => {
    process.env.PAINEL_IP_CLIENTE = "vercel";
    process.env.PAINEL_CHAVE_IP = "k".repeat(40);
    await retornar({ cabecalhos: new Headers({ "x-forwarded-for": "2001:db8::7" }) });
    expect(falsos.entrar).toHaveBeenCalledWith({ idToken: ID_TOKEN, vinculo: VINCULO }, "2001:db8::7");
  });
});

describe("retorno do Google: state, cookie de login e CSRF de login", () => {
  it.each([
    ["state diferente", { code: CODE, state: `${STATE.slice(0, -1)}X` }],
    ["state ausente", { code: CODE }],
    ["state vazio", { code: CODE, state: "" }],
    ["state com o tamanho errado", { code: CODE, state: "curto" }],
  ])("%s: tente novamente, sem Google, sem backend, sem sessao", async (_nome, parametros) => {
    const r = await retornar({ url: url(parametros) });
    expect(r).toEqual({ destino: "/entrar?erro=tenteNovamente" });
    nadaFoiAdiante();
  });

  it("um code obtido por outro navegador (sem cookie de login) e recusado", async () => {
    const r = await retornar({ cookieLogin: undefined });
    expect(r).toEqual({ destino: "/entrar?erro=tenteNovamente" });
    nadaFoiAdiante();
  });

  it("replay da mesma URL depois que o cookie de login foi apagado nao faz nada", async () => {
    const primeira = await retornar();
    expect(primeira.destino).toBe("/demandas");
    google.mockClear();
    falsos.entrar.mockClear();

    const replay = await retornar({ cookieLogin: undefined });

    expect(replay).toEqual({ destino: "/entrar?erro=tenteNovamente" });
    nadaFoiAdiante();
  });

  it.each([
    ["lixo", "lixo"],
    ["cookie de sessao no lugar do de login", selar({ token: "t", expiraEmSeg: Math.floor(Date.now() / 1000) + 600, gestor: { nome: "N", papel: "SERVIDOR_PUBLICO" } }, SEGREDO_BYTES)],
    ["selado com outra chave", selarLogin({ state: STATE, verificador: VERIFICADOR, vinculo: VINCULO, expiraEmSeg: Math.floor(Date.now() / 1000) + 300 }, new Uint8Array(32).fill(9))],
  ])("cookie de login invalido (%s): tente novamente", async (_nome, cookieLogin) => {
    expect(await retornar({ cookieLogin })).toEqual({ destino: "/entrar?erro=tenteNovamente" });
    nadaFoiAdiante();
  });

  it("cookie de login vencido: tente novamente", async () => {
    const vencido = cookieDeLogin({ expiraEmSeg: Math.floor(Date.now() / 1000) - 1 });
    expect(await retornar({ cookieLogin: vencido })).toEqual({ destino: "/entrar?erro=tenteNovamente" });
    nadaFoiAdiante();
  });
});

describe("retorno do Google: o que o Google devolve", () => {
  it.each(["access_denied", "invalid_request", "<script>alert(1)</script>"])(
    "error=%s com state certo: tente novamente, sem trocar o code, e o texto nunca chega ao destino",
    async (erro) => {
      const r = await retornar({ url: url({ error: erro, state: STATE }) });
      expect(r).toEqual({ destino: "/entrar?erro=tenteNovamente" });
      expect(r.destino).not.toContain(erro);
      nadaFoiAdiante();
    },
  );

  it("error junto com code tambem e recusado", async () => {
    const r = await retornar({ url: url({ error: "access_denied", code: CODE, state: STATE }) });
    expect(r.destino).toBe("/entrar?erro=tenteNovamente");
    nadaFoiAdiante();
  });

  it.each([
    ["code ausente", { state: STATE }],
    ["code vazio", { code: "", state: STATE }],
    ["code com espacos", { code: "a b", state: STATE }],
    ["code com &", { code: "a&b=c", state: STATE }],
    ["code enorme", { code: "A".repeat(2049), state: STATE }],
  ])("%s: tente novamente sem chamar o Google", async (_nome, parametros) => {
    expect(await retornar({ url: url(parametros) })).toEqual({ destino: "/entrar?erro=tenteNovamente" });
    nadaFoiAdiante();
  });

  it.each([
    ["400 do Google (code usado ou vencido)", () => respostaDoGoogle({ error: "invalid_grant" }, 400)()],
    ["500 do Google", () => respostaDoGoogle({}, 500)()],
    ["sem id_token", () => respostaDoGoogle({ access_token: "x" })()],
    ["id_token malformado", () => respostaDoGoogle({ id_token: "nao-e-jwt" })()],
    ["rede", () => Promise.reject(new TypeError("fetch failed"))],
    ["timeout", () => Promise.reject(new DOMException("t", "TimeoutError"))],
  ])("falha na troca do code (%s): tente novamente e o backend nem e chamado", async (_nome, resposta) => {
    google.mockImplementation(resposta);
    const r = await retornar();
    expect(r).toEqual({ destino: "/entrar?erro=tenteNovamente" });
    expect(falsos.entrar).not.toHaveBeenCalled();
  });

  it("a troca nao segue redirect e tem limite de tempo", async () => {
    await retornar();
    const init = (google.mock.calls[0] as [string, RequestInit])[1];
    expect(init.redirect).toBe("error");
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });
});

describe("retorno do Google: o que o backend responde", () => {
  it.each<[string, PainelFailure, string]>([
    ["conta fora da allowlist", { tipo: "gestorNaoAutorizado" }, "/entrar?erro=naoAutorizado"],
    ["ID token rejeitado", { tipo: "tokenGoogleInvalido" }, "/entrar?erro=tenteNovamente"],
    ["vinculo ou corpo recusado", { tipo: "requisicaoInvalida", campos: ["vinculo"] }, "/entrar?erro=tenteNovamente"],
    ["429 com espera", { tipo: "limiteExcedido", segundos: 90 }, "/entrar?erro=limite&espera=90"],
    ["429 sem espera", { tipo: "limiteExcedido" }, "/entrar?erro=limite"],
    ["503", { tipo: "servicoIndisponivel" }, "/entrar?erro=indisponivel"],
    ["500", { tipo: "servidor" }, "/entrar?erro=indisponivel"],
    ["rede", { tipo: "semConexao" }, "/entrar?erro=indisponivel"],
    ["timeout", { tipo: "tempoEsgotado" }, "/entrar?erro=indisponivel"],
    ["resposta invalida", { tipo: "respostaInvalida" }, "/entrar?erro=indisponivel"],
  ])("%s", async (_nome, falha, destino) => {
    falsos.entrar.mockResolvedValue(falhou(falha));
    const r = await retornar();
    expect(r).toEqual({ destino });
    expect(r.sessao).toBeUndefined();
  });

  it("papel USUARIO: nao autorizado, sem sessao, e revoga o token recebido", async () => {
    falsos.entrar.mockResolvedValue(ok(sessaoDoBackend({ gestor: { nome: "Outra", papel: "USUARIO" } })));
    const r = await retornar();
    expect(r).toEqual({ destino: "/entrar?erro=naoAutorizado" });
    expect(falsos.encerrar).toHaveBeenCalledWith(TOKEN_BACKEND);
  });

  it("expiracao vencida ou invalida: indisponivel, sem sessao, e revoga", async () => {
    for (const quando of [new Date(Date.now() - 1000).toISOString(), "nao-e-data"]) {
      falsos.encerrar.mockClear();
      falsos.entrar.mockResolvedValue(ok(sessaoDoBackend({ expiraEm: quando })));
      const r = await retornar();
      expect(r).toEqual({ destino: "/entrar?erro=indisponivel" });
      expect(falsos.encerrar).toHaveBeenCalledWith(TOKEN_BACKEND);
    }
  });

  it("nenhum segredo vai parar no destino: client secret, code, ID token, vinculo, token do backend", async () => {
    const respostas: PainelFailure[] = [
      { tipo: "gestorNaoAutorizado" },
      { tipo: "tokenGoogleInvalido" },
      { tipo: "servidor" },
    ];
    for (const falha of respostas) {
      falsos.entrar.mockResolvedValue(falhou(falha));
      const r = await retornar();
      for (const segredo of [SEGREDO_GOOGLE, CODE, ID_TOKEN, VINCULO, VERIFICADOR, STATE, TOKEN_BACKEND]) {
        expect(r.destino).not.toContain(segredo);
      }
    }
  });
});

describe("retorno do Google: configuracao", () => {
  it("sem cliente Google configurado: indisponivel, sem trocar o code", async () => {
    delete process.env.PAINEL_GOOGLE_CLIENT_ID;
    delete process.env.PAINEL_GOOGLE_CLIENT_SECRET;
    delete process.env.PAINEL_URL_PUBLICA;
    expect(await retornar()).toEqual({ destino: "/entrar?erro=indisponivel" });
    nadaFoiAdiante();
  });

  it("ambiente invalido: indisponivel", async () => {
    delete process.env.PAINEL_SESSION_SECRET;
    expect(await retornar()).toEqual({ destino: "/entrar?erro=indisponivel" });
    nadaFoiAdiante();
  });

  it("um erro inesperado nao e engolido", async () => {
    mocks.obterPainel.mockRejectedValue(new Error("boom"));
    await expect(retornar()).rejects.toThrow("boom");
  });
});
