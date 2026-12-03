// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { falhou, ok, type PainelFailure, type Resultado } from "@/server/api/falhas";
import type { SessaoPainel } from "@/server/session/dal";

import type { FotoBytes } from "./dominio";
import { TIMEOUT_FOTO_MS } from "./foto-http";
import { ID_FOTO, LIMITE_MS_FOTO, MAX_BYTES_FOTO, servirFoto } from "./fotos";

const mocks = vi.hoisted(() => ({ executarComSessao: vi.fn(), foto: vi.fn() }));

vi.mock("@/server/session/dal", () => ({ executarComSessaoSelada: mocks.executarComSessao }));

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);

function foto(extra: Partial<FotoBytes> = {}): Resultado<FotoBytes> {
  return ok({ bytes: PNG, contentType: "image/png", ...extra });
}

function pedir(id: string): Promise<Response> {
  return servirFoto(Promise.resolve({ id }));
}

beforeEach(() => {
  mocks.foto.mockReset().mockResolvedValue(foto());
  mocks.executarComSessao.mockReset().mockImplementation(
    (fn: (sessao: SessaoPainel) => Promise<Resultado<unknown>>) =>
      fn({
        gestor: { nome: "G", papel: "SERVIDOR_PUBLICO" },
        modo: "demo",
        repositorio: { foto: mocks.foto },
      } as unknown as SessaoPainel),
  );
});

afterEach(() => {
  vi.useRealTimers();
});

describe("servirFoto: success", () => {
  it("streams the bytes with the allow-listed type and the hardening headers", async () => {
    const resposta = await pedir("11-1");

    expect(resposta.status).toBe(200);
    expect(mocks.foto).toHaveBeenCalledWith("11-1");
    expect(Array.from(new Uint8Array(await resposta.arrayBuffer()))).toEqual(Array.from(PNG));
    expect(resposta.headers.get("content-type")).toBe("image/png");
    expect(resposta.headers.get("content-length")).toBe(String(PNG.byteLength));
    expect(resposta.headers.get("cache-control")).toBe("private, no-store");
    expect(resposta.headers.get("x-content-type-options")).toBe("nosniff");
    expect(resposta.headers.get("content-disposition")).toBe("inline");
    expect(resposta.headers.get("content-security-policy")).toContain("sandbox");
    expect(resposta.headers.get("cross-origin-resource-policy")).toBe("same-origin");
  });

  it("varies on the cookie, on success and on failure", async () => {
    expect((await pedir("11-1")).headers.get("vary")).toBe("Cookie");

    mocks.foto.mockResolvedValue(falhou({ tipo: "servidor" }));
    expect((await pedir("11-1")).headers.get("vary")).toBe("Cookie");
  });

  it("serves a JPEG too", async () => {
    mocks.foto.mockResolvedValue(foto({ bytes: JPEG, contentType: "image/jpeg" }));

    const resposta = await pedir("a_b-2");

    expect(resposta.status).toBe(200);
    expect(resposta.headers.get("content-type")).toBe("image/jpeg");
  });
});

describe("servirFoto: session", () => {
  it("answers 401 and never asks the repository when there is no session", async () => {
    mocks.executarComSessao.mockResolvedValue(falhou({ tipo: "naoAutenticado" }));

    const resposta = await pedir("11-1");

    expect(resposta.status).toBe(401);
    expect(mocks.foto).not.toHaveBeenCalled();
    expect(resposta.headers.get("cache-control")).toBe("private, no-store");
  });

  it("checks the session before looking at the id: a forged id gets 401, not 404", async () => {
    mocks.executarComSessao.mockResolvedValue(falhou({ tipo: "naoAutenticado" }));

    expect((await pedir("../../etc/passwd")).status).toBe(401);
    expect(mocks.executarComSessao).toHaveBeenCalledTimes(1);
  });

  it("answers 403 for a wrong role", async () => {
    mocks.executarComSessao.mockResolvedValue(falhou({ tipo: "acessoNegado" }));

    expect((await pedir("11-1")).status).toBe(403);
    expect(mocks.foto).not.toHaveBeenCalled();
  });

  it("a backend 401 during the read is a 401 (the DAL clears the cookie)", async () => {
    mocks.foto.mockResolvedValue(falhou({ tipo: "naoAutenticado" }));

    expect((await pedir("11-1")).status).toBe(401);
  });
});

describe("servirFoto: forged ids never reach the repository", () => {
  it.each([
    ["path traversal", "../../etc/passwd"],
    ["encoded traversal (as Next decodes it)", ".."],
    ["a slash", "1/2"],
    ["a backslash", "1\\2"],
    ["a query", "1?x=1"],
    ["a fragment", "1#x"],
    ["a percent escape", "%2e%2e"],
    ["a scheme and host", "http://evil.test/x"],
    ["a protocol-relative host", "//evil.test"],
    ["a dot", "1.png"],
    ["whitespace", "1 2"],
    ["a newline", "1\n2"],
    ["a null byte", "1\u00002"],
    ["a unicode digit", "١٢٣"],
    ["empty", ""],
    ["too long", "a".repeat(65)],
    ["a leading dash", "-1"],
  ])("%s answers 404", async (_nome, id) => {
    const resposta = await pedir(id);

    expect(resposta.status).toBe(404);
    expect(mocks.foto).not.toHaveBeenCalled();
    expect(resposta.headers.get("content-type")).toBeNull();
  });

  it("accepts the shapes the demo and a UUID-like id use", () => {
    for (const id of ["11-1", "42", "0f8fad5b-d9cb-469f-a165-70867728950e", "a".repeat(64)]) {
      expect(ID_FOTO.test(id), id).toBe(true);
    }
  });

  it("an id the repository does not know is 404", async () => {
    mocks.foto.mockResolvedValue(falhou({ tipo: "naoEncontrado" }));

    expect((await pedir("99-9")).status).toBe(404);
  });
});

describe("servirFoto: what the repository returns is not trusted", () => {
  it.each([
    ["text/html", PNG],
    ["image/svg+xml", PNG],
    ["image/gif", PNG],
    ["application/octet-stream", PNG],
    ["", PNG],
  ])("a content type outside the allow-list (%j) is 502", async (contentType, bytes) => {
    mocks.foto.mockResolvedValue(foto({ bytes, contentType } as unknown as Partial<FotoBytes>));

    const resposta = await pedir("11-1");

    expect(resposta.status).toBe(502);
    expect(resposta.headers.get("content-type")).toBeNull();
  });

  it("bytes that do not match the declared type (HTML sent as image/png) are 502", async () => {
    mocks.foto.mockResolvedValue(
      foto({ bytes: new TextEncoder().encode("<html><script>alert(1)</script></html>") }),
    );

    expect((await pedir("11-1")).status).toBe(502);
  });

  it("a JPEG declared as PNG (and the reverse) is 502", async () => {
    mocks.foto.mockResolvedValue(foto({ bytes: JPEG, contentType: "image/png" }));
    expect((await pedir("11-1")).status).toBe(502);

    mocks.foto.mockResolvedValue(foto({ bytes: PNG, contentType: "image/jpeg" }));
    expect((await pedir("11-1")).status).toBe(502);
  });

  it("an empty body is 502", async () => {
    mocks.foto.mockResolvedValue(foto({ bytes: new Uint8Array(0) }));

    expect((await pedir("11-1")).status).toBe(502);
  });

  it("an oversize photo is 502, one exactly at the cap is served", async () => {
    const grande = new Uint8Array(MAX_BYTES_FOTO + 1);
    grande.set(PNG);
    mocks.foto.mockResolvedValue(foto({ bytes: grande }));
    expect((await pedir("11-1")).status).toBe(502);

    const limite = new Uint8Array(MAX_BYTES_FOTO);
    limite.set(PNG);
    mocks.foto.mockResolvedValue(foto({ bytes: limite }));
    expect((await pedir("11-1")).status).toBe(200);
  });
});

describe("servirFoto: failures are app-owned and silent", () => {
  it.each<[PainelFailure, number]>([
    [{ tipo: "servidor" }, 502],
    [{ tipo: "servicoIndisponivel" }, 503],
    [{ tipo: "semConexao" }, 502],
    [{ tipo: "tempoEsgotado" }, 502],
    [{ tipo: "respostaInvalida" }, 502],
    [{ tipo: "conflito" }, 502],
    [{ tipo: "desconhecida", status: 418 }, 502],
    [{ tipo: "requisicaoInvalida", campos: ["id"] }, 404],
  ])("%j maps to %i with an empty body", async (falha, status) => {
    mocks.foto.mockResolvedValue(falhou({ ...falha, message: "SEGREDO do servidor" } as unknown as PainelFailure));

    const resposta = await pedir("11-1");

    expect(resposta.status).toBe(status);
    expect(await resposta.text()).toBe("");
  });

  it("a rate limit becomes 429 with Retry-After in whole seconds", async () => {
    mocks.foto.mockResolvedValue(falhou({ tipo: "limiteExcedido", segundos: 7.2 }));

    const resposta = await pedir("11-1");

    expect(resposta.status).toBe(429);
    expect(resposta.headers.get("retry-after")).toBe("8");
  });

  it("a busy backend becomes 503 and keeps Retry-After", async () => {
    mocks.foto.mockResolvedValue(falhou({ tipo: "servicoIndisponivel", segundos: 5 }));

    const resposta = await pedir("11-1");

    expect(resposta.status).toBe(503);
    expect(resposta.headers.get("retry-after")).toBe("5");
    expect(resposta.headers.get("cache-control")).toBe("private, no-store");
    expect(await resposta.text()).toBe("");
  });

  it("a 503 without a known wait has no Retry-After", async () => {
    mocks.foto.mockResolvedValue(falhou({ tipo: "servicoIndisponivel" }));

    const resposta = await pedir("11-1");

    expect(resposta.status).toBe(503);
    expect(resposta.headers.get("retry-after")).toBeNull();
  });

  it("waits longer than the HTTP adapter, whose timeout covers the slot wait and the storage", () => {
    // Backend: up to 2 s for a slot plus the 30 s storage default.
    expect(TIMEOUT_FOTO_MS).toBeGreaterThan(32_000);
    expect(LIMITE_MS_FOTO).toBeGreaterThan(TIMEOUT_FOTO_MS);
  });

  it("an exception from the repository is a 502 that shows nothing", async () => {
    mocks.foto.mockRejectedValue(new Error("SEGREDO: conexao com bucket://interno"));

    const resposta = await pedir("11-1");

    expect(resposta.status).toBe(502);
    expect(await resposta.text()).toBe("");
  });

  it("a repository that never answers times out as 502", async () => {
    vi.useFakeTimers();
    mocks.foto.mockReturnValue(new Promise(() => undefined));

    const pendente = pedir("11-1");
    await vi.advanceTimersByTimeAsync(LIMITE_MS_FOTO + 1);
    const resposta = await pendente;

    expect(resposta.status).toBe(502);
  });

  it("every error answer is private and nosniff", async () => {
    mocks.foto.mockResolvedValue(falhou({ tipo: "servidor" }));

    const resposta = await pedir("11-1");

    expect(resposta.headers.get("cache-control")).toBe("private, no-store");
    expect(resposta.headers.get("x-content-type-options")).toBe("nosniff");
    expect(resposta.headers.get("content-security-policy")).toBe("default-src 'none'; sandbox");
    expect(resposta.headers.get("cross-origin-resource-policy")).toBe("same-origin");
  });
});
