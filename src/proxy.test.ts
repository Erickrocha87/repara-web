// @vitest-environment node
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { NOME_COOKIE } from "@/server/session/cookie";
import { selar } from "@/server/session/selo";

import { config, proxy } from "./proxy";

const SEGREDO_BYTES = new Uint8Array(32).fill(5);
const ORIGEM = "https://painel.exemplo.test";

function cookieValido(expiraEmSeg = Math.floor(Date.now() / 1000) + 3600, segredo = SEGREDO_BYTES) {
  return selar(
    { token: "tok-sentinela", expiraEmSeg, gestor: { nome: "G", papel: "SERVIDOR_PUBLICO" } },
    segredo,
  );
}

function requisicao(
  caminho: string,
  opcoes: { cookie?: string; cabecalhos?: Record<string, string>; metodo?: string } = {},
): NextRequest {
  const cabecalhos = new Headers(opcoes.cabecalhos);
  if (opcoes.cookie !== undefined) cabecalhos.set("cookie", `${NOME_COOKIE}=${opcoes.cookie}`);
  return new NextRequest(`${ORIGEM}${caminho}`, {
    method: opcoes.metodo ?? "GET",
    headers: cabecalhos,
  });
}

/** Passed through: a plain 200 with no redirect (public properties only). */
function seguiu(resposta: Response): boolean {
  return resposta.status === 200 && resposta.headers.get("location") === null;
}

function cookieDeLimpeza(resposta: Response): string {
  return resposta.headers.get("set-cookie") ?? "";
}

const ambienteAntes = { ...process.env };

beforeEach(() => {
  vi.stubEnv("NODE_ENV", "development");
  process.env.PAINEL_MODO = "demo";
  process.env.PAINEL_SESSION_SECRET = Buffer.from(SEGREDO_BYTES).toString("base64");
});

afterEach(() => {
  vi.unstubAllEnvs();
  for (const k of Object.keys(process.env)) delete process.env[k];
  Object.assign(process.env, ambienteAntes);
});

describe("matcher", () => {
  const padrao = config.matcher[0];
  if (padrao === undefined) throw new Error("matcher ausente");
  // Next anchors the source at the start of the path.
  const casa = (caminho: string) => new RegExp(`^${padrao}$`).test(caminho);

  it("cobre as paginas, as rotas de API e a raiz", () => {
    for (const caminho of ["/", "/demandas", "/demandas/42", "/revisao", "/api/fotos/1-1", "/entrar"]) {
      expect(casa(caminho), caminho).toBe(true);
    }
  });

  it("deixa de fora so os estaticos do Next e o favicon", () => {
    for (const caminho of ["/_next/static/chunks/a.js", "/_next/image", "/favicon.ico"]) {
      expect(casa(caminho), caminho).toBe(false);
    }
  });
});

describe("sem sessao", () => {
  it.each(["/", "/demandas", "/demandas/42", "/revisao/7", "/entrarx"])(
    "%s redireciona para /entrar, sem expirou, e nunca usa cache",
    (caminho) => {
      const resposta = proxy(requisicao(caminho));
      expect(resposta.status).toBe(303);
      const destino = new URL(resposta.headers.get("location") ?? "");
      expect(destino.origin).toBe(ORIGEM);
      expect(destino.pathname).toBe("/entrar");
      expect(destino.search).toBe("");
      expect(resposta.headers.get("cache-control")).toBe("no-store");
      expect(cookieDeLimpeza(resposta)).toBe("");
    },
  );

  it("nao leva a pagina de origem nem a busca para a URL de login", () => {
    const resposta = proxy(requisicao("/demandas?q=segredo-de-busca"));
    expect(resposta.headers.get("location")).not.toContain("segredo-de-busca");
  });

  it("uma rota de API recebe 401, sem redirecionamento", () => {
    const resposta = proxy(requisicao("/api/fotos/1-1"));
    expect(resposta.status).toBe(401);
    expect(resposta.headers.get("location")).toBeNull();
    expect(resposta.headers.get("cache-control")).toBe("no-store");
  });

  it("um POST vira GET da pagina de login (303)", () => {
    expect(proxy(requisicao("/demandas", { metodo: "POST" })).status).toBe(303);
  });
});

describe("cookie que nao vale", () => {
  const valido = cookieValido();
  const adulterado = `${valido.slice(0, 30)}${valido[30] === "A" ? "B" : "A"}${valido.slice(31)}`;

  it.each([
    ["adulterado", adulterado],
    ["selado com outra chave", cookieValido(undefined, new Uint8Array(32).fill(9))],
    ["vencido", cookieValido(Math.floor(Date.now() / 1000) - 5)],
    ["lixo", "lixo"],
  ])("%s: /entrar?expirou=1 e cookie apagado com os atributos do __Host-", (_nome, cookie) => {
    const resposta = proxy(requisicao("/demandas", { cookie }));
    expect(resposta.status).toBe(303);
    expect(new URL(resposta.headers.get("location") ?? "").search).toBe("?expirou=1");
    const limpeza = cookieDeLimpeza(resposta);
    expect(limpeza).toContain(`${NOME_COOKIE}=;`);
    expect(limpeza).toMatch(/Max-Age=0/i);
    expect(limpeza).toMatch(/Secure/i);
    expect(limpeza).toMatch(/HttpOnly/i);
    expect(limpeza).toMatch(/Path=\//i);
    expect(limpeza).not.toMatch(/Domain/i);
  });

  it("em rota de API: 401 e cookie apagado", () => {
    const resposta = proxy(requisicao("/api/fotos/1-1", { cookie: "lixo" }));
    expect(resposta.status).toBe(401);
    expect(cookieDeLimpeza(resposta)).toMatch(/Max-Age=0/i);
  });
});

describe("cookie autentico e vigente", () => {
  it("deixa passar (so otimista) e marca no-store", () => {
    const resposta = proxy(requisicao("/demandas/42", { cookie: cookieValido() }));
    expect(seguiu(resposta)).toBe(true);
    expect(resposta.headers.get("cache-control")).toBe("no-store");
    expect(cookieDeLimpeza(resposta)).toBe("");
  });

  it("nao chama o backend nem decide acesso: ignora papel e o conteudo do cookie", () => {
    // `fetch` must never run here; the DAL is the authority.
    const fetchEspiao = vi.spyOn(globalThis, "fetch");
    proxy(requisicao("/demandas", { cookie: cookieValido() }));
    expect(fetchEspiao).not.toHaveBeenCalled();
    fetchEspiao.mockRestore();
  });
});

describe("/entrar e Server Actions", () => {
  it("/entrar e publica, com e sem cookie, e nao redireciona (evita laco com cookie velho)", () => {
    expect(seguiu(proxy(requisicao("/entrar")))).toBe(true);
    expect(seguiu(proxy(requisicao("/entrar", { cookie: "lixo" })))).toBe(true);
    expect(seguiu(proxy(requisicao("/entrar", { cookie: cookieValido() })))).toBe(true);
    expect(seguiu(proxy(requisicao("/entrar/qualquer")))).toBe(true);
    // The Google return URL must be reachable without a session cookie.
    expect(seguiu(proxy(requisicao("/entrar/google/retorno?code=C&state=S")))).toBe(true);
  });

  it("/convite (pagina do link de convite) e publica, mas so o caminho exato", () => {
    expect(seguiu(proxy(requisicao("/convite")))).toBe(true);
    expect(seguiu(proxy(requisicao("/convite", { cookie: "lixo" })))).toBe(true);
    expect(proxy(requisicao("/convite")).headers.get("Cache-Control")).toBe("no-store");
    expect(seguiu(proxy(requisicao("/convite/outra")))).toBe(false);
    expect(seguiu(proxy(requisicao("/convites")))).toBe(false);
  });

  it.each([
    ["lixo", "lixo"],
    ["vencido", cookieValido(Math.floor(Date.now() / 1000) - 5)],
    ["selado com outra chave", cookieValido(undefined, new Uint8Array(32).fill(9))],
  ])("/entrar?expirou=1 apaga o cookie que nao abre (%s)", (_nome, cookie) => {
    const limpa = proxy(requisicao("/entrar?expirou=1", { cookie }));
    expect(seguiu(limpa)).toBe(true);
    expect(cookieDeLimpeza(limpa)).toMatch(/Max-Age=0/i);
  });

  it("/entrar?expirou=1 NAO apaga um cookie valido (um link nao desloga)", () => {
    const resposta = proxy(requisicao("/entrar?expirou=1", { cookie: cookieValido() }));
    expect(seguiu(resposta)).toBe(true);
    expect(cookieDeLimpeza(resposta)).toBe("");
  });

  it("/entrar sem expirou ou sem cookie nao mexe", () => {
    expect(cookieDeLimpeza(proxy(requisicao("/entrar", { cookie: "lixo" })))).toBe("");
    expect(cookieDeLimpeza(proxy(requisicao("/entrar?expirou=1")))).toBe("");
  });

  it("/entrar?expirou=1 com ambiente invalido nao apaga (nao da para saber)", () => {
    delete process.env.PAINEL_SESSION_SECRET;
    const resposta = proxy(requisicao("/entrar?expirou=1", { cookie: "lixo" }));
    expect(seguiu(resposta)).toBe(true);
    expect(cookieDeLimpeza(resposta)).toBe("");
  });

  it("uma Server Action sem cookie passa: ela mesma responde naoAutenticado", () => {
    const resposta = proxy(
      requisicao("/demandas/42", {
        metodo: "POST",
        cabecalhos: { "next-action": "abc123" },
      }),
    );
    expect(seguiu(resposta)).toBe(true);
    expect(resposta.headers.get("cache-control")).toBe("no-store");
  });
});

describe("ambiente invalido", () => {
  it("com cookie, deixa a pagina mostrar o erro de configuracao", () => {
    delete process.env.PAINEL_SESSION_SECRET;
    expect(seguiu(proxy(requisicao("/demandas", { cookie: "qualquer" })))).toBe(true);
  });

  it("sem cookie continua redirecionando para /entrar", () => {
    delete process.env.PAINEL_SESSION_SECRET;
    expect(proxy(requisicao("/demandas")).status).toBe(303);
  });
});
