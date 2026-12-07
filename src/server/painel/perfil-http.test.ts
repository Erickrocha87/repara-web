// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

import { criarClienteBackend } from "@/server/api/client";
import type { Resultado } from "@/server/api/falhas";

import { criarPerfilHttp, lerPerfil } from "./perfil-http";

const BASE = "https://api.exemplo.test";
const TOKEN = "TOKEN-SENTINELA-123";
const PERFIL = { nome: "Maria Souza", email: "maria@exemplo.test", papel: "SERVIDOR_PUBLICO" };

type Chamada = { url: string; init: RequestInit };

function montar(resposta: Response) {
  const chamadas: Chamada[] = [];
  const falso = vi.fn((url: string | URL | Request, init?: RequestInit) => {
    chamadas.push({ url: String(url), init: init ?? {} });
    return Promise.resolve(resposta.clone());
  });
  const cliente = criarClienteBackend({ baseUrl: BASE, fetch: falso as unknown as typeof fetch });
  const perfil = criarPerfilHttp(cliente, { baseUrl: BASE, fetch: falso as unknown as typeof fetch }, TOKEN);
  return { perfil, chamadas };
}

const json = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json" } });

function tipo<T>(r: Resultado<T>): string {
  return r.ok ? "ok" : r.falha.tipo;
}

function cabecalhos(chamada: Chamada | undefined): Record<string, string> {
  const h = chamada?.init.headers;
  return typeof h === "object" && h !== null && !Array.isArray(h) && !(h instanceof Headers) ? h : {};
}

describe("perfil http", () => {
  it("le o perfil com o bearer e a versao da foto quando vem", async () => {
    const comFoto = { ...PERFIL, fotoVersao: "2026-12-05T15:00:00Z" };
    const { perfil, chamadas } = montar(json(comFoto));
    expect(await perfil.perfil()).toEqual({ ok: true, valor: comFoto });
    expect(chamadas[0]?.url).toBe(`${BASE}/gestor/me/perfil`);
    expect(cabecalhos(chamadas[0]).Authorization).toBe(`Bearer ${TOKEN}`);
    expect(chamadas[0]?.init.redirect).toBe("error");
  });

  it("muda o nome com POST JSON so com o nome", async () => {
    const { perfil, chamadas } = montar(json({ ...PERFIL, nome: "Maria da Silva" }));
    expect(tipo(await perfil.atualizarNome("Maria da Silva"))).toBe("ok");
    expect(chamadas[0]?.init.method).toBe("POST");
    expect(JSON.parse(String(chamadas[0]?.init.body))).toEqual({ nome: "Maria da Silva" });
  });

  it("envia a foto como multipart no campo foto, sem Content-Type JSON", async () => {
    const { perfil, chamadas } = montar(json(PERFIL));
    const foto = new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: "image/jpeg" });

    expect(tipo(await perfil.trocarFoto(foto))).toBe("ok");
    expect(chamadas[0]?.url).toBe(`${BASE}/gestor/me/foto`);
    const corpo = chamadas[0]?.init.body;
    expect(corpo).toBeInstanceOf(FormData);
    expect((corpo as FormData).get("foto")).toBeInstanceOf(Blob);
    expect(cabecalhos(chamadas[0])["Content-Type"]).toBeUndefined();
  });

  it("recusa sem pedido um arquivo vazio, grande demais ou de outro tipo", async () => {
    const { perfil, chamadas } = montar(json(PERFIL));
    for (const foto of [
      new Blob([], { type: "image/jpeg" }),
      new Blob([new Uint8Array(4 * 1024 * 1024 + 1)], { type: "image/png" }),
      new Blob(["x"], { type: "image/gif" }),
    ]) {
      expect(tipo(await perfil.trocarFoto(foto))).toBe("requisicaoInvalida");
    }
    expect(chamadas).toHaveLength(0);
  });

  it("remove a foto com DELETE", async () => {
    const { perfil, chamadas } = montar(json(PERFIL));
    expect(tipo(await perfil.removerFoto())).toBe("ok");
    expect(chamadas[0]?.init.method).toBe("DELETE");
    expect(chamadas[0]?.url).toBe(`${BASE}/gestor/me/foto`);
  });

  it("a foto sem foto e naoEncontrado; bytes que nao sao JPEG sao respostaInvalida", async () => {
    expect(tipo(await montar(new Response(null, { status: 404 })).perfil.foto())).toBe("naoEncontrado");
    const falsa = new Response("nao e jpeg", { status: 200, headers: { "Content-Type": "image/jpeg" } });
    expect(tipo(await montar(falsa).perfil.foto())).toBe("respostaInvalida");
  });

  it("lerPerfil recusa papel fora do painel, e-mail ausente e versao ilegivel", () => {
    expect(lerPerfil({ ...PERFIL, papel: "USUARIO" })).toBeUndefined();
    expect(lerPerfil({ nome: "M", papel: "SERVIDOR_PUBLICO" })).toBeUndefined();
    expect(lerPerfil({ ...PERFIL, fotoVersao: "ontem" })).toBeUndefined();
  });
});
