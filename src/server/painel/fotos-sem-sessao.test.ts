// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GET } from "@/app/api/fotos/[id]/route";
import type { Painel } from "@/server/painel/portas";
import { NOME_COOKIE, opcoesParaLimpar } from "@/server/session/cookie";
import { selar } from "@/server/session/selo";

/**
 * The route with the REAL data access layer (only the cookie jar and the panel are
 * faked): proves the DAL runs at the top of the handler and that a dead session never
 * reaches the repository.
 */

const mocks = vi.hoisted(() => ({
  jar: new Map<string, string>(),
  obterPainel: vi.fn(),
  definirCookie: vi.fn(),
  connection: vi.fn(async () => undefined),
}));

// The DAL awaits `connection()`, which throws outside a Next request.
vi.mock("next/server", async (importarOriginal) => {
  const real = await importarOriginal<typeof import("next/server")>();
  return { ...real, connection: mocks.connection };
});

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (nome: string) => {
      const valor = mocks.jar.get(nome);
      return valor === undefined ? undefined : { name: nome, value: valor };
    },
    set: mocks.definirCookie,
  }),
}));

vi.mock("@/server/painel/repositorio", async (importarOriginal) => {
  const real = await importarOriginal<typeof import("@/server/painel/repositorio")>();
  return { ...real, obterPainel: mocks.obterPainel };
});

const SEGREDO = new Uint8Array(32).fill(5);
const gestorAtual = vi.fn();
const foto = vi.fn();
const ambienteAntes = { ...process.env };

function cookie(papel: "SERVIDOR_PUBLICO" | "USUARIO" = "SERVIDOR_PUBLICO", expiraEmSeg?: number): string {
  return selar(
    { token: "tok", expiraEmSeg: expiraEmSeg ?? Math.floor(Date.now() / 1000) + 3600, gestor: { nome: "G", papel } },
    SEGREDO,
  );
}

function chamar(id: string): Promise<Response> {
  return GET(new Request(`https://painel.exemplo.test/api/fotos/${id}`), { params: Promise.resolve({ id }) });
}

beforeEach(() => {
  mocks.jar.clear();
  gestorAtual.mockReset().mockResolvedValue({ ok: true, valor: { nome: "G", papel: "SERVIDOR_PUBLICO" } });
  foto.mockReset();
  mocks.definirCookie.mockReset();
  mocks.connection.mockReset().mockImplementation(async () => undefined);
  mocks.obterPainel.mockReset().mockResolvedValue({
    modo: "demo",
    autenticacao: { entrar: vi.fn(), encerrar: vi.fn(), gestorAtual },
    repositorioPara: () => ({ foto }),
  } as unknown as Painel);
  vi.stubEnv("NODE_ENV", "development");
  process.env.PAINEL_MODO = "demo";
  process.env.PAINEL_SESSION_SECRET = Buffer.from(SEGREDO).toString("base64");
});

afterEach(() => {
  vi.unstubAllEnvs();
  for (const k of Object.keys(process.env)) delete process.env[k];
  Object.assign(process.env, ambienteAntes);
});

describe("GET /api/fotos/[id] with the real DAL", () => {
  it("no cookie: 401, no backend call, repository untouched", async () => {
    const resposta = await chamar("11-1");

    expect(resposta.status).toBe(401);
    expect(gestorAtual).not.toHaveBeenCalled();
    expect(foto).not.toHaveBeenCalled();
  });

  it.each([
    ["forged", "lixo"],
    ["expired", cookie("SERVIDOR_PUBLICO", Math.floor(Date.now() / 1000) - 5)],
  ])("a %s cookie: 401 and the cookie is cleared", async (_nome, valor) => {
    mocks.jar.set(NOME_COOKIE, valor);

    const resposta = await chamar("11-1");

    expect(resposta.status).toBe(401);
    expect(foto).not.toHaveBeenCalled();
    expect(mocks.definirCookie).toHaveBeenCalledTimes(1);
  });

  it("the backend refusing the token: 401 and the cookie is cleared", async () => {
    mocks.jar.set(NOME_COOKIE, cookie());
    gestorAtual.mockResolvedValue({ ok: false, falha: { tipo: "naoAutenticado" } });

    expect((await chamar("11-1")).status).toBe(401);
    expect(foto).not.toHaveBeenCalled();
    expect(mocks.definirCookie).toHaveBeenCalledTimes(1);
  });

  it("a role other than SERVIDOR_PUBLICO: 403, repository untouched, cookie kept", async () => {
    mocks.jar.set(NOME_COOKIE, cookie());
    gestorAtual.mockResolvedValue({ ok: true, valor: { nome: "G", papel: "USUARIO" } });

    expect((await chamar("11-1")).status).toBe(403);
    expect(foto).not.toHaveBeenCalled();
    expect(mocks.definirCookie).not.toHaveBeenCalled();
  });

  it("a valid session gets the photo", async () => {
    mocks.jar.set(NOME_COOKIE, cookie());
    foto.mockResolvedValue({
      ok: true,
      valor: { bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]), contentType: "image/png" },
    });

    const resposta = await chamar("11-1");

    expect(resposta.status).toBe(200);
    expect(foto).toHaveBeenCalledWith("11-1");
  });

  it("a forged id with a valid session is 404 and never reaches the repository", async () => {
    mocks.jar.set(NOME_COOKIE, cookie());

    expect((await chamar("..")).status).toBe(404);
    expect(foto).not.toHaveBeenCalled();
  });
});

/** One test per row of the threat-model table of spec WD-A16. */
describe("GET /api/fotos/[id] in api mode (sealed session, no gestorAtual)", () => {
  const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]);
  const repositorioPara = vi.fn();

  const agoraSeg = () => Math.floor(Date.now() / 1000);

  function selado(
    papel: "SERVIDOR_PUBLICO" | "ADMINISTRADOR" | "USUARIO" = "SERVIDOR_PUBLICO",
    extra: { expiraEmSeg?: number; segredo?: Uint8Array } = {},
  ): string {
    return selar(
      { token: "tok", expiraEmSeg: extra.expiraEmSeg ?? agoraSeg() + 3600, gestor: { nome: "G", papel } },
      extra.segredo ?? SEGREDO,
    );
  }

  /** Same value with one character of the ciphertext or tag changed. */
  function adulterado(): string {
    const valido = selado();
    return `${valido.slice(0, 30)}${valido[30] === "A" ? "B" : "A"}${valido.slice(31)}`;
  }

  function esperarCookieLimpo() {
    expect(mocks.definirCookie).toHaveBeenCalledTimes(1);
    expect(mocks.definirCookie).toHaveBeenCalledWith(NOME_COOKIE, "", opcoesParaLimpar());
  }

  function esperarNenhumaChamadaAoBackend() {
    expect(gestorAtual).not.toHaveBeenCalled();
    expect(repositorioPara).not.toHaveBeenCalled();
    expect(foto).not.toHaveBeenCalled();
  }

  beforeEach(() => {
    repositorioPara.mockReset().mockReturnValue({ foto });
    foto.mockResolvedValue({ ok: true, valor: { bytes: PNG, contentType: "image/png" } });
    mocks.obterPainel.mockResolvedValue({
      modo: "api",
      autenticacao: { entrar: vi.fn(), encerrar: vi.fn(), gestorAtual },
      repositorioPara,
    } as unknown as Painel);
    process.env.PAINEL_MODO = "api";
    process.env.REPARA_API_BASE_URL = "https://api.exemplo.test";
  });

  it.each(["SERVIDOR_PUBLICO", "ADMINISTRADOR"] as const)(
    "%s with a live seal: the photo, bound to the sealed token, without gestorAtual",
    async (papel) => {
      mocks.jar.set(NOME_COOKIE, selado(papel));

      const resposta = await chamar("11");

      expect(resposta.status).toBe(200);
      expect(Array.from(new Uint8Array(await resposta.arrayBuffer()))).toEqual(Array.from(PNG));
      expect(Object.fromEntries(resposta.headers)).toEqual({
        "cache-control": "private, no-store",
        "content-disposition": "inline",
        "content-length": String(PNG.byteLength),
        "content-security-policy": "default-src 'none'; sandbox",
        "content-type": "image/png",
        "cross-origin-resource-policy": "same-origin",
        vary: "Cookie",
        "x-content-type-options": "nosniff",
      });
      expect(repositorioPara).toHaveBeenCalledWith("tok");
      expect(foto).toHaveBeenCalledWith("11");
      expect(gestorAtual).not.toHaveBeenCalled();
      expect(mocks.definirCookie).not.toHaveBeenCalled();
    },
  );

  it("no cookie: 401, no backend call, cookie untouched", async () => {
    const resposta = await chamar("11");

    expect(resposta.status).toBe(401);
    esperarNenhumaChamadaAoBackend();
    expect(mocks.definirCookie).not.toHaveBeenCalled();
  });

  it.each<[string, () => string]>([
    ["forged", () => "AQ".repeat(40)],
    ["tampered", adulterado],
    ["other-key", () => selado("SERVIDOR_PUBLICO", { segredo: new Uint8Array(32).fill(9) })],
    ["garbage", () => "lixo ; nao base64"],
    ["oversize", () => "A".repeat(4097)],
    ["expired", () => selado("SERVIDOR_PUBLICO", { expiraEmSeg: agoraSeg() - 5 })],
  ])("a %s seal: 401, no backend call, cookie cleared", async (_nome, valor) => {
    mocks.jar.set(NOME_COOKIE, valor());

    const resposta = await chamar("11");

    expect(resposta.status).toBe(401);
    esperarNenhumaChamadaAoBackend();
    esperarCookieLimpo();
  });

  it("a sealed role outside the panel roles: 403, no backend call, cookie kept", async () => {
    mocks.jar.set(NOME_COOKIE, selado("USUARIO"));

    const resposta = await chamar("11");

    expect(resposta.status).toBe(403);
    esperarNenhumaChamadaAoBackend();
    expect(mocks.definirCookie).not.toHaveBeenCalled();
  });

  it("a dead backend session: the photo call's 401 gives 401, no bytes, cookie cleared", async () => {
    mocks.jar.set(NOME_COOKIE, selado());
    foto.mockResolvedValue({ ok: false, falha: { tipo: "naoAutenticado" } });

    const resposta = await chamar("11");

    expect(resposta.status).toBe(401);
    expect(await resposta.text()).toBe("");
    expect(foto).toHaveBeenCalledTimes(1);
    expect(gestorAtual).not.toHaveBeenCalled();
    esperarCookieLimpo();
  });

  it.each<[string, Record<string, unknown>, number, string | null]>([
    ["a forbidden photo", { tipo: "acessoNegado" }, 403, null],
    ["an unknown photo", { tipo: "naoEncontrado" }, 404, null],
    ["a rate limit", { tipo: "limiteExcedido", segundos: 7 }, 429, "7"],
    ["a rate limit without a wait", { tipo: "limiteExcedido" }, 429, null],
    ["a backend outage", { tipo: "servicoIndisponivel" }, 503, null],
    ["no free photo slot", { tipo: "servicoIndisponivel", segundos: 5 }, 503, "5"],
  ])("%s: the backend's answer, cookie kept", async (_nome, falha, status, espera) => {
    mocks.jar.set(NOME_COOKIE, selado());
    foto.mockResolvedValue({ ok: false, falha });

    const resposta = await chamar("11");

    expect(resposta.status).toBe(status);
    expect(resposta.headers.get("retry-after")).toBe(espera);
    expect(foto).toHaveBeenCalledTimes(1);
    expect(gestorAtual).not.toHaveBeenCalled();
    expect(mocks.definirCookie).not.toHaveBeenCalled();
  });

  it("an invalid id with a live seal is 404 and never reaches foto", async () => {
    mocks.jar.set(NOME_COOKIE, selado());

    expect((await chamar("..")).status).toBe(404);
    expect(foto).not.toHaveBeenCalled();
    expect(gestorAtual).not.toHaveBeenCalled();
  });

  it("an invalid id with no cookie is 401, not 404", async () => {
    expect((await chamar("..")).status).toBe(401);
    esperarNenhumaChamadaAoBackend();
  });

  it("an invalid id with a dead seal is 401, not 404", async () => {
    mocks.jar.set(NOME_COOKIE, "lixo");

    expect((await chamar("..")).status).toBe(401);
    esperarNenhumaChamadaAoBackend();
    esperarCookieLimpo();
  });

  it("an invalid configuration is 502, with no backend call and the cookie kept", async () => {
    mocks.jar.set(NOME_COOKIE, selado());
    delete process.env.PAINEL_SESSION_SECRET;

    const resposta = await chamar("11");

    expect(resposta.status).toBe(502);
    esperarNenhumaChamadaAoBackend();
    expect(mocks.definirCookie).not.toHaveBeenCalled();
  });
});
