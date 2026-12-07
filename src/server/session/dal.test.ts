// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { falhou, ok } from "@/server/api/falhas";
import { ConfigInvalidaError } from "@/server/config";
import type { Gestor } from "@/server/painel/dominio";
import type { Painel } from "@/server/painel/portas";

import { NOME_COOKIE } from "./cookie";
import {
  AcessoNegadoError,
  ehAdministrador,
  executarComoAdministrador,
  executarComSessao,
  executarComSessaoSelada,
  getGestorAtual,
  lerSessaoPainel,
  lerSessaoSelada,
  limparCookieDeSessao,
  SessaoIndisponivelError,
  sessaoParaAcao,
} from "./dal";
import { selar } from "./selo";

class Redirecionou extends Error {
  constructor(readonly destino: string) {
    super(`redirect:${destino}`);
  }
}

const mocks = vi.hoisted(() => ({
  jar: new Map<string, string>(),
  definidos: [] as { nome: string; valor: string; opcoes: Record<string, unknown> }[],
  obterPainel: vi.fn(),
  connection: vi.fn(async () => undefined),
}));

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
    set: (nome: string, valor: string, opcoes: Record<string, unknown>) => {
      mocks.definidos.push({ nome, valor, opcoes });
      if (opcoes.maxAge === 0) mocks.jar.delete(nome);
      else mocks.jar.set(nome, valor);
    },
  }),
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

const SEGREDO_BYTES = new Uint8Array(32).fill(5);
const SEGREDO = Buffer.from(SEGREDO_BYTES).toString("base64");
const TOKEN = "token-do-backend-sentinela";
const GESTOR: Gestor = { nome: "Gestora Fictícia", papel: "SERVIDOR_PUBLICO" };

function cookieValido(sobrescrever: { expiraEmSeg?: number; segredo?: Uint8Array } = {}): string {
  return selar(
    {
      token: TOKEN,
      expiraEmSeg: sobrescrever.expiraEmSeg ?? Math.floor(Date.now() / 1000) + 3600,
      gestor: GESTOR,
    },
    sobrescrever.segredo ?? SEGREDO_BYTES,
  );
}

type PainelFalso = Painel & {
  gestorAtual: ReturnType<typeof vi.fn>;
  repositorioPara: ReturnType<typeof vi.fn>;
};

function criarPainelFalso(): PainelFalso {
  const gestorAtual = vi.fn().mockResolvedValue(ok(GESTOR));
  const repositorioPara = vi.fn((token: string) => ({ ligadoAoToken: token }));
  return {
    modo: "demo",
    autenticacao: { entrar: vi.fn(), encerrar: vi.fn(), gestorAtual },
    repositorioPara,
    gestorAtual,
  } as unknown as PainelFalso;
}

let painel: PainelFalso;
const ambienteAntes = { ...process.env };

beforeEach(() => {
  mocks.jar.clear();
  mocks.definidos.length = 0;
  painel = criarPainelFalso();
  mocks.obterPainel.mockReset();
  mocks.obterPainel.mockResolvedValue(painel);
  mocks.connection.mockReset();
  mocks.connection.mockImplementation(async () => undefined);
  vi.stubEnv("NODE_ENV", "development");
  process.env.PAINEL_MODO = "demo";
  process.env.PAINEL_SESSION_SECRET = SEGREDO;
});

afterEach(() => {
  vi.unstubAllEnvs();
  for (const k of Object.keys(process.env)) delete process.env[k];
  Object.assign(process.env, ambienteAntes);
});

async function destinoDoRedirect(promessa: Promise<unknown>): Promise<string | undefined> {
  try {
    await promessa;
  } catch (erro) {
    if (erro instanceof Redirecionou) return erro.destino;
    throw erro;
  }
  return undefined;
}

describe("sem cookie", () => {
  it("nao chama o backend e o getGestorAtual vai para /entrar", async () => {
    expect(await lerSessaoPainel()).toEqual({ ok: false, falha: { motivo: "semSessao" } });
    expect(await destinoDoRedirect(getGestorAtual())).toBe("/entrar");
    expect(painel.gestorAtual).not.toHaveBeenCalled();
  });
});

describe("cookie invalido", () => {
  it("adulterado e tratado como sem sessao: nenhuma chamada ao backend e /entrar?expirou=1", async () => {
    const valido = cookieValido();
    mocks.jar.set(NOME_COOKIE, `${valido.slice(0, 30)}${valido[30] === "A" ? "B" : "A"}${valido.slice(31)}`);
    expect((await lerSessaoPainel()).ok).toBe(false);
    expect(await destinoDoRedirect(getGestorAtual())).toBe("/entrar?expirou=1");
    expect(painel.gestorAtual).not.toHaveBeenCalled();
  });

  it("selado com a chave antiga (rotacao) nao vale", async () => {
    mocks.jar.set(NOME_COOKIE, cookieValido({ segredo: new Uint8Array(32).fill(9) }));
    expect(await lerSessaoPainel()).toEqual({ ok: false, falha: { motivo: "invalida" } });
    expect(painel.gestorAtual).not.toHaveBeenCalled();
  });

  it("vencido vira expirada sem chamar o backend", async () => {
    mocks.jar.set(NOME_COOKIE, cookieValido({ expiraEmSeg: Math.floor(Date.now() / 1000) - 5 }));
    expect(await lerSessaoPainel()).toEqual({ ok: false, falha: { motivo: "expirada" } });
    expect(await destinoDoRedirect(getGestorAtual())).toBe("/entrar?expirou=1");
    expect(painel.gestorAtual).not.toHaveBeenCalled();
  });

  it("na acao, o cookie morto e apagado com os atributos do __Host-", async () => {
    mocks.jar.set(NOME_COOKIE, "lixo");
    const r = await sessaoParaAcao();
    expect(r).toEqual({ ok: false, falha: { motivo: "invalida" } });
    expect(mocks.definidos).toHaveLength(1);
    expect(mocks.definidos[0]).toMatchObject({
      nome: NOME_COOKIE,
      valor: "",
      opcoes: { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 0 },
    });
    expect(mocks.definidos[0]?.opcoes).not.toHaveProperty("domain");
  });
});

describe("sessao valida", () => {
  it("confere no backend, devolve so gestor, modo e repositorio ligado ao token", async () => {
    mocks.jar.set(NOME_COOKIE, cookieValido());
    const sessao = await getGestorAtual();
    expect(painel.gestorAtual).toHaveBeenCalledWith(TOKEN);
    expect(sessao.gestor).toEqual(GESTOR);
    expect(sessao.modo).toBe("demo");
    expect(painel.repositorioPara).toHaveBeenCalledWith(TOKEN);
    // `administracao` (PW5) is a function bound to the token, like `repositorio`: no token key.
    expect(Object.keys(sessao).sort()).toEqual(["administracao", "gestor", "modo", "perfil", "repositorio"]);
    expect(JSON.stringify(sessao.gestor)).not.toContain(TOKEN);
  });

  it("usa o gestor do backend, nao o do cookie", async () => {
    mocks.jar.set(NOME_COOKIE, cookieValido());
    painel.gestorAtual.mockResolvedValue(ok({ nome: "Nome Atualizado", papel: "SERVIDOR_PUBLICO" }));
    expect((await getGestorAtual()).gestor.nome).toBe("Nome Atualizado");
  });
});

describe("papel e permissao", () => {
  it("papel errado no backend: acessoNegado, throw no getGestorAtual e o cookie fica", async () => {
    mocks.jar.set(NOME_COOKIE, cookieValido());
    painel.gestorAtual.mockResolvedValue(ok({ nome: "Outra Pessoa", papel: "USUARIO" }));
    expect(await lerSessaoPainel()).toEqual({ ok: false, falha: { motivo: "acessoNegado" } });
    await expect(getGestorAtual()).rejects.toBeInstanceOf(AcessoNegadoError);
    await sessaoParaAcao();
    expect(mocks.definidos).toHaveLength(0);
  });

  it("403 do backend nao desloga", async () => {
    mocks.jar.set(NOME_COOKIE, cookieValido());
    painel.gestorAtual.mockResolvedValue(falhou({ tipo: "acessoNegado" }));
    const r = await sessaoParaAcao();
    expect(r).toEqual({ ok: false, falha: { motivo: "acessoNegado" } });
    expect(mocks.definidos).toHaveLength(0);
  });
});

describe("sessao recusada ou backend fora", () => {
  it("401 do backend: /entrar?expirou=1 na pagina e cookie apagado na acao", async () => {
    mocks.jar.set(NOME_COOKIE, cookieValido());
    painel.gestorAtual.mockResolvedValue(falhou({ tipo: "naoAutenticado" }));
    expect(await destinoDoRedirect(getGestorAtual())).toBe("/entrar?expirou=1");
    expect(mocks.definidos).toHaveLength(0); // a Server Component cannot write cookies
    const r = await sessaoParaAcao();
    expect(r).toEqual({ ok: false, falha: { motivo: "naoAutenticado" } });
    expect(mocks.definidos).toHaveLength(1);
  });

  it.each(["semConexao", "tempoEsgotado", "servicoIndisponivel", "servidor"] as const)(
    "%s: nao desloga e vira SessaoIndisponivelError so com o tipo",
    async (tipo) => {
      mocks.jar.set(NOME_COOKIE, cookieValido());
      painel.gestorAtual.mockResolvedValue(falhou({ tipo }));
      const erro = await getGestorAtual().catch((e: unknown) => e);
      expect(erro).toBeInstanceOf(SessaoIndisponivelError);
      expect(String(erro)).not.toContain(TOKEN);
      await sessaoParaAcao();
      expect(mocks.definidos).toHaveLength(0);
    },
  );
});

describe("configuracao", () => {
  it("ambiente invalido vira falha configuracao com so nomes de variaveis", async () => {
    delete process.env.PAINEL_SESSION_SECRET;
    const r = await lerSessaoPainel();
    expect(r.ok).toBe(false);
    if (r.ok || r.falha.motivo !== "configuracao") throw new Error("esperava configuracao");
    expect(r.falha.erro.detalhes.map((d) => d.variavel)).toEqual(["PAINEL_SESSION_SECRET"]);
    expect(mocks.obterPainel).not.toHaveBeenCalled();
  });

  it("ConfigInvalidaError de obterPainel tambem vira configuracao", async () => {
    mocks.obterPainel.mockRejectedValue(
      new ConfigInvalidaError([
        { variavel: "REPARA_API_BASE_URL", mensagem: "Defina o endereço do backend." },
      ]),
    );
    const r = await lerSessaoPainel();
    expect(r).toMatchObject({
      ok: false,
      falha: {
        motivo: "configuracao",
        erro: { tipo: "configInvalida", detalhes: [{ variavel: "REPARA_API_BASE_URL" }] },
      },
    });
    expect(mocks.obterPainel).toHaveBeenCalledTimes(1);
  });

  it("qualquer outro erro e relancado", async () => {
    mocks.obterPainel.mockRejectedValue(new Error("boom"));
    await expect(lerSessaoPainel()).rejects.toThrow("boom");
  });
});

describe("executarComSessao", () => {
  it("sem sessao devolve naoAutenticado e nem chama a funcao nem o backend", async () => {
    const fn = vi.fn();
    const r = await executarComSessao(fn);
    expect(r).toEqual(falhou({ tipo: "naoAutenticado" }));
    expect(fn).not.toHaveBeenCalled();
    expect(painel.gestorAtual).not.toHaveBeenCalled();
  });

  it("com sessao entrega o repositorio e devolve o resultado", async () => {
    mocks.jar.set(NOME_COOKIE, cookieValido());
    const r = await executarComSessao(async (s) => ok(s.repositorio));
    expect(r).toEqual(ok({ ligadoAoToken: TOKEN }));
  });

  it("um 401 do backend durante a operacao apaga o cookie", async () => {
    mocks.jar.set(NOME_COOKIE, cookieValido());
    const r = await executarComSessao(async () => falhou({ tipo: "naoAutenticado" }));
    expect(r).toEqual(falhou({ tipo: "naoAutenticado" }));
    expect(mocks.definidos).toHaveLength(1);
    expect(mocks.definidos[0]?.opcoes.maxAge).toBe(0);
  });

  it("um 403 durante a operacao nao apaga o cookie", async () => {
    mocks.jar.set(NOME_COOKIE, cookieValido());
    const r = await executarComSessao(async () => falhou({ tipo: "acessoNegado" }));
    expect(r).toEqual(falhou({ tipo: "acessoNegado" }));
    expect(mocks.definidos).toHaveLength(0);
  });

  it("papel errado vira acessoNegado sem chamar a funcao", async () => {
    mocks.jar.set(NOME_COOKIE, cookieValido());
    painel.gestorAtual.mockResolvedValue(ok({ nome: "X", papel: "USUARIO" }));
    const fn = vi.fn();
    expect(await executarComSessao(fn)).toEqual(falhou({ tipo: "acessoNegado" }));
    expect(fn).not.toHaveBeenCalled();
  });

  it("configuracao invalida vira falha de servidor", async () => {
    delete process.env.PAINEL_SESSION_SECRET;
    expect(await executarComSessao(vi.fn())).toEqual(falhou({ tipo: "servidor" }));
  });
});

describe("executarComSessaoSelada (WD-A16)", () => {
  describe("modo api", () => {
    beforeEach(() => {
      painel = { ...painel, modo: "api" };
      mocks.obterPainel.mockResolvedValue(painel);
      process.env.PAINEL_MODO = "api";
      process.env.REPARA_API_BASE_URL = "https://api.exemplo.test";
    });

    it("entrega so o repositorio ligado ao token, sem chamar gestorAtual", async () => {
      mocks.jar.set(NOME_COOKIE, cookieValido());
      const fn = vi.fn(async () => ok("feito"));

      expect(await executarComSessaoSelada(fn)).toEqual(ok("feito"));
      expect(fn.mock.calls).toEqual([[{ repositorio: { ligadoAoToken: TOKEN } }]]);
      expect(painel.gestorAtual).not.toHaveBeenCalled();
      expect(mocks.definidos).toHaveLength(0);
    });

    it("sem cookie: naoAutenticado, sem chamar a funcao e sem escrever cookie", async () => {
      const fn = vi.fn();

      expect(await executarComSessaoSelada(fn)).toEqual(falhou({ tipo: "naoAutenticado" }));
      expect(fn).not.toHaveBeenCalled();
      expect(painel.repositorioPara).not.toHaveBeenCalled();
      expect(mocks.definidos).toHaveLength(0);
    });

    it("uma excecao da funcao e relancada e nao apaga o cookie", async () => {
      mocks.jar.set(NOME_COOKIE, cookieValido());

      await expect(
        executarComSessaoSelada(async () => {
          throw new Error("boom");
        }),
      ).rejects.toThrow("boom");
      expect(mocks.definidos).toHaveLength(0);
    });

    it("configuracao invalida vira falha de servidor", async () => {
      delete process.env.PAINEL_SESSION_SECRET;

      expect(await executarComSessaoSelada(vi.fn())).toEqual(falhou({ tipo: "servidor" }));
    });
  });

  describe("modo demo (verificacao completa)", () => {
    it("confere no backend e entrega so o repositorio", async () => {
      mocks.jar.set(NOME_COOKIE, cookieValido());
      const fn = vi.fn(async () => ok(undefined));

      await executarComSessaoSelada(fn);

      expect(painel.gestorAtual).toHaveBeenCalledWith(TOKEN);
      expect(fn.mock.calls).toEqual([[{ repositorio: { ligadoAoToken: TOKEN } }]]);
    });

    it("vale o papel confirmado pelo backend, nao o do cookie", async () => {
      mocks.jar.set(NOME_COOKIE, cookieValido());
      painel.gestorAtual.mockResolvedValue(ok({ nome: "X", papel: "USUARIO" }));
      const fn = vi.fn();

      expect(await executarComSessaoSelada(fn)).toEqual(falhou({ tipo: "acessoNegado" }));
      expect(fn).not.toHaveBeenCalled();
      expect(mocks.definidos).toHaveLength(0);
    });

    it("um 401 durante a operacao apaga o cookie", async () => {
      mocks.jar.set(NOME_COOKIE, cookieValido());

      await executarComSessaoSelada(async () => falhou({ tipo: "naoAutenticado" }));

      expect(mocks.definidos).toHaveLength(1);
      expect(mocks.definidos[0]?.opcoes.maxAge).toBe(0);
    });
  });
});

describe("executarComoAdministrador (PW5)", () => {
  it("servidor comum: acessoNegado sem chamar a funcao e sem apagar o cookie", async () => {
    mocks.jar.set(NOME_COOKIE, cookieValido());
    const fn = vi.fn();
    expect(await executarComoAdministrador(fn)).toEqual(falhou({ tipo: "acessoNegado" }));
    expect(fn).not.toHaveBeenCalled();
    expect(mocks.definidos).toHaveLength(0);
  });

  it("usa o papel que o backend acabou de confirmar, nao o da copia no cookie", async () => {
    // The sealed cookie says administrator; the backend now says it is a plain servidor.
    mocks.jar.set(NOME_COOKIE, selar(
      { token: TOKEN, expiraEmSeg: Math.floor(Date.now() / 1000) + 3600, gestor: { nome: "G", papel: "ADMINISTRADOR" } },
      SEGREDO_BYTES,
    ));
    const fn = vi.fn();
    expect(await executarComoAdministrador(fn)).toEqual(falhou({ tipo: "acessoNegado" }));
    expect(fn).not.toHaveBeenCalled();
  });

  it("administrador: chama a funcao e entrega a administracao ligada ao token", async () => {
    mocks.jar.set(NOME_COOKIE, cookieValido());
    painel.gestorAtual.mockResolvedValue(ok({ nome: "Admin", papel: "ADMINISTRADOR" }));
    painel.administracaoPara = vi.fn((token: string) => ({ ligadaAoToken: token })) as never;
    const r = await executarComoAdministrador(async (s) => ok(s.administracao()));
    expect(r).toEqual(ok({ ligadaAoToken: TOKEN }));
  });

  it("sem cookie: naoAutenticado e nenhuma chamada ao backend", async () => {
    const fn = vi.fn();
    expect(await executarComoAdministrador(fn)).toEqual(falhou({ tipo: "naoAutenticado" }));
    expect(fn).not.toHaveBeenCalled();
    expect(painel.gestorAtual).not.toHaveBeenCalled();
  });

  it("a administracao so e construida quando a funcao a pede", async () => {
    mocks.jar.set(NOME_COOKIE, cookieValido());
    painel.gestorAtual.mockResolvedValue(ok({ nome: "Admin", papel: "ADMINISTRADOR" }));
    const administracaoPara = vi.fn();
    painel.administracaoPara = administracaoPara as never;
    await executarComoAdministrador(async () => ok(undefined));
    expect(administracaoPara).not.toHaveBeenCalled();
  });
});

describe("ehAdministrador", () => {
  it("so o papel ADMINISTRADOR", () => {
    expect(ehAdministrador({ papel: "ADMINISTRADOR" })).toBe(true);
    expect(ehAdministrador({ papel: "SERVIDOR_PUBLICO" })).toBe(false);
    expect(ehAdministrador({ papel: "USUARIO" })).toBe(false);
  });
});

describe("so no momento da requisicao (connection)", () => {
  const entradas: [string, () => Promise<unknown>][] = [
    ["lerSessaoPainel", () => lerSessaoPainel()],
    ["getGestorAtual", () => getGestorAtual()],
    ["sessaoParaAcao", () => sessaoParaAcao()],
    ["executarComSessao", () => executarComSessao(async () => ok(undefined))],
    ["executarComoAdministrador", () => executarComoAdministrador(async () => ok(undefined))],
    ["executarComSessaoSelada", () => executarComSessaoSelada(async () => ok(undefined))],
    ["lerSessaoSelada", () => lerSessaoSelada()],
  ];

  it.each(entradas)("%s chama connection()", async (_nome, chamar) => {
    mocks.jar.set(NOME_COOKIE, cookieValido());
    await chamar().catch(() => undefined);
    expect(mocks.connection).toHaveBeenCalled();
  });

  it.each(entradas)("%s sem cookie tambem chama connection()", async (_nome, chamar) => {
    await chamar().catch(() => undefined);
    expect(mocks.connection).toHaveBeenCalled();
  });

  it("enquanto connection() nao resolve, nem obterPainel nem gestorAtual sao chamados", async () => {
    mocks.jar.set(NOME_COOKIE, cookieValido());
    let liberar: () => void = () => undefined;
    mocks.connection.mockImplementation(
      () => new Promise<undefined>((resolver) => (liberar = () => resolver(undefined))),
    );

    const promessa = lerSessaoPainel();
    for (let i = 0; i < 10; i++) await Promise.resolve();
    await new Promise((r) => setTimeout(r, 0));

    expect(mocks.connection).toHaveBeenCalledTimes(1);
    expect(mocks.obterPainel).not.toHaveBeenCalled();
    expect(painel.gestorAtual).not.toHaveBeenCalled();

    liberar();
    const r = await promessa;
    expect(r.ok).toBe(true);
    expect(mocks.obterPainel).toHaveBeenCalledTimes(1);
    expect(painel.gestorAtual).toHaveBeenCalledWith(TOKEN);
  });

  it("na foto em modo api, enquanto connection() nao resolve, a funcao nao roda", async () => {
    painel = { ...painel, modo: "api" };
    mocks.obterPainel.mockResolvedValue(painel);
    process.env.PAINEL_MODO = "api";
    process.env.REPARA_API_BASE_URL = "https://api.exemplo.test";
    mocks.jar.set(NOME_COOKIE, cookieValido());
    let liberar: () => void = () => undefined;
    mocks.connection.mockImplementation(
      () => new Promise<undefined>((resolver) => (liberar = () => resolver(undefined))),
    );
    const fn = vi.fn(async () => ok("feito"));

    const promessa = executarComSessaoSelada(fn);
    await new Promise((r) => setTimeout(r, 0));

    expect(mocks.obterPainel).not.toHaveBeenCalled();
    expect(fn).not.toHaveBeenCalled();

    liberar();
    expect(await promessa).toEqual(ok("feito"));
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("connection() que rejeita (fora de uma requisicao) propaga o erro sem chamar o backend", async () => {
    mocks.jar.set(NOME_COOKIE, cookieValido());
    mocks.connection.mockRejectedValue(new Error("fora de uma requisicao"));

    await expect(sessaoParaAcao()).rejects.toThrow("fora de uma requisicao");
    await expect(lerSessaoSelada()).rejects.toThrow("fora de uma requisicao");
    expect(mocks.obterPainel).not.toHaveBeenCalled();
    expect(painel.gestorAtual).not.toHaveBeenCalled();
    expect(mocks.definidos).toHaveLength(0);
  });
});

describe("lerSessaoSelada e limparCookieDeSessao", () => {
  it("le o conteudo autentico e devolve undefined para cookie ruim ou ausente", async () => {
    expect(await lerSessaoSelada()).toBeUndefined();
    mocks.jar.set(NOME_COOKIE, "lixo");
    expect(await lerSessaoSelada()).toBeUndefined();
    mocks.jar.set(NOME_COOKIE, cookieValido());
    expect((await lerSessaoSelada())?.token).toBe(TOKEN);
  });

  it("limpar usa Secure, HttpOnly, Path=/ e sem Domain", async () => {
    await limparCookieDeSessao();
    expect(mocks.definidos[0]?.opcoes).toMatchObject({
      secure: true,
      httpOnly: true,
      path: "/",
      maxAge: 0,
    });
    expect(mocks.definidos[0]?.opcoes).not.toHaveProperty("domain");
  });
});
