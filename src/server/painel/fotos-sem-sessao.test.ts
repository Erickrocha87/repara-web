// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GET } from "@/app/api/fotos/[id]/route";
import type { Painel } from "@/server/painel/portas";
import { NOME_COOKIE } from "@/server/session/cookie";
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
}));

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
