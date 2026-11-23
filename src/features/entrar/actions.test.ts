// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { falhou, ok, type PainelFailure } from "@/server/api/falhas";
import type { SessaoGestor } from "@/server/painel/dominio";
import type { Painel } from "@/server/painel/portas";
import { NOME_COOKIE } from "@/server/session/cookie";
import { abrir, selar } from "@/server/session/selo";

import { entrar, sair } from "./actions";
import {
  ESTADO_ENTRAR_INICIAL,
  MSG_CREDENCIAIS,
  MSG_INDISPONIVEL,
  MSG_VALIDACAO,
} from "./estado";

class Redirecionou extends Error {
  constructor(readonly destino: string) {
    super(`redirect:${destino}`);
  }
}

const mocks = vi.hoisted(() => ({
  jar: new Map<string, string>(),
  definidos: [] as { nome: string; valor: string; opcoes: Record<string, unknown> }[],
  ordem: [] as string[],
  obterPainel: vi.fn(),
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (nome: string) => {
      const valor = mocks.jar.get(nome);
      return valor === undefined ? undefined : { name: nome, value: valor };
    },
    set: (nome: string, valor: string, opcoes: Record<string, unknown>) => {
      mocks.ordem.push("set-cookie");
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
const SENHA_SENTINELA = "senha-sentinela-Zx81";
const TOKEN_NOVO = "token-novo-sentinela";
const TOKEN_ANTIGO = "token-antigo-sentinela";

function sessaoDoBackend(sobrescrever: Partial<SessaoGestor> = {}): SessaoGestor {
  return {
    token: TOKEN_NOVO,
    expiraEm: new Date(Date.now() + 8 * 3600 * 1000).toISOString(),
    gestor: { nome: "Gestora Fictícia", papel: "SERVIDOR_PUBLICO" },
    ...sobrescrever,
  };
}

type Falsos = { entrar: ReturnType<typeof vi.fn>; encerrar: ReturnType<typeof vi.fn> };
let falsos: Falsos;

function formulario(campos: Record<string, string | Blob>): FormData {
  const dados = new FormData();
  for (const [nome, valor] of Object.entries(campos)) dados.set(nome, valor);
  return dados;
}

function formularioValido(): FormData {
  return formulario({ email: "  gestora@exemplo.test ", senha: SENHA_SENTINELA });
}

async function executar<T>(promessa: Promise<T>): Promise<T | { redirect: string }> {
  try {
    return await promessa;
  } catch (erro) {
    if (erro instanceof Redirecionou) return { redirect: erro.destino };
    throw erro;
  }
}

const ambienteAntes = { ...process.env };

beforeEach(() => {
  mocks.jar.clear();
  mocks.definidos.length = 0;
  mocks.ordem.length = 0;
  falsos = {
    entrar: vi.fn().mockResolvedValue(ok(sessaoDoBackend())),
    encerrar: vi.fn().mockImplementation(async () => {
      mocks.ordem.push("encerrar");
      return ok(undefined);
    }),
  };
  const painel = {
    modo: "demo",
    autenticacao: { ...falsos, gestorAtual: vi.fn() },
    repositorioPara: vi.fn(),
  } as unknown as Painel;
  mocks.obterPainel.mockReset();
  mocks.obterPainel.mockResolvedValue(painel);
  vi.stubEnv("NODE_ENV", "development");
  process.env.PAINEL_MODO = "demo";
  process.env.PAINEL_SESSION_SECRET = Buffer.from(SEGREDO_BYTES).toString("base64");
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  for (const k of Object.keys(process.env)) delete process.env[k];
  Object.assign(process.env, ambienteAntes);
});

describe("entrar: validacao de entrada", () => {
  it.each([
    ["sem e-mail", { senha: SENHA_SENTINELA }],
    ["sem senha", { email: "a@exemplo.test" }],
    ["e-mail vazio", { email: "   ", senha: SENHA_SENTINELA }],
    ["e-mail sem arroba", { email: "gestora.exemplo.test", senha: SENHA_SENTINELA }],
    ["e-mail com espaco", { email: "a b@exemplo.test", senha: SENHA_SENTINELA }],
    ["senha enorme", { email: "a@exemplo.test", senha: "x".repeat(257) }],
    ["e-mail enorme", { email: `${"a".repeat(250)}@exemplo.test`, senha: SENHA_SENTINELA }],
    ["senha como arquivo", { email: "a@exemplo.test", senha: new Blob(["x"]) }],
  ])("%s: erro de validacao, sem chamar o backend nem criar cookie", async (_nome, campos) => {
    const estado = await entrar(ESTADO_ENTRAR_INICIAL, formulario(campos));
    expect(estado).toMatchObject({ tipo: "erro", causa: "validacao", mensagem: MSG_VALIDACAO });
    expect(falsos.entrar).not.toHaveBeenCalled();
    expect(mocks.definidos).toHaveLength(0);
  });

  it("devolve o e-mail aparado para o formulario e nunca a senha", async () => {
    const estado = await entrar(
      ESTADO_ENTRAR_INICIAL,
      formulario({ email: " sem-arroba ", senha: SENHA_SENTINELA }),
    );
    expect(estado).toMatchObject({ email: "sem-arroba" });
    expect(JSON.stringify(estado)).not.toContain(SENHA_SENTINELA);
  });
});

describe("entrar: sucesso", () => {
  it("grava o cookie selado com os atributos do AC-7 e vai para /demandas", async () => {
    const resultado = await executar(entrar(ESTADO_ENTRAR_INICIAL, formularioValido()));
    expect(resultado).toEqual({ redirect: "/demandas" });
    expect(falsos.entrar).toHaveBeenCalledWith({
      email: "gestora@exemplo.test",
      senha: SENHA_SENTINELA,
    });

    expect(mocks.definidos).toHaveLength(1);
    const cookie = mocks.definidos[0];
    expect(cookie?.nome).toBe("__Host-repara_painel");
    expect(cookie?.opcoes).toMatchObject({
      httpOnly: true,
      secure: true,
      sameSite: "lax",
      path: "/",
    });
    expect(cookie?.opcoes).not.toHaveProperty("domain");
    // sealed: the backend token is not readable in the value, but opens with the key
    expect(cookie?.valor).not.toContain(TOKEN_NOVO);
    const aberto = abrir(cookie?.valor, SEGREDO_BYTES);
    expect(aberto).toMatchObject({
      ok: true,
      conteudo: { token: TOKEN_NOVO, gestor: { nome: "Gestora Fictícia", papel: "SERVIDOR_PUBLICO" } },
    });
  });

  it("Max-Age nao passa da expiracao da sessao do backend", async () => {
    falsos.entrar.mockResolvedValue(
      ok(sessaoDoBackend({ expiraEm: new Date(Date.now() + 600_000).toISOString() })),
    );
    await executar(entrar(ESTADO_ENTRAR_INICIAL, formularioValido()));
    const maxAge = mocks.definidos[0]?.opcoes.maxAge;
    if (typeof maxAge !== "number") throw new Error("maxAge ausente");
    expect(maxAge).toBeLessThanOrEqual(600);
    expect(maxAge).toBeGreaterThan(590);
  });

  it("um novo login substitui o cookie e revoga a sessao anterior antes de gravar", async () => {
    mocks.jar.set(
      NOME_COOKIE,
      selar(
        {
          token: TOKEN_ANTIGO,
          expiraEmSeg: Math.floor(Date.now() / 1000) + 3600,
          gestor: { nome: "Gestora Fictícia", papel: "SERVIDOR_PUBLICO" },
        },
        SEGREDO_BYTES,
      ),
    );
    await executar(entrar(ESTADO_ENTRAR_INICIAL, formularioValido()));
    expect(falsos.encerrar).toHaveBeenCalledWith(TOKEN_ANTIGO);
    expect(mocks.ordem).toEqual(["encerrar", "set-cookie"]);
    expect(abrir(mocks.definidos[0]?.valor, SEGREDO_BYTES)).toMatchObject({
      conteudo: { token: TOKEN_NOVO },
    });
  });

  it("a falha ao revogar a sessao anterior nao impede o login", async () => {
    mocks.jar.set(
      NOME_COOKIE,
      selar(
        {
          token: TOKEN_ANTIGO,
          expiraEmSeg: Math.floor(Date.now() / 1000) + 3600,
          gestor: { nome: "G", papel: "SERVIDOR_PUBLICO" },
        },
        SEGREDO_BYTES,
      ),
    );
    falsos.encerrar.mockRejectedValue(new Error("rede"));
    expect(await executar(entrar(ESTADO_ENTRAR_INICIAL, formularioValido()))).toEqual({
      redirect: "/demandas",
    });
  });
});

describe("entrar: falhas", () => {
  async function comFalha(falha: PainelFailure) {
    falsos.entrar.mockResolvedValue(falhou(falha));
    return entrar(ESTADO_ENTRAR_INICIAL, formularioValido());
  }

  it.each<PainelFailure>([
    { tipo: "credenciaisInvalidas" },
    { tipo: "naoAutenticado" },
    { tipo: "acessoNegado" },
    { tipo: "requisicaoInvalida", campos: ["senha"] },
  ])("%j mostra a mesma mensagem generica e mantem o e-mail", async (falha) => {
    const estado = await comFalha(falha);
    expect(estado).toEqual({
      tipo: "erro",
      causa: "credenciais",
      mensagem: MSG_CREDENCIAIS,
      email: "gestora@exemplo.test",
    });
    expect(mocks.definidos).toHaveLength(0);
    expect(JSON.stringify(estado)).not.toContain(SENHA_SENTINELA);
  });

  it.each([
    [120, "Muitas tentativas. Tente de novo em 2 min."],
    [30, "Muitas tentativas. Tente de novo em 1 min."],
    [61, "Muitas tentativas. Tente de novo em 2 min."],
    [undefined, "Muitas tentativas. Tente de novo em alguns minutos."],
  ])("429 com Retry-After %s", async (segundos, mensagem) => {
    const estado = await comFalha({ tipo: "limiteExcedido", segundos });
    expect(estado).toMatchObject({ tipo: "erro", causa: "limite", mensagem });
    expect(mocks.definidos).toHaveLength(0);
  });

  it.each<PainelFailure>([
    { tipo: "semConexao" },
    { tipo: "tempoEsgotado" },
    { tipo: "servicoIndisponivel" },
    { tipo: "servidor" },
    { tipo: "respostaInvalida" },
    { tipo: "desconhecida", status: 418 },
  ])("%j mostra Nao foi possivel entrar agora", async (falha) => {
    const estado = await comFalha(falha);
    expect(estado).toMatchObject({
      tipo: "erro",
      causa: "indisponivel",
      mensagem: MSG_INDISPONIVEL,
    });
    expect(mocks.definidos).toHaveLength(0);
  });

  it("e-mail desconhecido e senha errada nao se distinguem", async () => {
    const a = await comFalha({ tipo: "credenciaisInvalidas" });
    const b = await comFalha({ tipo: "naoAutenticado" });
    expect(a).toEqual(b);
  });
});

describe("entrar: respostas do backend que nao devem virar sessao", () => {
  it("papel diferente de SERVIDOR_PUBLICO: mesma mensagem, sem cookie, e revoga o token", async () => {
    falsos.entrar.mockResolvedValue(
      ok(sessaoDoBackend({ gestor: { nome: "Outra Pessoa", papel: "USUARIO" } })),
    );
    const estado = await entrar(ESTADO_ENTRAR_INICIAL, formularioValido());
    expect(estado).toMatchObject({ causa: "credenciais", mensagem: MSG_CREDENCIAIS });
    expect(mocks.definidos).toHaveLength(0);
    expect(falsos.encerrar).toHaveBeenCalledWith(TOKEN_NOVO);
  });

  it("expiracao ja vencida ou invalida: sem cookie e revoga", async () => {
    for (const expiraEm of [new Date(Date.now() - 1000).toISOString(), "nao-e-data"]) {
      falsos.encerrar.mockClear();
      falsos.entrar.mockResolvedValue(ok(sessaoDoBackend({ expiraEm })));
      const estado = await entrar(ESTADO_ENTRAR_INICIAL, formularioValido());
      expect(estado).toMatchObject({ causa: "indisponivel" });
      expect(falsos.encerrar).toHaveBeenCalledWith(TOKEN_NOVO);
    }
    expect(mocks.definidos).toHaveLength(0);
  });

  it("token grande demais para um cookie: sem cookie e revoga", async () => {
    const token = "t".repeat(5000);
    falsos.entrar.mockResolvedValue(ok(sessaoDoBackend({ token })));
    const estado = await entrar(ESTADO_ENTRAR_INICIAL, formularioValido());
    expect(estado).toMatchObject({ causa: "indisponivel" });
    expect(mocks.definidos).toHaveLength(0);
    expect(falsos.encerrar).toHaveBeenCalledWith(token);
  });
});

describe("entrar: configuracao", () => {
  it("ambiente invalido: indisponivel, sem chamar o backend", async () => {
    delete process.env.PAINEL_SESSION_SECRET;
    const estado = await entrar(ESTADO_ENTRAR_INICIAL, formularioValido());
    expect(estado).toMatchObject({ causa: "indisponivel" });
    expect(falsos.entrar).not.toHaveBeenCalled();
  });

  it("um erro inesperado nao e engolido", async () => {
    mocks.obterPainel.mockRejectedValue(new Error("boom"));
    await expect(entrar(ESTADO_ENTRAR_INICIAL, formularioValido())).rejects.toThrow("boom");
  });
});

describe("sair", () => {
  function cookieAtual(): string {
    return selar(
      {
        token: TOKEN_ANTIGO,
        expiraEmSeg: Math.floor(Date.now() / 1000) + 3600,
        gestor: { nome: "Gestora Fictícia", papel: "SERVIDOR_PUBLICO" },
      },
      SEGREDO_BYTES,
    );
  }

  it("revoga no backend, apaga o cookie com os atributos do __Host- e vai para /entrar", async () => {
    mocks.jar.set(NOME_COOKIE, cookieAtual());
    expect(await executar(sair())).toEqual({ redirect: "/entrar" });
    expect(falsos.encerrar).toHaveBeenCalledWith(TOKEN_ANTIGO);
    expect(mocks.definidos).toHaveLength(1);
    expect(mocks.definidos[0]).toMatchObject({
      nome: NOME_COOKIE,
      valor: "",
      opcoes: { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 0 },
    });
    expect(mocks.jar.has(NOME_COOKIE)).toBe(false);
  });

  it("falha do backend nao bloqueia: o cookie e apagado e vai para /entrar", async () => {
    mocks.jar.set(NOME_COOKIE, cookieAtual());
    falsos.encerrar.mockResolvedValue(falhou({ tipo: "servidor" }));
    expect(await executar(sair())).toEqual({ redirect: "/entrar" });
    expect(mocks.jar.has(NOME_COOKIE)).toBe(false);
  });

  it("excecao do backend nao bloqueia", async () => {
    mocks.jar.set(NOME_COOKIE, cookieAtual());
    falsos.encerrar.mockRejectedValue(new Error("rede"));
    expect(await executar(sair())).toEqual({ redirect: "/entrar" });
    expect(mocks.jar.has(NOME_COOKIE)).toBe(false);
  });

  it("backend que nao responde e abandonado depois de 5 s", async () => {
    vi.useFakeTimers();
    mocks.jar.set(NOME_COOKIE, cookieAtual());
    falsos.encerrar.mockReturnValue(new Promise(() => {}));
    const acao = executar(sair());
    await vi.advanceTimersByTimeAsync(4_900);
    expect(mocks.jar.has(NOME_COOKIE)).toBe(true);
    await vi.advanceTimersByTimeAsync(200);
    expect(await acao).toEqual({ redirect: "/entrar" });
    expect(mocks.jar.has(NOME_COOKIE)).toBe(false);
  });

  it("sem cookie ou com cookie invalido nao chama o backend, mas limpa e redireciona", async () => {
    expect(await executar(sair())).toEqual({ redirect: "/entrar" });
    mocks.jar.set(NOME_COOKIE, "lixo");
    expect(await executar(sair())).toEqual({ redirect: "/entrar" });
    expect(falsos.encerrar).not.toHaveBeenCalled();
    expect(mocks.definidos).toHaveLength(2);
  });

  it("ambiente invalido nao prende o usuario: limpa o cookie e vai para /entrar", async () => {
    mocks.jar.set(NOME_COOKIE, cookieAtual());
    delete process.env.PAINEL_SESSION_SECRET;
    expect(await executar(sair())).toEqual({ redirect: "/entrar" });
    expect(mocks.jar.has(NOME_COOKIE)).toBe(false);
  });
});
