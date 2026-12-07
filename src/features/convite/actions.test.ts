// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { falhou, ok } from "@/server/api/falhas";
import type { SessaoGestor } from "@/server/painel/dominio";
import type { Painel } from "@/server/painel/portas";
import { NOME_COOKIE } from "@/server/session/cookie";

import { aceitarConvite, consultarConvite } from "./actions";
import {
  ESTADO_ACEITE_INICIAL,
  MSG_CONFIRMACAO,
  MSG_INDISPONIVEL,
  MSG_LINK_INVALIDO,
  MSG_SENHA_CURTA,
  MSG_SENHA_LONGA,
} from "./estado";

class Redirecionou extends Error {
  constructor(readonly destino: string) {
    super(`redirect:${destino}`);
  }
}

const mocks = vi.hoisted(() => ({
  jar: new Map<string, string>(),
  cabecalhos: {} as Record<string, string>,
  obterPainel: vi.fn(),
  consultar: vi.fn(),
  aceitar: vi.fn(),
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (nome: string) => {
      const valor = mocks.jar.get(nome);
      return valor === undefined ? undefined : { name: nome, value: valor };
    },
    set: (nome: string, valor: string) => {
      mocks.jar.set(nome, valor);
    },
  }),
  headers: async () => new Headers(mocks.cabecalhos),
}));

vi.mock("next/navigation", () => ({
  redirect: (destino: string): never => {
    throw new Redirecionou(destino);
  },
}));

vi.mock("@/server/painel/repositorio", async (importarOriginal) => {
  const real = await importarOriginal<typeof import("@/server/painel/repositorio")>();
  return { ...real, obterPainel: mocks.obterPainel };
});

const TOKEN = "Ab_-".repeat(10) + "xyz";
const SENHA = "uma frase longa de teste";
const ambienteAntes = { ...process.env };

function sessao(): SessaoGestor {
  return {
    token: "token-novo-sentinela",
    expiraEm: new Date(Date.now() + 8 * 3600 * 1000).toISOString(),
    gestor: { nome: "Convidada", papel: "SERVIDOR_PUBLICO" },
  };
}

function formulario(campos: Record<string, string>): FormData {
  const dados = new FormData();
  for (const [chave, valor] of Object.entries(campos)) dados.set(chave, valor);
  return dados;
}

async function executar<T>(promessa: Promise<T>): Promise<T | { redirect: string }> {
  try {
    return await promessa;
  } catch (erro) {
    if (erro instanceof Redirecionou) return { redirect: erro.destino };
    throw erro;
  }
}

const aceitar = (campos: Record<string, string>) =>
  executar(aceitarConvite(ESTADO_ACEITE_INICIAL, formulario(campos)));

beforeEach(() => {
  process.env.PAINEL_MODO = "api";
  process.env.PAINEL_SESSION_SECRET = Buffer.from(new Uint8Array(32).fill(5)).toString("base64");
  process.env.REPARA_API_BASE_URL = "https://backend.exemplo.test";
  mocks.jar.clear();
  mocks.cabecalhos = {};
  mocks.consultar.mockReset().mockResolvedValue(
    ok({ tipo: "CONVITE", papel: "SERVIDOR_PUBLICO", emailMascarado: "co***@exemplo.test" }),
  );
  mocks.aceitar.mockReset().mockResolvedValue(ok(sessao()));
  mocks.obterPainel.mockReset().mockResolvedValue({
    modo: "api",
    autenticacao: {
      consultarConvite: mocks.consultar,
      aceitarConvite: mocks.aceitar,
      gestorAtual: vi.fn().mockResolvedValue(ok({ nome: "Convidada", papel: "SERVIDOR_PUBLICO" })),
      encerrar: vi.fn(),
    },
    repositorioPara: vi.fn(),
  } as unknown as Painel);
});

afterEach(() => {
  process.env = { ...ambienteAntes };
});

describe("consultarConvite", () => {
  it("um token valido mostra o tipo, o papel e o e-mail mascarado", async () => {
    expect(await consultarConvite(TOKEN)).toEqual({
      tipo: "valido",
      convite: { tipo: "CONVITE", papel: "SERVIDOR_PUBLICO", emailMascarado: "co***@exemplo.test" },
    });
    expect(mocks.consultar).toHaveBeenCalledWith({ token: TOKEN }, undefined);
  });

  it.each([undefined, 42, "", "curto", `${TOKEN}x`, `${TOKEN.slice(1)}=`])(
    "token %j malformado nao sai do painel",
    async (token) => {
      expect(await consultarConvite(token)).toEqual({ tipo: "invalido", mensagem: MSG_LINK_INVALIDO });
      expect(mocks.consultar).not.toHaveBeenCalled();
    },
  );

  it("410 e o link indisponivel; 503 e um erro que nao encerra a pagina", async () => {
    mocks.consultar.mockResolvedValue(falhou({ tipo: "conviteInvalido" }));
    expect(await consultarConvite(TOKEN)).toEqual({ tipo: "invalido", mensagem: MSG_LINK_INVALIDO });
    mocks.consultar.mockResolvedValue(falhou({ tipo: "servicoIndisponivel" }));
    expect(await consultarConvite(TOKEN)).toEqual({ tipo: "erro", mensagem: MSG_INDISPONIVEL });
  });
});

describe("aceitarConvite", () => {
  it("cria a senha, grava o cookie da sessao e vai para a fila", async () => {
    const r = await aceitar({ token: TOKEN, senha: SENHA, confirmacao: SENHA });

    expect(r).toEqual({ redirect: "/demandas" });
    expect(mocks.aceitar).toHaveBeenCalledWith({ token: TOKEN, senha: SENHA }, undefined);
    expect(mocks.jar.get(NOME_COOKIE)).toBeTruthy();
    // The cookie is sealed: neither the backend token nor the password appear in it.
    expect(mocks.jar.get(NOME_COOKIE)).not.toContain("token-novo-sentinela");
    expect(mocks.jar.get(NOME_COOKIE)).not.toContain(SENHA);
  });

  it.each([
    ["curta", { senha: "a".repeat(7), confirmacao: "a".repeat(7) }, MSG_SENHA_CURTA, "senha"],
    ["longa", { senha: "é".repeat(37), confirmacao: "é".repeat(37) }, MSG_SENHA_LONGA, "senha"],
    ["diferente", { senha: SENHA, confirmacao: `${SENHA}!` }, MSG_CONFIRMACAO, "confirmacao"],
  ])("senha %s: erro no campo e o backend nao e chamado", async (_nome, campos, mensagem, campo) => {
    expect(await aceitar({ token: TOKEN, ...campos })).toEqual({ tipo: "erro", mensagem, campo });
    expect(mocks.aceitar).not.toHaveBeenCalled();
  });

  it("token malformado ou recusado pelo backend encerra a pagina sem repetir o envio", async () => {
    expect(await aceitar({ token: "x", senha: SENHA, confirmacao: SENHA })).toEqual({
      tipo: "erro",
      mensagem: MSG_LINK_INVALIDO,
      invalido: true,
    });
    mocks.aceitar.mockResolvedValue(falhou({ tipo: "conviteInvalido" }));
    expect(await aceitar({ token: TOKEN, senha: SENHA, confirmacao: SENHA })).toEqual({
      tipo: "erro",
      mensagem: MSG_LINK_INVALIDO,
      invalido: true,
    });
    expect(mocks.aceitar).toHaveBeenCalledTimes(1);
  });

  it("nenhum estado de erro repete a senha ou o token", async () => {
    mocks.aceitar.mockResolvedValue(falhou({ tipo: "limiteExcedido", segundos: 30 }));
    const r = await aceitar({ token: TOKEN, senha: SENHA, confirmacao: SENHA });
    expect(JSON.stringify(r)).not.toContain(SENHA);
    expect(JSON.stringify(r)).not.toContain(TOKEN);
    expect(r).toMatchObject({ tipo: "erro", mensagem: expect.stringContaining("30 s") });
  });
});
