// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";

import { criarPainelHttp } from "./painel-http";
import type { AdministracaoServidores, AutenticacaoGestor, PainelRepositorio } from "./portas";

/**
 * The composition of `api` mode: every port method, called detached, reaches its documented
 * route (panel API contract) with the bearer of the bound token. The fake backend always
 * answers 500, so each result also shows that the request was really sent. No network.
 */

const BASE = "https://api.exemplo.test";
const CHAVE_IP = "chave-de-teste-0123456789-abcdefghijkl";
const TOKEN = "token-a";

type Chamada = { url: URL; init: RequestInit };

function backendFalso() {
  const chamadas: Chamada[] = [];
  const falso = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    chamadas.push({ url: new URL(String(url)), init: init ?? {} });
    return new Response(null, { status: 500 });
  });
  return { chamadas, fetch: falso as unknown as typeof fetch };
}

function cabecalhos(chamada: Chamada | undefined): Record<string, string> {
  return (chamada?.init.headers ?? {}) as Record<string, string>;
}

type Metodo<T> = Exclude<keyof T, "suportaBairro">;
type Caso<T> = {
  metodo: "GET" | "POST" | "DELETE";
  caminho: string;
  chamar: (porta: T) => Promise<unknown>;
};

// `Record` over the port keys: a new port method without a case here does not compile.
const REPOSITORIO: Record<Metodo<PainelRepositorio>, Caso<PainelRepositorio>> = {
  contadores: {
    metodo: "GET",
    caminho: "/gestor/contadores",
    chamar: ({ contadores }) => contadores(),
  },
  categorias: {
    metodo: "GET",
    caminho: "/gestor/categorias",
    chamar: ({ categorias }) => categorias(),
  },
  fila: {
    metodo: "GET",
    caminho: "/gestor/demandas",
    chamar: ({ fila }) => fila({ aba: "abertas", pagina: 1, tamanho: 50 }),
  },
  demandaPorCodigo: {
    metodo: "POST",
    caminho: "/gestor/demandas/por-codigo",
    chamar: ({ demandaPorCodigo }) => demandaPorCodigo("7K2MQ9XT"),
  },
  demanda: {
    metodo: "GET",
    caminho: "/gestor/demandas/11",
    chamar: ({ demanda }) => demanda(11),
  },
  ocorrencias: {
    metodo: "GET",
    caminho: "/gestor/demandas/11/ocorrencias",
    chamar: ({ ocorrencias }) => ocorrencias(11, { pagina: 1, tamanho: 10 }),
  },
  mapa: {
    metodo: "GET",
    caminho: "/gestor/demandas/mapa",
    chamar: ({ mapa }) => mapa(),
  },
  foto: {
    metodo: "GET",
    caminho: "/gestor/imagens/31",
    chamar: ({ foto }) => foto("31"),
  },
  alterarSituacao: {
    metodo: "POST",
    caminho: "/gestor/demandas/11/situacao",
    chamar: ({ alterarSituacao }) =>
      alterarSituacao({ demandaId: 11, status: "RESOLVIDA", versao: "1" }),
  },
  candidatasUniao: {
    metodo: "GET",
    caminho: "/gestor/demandas/11/candidatas-uniao",
    chamar: ({ candidatasUniao }) => candidatasUniao(11),
  },
  unir: {
    metodo: "POST",
    caminho: "/gestor/demandas/11/unir",
    chamar: ({ unir }) => unir({ demandaId: 11, origemId: 12, versao: "1", versaoOrigem: "2" }),
  },
  separar: {
    metodo: "POST",
    caminho: "/gestor/ocorrencias/21/separar",
    chamar: ({ separar }) => separar({ ocorrenciaId: 21, demandaId: 11, versao: "1" }),
  },
  corrigirCategoria: {
    metodo: "POST",
    caminho: "/gestor/ocorrencias/21/categoria",
    chamar: ({ corrigirCategoria }) =>
      corrigirCategoria({ ocorrenciaId: 21, demandaId: 11, versao: "1", categoriaId: 3 }),
  },
  revisoes: {
    metodo: "GET",
    caminho: "/gestor/revisoes",
    chamar: ({ revisoes }) => revisoes({ pagina: 1, tamanho: 50 }),
  },
  revisao: {
    metodo: "GET",
    caminho: "/gestor/revisoes/21",
    chamar: ({ revisao }) => revisao(21),
  },
  decidirRevisao: {
    metodo: "POST",
    caminho: "/gestor/revisoes/21",
    chamar: ({ decidirRevisao }) =>
      decidirRevisao({ decisao: "NOVA_DEMANDA", ocorrenciaId: 21, rodada: 1 }),
  },
};

const ADMINISTRACAO: Record<Metodo<AdministracaoServidores>, Caso<AdministracaoServidores>> = {
  listar: {
    metodo: "GET",
    caminho: "/gestor/admin/servidores",
    chamar: ({ listar }) => listar(),
  },
  convidar: {
    metodo: "POST",
    caminho: "/gestor/admin/servidores/convites",
    chamar: ({ convidar }) => convidar({ email: "pessoa@exemplo.test", papel: "SERVIDOR_PUBLICO" }),
  },
  reenviarConvite: {
    metodo: "POST",
    caminho: "/gestor/admin/servidores/41/convite",
    chamar: ({ reenviarConvite }) => reenviarConvite(41),
  },
  cancelarConvite: {
    metodo: "DELETE",
    caminho: "/gestor/admin/servidores/41/convite",
    chamar: ({ cancelarConvite }) => cancelarConvite(41),
  },
  gerarRedefinicao: {
    metodo: "POST",
    caminho: "/gestor/admin/servidores/41/redefinicao",
    chamar: ({ gerarRedefinicao }) => gerarRedefinicao(41),
  },
  desativar: {
    metodo: "POST",
    caminho: "/gestor/admin/servidores/41/desativar",
    chamar: ({ desativar }) => desativar(41),
  },
};

// The sign-in routes are public; the other two carry the token given as argument.
const AUTENTICACAO: Record<
  Metodo<AutenticacaoGestor>,
  Caso<AutenticacaoGestor> & { bearer: boolean }
> = {
  entrarComSenha: {
    metodo: "POST",
    caminho: "/gestor/sessao/senha",
    bearer: false,
    chamar: ({ entrarComSenha }) => entrarComSenha({ email: "a@b.test", senha: "senha" }),
  },
  consultarConvite: {
    metodo: "POST",
    caminho: "/gestor/convite/consultar",
    bearer: false,
    chamar: ({ consultarConvite }) => consultarConvite({ token: "t".repeat(43) }),
  },
  aceitarConvite: {
    metodo: "POST",
    caminho: "/gestor/convite/aceitar",
    bearer: false,
    chamar: ({ aceitarConvite }) =>
      aceitarConvite({ token: "t".repeat(43), senha: "senha-longa-de-teste" }),
  },
  gestorAtual: {
    metodo: "GET",
    caminho: "/gestor/me",
    bearer: true,
    chamar: ({ gestorAtual }) => gestorAtual(TOKEN),
  },
  encerrar: {
    metodo: "POST",
    caminho: "/gestor/sessao/encerrar",
    bearer: true,
    chamar: ({ encerrar }) => encerrar(TOKEN),
  },
};

const FALHA_DO_BACKEND = { ok: false, falha: { tipo: "servidor" } };

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("criarPainelHttp", () => {
  it("e o painel do modo api, sem dados de bairro e sem chamar o backend ao montar", () => {
    const backend = backendFalso();
    const painel = criarPainelHttp({ apiBaseUrl: BASE }, backend.fetch);

    const repositorio = painel.repositorioPara(TOKEN);
    painel.administracaoPara(TOKEN);

    expect(painel.modo).toBe("api");
    expect(repositorio.suportaBairro).toBe(false);
    expect(backend.chamadas).toHaveLength(0);
  });

  it("o repositorio composto, a administracao e o login nao tem metodo sem caso", () => {
    const painel = criarPainelHttp({ apiBaseUrl: BASE }, backendFalso().fetch);
    const metodos = (porta: object) =>
      Object.entries(porta)
        .filter(([, valor]) => typeof valor === "function")
        .map(([nome]) => nome)
        .sort();

    expect(metodos(painel.repositorioPara(TOKEN))).toEqual(Object.keys(REPOSITORIO).sort());
    expect(metodos(painel.administracaoPara(TOKEN))).toEqual(Object.keys(ADMINISTRACAO).sort());
    expect(metodos(painel.autenticacao)).toEqual(Object.keys(AUTENTICACAO).sort());
  });

  it.each(Object.entries(REPOSITORIO))(
    "repositorio.%s solto chama a rota do contrato com o bearer da sessao",
    async (_nome, caso) => {
      const backend = backendFalso();
      const painel = criarPainelHttp({ apiBaseUrl: BASE }, backend.fetch);

      expect(await caso.chamar(painel.repositorioPara(TOKEN))).toEqual(FALHA_DO_BACKEND);

      expect(backend.chamadas).toHaveLength(1);
      const [chamada] = backend.chamadas;
      expect(chamada?.init.method).toBe(caso.metodo);
      expect(chamada?.url.origin).toBe(BASE);
      expect(chamada?.url.pathname).toBe(caso.caminho);
      expect(cabecalhos(chamada).Authorization).toBe(`Bearer ${TOKEN}`);
      expect(chamada?.init.redirect).toBe("error");
    },
  );

  it.each(Object.entries(ADMINISTRACAO))(
    "administracao.%s solto chama a rota do contrato com o bearer da sessao",
    async (_nome, caso) => {
      const backend = backendFalso();
      const painel = criarPainelHttp({ apiBaseUrl: BASE }, backend.fetch);

      expect(await caso.chamar(painel.administracaoPara(TOKEN))).toEqual(FALHA_DO_BACKEND);

      expect(backend.chamadas).toHaveLength(1);
      const [chamada] = backend.chamadas;
      expect(chamada?.init.method).toBe(caso.metodo);
      expect(chamada?.url.origin).toBe(BASE);
      expect(chamada?.url.pathname).toBe(caso.caminho);
      expect(cabecalhos(chamada).Authorization).toBe(`Bearer ${TOKEN}`);
      expect(chamada?.init.redirect).toBe("error");
    },
  );

  it.each(Object.entries(AUTENTICACAO))(
    "autenticacao.%s solto chama a rota do contrato",
    async (_nome, caso) => {
      const backend = backendFalso();
      const painel = criarPainelHttp({ apiBaseUrl: BASE }, backend.fetch);

      expect(await caso.chamar(painel.autenticacao)).toEqual(FALHA_DO_BACKEND);

      expect(backend.chamadas).toHaveLength(1);
      const [chamada] = backend.chamadas;
      expect(chamada?.init.method).toBe(caso.metodo);
      expect(chamada?.url.origin).toBe(BASE);
      expect(chamada?.url.pathname).toBe(caso.caminho);
      expect(cabecalhos(chamada).Authorization).toBe(
        caso.bearer ? `Bearer ${TOKEN}` : undefined,
      );
      expect(chamada?.init.redirect).toBe("error");
    },
  );

  it("dois tokens dao dois repositorios e administracoes independentes", async () => {
    const backend = backendFalso();
    const painel = criarPainelHttp({ apiBaseUrl: BASE }, backend.fetch);
    const a = painel.repositorioPara("token-a");
    const b = painel.repositorioPara("token-b");
    const adminA = painel.administracaoPara("token-a");
    const adminB = painel.administracaoPara("token-b");

    expect(a).not.toBe(b);
    expect(adminA).not.toBe(adminB);

    // Interleaved, and one case per adapter that holds a token.
    for (const caso of Object.values(REPOSITORIO)) {
      backend.chamadas.length = 0;
      await caso.chamar(a);
      await caso.chamar(b);
      await caso.chamar(a);
      expect(backend.chamadas.map((c) => cabecalhos(c).Authorization)).toEqual([
        "Bearer token-a",
        "Bearer token-b",
        "Bearer token-a",
      ]);
    }
    backend.chamadas.length = 0;
    await adminB.listar();
    await adminA.listar();
    expect(backend.chamadas.map((c) => cabecalhos(c).Authorization)).toEqual([
      "Bearer token-b",
      "Bearer token-a",
    ]);
  });

  it("com chaveIp, o login envia o IP do cliente e a chave do painel", async () => {
    const backend = backendFalso();
    const painel = criarPainelHttp({ apiBaseUrl: BASE, chaveIp: CHAVE_IP }, backend.fetch);

    await painel.autenticacao.entrarComSenha({ email: "a@b.test", senha: "senha" }, "203.0.113.7");

    expect(cabecalhos(backend.chamadas[0])).toMatchObject({
      "X-Repara-Cliente-Ip": "203.0.113.7",
      "X-Repara-Painel-Chave": CHAVE_IP,
    });
  });

  it("com chaveIp, toda rota JSON leva a chave e o IP do cliente; nunca as fotos", async () => {
    const backend = backendFalso();
    const ipDaRequisicao = vi.fn(async () => "198.51.100.9");
    const painel = criarPainelHttp(
      { apiBaseUrl: BASE, chaveIp: CHAVE_IP, ipDaRequisicao },
      backend.fetch,
    );
    const ip = "203.0.113.7";

    await painel.autenticacao.entrarComSenha({ email: "a@b.test", senha: "senha" }, ip);
    await painel.autenticacao.consultarConvite({ token: "t".repeat(43) }, ip);
    await painel.autenticacao.aceitarConvite({ token: "t".repeat(43), senha: "senha-de-teste" }, ip);
    await painel.autenticacao.gestorAtual(TOKEN);
    await painel.autenticacao.encerrar(TOKEN);
    for (const caso of Object.values(REPOSITORIO)) await caso.chamar(painel.repositorioPara(TOKEN));
    for (const caso of Object.values(ADMINISTRACAO)) {
      await caso.chamar(painel.administracaoPara(TOKEN));
    }

    const login = [
      "/gestor/sessao/senha",
      "/gestor/convite/consultar",
      "/gestor/convite/aceitar",
    ];
    const ehFoto = (chamada: Chamada) => chamada.url.pathname.startsWith("/gestor/imagens/");
    // The photo request was really sent, without the key or the IP (its own fetch).
    expect(backend.chamadas.map((c) => c.url.pathname)).toContain("/gestor/imagens/31");
    for (const chamada of backend.chamadas.filter(ehFoto)) {
      expect(cabecalhos(chamada)).not.toHaveProperty("X-Repara-Painel-Chave");
      expect(cabecalhos(chamada)).not.toHaveProperty("X-Repara-Cliente-Ip");
    }
    // Everything else: the key, and the sign-in IP passed in or else the request's own IP
    // (administration and logout included, so the backend audit records the real client).
    for (const chamada of backend.chamadas.filter((c) => !ehFoto(c))) {
      const caminho = chamada.url.pathname;
      expect(cabecalhos(chamada)["X-Repara-Painel-Chave"], caminho).toBe(CHAVE_IP);
      expect(cabecalhos(chamada)["X-Repara-Cliente-Ip"], caminho).toBe(
        login.includes(caminho) ? ip : "198.51.100.9",
      );
    }
    expect(backend.chamadas.map((c) => c.url.pathname)).toContain("/gestor/sessao/encerrar");
    expect(backend.chamadas).toHaveLength(
      Object.keys(AUTENTICACAO).length +
        Object.keys(REPOSITORIO).length +
        Object.keys(ADMINISTRACAO).length,
    );
  });

  it("sem chaveIp, nenhum IP e enviado", async () => {
    const backend = backendFalso();
    const painel = criarPainelHttp({ apiBaseUrl: BASE }, backend.fetch);

    await painel.autenticacao.entrarComSenha({ email: "a@b.test", senha: "senha" }, "203.0.113.7");

    expect(cabecalhos(backend.chamadas[0])).not.toHaveProperty("X-Repara-Cliente-Ip");
    expect(cabecalhos(backend.chamadas[0])).not.toHaveProperty("X-Repara-Painel-Chave");
  });

  it("sem fetch injetado usa o global do momento da chamada, tambem nas fotos", async () => {
    const painel = criarPainelHttp({ apiBaseUrl: BASE });
    const repositorio = painel.repositorioPara(TOKEN);
    // Replaced only after the panel was built.
    const backend = backendFalso();
    vi.stubGlobal("fetch", backend.fetch);

    await repositorio.contadores();
    await repositorio.foto("31");

    expect(backend.chamadas.map((c) => c.url.href)).toEqual([
      `${BASE}/gestor/contadores`,
      `${BASE}/gestor/imagens/31`,
    ]);
  });
});
