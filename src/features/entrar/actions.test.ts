// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { falhou, ok, type PainelFailure } from "@/server/api/falhas";
import type { SessaoGestor } from "@/server/painel/dominio";
import type { Painel } from "@/server/painel/portas";
import { NOME_COOKIE } from "@/server/session/cookie";
import { abrir, selar } from "@/server/session/selo";

import { entrarComSenha, entrarNaDemonstracao, sair } from "./actions";
import { MSG_INDISPONIVEL } from "./estado";

class Redirecionou extends Error {
  constructor(readonly destino: string) {
    super(`redirect:${destino}`);
  }
}

const mocks = vi.hoisted(() => ({
  jar: new Map<string, string>(),
  definidos: [] as { nome: string; valor: string; opcoes: Record<string, unknown> }[],
  ordem: [] as string[],
  cabecalhos: {} as Record<string, string>,
  obterPainel: vi.fn(),
  after: vi.fn(),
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
  headers: async () => new Headers(mocks.cabecalhos),
}));

vi.mock("next/navigation", () => ({
  redirect: (destino: string): never => {
    throw new Redirecionou(destino);
  },
}));

vi.mock("next/server", () => ({ after: mocks.after }));

vi.mock("@/server/painel/repositorio", async (importarOriginal) => {
  const real = await importarOriginal<typeof import("@/server/painel/repositorio")>();
  return { ...real, obterPainel: mocks.obterPainel };
});

const SEGREDO_BYTES = new Uint8Array(32).fill(5);
const TOKEN_NOVO = "token-novo-sentinela";
const TOKEN_ANTIGO = "token-antigo-sentinela";

function expiraEm(ms: number): string {
  return new Date(Date.now() + ms).toISOString();
}

function sessaoDoBackend(sobrescrever: Partial<SessaoGestor> = {}): SessaoGestor {
  return {
    token: TOKEN_NOVO,
    expiraEm: expiraEm(8 * 3600 * 1000),
    gestor: { nome: "Gestora Fictícia", papel: "SERVIDOR_PUBLICO" },
    ...sobrescrever,
  };
}

type Falsos = {
  entrarComSenha: ReturnType<typeof vi.fn>;
  encerrar: ReturnType<typeof vi.fn>;
};
let falsos: Falsos;
let fetchGlobal: ReturnType<typeof vi.fn>;

function montarPainel(modo: "api" | "demo"): void {
  const painel = {
    modo,
    autenticacao: { ...falsos, gestorAtual: vi.fn() },
    repositorioPara: vi.fn(),
  } as unknown as Painel;
  mocks.obterPainel.mockReset();
  mocks.obterPainel.mockResolvedValue(painel);
}

async function executar<T>(promessa: Promise<T>): Promise<T | { redirect: string }> {
  try {
    return await promessa;
  } catch (erro) {
    if (erro instanceof Redirecionou) return { redirect: erro.destino };
    throw erro;
  }
}

function definidosDe(nome: string) {
  return mocks.definidos.filter((d) => d.nome === nome);
}

const ambienteAntes = { ...process.env };

function configurarAmbiente(modo: "api" | "demo"): void {
  process.env.PAINEL_MODO = modo;
  process.env.PAINEL_SESSION_SECRET = Buffer.from(SEGREDO_BYTES).toString("base64");
  if (modo === "api") process.env.REPARA_API_BASE_URL = "https://backend.exemplo.test";
}

beforeEach(() => {
  mocks.jar.clear();
  mocks.definidos.length = 0;
  mocks.ordem.length = 0;
  mocks.cabecalhos = {};
  mocks.after.mockReset();
  falsos = {
    entrarComSenha: vi.fn().mockResolvedValue(ok(sessaoDoBackend())),
    encerrar: vi.fn().mockImplementation(async () => {
      mocks.ordem.push("encerrar");
      return ok(undefined);
    }),
  };
  fetchGlobal = vi.fn();
  vi.stubGlobal("fetch", fetchGlobal);
  vi.stubEnv("NODE_ENV", "development");
  montarPainel("api");
  configurarAmbiente("api");
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  for (const k of Object.keys(process.env)) delete process.env[k];
  Object.assign(process.env, ambienteAntes);
});

describe("entrarNaDemonstracao", () => {
  beforeEach(() => {
    montarPainel("demo");
    configurarAmbiente("demo");
  });

  const entrarNaDemo = () => executar(entrarNaDemonstracao());

  it("entra pela porta de senha do demo, grava o cookie selado e vai para /demandas, sem rede", async () => {
    expect(await entrarNaDemo()).toEqual({ redirect: "/demandas" });

    expect(falsos.entrarComSenha).toHaveBeenCalledTimes(1);
    expect(fetchGlobal).not.toHaveBeenCalled();
    const cookie = definidosDe(NOME_COOKIE)[0];
    expect(cookie?.opcoes).toMatchObject({ httpOnly: true, secure: true, sameSite: "lax", path: "/" });
    expect(cookie?.valor).not.toContain(TOKEN_NOVO);
    expect(abrir(cookie?.valor, SEGREDO_BYTES)).toMatchObject({
      ok: true,
      conteudo: { token: TOKEN_NOVO, gestor: { nome: "Gestora Fictícia", papel: "SERVIDOR_PUBLICO" } },
    });
  });

  it("um novo login revoga a sessao anterior antes de gravar o cookie novo", async () => {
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
    await entrarNaDemo();
    expect(falsos.encerrar).toHaveBeenCalledWith(TOKEN_ANTIGO);
    expect(mocks.ordem).toEqual(["encerrar", "set-cookie"]);
  });

  it("no modo api nao faz nada: indisponivel, sem chamar o backend", async () => {
    montarPainel("api");
    configurarAmbiente("api");
    expect(await entrarNaDemo()).toMatchObject({ tipo: "erro", mensagem: MSG_INDISPONIVEL });
    expect(falsos.entrarComSenha).not.toHaveBeenCalled();
    expect(mocks.definidos).toHaveLength(0);
  });
});

describe("entrarComSenha", () => {
  const EMAIL = "ana.sentinela@exemplo.test";
  const SENHA = "senha-sentinela-nao-vaza";

  function dados(email: string | null = EMAIL, senha: string | null = SENHA): FormData {
    const formulario = new FormData();
    if (email !== null) formulario.set("email", email);
    if (senha !== null) formulario.set("senha", senha);
    return formulario;
  }

  async function enviar(formulario: FormData = dados()) {
    return executar(entrarComSenha({ tipo: "inicial" }, formulario));
  }

  it("sucesso: chama a porta com e-mail e senha, sela o cookie e vai para /demandas", async () => {
    expect(await enviar()).toEqual({ redirect: "/demandas" });

    expect(falsos.entrarComSenha).toHaveBeenCalledWith({ email: EMAIL, senha: SENHA }, undefined);
    const cookie = definidosDe(NOME_COOKIE)[0];
    expect(cookie?.opcoes).toMatchObject({ httpOnly: true, secure: true, sameSite: "lax", path: "/" });
    expect(cookie?.valor).not.toContain(TOKEN_NOVO);
    expect(cookie?.valor).not.toContain(SENHA);
    expect(abrir(cookie?.valor, SEGREDO_BYTES)).toMatchObject({
      ok: true,
      conteudo: { token: TOKEN_NOVO, gestor: { papel: "SERVIDOR_PUBLICO" } },
    });
  });

  it("sucesso: a sessao anterior e revogada antes do cookie novo", async () => {
    mocks.jar.set(
      NOME_COOKIE,
      selar(
        { token: TOKEN_ANTIGO, gestor: { nome: "Antiga", papel: "SERVIDOR_PUBLICO" }, expiraEmSeg: Math.floor(Date.now() / 1000) + 3600 },
        SEGREDO_BYTES,
      ),
    );

    expect(await enviar()).toEqual({ redirect: "/demandas" });

    expect(falsos.encerrar).toHaveBeenCalledWith(TOKEN_ANTIGO);
    expect(mocks.ordem.indexOf("encerrar")).toBeLessThan(mocks.ordem.indexOf("set-cookie"));
  });

  it("modo demo: entra pela mesma porta, sem rede", async () => {
    montarPainel("demo");
    configurarAmbiente("demo");

    expect(await enviar()).toEqual({ redirect: "/demandas" });
    expect(fetchGlobal).not.toHaveBeenCalled();
  });

  it("apara o e-mail e envia a senha como digitada", async () => {
    await enviar(dados("  ana@exemplo.test  ", " com espaco "));

    expect(falsos.entrarComSenha).toHaveBeenCalledWith({ email: "ana@exemplo.test", senha: " com espaco " }, undefined);
  });

  it("repassa o IP do x-forwarded-for quando PAINEL_IP_CLIENTE=vercel", async () => {
    process.env.PAINEL_IP_CLIENTE = "vercel";
    process.env.PAINEL_CHAVE_IP = "k".repeat(40);
    mocks.cabecalhos = { "x-forwarded-for": "203.0.113.9" };

    await enviar();

    expect(falsos.entrarComSenha).toHaveBeenCalledWith({ email: EMAIL, senha: SENHA }, "203.0.113.9");
  });

  it.each([
    ["e-mail ausente", dados(null), "email"],
    ["e-mail sem arroba", dados("sem-arroba"), "email"],
    ["e-mail com mais de 160", dados("a".repeat(160) + "@b.test"), "email"],
    ["senha ausente", dados(EMAIL, null), "senha"],
    ["senha vazia", dados(EMAIL, ""), "senha"],
    ["senha com mais de 128", dados(EMAIL, "x".repeat(129)), "senha"],
  ])("%s: mensagem de campo, sem rede e sem cookie", async (_nome, formulario, campo) => {
    expect(await enviar(formulario)).toMatchObject({ tipo: "erro", causa: "validacao", campo });
    expect(falsos.entrarComSenha).not.toHaveBeenCalled();
    expect(mocks.definidos).toHaveLength(0);
  });

  it.each<[string, PainelFailure, string]>([
    ["credenciaisInvalidas", { tipo: "credenciaisInvalidas" }, "E-mail ou senha incorretos."],
    ["limiteExcedido 600 s", { tipo: "limiteExcedido", segundos: 600 }, "Muitas tentativas. Tente de novo em 10 min."],
    ["limiteExcedido sem espera", { tipo: "limiteExcedido" }, "Muitas tentativas. Tente de novo em alguns minutos."],
    ["servicoIndisponivel", { tipo: "servicoIndisponivel" }, MSG_INDISPONIVEL],
    ["semConexao", { tipo: "semConexao" }, MSG_INDISPONIVEL],
    ["tempoEsgotado", { tipo: "tempoEsgotado" }, MSG_INDISPONIVEL],
    ["respostaInvalida", { tipo: "respostaInvalida" }, MSG_INDISPONIVEL],
    ["requisicaoInvalida", { tipo: "requisicaoInvalida", campos: [] }, MSG_INDISPONIVEL],
  ])("falha %s: mensagem do AC-11, sem cookie", async (_nome, falha, mensagem) => {
    falsos.entrarComSenha.mockResolvedValue(falhou(falha));

    expect(await enviar()).toMatchObject({ tipo: "erro", mensagem });
    expect(mocks.definidos).toHaveLength(0);
  });

  it("papel USUARIO: recusa sem cookie e revoga o token, sem falar de Google", async () => {
    falsos.entrarComSenha.mockResolvedValue(ok(sessaoDoBackend({ gestor: { nome: "Outra", papel: "USUARIO" } })));

    const estado = await enviar();

    expect(estado).toMatchObject({ causa: "credenciais", mensagem: "E-mail ou senha incorretos." });
    expect(mocks.definidos).toHaveLength(0);
    expect(falsos.encerrar).toHaveBeenCalledWith(TOKEN_NOVO);
  });

  it("ambiente invalido: indisponivel, sem chamar o backend", async () => {
    delete process.env.PAINEL_SESSION_SECRET;

    expect(await enviar()).toMatchObject({ causa: "indisponivel" });
    expect(falsos.entrarComSenha).not.toHaveBeenCalled();
  });

  it("sentinela: o estado devolvido nunca carrega e-mail, senha ou token, em nenhum caminho", async () => {
    const respostas = [
      falhou<SessaoGestor>({ tipo: "credenciaisInvalidas" }),
      falhou<SessaoGestor>({ tipo: "limiteExcedido", segundos: 60 }),
      falhou<SessaoGestor>({ tipo: "servidor" }),
    ];
    const estados: unknown[] = [await enviar(dados("sem-arroba", SENHA)), await enviar(dados(EMAIL, ""))];
    for (const resposta of respostas) {
      falsos.entrarComSenha.mockResolvedValue(resposta);
      estados.push(await enviar());
    }

    const texto = JSON.stringify(estados);
    for (const segredo of [EMAIL, SENHA, TOKEN_NOVO, "sentinela"]) expect(texto).not.toContain(segredo);
  });

  it("um erro inesperado nao e engolido", async () => {
    falsos.entrarComSenha.mockRejectedValue(new Error("boom"));

    await expect(enviar()).rejects.toThrow("boom");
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
    expect(falsos.encerrar).toHaveBeenCalledTimes(1);
    expect(falsos.encerrar).toHaveBeenCalledWith(TOKEN_ANTIGO);
    expect(mocks.definidos).toHaveLength(1);
    expect(mocks.definidos[0]).toMatchObject({
      nome: NOME_COOKIE,
      valor: "",
      opcoes: { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 0 },
    });
    expect(mocks.jar.has(NOME_COOKIE)).toBe(false);
    expect(mocks.after).not.toHaveBeenCalled();
  });

  describe("nova tentativa com after() (AC-20)", () => {
    async function agendado(): Promise<() => Promise<void>> {
      expect(mocks.after).toHaveBeenCalledTimes(1);
      const chamada: unknown = mocks.after.mock.calls[0]?.[0];
      if (typeof chamada !== "function") throw new Error("after sem callback");
      return async () => {
        await chamada();
      };
    }

    it("falha do backend: apaga o cookie, vai para /entrar e agenda UMA nova tentativa", async () => {
      mocks.jar.set(NOME_COOKIE, cookieAtual());
      falsos.encerrar.mockResolvedValue(falhou({ tipo: "servidor" }));

      expect(await executar(sair())).toEqual({ redirect: "/entrar" });

      expect(mocks.jar.has(NOME_COOKIE)).toBe(false);
      expect(falsos.encerrar).toHaveBeenCalledTimes(1);
      const rodar = await agendado();
      await rodar();
      expect(falsos.encerrar).toHaveBeenCalledTimes(2);
      expect(falsos.encerrar).toHaveBeenLastCalledWith(TOKEN_ANTIGO);
    });

    it("a nova tentativa que tambem falha nao agenda outra", async () => {
      mocks.jar.set(NOME_COOKIE, cookieAtual());
      falsos.encerrar.mockResolvedValue(falhou({ tipo: "servidor" }));
      await executar(sair());

      await (await agendado())();

      expect(falsos.encerrar).toHaveBeenCalledTimes(2);
      expect(mocks.after).toHaveBeenCalledTimes(1);
    });

    it("a nova tentativa que lanca excecao nao propaga", async () => {
      mocks.jar.set(NOME_COOKIE, cookieAtual());
      falsos.encerrar.mockResolvedValueOnce(falhou({ tipo: "semConexao" }));
      await executar(sair());
      falsos.encerrar.mockRejectedValue(new Error("rede"));

      await expect((await agendado())()).resolves.toBeUndefined();
    });

    it("excecao na primeira tentativa tambem agenda a nova", async () => {
      mocks.jar.set(NOME_COOKIE, cookieAtual());
      falsos.encerrar.mockRejectedValue(new Error("rede"));

      expect(await executar(sair())).toEqual({ redirect: "/entrar" });

      expect(mocks.jar.has(NOME_COOKIE)).toBe(false);
      expect(mocks.after).toHaveBeenCalledTimes(1);
    });

    it("sucesso na primeira tentativa nao agenda nada", async () => {
      mocks.jar.set(NOME_COOKIE, cookieAtual());
      await executar(sair());
      expect(mocks.after).not.toHaveBeenCalled();
    });

    it("se after() lancar (fora de requisicao), o logout ainda termina", async () => {
      mocks.jar.set(NOME_COOKIE, cookieAtual());
      falsos.encerrar.mockResolvedValue(falhou({ tipo: "servidor" }));
      mocks.after.mockImplementation(() => {
        throw new Error("fora do escopo");
      });
      expect(await executar(sair())).toEqual({ redirect: "/entrar" });
      expect(mocks.jar.has(NOME_COOKIE)).toBe(false);
    });
  });

  it("backend que nao responde e abandonado depois de 5 s, com nova tentativa agendada", async () => {
    vi.useFakeTimers();
    mocks.jar.set(NOME_COOKIE, cookieAtual());
    falsos.encerrar.mockReturnValue(new Promise(() => {}));
    const acao = executar(sair());
    await vi.advanceTimersByTimeAsync(4_900);
    expect(mocks.jar.has(NOME_COOKIE)).toBe(true);
    await vi.advanceTimersByTimeAsync(200);
    expect(await acao).toEqual({ redirect: "/entrar" });
    expect(mocks.jar.has(NOME_COOKIE)).toBe(false);
    expect(mocks.after).toHaveBeenCalledTimes(1);
  });

  it("sem cookie ou com cookie invalido nao chama o backend, mas limpa e redireciona", async () => {
    expect(await executar(sair())).toEqual({ redirect: "/entrar" });
    mocks.jar.set(NOME_COOKIE, "lixo");
    expect(await executar(sair())).toEqual({ redirect: "/entrar" });
    expect(falsos.encerrar).not.toHaveBeenCalled();
    expect(mocks.after).not.toHaveBeenCalled();
    expect(mocks.definidos).toHaveLength(2);
  });

  it("ambiente invalido nao prende o usuario: limpa o cookie e vai para /entrar", async () => {
    mocks.jar.set(NOME_COOKIE, cookieAtual());
    delete process.env.PAINEL_SESSION_SECRET;
    expect(await executar(sair())).toEqual({ redirect: "/entrar" });
    expect(mocks.jar.has(NOME_COOKIE)).toBe(false);
  });
});
