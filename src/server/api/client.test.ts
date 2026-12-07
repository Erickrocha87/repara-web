// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  criarClienteBackend,
  LIMITE_CORPO_BYTES,
  LIMITE_CORPO_MAXIMO_BYTES,
  ROTA_NAO_REGISTRADA,
  TIMEOUT_LEITURA_MS,
  TIMEOUT_MUTACAO_MS,
  type EventoDeLog,
} from "./client";
import { mensagemDaFalha } from "./falhas";

const BASE = "https://api.exemplo.test";
const TOKEN = "TOKEN-SENTINELA-123";
const MENSAGEM_SERVIDOR = "MENSAGEM-SENTINELA-DO-SERVIDOR";

type Chamada = { url: string; init: RequestInit };

function json(corpo: unknown, init: ResponseInit = {}): Response {
  return new Response(JSON.stringify(corpo), {
    status: 200,
    headers: { "Content-Type": "application/json" },
    ...init,
  });
}

function montar(resposta: (init: RequestInit) => Promise<Response>) {
  const chamadas: Chamada[] = [];
  const eventos: EventoDeLog[] = [];
  const falso = vi.fn((url: string | URL | Request, init?: RequestInit) => {
    chamadas.push({ url: String(url), init: init ?? {} });
    return resposta(init ?? {});
  });
  const cliente = criarClienteBackend({
    baseUrl: BASE,
    fetch: falso as unknown as typeof fetch,
    registrar: (e) => eventos.push(e),
  });
  return { cliente, chamadas, eventos, falso };
}

function lerCabecalho(init: RequestInit, nome: string): string | undefined {
  return (init.headers as Record<string, string>)[nome];
}

const lerItens = (j: unknown): number[] | undefined =>
  typeof j === "object" && j !== null && Array.isArray((j as { itens?: unknown }).itens)
    ? ((j as { itens: number[] }).itens)
    : undefined;

describe("IP do cliente em /gestor/**", () => {
  const CHAVE = "CHAVE-SENTINELA-0123456789-abcdefghijkl";

  function montarComChave(
    chavePainel: string | undefined,
    ipDaRequisicao?: () => Promise<string | undefined>,
  ) {
    const chamadas: Chamada[] = [];
    const eventos: EventoDeLog[] = [];
    const falso = vi.fn((url: string | URL | Request, init?: RequestInit) => {
      chamadas.push({ url: String(url), init: init ?? {} });
      return Promise.resolve(json({}));
    });
    const cliente = criarClienteBackend({
      baseUrl: BASE,
      fetch: falso as unknown as typeof fetch,
      registrar: (e) => eventos.push(e),
      ...(chavePainel === undefined ? {} : { chavePainel }),
      ...(ipDaRequisicao === undefined ? {} : { ipDaRequisicao }),
    });
    return { cliente, chamadas, eventos };
  }

  it("envia IP e chave em /gestor/**", async () => {
    const { cliente, chamadas } = montarComChave(CHAVE);
    await cliente.requisitar({
      metodo: "POST",
      caminho: "/gestor/sessao",
      corpo: {},
      ipCliente: "203.0.113.7",
    });
    const init = chamadas[0]!.init;
    expect(lerCabecalho(init, "X-Repara-Cliente-Ip")).toBe("203.0.113.7");
    expect(lerCabecalho(init, "X-Repara-Painel-Chave")).toBe(CHAVE);
  });

  it("nao envia fora de /gestor/**", async () => {
    const { cliente, chamadas } = montarComChave(CHAVE);
    for (const caminho of ["/demandas", "/session/anonymous", "/gestor", "/gestorx/a"]) {
      await cliente.requisitar({ metodo: "GET", caminho, ipCliente: "203.0.113.7" });
    }
    for (const c of chamadas) {
      expect(lerCabecalho(c.init, "X-Repara-Cliente-Ip")).toBeUndefined();
      expect(lerCabecalho(c.init, "X-Repara-Painel-Chave")).toBeUndefined();
    }
  });

  it("sem IP envia so a chave (o backend usa o balde painel-sem-ip)", async () => {
    const { cliente, chamadas } = montarComChave(CHAVE);
    await cliente.requisitar({ metodo: "GET", caminho: "/gestor/me" });
    const init = chamadas[0]!.init;
    expect(lerCabecalho(init, "X-Repara-Cliente-Ip")).toBeUndefined();
    expect(lerCabecalho(init, "X-Repara-Painel-Chave")).toBe(CHAVE);
  });

  it("sem ipCliente, usa o IP da requisicao atual", async () => {
    const ipDaRequisicao = vi.fn(async () => "198.51.100.9");
    const { cliente, chamadas } = montarComChave(CHAVE, ipDaRequisicao);
    await cliente.requisitar({ metodo: "POST", caminho: "/gestor/admin/servidores/3/desativar" });
    const init = chamadas[0]!.init;
    expect(lerCabecalho(init, "X-Repara-Cliente-Ip")).toBe("198.51.100.9");
    expect(lerCabecalho(init, "X-Repara-Painel-Chave")).toBe(CHAVE);
  });

  it("o ipCliente explicito vence o da requisicao atual", async () => {
    const ipDaRequisicao = vi.fn(async () => "198.51.100.9");
    const { cliente, chamadas } = montarComChave(CHAVE, ipDaRequisicao);
    await cliente.requisitar({ metodo: "POST", caminho: "/gestor/sessao/senha", ipCliente: "203.0.113.7" });
    expect(lerCabecalho(chamadas[0]!.init, "X-Repara-Cliente-Ip")).toBe("203.0.113.7");
    expect(ipDaRequisicao).not.toHaveBeenCalled();
  });

  it("IP da requisicao que falha ou e invalido: so a chave", async () => {
    const falha = vi.fn(async (): Promise<string | undefined> => {
      throw new Error("fora do escopo da requisicao");
    });
    const lista = vi.fn(async () => "1.2.3.4, 5.6.7.8");
    for (const provedor of [falha, lista]) {
      const { cliente, chamadas } = montarComChave(CHAVE, provedor);
      const r = await cliente.requisitar({ metodo: "POST", caminho: "/gestor/sessao/encerrar" });
      expect(r.ok).toBe(true);
      expect(lerCabecalho(chamadas[0]!.init, "X-Repara-Cliente-Ip")).toBeUndefined();
      expect(lerCabecalho(chamadas[0]!.init, "X-Repara-Painel-Chave")).toBe(CHAVE);
    }
  });

  it("nao consulta o IP da requisicao sem chave nem fora de /gestor/**", async () => {
    const ipDaRequisicao = vi.fn(async () => "198.51.100.9");
    const semChave = montarComChave(undefined, ipDaRequisicao);
    await semChave.cliente.requisitar({ metodo: "GET", caminho: "/gestor/me" });
    const comChave = montarComChave(CHAVE, ipDaRequisicao);
    await comChave.cliente.requisitar({ metodo: "GET", caminho: "/demandas" });
    expect(ipDaRequisicao).not.toHaveBeenCalled();
    for (const c of [...semChave.chamadas, ...comChave.chamadas]) {
      expect(lerCabecalho(c.init, "X-Repara-Cliente-Ip")).toBeUndefined();
      expect(lerCabecalho(c.init, "X-Repara-Painel-Chave")).toBeUndefined();
    }
  });

  it("nao envia nenhum dos dois sem chave configurada", async () => {
    const { cliente, chamadas } = montarComChave(undefined);
    await cliente.requisitar({ metodo: "GET", caminho: "/gestor/me", ipCliente: "203.0.113.7" });
    const init = chamadas[0]!.init;
    expect(lerCabecalho(init, "X-Repara-Cliente-Ip")).toBeUndefined();
    expect(lerCabecalho(init, "X-Repara-Painel-Chave")).toBeUndefined();
  });

  it("nao envia IP invalido nem lista (a chave vai sozinha)", async () => {
    const { cliente, chamadas } = montarComChave(CHAVE);
    for (const ip of ["1.2.3.4, 5.6.7.8", "lixo", ""]) {
      await cliente.requisitar({ metodo: "GET", caminho: "/gestor/me", ipCliente: ip });
    }
    for (const c of chamadas) {
      expect(lerCabecalho(c.init, "X-Repara-Cliente-Ip")).toBeUndefined();
      expect(lerCabecalho(c.init, "X-Repara-Painel-Chave")).toBe(CHAVE);
    }
  });

  it("nao poe a chave nem o IP nos eventos de log", async () => {
    const { cliente, eventos } = montarComChave(CHAVE);
    await cliente.requisitar({
      metodo: "GET",
      caminho: "/gestor/me",
      rotaLog: "/gestor/me",
      ipCliente: "203.0.113.7",
    });
    const texto = JSON.stringify(eventos);
    expect(texto).not.toContain(CHAVE);
    expect(texto).not.toContain("203.0.113.7");
  });
});

describe("requisicao", () => {
  it("monta URL, metodo, cabecalhos e bearer", async () => {
    const { cliente, chamadas } = montar(async () => json({ itens: [1, 2] }));
    const r = await cliente.requisitar({
      metodo: "GET",
      caminho: "/demandas",
      consulta: { limite: 5, status: ["ABERTA", "RESOLVIDA"], vazio: undefined },
      token: TOKEN,
      ler: lerItens,
    });
    expect(r).toEqual({ ok: true, valor: [1, 2] });
    const [c] = chamadas;
    expect(c?.url).toBe(`${BASE}/demandas?limite=5&status=ABERTA&status=RESOLVIDA`);
    expect(c?.init.method).toBe("GET");
    expect(lerCabecalho(c!.init, "Authorization")).toBe(`Bearer ${TOKEN}`);
    expect(lerCabecalho(c!.init, "Accept")).toBe("application/json");
    expect(lerCabecalho(c!.init, "Content-Type")).toBeUndefined();
    expect(c?.init.cache).toBe("no-store");
    expect(c?.init.redirect).toBe("error");
  });

  it("nao envia Authorization sem token e envia JSON no corpo", async () => {
    const { cliente, chamadas } = montar(async () => new Response(null, { status: 204 }));
    const r = await cliente.requisitar({
      metodo: "POST",
      caminho: "/x",
      corpo: { a: 1 },
    });
    expect(r).toEqual({ ok: true, valor: undefined });
    expect(lerCabecalho(chamadas[0]!.init, "Authorization")).toBeUndefined();
    expect(lerCabecalho(chamadas[0]!.init, "Content-Type")).toBe("application/json");
    expect(chamadas[0]?.init.body).toBe('{"a":1}');
  });

  it("remove a barra final da base", async () => {
    const chamadas: string[] = [];
    const cliente = criarClienteBackend({
      baseUrl: `${BASE}/`,
      fetch: (async (url: string) => {
        chamadas.push(url);
        return new Response(null, { status: 204 });
      }) as unknown as typeof fetch,
    });
    await cliente.requisitar({ metodo: "GET", caminho: "/a" });
    expect(chamadas).toEqual([`${BASE}/a`]);
  });

  it.each([
    "//evil.test/x",
    "https://evil.test/x",
    "a/b",
    "/a?x=1",
    "/a#f",
    "/a\\b",
    "/1/../../x",
    "/..",
    "/a/./b",
    "/..%2f..",
    "/%2e%2e",
    "/a%20b",
    "/a b",
    "/a\u0001b",
    "/a\nb",
  ])("recusa o caminho %j sem chamar a rede", async (caminho) => {
    const { cliente, falso } = montar(async () => json({}));
    const r = await cliente.requisitar({ metodo: "GET", caminho });
    expect(r).toEqual({ ok: false, falha: { tipo: "desconhecida" } });
    expect(falso).not.toHaveBeenCalled();
  });

  it("aceita caminho com letras, digitos, _, - e .", async () => {
    const { cliente, chamadas } = montar(async () => new Response(null, { status: 204 }));
    const r = await cliente.requisitar({ metodo: "GET", caminho: "/a_b-1/c.d" });
    expect(r.ok).toBe(true);
    expect(chamadas[0]?.url).toBe(`${BASE}/a_b-1/c.d`);
  });

  it("ler explicitamente undefined e tratado como sem leitura (204 valido)", async () => {
    const { cliente } = montar(async () => new Response(null, { status: 204 }));
    const r = await cliente.requisitar({ metodo: "POST", caminho: "/a", ler: undefined });
    expect(r).toEqual({ ok: true, valor: undefined });
  });

  it.each([200, 201])("ler recebe o status 2xx recebido (%i)", async (status) => {
    const { cliente } = montar(async () => json({ itens: [1] }, { status }));
    const r = await cliente.requisitar({
      metodo: "POST",
      caminho: "/a",
      ler: (_json, recebido) => recebido,
    });
    expect(r).toEqual({ ok: true, valor: status });
  });
});

describe("timeout e conexao", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  /** Node's internal timer is not controlled by fake timers: drive it with setTimeout. */
  function usarTimeoutControlavel(): void {
    vi.useFakeTimers();
    vi.spyOn(AbortSignal, "timeout").mockImplementation((ms: number) => {
      const controle = new AbortController();
      setTimeout(() => controle.abort(new DOMException("t", "TimeoutError")), ms);
      return controle.signal;
    });
  }

  function rejeitarAoAbortar(signal: AbortSignal | null | undefined): Promise<never> {
    return new Promise((_, rejeitar) => {
      signal?.addEventListener("abort", () => rejeitar(signal.reason), { once: true });
    });
  }

  it("constantes de timeout", () => {
    expect(TIMEOUT_LEITURA_MS).toBe(15_000);
    expect(TIMEOUT_MUTACAO_MS).toBe(30_000);
  });

  it.each([
    ["GET", TIMEOUT_LEITURA_MS],
    ["POST", TIMEOUT_MUTACAO_MS],
  ] as const)(
    "%s pendente aborta pelo signal do fetch apos %i ms e vira tempoEsgotado",
    async (metodo, ms) => {
      usarTimeoutControlavel();
      const { cliente, chamadas } = montar((init) => rejeitarAoAbortar(init.signal));
      let concluido = false;
      const promessa = cliente
        .requisitar({ metodo, caminho: "/a" })
        .finally(() => {
          concluido = true;
        });
      await vi.advanceTimersByTimeAsync(ms - 1);
      expect(concluido).toBe(false);
      expect(chamadas[0]?.init.signal).toBeInstanceOf(AbortSignal);
      await vi.advanceTimersByTimeAsync(1);
      expect(await promessa).toEqual({ ok: false, falha: { tipo: "tempoEsgotado" } });
    },
  );

  it("timeout durante a leitura do corpo vira tempoEsgotado", async () => {
    usarTimeoutControlavel();
    const { cliente } = montar(async (init) => {
      const corpo = new ReadableStream<Uint8Array>({
        start(controle) {
          init.signal?.addEventListener("abort", () => controle.error(init.signal?.reason), {
            once: true,
          });
        },
      });
      return new Response(corpo, { status: 200 });
    });
    const promessa = cliente.requisitar({ metodo: "GET", caminho: "/a", ler: lerItens });
    await vi.advanceTimersByTimeAsync(TIMEOUT_LEITURA_MS);
    expect(await promessa).toEqual({ ok: false, falha: { tipo: "tempoEsgotado" } });
  });

  it("TimeoutError vira tempoEsgotado", async () => {
    const { cliente } = montar(async () => {
      throw new DOMException("x", "TimeoutError");
    });
    const r = await cliente.requisitar({ metodo: "GET", caminho: "/a" });
    expect(r).toEqual({ ok: false, falha: { tipo: "tempoEsgotado" } });
  });

  it("qualquer outro erro de rede vira semConexao, sem o texto do erro", async () => {
    const { cliente } = montar(async () => {
      throw new TypeError(`falha com ${TOKEN} em ${BASE}`);
    });
    const r = await cliente.requisitar({ metodo: "GET", caminho: "/a", token: TOKEN });
    expect(r).toEqual({ ok: false, falha: { tipo: "semConexao" } });
  });

  it("nao repete a mutacao sozinho", async () => {
    const { cliente, falso } = montar(async () => {
      throw new TypeError("rede");
    });
    await cliente.requisitar({ metodo: "POST", caminho: "/a", corpo: {} });
    expect(falso).toHaveBeenCalledTimes(1);
  });
});

describe("erros do backend", () => {
  it("mapeia o envelope e nunca expoe message, description ou corpo", async () => {
    const { cliente } = montar(async () =>
      json(
        {
          statusCode: 409,
          message: MENSAGEM_SERVIDOR,
          description: MENSAGEM_SERVIDOR,
          internalCode: "CONFLITO",
        },
        { status: 409 },
      ),
    );
    const r = await cliente.requisitar({ metodo: "POST", caminho: "/a", token: TOKEN });
    expect(r).toEqual({ ok: false, falha: { tipo: "conflito" } });
    if (!r.ok) {
      const serializado = JSON.stringify(r.falha) + mensagemDaFalha(r.falha) + String(r.falha);
      expect(serializado).not.toContain(MENSAGEM_SERVIDOR);
      expect(serializado).not.toContain(TOKEN);
      expect(serializado).not.toContain(BASE);
    }
  });

  it("429 usa Retry-After", async () => {
    const { cliente } = montar(async () =>
      json({ internalCode: "LIMITE_EXCEDIDO" }, { status: 429, headers: { "Retry-After": "30" } }),
    );
    const r = await cliente.requisitar({ metodo: "GET", caminho: "/a" });
    expect(r).toEqual({ ok: false, falha: { tipo: "limiteExcedido", segundos: 30 } });
  });

  it("corpo de erro nao JSON cai no status", async () => {
    const { cliente } = montar(async () => new Response("<html>502</html>", { status: 502 }));
    const r = await cliente.requisitar({ metodo: "GET", caminho: "/a" });
    expect(r).toEqual({ ok: false, falha: { tipo: "servidor" } });
  });

  it("401 sem envelope vira naoAutenticado", async () => {
    const { cliente } = montar(async () => new Response(null, { status: 401 }));
    const r = await cliente.requisitar({ metodo: "GET", caminho: "/a" });
    expect(r).toEqual({ ok: false, falha: { tipo: "naoAutenticado" } });
  });

  it("validacao devolve so os nomes dos campos", async () => {
    const { cliente } = montar(async () =>
      json(
        {
          internalCode: "VALIDACAO_FALHOU",
          response: [{ campo: "q", mensagem: MENSAGEM_SERVIDOR }],
        },
        { status: 400 },
      ),
    );
    const r = await cliente.requisitar({ metodo: "GET", caminho: "/a" });
    expect(r).toEqual({
      ok: false,
      falha: { tipo: "requisicaoInvalida", campos: ["q"] },
    });
  });
});

describe("sucesso malformado", () => {
  it("JSON invalido vira respostaInvalida", async () => {
    const { cliente } = montar(async () => new Response("{nao json", { status: 200 }));
    const r = await cliente.requisitar({ metodo: "GET", caminho: "/a", ler: lerItens });
    expect(r).toEqual({ ok: false, falha: { tipo: "respostaInvalida" } });
  });

  it("corpo vazio com leitura esperada vira respostaInvalida", async () => {
    const { cliente } = montar(async () => new Response(null, { status: 200 }));
    const r = await cliente.requisitar({ metodo: "GET", caminho: "/a", ler: lerItens });
    expect(r).toEqual({ ok: false, falha: { tipo: "respostaInvalida" } });
  });

  it("parser que rejeita ou lanca vira respostaInvalida", async () => {
    const a = montar(async () => json({ outro: 1 }));
    expect(await a.cliente.requisitar({ metodo: "GET", caminho: "/a", ler: lerItens })).toEqual({
      ok: false,
      falha: { tipo: "respostaInvalida" },
    });
    const b = montar(async () => json({}));
    const r = await b.cliente.requisitar({
      metodo: "GET",
      caminho: "/a",
      ler: () => {
        throw new Error(MENSAGEM_SERVIDOR);
      },
    });
    expect(r).toEqual({ ok: false, falha: { tipo: "respostaInvalida" } });
  });
});

describe("limite do corpo", () => {
  const lerTudo = (j: unknown): unknown => j;

  it("aceita corpo de exatamente 1 MiB", async () => {
    const corpo = `"${"a".repeat(LIMITE_CORPO_BYTES - 2)}"`;
    expect(new TextEncoder().encode(corpo).byteLength).toBe(LIMITE_CORPO_BYTES);
    const { cliente } = montar(async () => new Response(corpo, { status: 200 }));
    const r = await cliente.requisitar({ metodo: "GET", caminho: "/a", ler: lerTudo });
    expect(r.ok).toBe(true);
  });

  it("acima de 1 MiB vira respostaInvalida", async () => {
    const corpo = `"${"a".repeat(LIMITE_CORPO_BYTES - 1)}"`;
    const { cliente } = montar(async () => new Response(corpo, { status: 200 }));
    const r = await cliente.requisitar({ metodo: "GET", caminho: "/a", ler: lerTudo });
    expect(r).toEqual({ ok: false, falha: { tipo: "respostaInvalida" } });
  });

  it("corpo de erro acima de 1 MiB tambem vira respostaInvalida", async () => {
    const { cliente } = montar(
      async () => new Response("x".repeat(LIMITE_CORPO_BYTES + 1), { status: 500 }),
    );
    const r = await cliente.requisitar({ metodo: "GET", caminho: "/a" });
    expect(r).toEqual({ ok: false, falha: { tipo: "respostaInvalida" } });
  });

  async function pedirComLimite(tamanho: number, limiteCorpoBytes: number): Promise<boolean> {
    const corpo = `"${"a".repeat(tamanho - 2)}"`;
    const { cliente } = montar(async () => new Response(corpo, { status: 200 }));
    const r = await cliente.requisitar({
      metodo: "GET",
      caminho: "/a",
      limiteCorpoBytes,
      ler: lerTudo,
    });
    return r.ok;
  }

  it("honra um limite valido, maior ou menor que o padrao", async () => {
    expect(await pedirComLimite(LIMITE_CORPO_BYTES + 1, 2 * LIMITE_CORPO_BYTES)).toBe(true);
    expect(await pedirComLimite(11, 10)).toBe(false);
    expect(await pedirComLimite(10, 10)).toBe(true);
  });

  it("honra exatamente o maximo de 16 MiB e corta acima dele", async () => {
    expect(LIMITE_CORPO_MAXIMO_BYTES).toBe(16 * 1_048_576);
    expect(await pedirComLimite(LIMITE_CORPO_MAXIMO_BYTES, LIMITE_CORPO_MAXIMO_BYTES)).toBe(true);
    expect(await pedirComLimite(LIMITE_CORPO_MAXIMO_BYTES + 1, LIMITE_CORPO_MAXIMO_BYTES)).toBe(false);
  });

  it.each([
    0,
    -1,
    1.5,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    Number.MAX_SAFE_INTEGER + 1,
    LIMITE_CORPO_MAXIMO_BYTES + 1,
  ])("limite invalido (%s) usa o padrao de 1 MiB", async (limite) => {
    expect(await pedirComLimite(LIMITE_CORPO_BYTES, limite)).toBe(true);
    expect(await pedirComLimite(LIMITE_CORPO_BYTES + 1, limite)).toBe(false);
  });

  it("corta a leitura sem consumir o resto do fluxo", async () => {
    let enviados = 0;
    const corpo = new ReadableStream<Uint8Array>({
      pull(controle) {
        enviados += 1;
        controle.enqueue(new Uint8Array(LIMITE_CORPO_BYTES / 4));
      },
    });
    const { cliente } = montar(async () => new Response(corpo, { status: 200 }));
    const r = await cliente.requisitar({ metodo: "GET", caminho: "/a", ler: lerTudo });
    expect(r).toEqual({ ok: false, falha: { tipo: "respostaInvalida" } });
    expect(enviados).toBeLessThan(10);
  });
});

describe("registro", () => {
  it("registra so rota, status, internalCode e duracao", async () => {
    let t = 100;
    const eventos: EventoDeLog[] = [];
    const cliente = criarClienteBackend({
      baseUrl: BASE,
      fetch: (async () =>
        json({ internalCode: "CONFLITO", message: MENSAGEM_SERVIDOR }, { status: 409 })) as unknown as typeof fetch,
      registrar: (e) => eventos.push(e),
      agora: () => (t += 7),
    });
    await cliente.requisitar({
      metodo: "POST",
      caminho: "/a",
      rotaLog: "/a",
      consulta: { q: "TERMO-SENTINELA" },
      corpo: { descricao: "DESCRICAO-SENTINELA" },
      token: TOKEN,
    });
    expect(eventos).toEqual([
      { metodo: "POST", rota: "/a", status: 409, internalCode: "CONFLITO", duracaoMs: 7 },
    ]);
    const texto = JSON.stringify(eventos);
    for (const s of [TOKEN, "TERMO-SENTINELA", "DESCRICAO-SENTINELA", MENSAGEM_SERVIDOR]) {
      expect(texto).not.toContain(s);
    }
  });

  it("registra so o template rotaLog, nunca o id do caminho", async () => {
    const { cliente, eventos } = montar(async () => json({}, { status: 404 }));
    await cliente.requisitar({
      metodo: "GET",
      caminho: "/demandas/987654321",
      rotaLog: "/demandas/:id",
    });
    expect(eventos).toHaveLength(1);
    expect(eventos[0]?.rota).toBe("/demandas/:id");
    expect(JSON.stringify(eventos)).not.toContain("987654321");
  });

  it("sem rotaLog registra apenas o marcador, nunca o caminho", async () => {
    const { cliente, eventos } = montar(async () => json({}, { status: 404 }));
    await cliente.requisitar({ metodo: "GET", caminho: "/ocorrencia/CODIGO-SENTINELA" });
    expect(eventos[0]?.rota).toBe(ROTA_NAO_REGISTRADA);
    expect(ROTA_NAO_REGISTRADA).toBe("(sem rota registrada)");
    expect(JSON.stringify(eventos)).not.toContain("CODIGO-SENTINELA");
  });

  it("registrar que lanca nao quebra o cliente", async () => {
    const cliente = criarClienteBackend({
      baseUrl: BASE,
      fetch: (async () => json({ itens: [1] })) as unknown as typeof fetch,
      registrar: () => {
        throw new Error("falha no log");
      },
    });
    expect(
      await cliente.requisitar({ metodo: "GET", caminho: "/a", ler: lerItens }),
    ).toEqual({ ok: true, valor: [1] });
    const falhando = criarClienteBackend({
      baseUrl: BASE,
      fetch: (async () => {
        throw new TypeError("x");
      }) as unknown as typeof fetch,
      registrar: () => {
        throw new Error("falha no log");
      },
    });
    expect(await falhando.requisitar({ metodo: "GET", caminho: "/a" })).toEqual({
      ok: false,
      falha: { tipo: "semConexao" },
    });
  });

  it("registra falha de rede sem status", async () => {
    const { cliente, eventos } = montar(async () => {
      throw new TypeError("x");
    });
    await cliente.requisitar({ metodo: "GET", caminho: "/a" });
    expect(eventos).toHaveLength(1);
    expect(eventos[0]?.status).toBeUndefined();
  });
});
