// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { falhou, ok, type PainelFailure } from "@/server/api/falhas";
import { ID_TOKEN_DEMO, type SessaoGestor } from "@/server/painel/dominio";
import type { Painel } from "@/server/painel/portas";
import { desafioS256 } from "@/server/oauth/google";
import { NOME_COOKIE, NOME_COOKIE_LOGIN } from "@/server/session/cookie";
import { abrir, selar } from "@/server/session/selo";
import { abrirLogin } from "@/server/session/selo-login";

import { entrarComGoogle, entrarComSenha, sair } from "./actions";
import {
  MSG_INDISPONIVEL,
  MSG_NAO_AUTORIZADO,
  MSG_TENTE_NOVAMENTE,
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
const SEGREDO_GOOGLE = "SEGREDO-SENTINELA-DO-CLIENTE";
const TOKEN_NOVO = "token-novo-sentinela";
const TOKEN_ANTIGO = "token-antigo-sentinela";
const VINCULO = "v".repeat(43);
const NONCE = "bm9uY2U.YXNzaW5hdHVyYQ";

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
  iniciar: ReturnType<typeof vi.fn>;
  entrar: ReturnType<typeof vi.fn>;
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

function configurarAmbiente(modo: "api" | "demo", comGoogle = true): void {
  process.env.PAINEL_MODO = modo;
  process.env.PAINEL_SESSION_SECRET = Buffer.from(SEGREDO_BYTES).toString("base64");
  if (modo === "api") process.env.REPARA_API_BASE_URL = "https://backend.exemplo.test";
  if (comGoogle) {
    process.env.PAINEL_GOOGLE_CLIENT_ID = "cliente-1.apps.googleusercontent.test";
    process.env.PAINEL_GOOGLE_CLIENT_SECRET = SEGREDO_GOOGLE;
    process.env.PAINEL_URL_PUBLICA = "https://painel.exemplo.test";
  }
}

beforeEach(() => {
  mocks.jar.clear();
  mocks.definidos.length = 0;
  mocks.ordem.length = 0;
  mocks.cabecalhos = {};
  mocks.after.mockReset();
  falsos = {
    iniciar: vi.fn().mockResolvedValue(ok({ nonce: NONCE, vinculo: VINCULO, expiraEm: expiraEm(600_000) })),
    entrar: vi.fn().mockResolvedValue(ok(sessaoDoBackend())),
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

describe("entrarComGoogle: modo api (inicio do fluxo)", () => {
  async function iniciar() {
    return executar(entrarComGoogle());
  }

  it("sela o cookie de login e redireciona para o Google com PKCE, state e nonce", async () => {
    const resultado = await iniciar();

    if (!("redirect" in resultado)) throw new Error("esperava redirect");
    const destino = new URL(resultado.redirect);
    expect(`${destino.origin}${destino.pathname}`).toBe("https://accounts.google.com/o/oauth2/v2/auth");

    expect(definidosDe(NOME_COOKIE_LOGIN)).toHaveLength(1);
    const cookie = definidosDe(NOME_COOKIE_LOGIN)[0];
    expect(cookie?.opcoes).toMatchObject({ httpOnly: true, secure: true, sameSite: "lax", path: "/" });
    expect(cookie?.opcoes).not.toHaveProperty("domain");
    const aberto = abrirLogin(cookie?.valor, SEGREDO_BYTES);
    if (!aberto.ok) throw new Error("cookie de login nao abriu");
    expect(aberto.conteudo.vinculo).toBe(VINCULO);

    expect(Object.fromEntries(destino.searchParams)).toEqual({
      client_id: "cliente-1.apps.googleusercontent.test",
      redirect_uri: "https://painel.exemplo.test/entrar/google/retorno",
      response_type: "code",
      scope: "openid email",
      nonce: NONCE,
      state: aberto.conteudo.state,
      code_challenge: desafioS256(aberto.conteudo.verificador),
      code_challenge_method: "S256",
      prompt: "select_account",
    });
  });

  it("nada secreto vai na URL ou no cookie legivel: client secret, verificador e vinculo", async () => {
    const resultado = await iniciar();
    if (!("redirect" in resultado)) throw new Error("esperava redirect");
    const cookie = definidosDe(NOME_COOKIE_LOGIN)[0];
    const aberto = abrirLogin(cookie?.valor, SEGREDO_BYTES);
    if (!aberto.ok) throw new Error("cookie de login nao abriu");
    for (const segredo of [SEGREDO_GOOGLE, aberto.conteudo.verificador, VINCULO]) {
      expect(resultado.redirect).not.toContain(segredo);
      expect(cookie?.valor).not.toContain(segredo);
    }
  });

  it("state e verificador mudam a cada inicio", async () => {
    await iniciar();
    await iniciar();
    const [a, b] = definidosDe(NOME_COOKIE_LOGIN).map((d) => abrirLogin(d.valor, SEGREDO_BYTES));
    if (!a?.ok || !b?.ok) throw new Error("cookies nao abriram");
    expect(a.conteudo.state).not.toBe(b.conteudo.state);
    expect(a.conteudo.verificador).not.toBe(b.conteudo.verificador);
  });

  it("Max-Age do cookie de login nao passa de 10 min nem da expiracao do nonce", async () => {
    falsos.iniciar.mockResolvedValue(ok({ nonce: NONCE, vinculo: VINCULO, expiraEm: expiraEm(120_000) }));
    await iniciar();
    const curto = definidosDe(NOME_COOKIE_LOGIN)[0]?.opcoes.maxAge;
    if (typeof curto !== "number") throw new Error("maxAge ausente");
    expect(curto).toBeLessThanOrEqual(120);
    expect(curto).toBeGreaterThan(110);

    mocks.definidos.length = 0;
    falsos.iniciar.mockResolvedValue(ok({ nonce: NONCE, vinculo: VINCULO, expiraEm: expiraEm(3_600_000) }));
    await iniciar();
    expect(definidosDe(NOME_COOKIE_LOGIN)[0]?.opcoes.maxAge).toBe(600);
  });

  it("o cookie selado vence junto com o Max-Age", async () => {
    await iniciar();
    const valor = definidosDe(NOME_COOKIE_LOGIN)[0]?.valor;
    expect(abrirLogin(valor, SEGREDO_BYTES, new Date(Date.now() + 590_000)).ok).toBe(true);
    expect(abrirLogin(valor, SEGREDO_BYTES, new Date(Date.now() + 601_000))).toEqual({
      ok: false,
      motivo: "expirado",
    });
  });

  it("nao mexe na sessao atual nem chama o Google", async () => {
    await iniciar();
    expect(definidosDe(NOME_COOKIE)).toHaveLength(0);
    expect(fetchGlobal).not.toHaveBeenCalled();
  });

  it("repassa o IP do x-forwarded-for quando PAINEL_IP_CLIENTE=vercel", async () => {
    process.env.PAINEL_IP_CLIENTE = "vercel";
    process.env.PAINEL_CHAVE_IP = "k".repeat(40);
    mocks.cabecalhos = { "x-forwarded-for": "203.0.113.7" };
    await iniciar();
    expect(falsos.iniciar).toHaveBeenCalledWith("203.0.113.7");
  });

  it("sem o modo vercel nenhum IP e repassado, mesmo com o cabecalho", async () => {
    mocks.cabecalhos = { "x-forwarded-for": "203.0.113.7" };
    await iniciar();
    expect(falsos.iniciar).toHaveBeenCalledWith(undefined);
  });

  it.each<[string, PainelFailure, string]>([
    ["429 com espera", { tipo: "limiteExcedido", segundos: 300 }, "Muitas tentativas. Tente de novo em 5 min."],
    ["503", { tipo: "servicoIndisponivel" }, MSG_INDISPONIVEL],
    ["rede", { tipo: "semConexao" }, MSG_INDISPONIVEL],
    ["timeout", { tipo: "tempoEsgotado" }, MSG_INDISPONIVEL],
    ["resposta invalida", { tipo: "respostaInvalida" }, MSG_INDISPONIVEL],
  ])("falha do nonce (%s): mensagem do app, sem cookie e sem redirect", async (_nome, falha, mensagem) => {
    falsos.iniciar.mockResolvedValue(falhou(falha));
    const estado = await iniciar();
    expect(estado).toMatchObject({ tipo: "erro", mensagem });
    expect(mocks.definidos).toHaveLength(0);
  });

  it("nonce ja vencido ou com expiracao invalida: indisponivel, sem cookie", async () => {
    for (const quando of [new Date(Date.now() - 1000).toISOString(), "nao-e-data"]) {
      falsos.iniciar.mockResolvedValue(ok({ nonce: NONCE, vinculo: VINCULO, expiraEm: quando }));
      expect(await iniciar()).toMatchObject({ causa: "indisponivel", mensagem: MSG_INDISPONIVEL });
    }
    expect(mocks.definidos).toHaveLength(0);
  });

  it("sem cliente Google configurado: indisponivel, sem chamar o backend", async () => {
    delete process.env.PAINEL_GOOGLE_CLIENT_ID;
    delete process.env.PAINEL_GOOGLE_CLIENT_SECRET;
    delete process.env.PAINEL_URL_PUBLICA;
    expect(await iniciar()).toMatchObject({ causa: "indisponivel" });
    expect(falsos.iniciar).not.toHaveBeenCalled();
    expect(mocks.definidos).toHaveLength(0);
  });

  it("ambiente invalido: indisponivel, sem chamar o backend", async () => {
    delete process.env.PAINEL_SESSION_SECRET;
    expect(await iniciar()).toMatchObject({ causa: "indisponivel" });
    expect(falsos.iniciar).not.toHaveBeenCalled();
  });

  it("um erro inesperado nao e engolido", async () => {
    mocks.obterPainel.mockRejectedValue(new Error("boom"));
    await expect(iniciar()).rejects.toThrow("boom");
  });
});

describe("entrarComGoogle: modo demo (sem Google)", () => {
  beforeEach(() => {
    montarPainel("demo");
    configurarAmbiente("demo", false);
    falsos.iniciar.mockResolvedValue(ok({ nonce: "demo.x", vinculo: VINCULO, expiraEm: expiraEm(600_000) }));
  });

  async function entrarNaDemo() {
    return executar(entrarComGoogle());
  }

  it("cria a sessao pela mesma porta, grava o cookie selado e vai para /demandas, sem tocar o Google", async () => {
    expect(await entrarNaDemo()).toEqual({ redirect: "/demandas" });

    expect(falsos.entrar).toHaveBeenCalledWith({ idToken: ID_TOKEN_DEMO, vinculo: VINCULO }, undefined);
    expect(fetchGlobal).not.toHaveBeenCalled();
    expect(definidosDe(NOME_COOKIE_LOGIN)).toHaveLength(0);
    const cookie = definidosDe(NOME_COOKIE)[0];
    expect(cookie?.opcoes).toMatchObject({ httpOnly: true, secure: true, sameSite: "lax", path: "/" });
    expect(cookie?.opcoes).not.toHaveProperty("domain");
    expect(cookie?.valor).not.toContain(TOKEN_NOVO);
    expect(abrir(cookie?.valor, SEGREDO_BYTES)).toMatchObject({
      ok: true,
      conteudo: { token: TOKEN_NOVO, gestor: { nome: "Gestora Fictícia", papel: "SERVIDOR_PUBLICO" } },
    });
  });

  it("Max-Age nao passa da expiracao da sessao do backend", async () => {
    falsos.entrar.mockResolvedValue(ok(sessaoDoBackend({ expiraEm: expiraEm(600_000) })));
    await entrarNaDemo();
    const maxAge = definidosDe(NOME_COOKIE)[0]?.opcoes.maxAge;
    if (typeof maxAge !== "number") throw new Error("maxAge ausente");
    expect(maxAge).toBeLessThanOrEqual(600);
    expect(maxAge).toBeGreaterThan(590);
  });

  it("aceita o papel ADMINISTRADOR", async () => {
    falsos.entrar.mockResolvedValue(
      ok(sessaoDoBackend({ gestor: { nome: "Admin", papel: "ADMINISTRADOR" } })),
    );
    expect(await entrarNaDemo()).toEqual({ redirect: "/demandas" });
    expect(abrir(definidosDe(NOME_COOKIE)[0]?.valor, SEGREDO_BYTES)).toMatchObject({
      conteudo: { gestor: { papel: "ADMINISTRADOR" } },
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

  it("a falha ao revogar a sessao anterior nao impede o login", async () => {
    mocks.jar.set(
      NOME_COOKIE,
      selar(
        { token: TOKEN_ANTIGO, expiraEmSeg: Math.floor(Date.now() / 1000) + 3600, gestor: { nome: "G", papel: "SERVIDOR_PUBLICO" } },
        SEGREDO_BYTES,
      ),
    );
    falsos.encerrar.mockRejectedValue(new Error("rede"));
    expect(await entrarNaDemo()).toEqual({ redirect: "/demandas" });
  });

  it("papel USUARIO: nao autorizado, sem cookie, e revoga o token", async () => {
    falsos.entrar.mockResolvedValue(ok(sessaoDoBackend({ gestor: { nome: "Outra", papel: "USUARIO" } })));
    expect(await entrarNaDemo()).toMatchObject({ causa: "naoAutorizado", mensagem: MSG_NAO_AUTORIZADO });
    expect(mocks.definidos).toHaveLength(0);
    expect(falsos.encerrar).toHaveBeenCalledWith(TOKEN_NOVO);
  });

  it("expiracao ja vencida ou invalida: indisponivel, sem cookie, e revoga", async () => {
    for (const quando of [new Date(Date.now() - 1000).toISOString(), "nao-e-data"]) {
      falsos.encerrar.mockClear();
      falsos.entrar.mockResolvedValue(ok(sessaoDoBackend({ expiraEm: quando })));
      expect(await entrarNaDemo()).toMatchObject({ causa: "indisponivel" });
      expect(falsos.encerrar).toHaveBeenCalledWith(TOKEN_NOVO);
    }
    expect(mocks.definidos).toHaveLength(0);
  });

  it("token grande demais para um cookie: indisponivel, sem cookie, e revoga", async () => {
    const token = "t".repeat(5000);
    falsos.entrar.mockResolvedValue(ok(sessaoDoBackend({ token })));
    expect(await entrarNaDemo()).toMatchObject({ causa: "indisponivel" });
    expect(mocks.definidos).toHaveLength(0);
    expect(falsos.encerrar).toHaveBeenCalledWith(token);
  });

  it.each<[PainelFailure, string]>([
    [{ tipo: "tokenGoogleInvalido" }, MSG_TENTE_NOVAMENTE],
    [{ tipo: "gestorNaoAutorizado" }, MSG_NAO_AUTORIZADO],
    [{ tipo: "servidor" }, MSG_INDISPONIVEL],
  ])("falha %j do entrar: mensagem do app e nenhum cookie", async (falha, mensagem) => {
    falsos.entrar.mockResolvedValue(falhou(falha));
    expect(await entrarNaDemo()).toMatchObject({ tipo: "erro", mensagem });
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
    expect(falsos.iniciar).not.toHaveBeenCalled();
    expect(definidosDe(NOME_COOKIE_LOGIN)).toHaveLength(0);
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
    configurarAmbiente("demo", false);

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
