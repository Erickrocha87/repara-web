// @vitest-environment node
import { describe, expect, it } from "vitest";

import {
  ConfigInvalidaError,
  lerConfig,
  NOME_ORGAO_PADRAO,
  obterConfig,
  type Ambiente,
} from "./config";

const SEGREDO_OK = Buffer.alloc(32, 7).toString("base64");

function ambiente(extra: Ambiente = {}): Ambiente {
  return {
    REPARA_API_BASE_URL: "https://api.exemplo.test",
    PAINEL_SESSION_SECRET: SEGREDO_OK,
    ...extra,
  };
}

function variaveisComErro(env: Ambiente, nodeEnv = "development"): string[] {
  const r = lerConfig(env, nodeEnv);
  return r.ok ? [] : r.erros.map((e) => e.variavel);
}

describe("lerConfig", () => {
  it("aceita api com valores validos e usa os padroes", () => {
    const r = lerConfig(ambiente(), "production");
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.config.modo).toBe("api");
      expect(r.config.apiBaseUrl).toBe("https://api.exemplo.test");
      expect(r.config.chaveSessao).toHaveLength(32);
      expect(r.config.nomeOrgao).toBe(NOME_ORGAO_PADRAO);
    }
  });

  it("trata variavel vazia como ausente e le o nome do orgao", () => {
    const r = lerConfig(ambiente({ PAINEL_MODO: "", PAINEL_NOME_ORGAO: "Prefeitura X" }), "production");
    expect(r.ok && r.config.modo).toBe("api");
    expect(r.ok && r.config.nomeOrgao).toBe("Prefeitura X");
  });

  it("remove a barra final da base", () => {
    const r = lerConfig(ambiente({ REPARA_API_BASE_URL: "https://api.exemplo.test/" }), "production");
    expect(r.ok && r.config.apiBaseUrl).toBe("https://api.exemplo.test");
  });

  describe("PAINEL_MODO", () => {
    it.each(["API", "mock", "demo ", "1"])("recusa %j", (modo) => {
      expect(variaveisComErro(ambiente({ PAINEL_MODO: modo }))).toEqual(["PAINEL_MODO"]);
    });

    it("demo em desenvolvimento nao exige base e nao a devolve", () => {
      const r = lerConfig({ PAINEL_MODO: "demo", PAINEL_SESSION_SECRET: SEGREDO_OK }, "development");
      expect(r.ok).toBe(true);
      expect(r.ok && r.config.apiBaseUrl).toBeUndefined();
    });

    it("demo em producao e erro de configuracao (AC-2)", () => {
      expect(
        variaveisComErro({ PAINEL_MODO: "demo", PAINEL_SESSION_SECRET: SEGREDO_OK }, "production"),
      ).toEqual(["PAINEL_MODO"]);
    });
  });

  describe("REPARA_API_BASE_URL", () => {
    it("e obrigatoria em api", () => {
      expect(variaveisComErro({ PAINEL_SESSION_SECRET: SEGREDO_OK })).toEqual(["REPARA_API_BASE_URL"]);
    });

    it.each([
      "nao e url",
      "ftp://api.exemplo.test",
      "https://user:pass@api.exemplo.test",
      "https://api.exemplo.test?x=1",
      "https://api.exemplo.test?",
      "https://api.exemplo.test/#frag",
      "http://api.exemplo.test",
    ])("recusa %j", (url) => {
      expect(variaveisComErro(ambiente({ REPARA_API_BASE_URL: url }))).toEqual(["REPARA_API_BASE_URL"]);
    });

    it.each(["http://localhost:8090", "http://127.0.0.1:8090"])(
      "aceita %s fora de producao",
      (url) => {
        expect(variaveisComErro(ambiente({ REPARA_API_BASE_URL: url }), "development")).toEqual([]);
      },
    );

    it("recusa http ate para localhost em producao", () => {
      expect(
        variaveisComErro(ambiente({ REPARA_API_BASE_URL: "http://localhost:8090" }), "production"),
      ).toEqual(["REPARA_API_BASE_URL"]);
    });
  });

  describe("PAINEL_SESSION_SECRET", () => {
    it("e obrigatorio", () => {
      expect(variaveisComErro({ REPARA_API_BASE_URL: "https://a.test" })).toEqual(["PAINEL_SESSION_SECRET"]);
    });

    it("recusa 31 bytes e aceita 32", () => {
      expect(
        variaveisComErro(ambiente({ PAINEL_SESSION_SECRET: Buffer.alloc(31, 1).toString("base64") })),
      ).toEqual(["PAINEL_SESSION_SECRET"]);
      expect(
        variaveisComErro(ambiente({ PAINEL_SESSION_SECRET: Buffer.alloc(32, 1).toString("base64") })),
      ).toEqual([]);
    });

    it("recusa texto fora de base64", () => {
      expect(variaveisComErro(ambiente({ PAINEL_SESSION_SECRET: "isto nao é base64!!".repeat(5) }))).toEqual([
        "PAINEL_SESSION_SECRET",
      ]);
    });
  });

  describe("PAINEL_IP_CLIENTE e PAINEL_CHAVE_IP", () => {
    const CHAVE_OK = "k".repeat(32);

    it("padrao e desligado, sem chave", () => {
      const r = lerConfig(ambiente(), "production");
      expect(r.ok && r.config.ipCliente).toBe("desligado");
      expect(r.ok && r.config.chaveIp).toBeUndefined();
    });

    it("desligado ignora a chave, mesmo curta", () => {
      const r = lerConfig(ambiente({ PAINEL_IP_CLIENTE: "desligado", PAINEL_CHAVE_IP: "curta" }), "production");
      expect(r.ok && r.config.ipCliente).toBe("desligado");
      expect(r.ok && r.config.chaveIp).toBeUndefined();
    });

    it("vercel com chave valida", () => {
      const r = lerConfig(ambiente({ PAINEL_IP_CLIENTE: "vercel", PAINEL_CHAVE_IP: CHAVE_OK }), "production");
      expect(r.ok && r.config.ipCliente).toBe("vercel");
      expect(r.ok && r.config.chaveIp).toBe(CHAVE_OK);
    });

    it.each(["Vercel", "on", "1", "vercel "])("recusa modo %j", (modo) => {
      expect(variaveisComErro(ambiente({ PAINEL_IP_CLIENTE: modo, PAINEL_CHAVE_IP: CHAVE_OK }))).toEqual([
        "PAINEL_IP_CLIENTE",
      ]);
    });

    it("vercel exige a chave", () => {
      expect(variaveisComErro(ambiente({ PAINEL_IP_CLIENTE: "vercel" }))).toEqual(["PAINEL_CHAVE_IP"]);
      expect(variaveisComErro(ambiente({ PAINEL_IP_CLIENTE: "vercel", PAINEL_CHAVE_IP: "" }))).toEqual([
        "PAINEL_CHAVE_IP",
      ]);
    });

    it("recusa 31 caracteres e aceita 32", () => {
      expect(
        variaveisComErro(ambiente({ PAINEL_IP_CLIENTE: "vercel", PAINEL_CHAVE_IP: "k".repeat(31) })),
      ).toEqual(["PAINEL_CHAVE_IP"]);
      expect(
        variaveisComErro(ambiente({ PAINEL_IP_CLIENTE: "vercel", PAINEL_CHAVE_IP: "k".repeat(32) })),
      ).toEqual([]);
    });

    it("recusa espaco e caracteres de controle na chave", () => {
      for (const chave of [`${"k".repeat(31)} `, `${"k".repeat(31)}\n`, `${"k".repeat(30)} k`]) {
        expect(variaveisComErro(ambiente({ PAINEL_IP_CLIENTE: "vercel", PAINEL_CHAVE_IP: chave }))).toEqual([
          "PAINEL_CHAVE_IP",
        ]);
      }
    });

    it("recusa prefixo NEXT_PUBLIC_ nas duas variaveis", () => {
      expect(
        variaveisComErro(ambiente({ NEXT_PUBLIC_PAINEL_CHAVE_IP: "x", NEXT_PUBLIC_PAINEL_IP_CLIENTE: "x" })),
      ).toEqual(["NEXT_PUBLIC_PAINEL_IP_CLIENTE", "NEXT_PUBLIC_PAINEL_CHAVE_IP"]);
    });

    it("mensagens citam so nomes, nunca valores", () => {
      const sentinela = "SENTINELA-DA-CHAVE";
      const r = lerConfig(ambiente({ PAINEL_IP_CLIENTE: "vercel", PAINEL_CHAVE_IP: sentinela }), "production");
      const r2 = lerConfig(ambiente({ PAINEL_IP_CLIENTE: sentinela }), "production");
      expect(r.ok || r2.ok).toBe(false);
      expect(JSON.stringify(r)).not.toContain(sentinela);
      expect(JSON.stringify(r2)).not.toContain(sentinela);
    });
  });

  describe("login com Google (PAINEL_GOOGLE_*, PAINEL_URL_PUBLICA)", () => {
    const GOOGLE_OK = {
      PAINEL_GOOGLE_CLIENT_ID: "123-abc.apps.googleusercontent.test",
      PAINEL_GOOGLE_CLIENT_SECRET: "segredo-do-cliente-1",
      PAINEL_URL_PUBLICA: "https://painel.exemplo.test",
    } as const;

    it("sem nenhuma das tres o login fica indisponivel, sem erro", () => {
      const r = lerConfig(ambiente(), "production");
      expect(r.ok && r.config.google).toBeUndefined();
    });

    it("com as tres devolve a configuracao e normaliza a origem", () => {
      const r = lerConfig(ambiente({ ...GOOGLE_OK, PAINEL_URL_PUBLICA: "https://painel.exemplo.test/" }), "production");
      expect(r.ok && r.config.google).toEqual({
        clientId: GOOGLE_OK.PAINEL_GOOGLE_CLIENT_ID,
        clientSecret: GOOGLE_OK.PAINEL_GOOGLE_CLIENT_SECRET,
        urlPublica: "https://painel.exemplo.test",
      });
    });

    it.each([
      ["PAINEL_GOOGLE_CLIENT_ID"],
      ["PAINEL_GOOGLE_CLIENT_SECRET"],
      ["PAINEL_URL_PUBLICA"],
    ] as const)("falta so %s: erro que cita o nome", (falta) => {
      const parcial: Record<string, string> = { ...GOOGLE_OK };
      delete parcial[falta];
      expect(variaveisComErro(ambiente(parcial))).toEqual([falta]);
    });

    it.each([
      ["http fora de localhost", "http://painel.exemplo.test"],
      ["com caminho", "https://painel.exemplo.test/entrar"],
      ["com parametros", "https://painel.exemplo.test?x=1"],
      ["com usuario", "https://u:p@painel.exemplo.test"],
      ["nao e URL", "painel"],
    ])("URL publica %s e recusada", (_nome, url) => {
      expect(variaveisComErro(ambiente({ ...GOOGLE_OK, PAINEL_URL_PUBLICA: url }))).toEqual(["PAINEL_URL_PUBLICA"]);
    });

    it("aceita http://localhost fora de producao e recusa em producao", () => {
      const env = ambiente({ ...GOOGLE_OK, PAINEL_URL_PUBLICA: "http://localhost:3000" });
      expect(variaveisComErro(env)).toEqual([]);
      expect(variaveisComErro(env, "production")).toEqual(["PAINEL_URL_PUBLICA"]);
    });

    it("recusa id e segredo mal formados, sem citar valores", () => {
      const sentinela = "SENTINELA SECRETA";
      const r = lerConfig(
        ambiente({ ...GOOGLE_OK, PAINEL_GOOGLE_CLIENT_ID: sentinela, PAINEL_GOOGLE_CLIENT_SECRET: sentinela }),
        "production",
      );
      expect(r.ok).toBe(false);
      if (!r.ok) {
        expect(r.erros.map((e) => e.variavel)).toEqual(["PAINEL_GOOGLE_CLIENT_ID", "PAINEL_GOOGLE_CLIENT_SECRET"]);
        expect(JSON.stringify(r.erros)).not.toContain(sentinela);
      }
    });

    it("recusa o prefixo NEXT_PUBLIC_ nas tres", () => {
      expect(
        variaveisComErro(
          ambiente({
            NEXT_PUBLIC_PAINEL_GOOGLE_CLIENT_ID: "x",
            NEXT_PUBLIC_PAINEL_GOOGLE_CLIENT_SECRET: "x",
            NEXT_PUBLIC_PAINEL_URL_PUBLICA: "x",
          }),
        ),
      ).toEqual([
        "NEXT_PUBLIC_PAINEL_GOOGLE_CLIENT_ID",
        "NEXT_PUBLIC_PAINEL_GOOGLE_CLIENT_SECRET",
        "NEXT_PUBLIC_PAINEL_URL_PUBLICA",
      ]);
    });
  });

  it("recusa variaveis com prefixo NEXT_PUBLIC_", () => {
    expect(variaveisComErro(ambiente({ NEXT_PUBLIC_PAINEL_SESSION_SECRET: "x" }))).toEqual([
      "NEXT_PUBLIC_PAINEL_SESSION_SECRET",
    ]);
  });

  it("acumula erros e nunca inclui valores nas mensagens", () => {
    const valorSentinela = "VALOR-SENTINELA-SECRETO";
    const r = lerConfig(
      {
        PAINEL_MODO: valorSentinela,
        REPARA_API_BASE_URL: `http://${valorSentinela}.test`,
        PAINEL_SESSION_SECRET: valorSentinela,
      },
      "production",
    );
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.erros.map((e) => e.variavel)).toEqual(["PAINEL_MODO", "REPARA_API_BASE_URL", "PAINEL_SESSION_SECRET"]);
      expect(JSON.stringify(r.erros)).not.toContain(valorSentinela);
    }
  });
});

describe("PAINEL_MAPTILER_KEY", () => {
  it("is optional and read as given", () => {
    const sem = lerConfig(ambiente(), "production");
    expect(sem.ok && sem.config.chaveMapa).toBe(undefined);

    const com = lerConfig(ambiente({ PAINEL_MAPTILER_KEY: "AbC123_-xyz" }), "production");
    expect(com.ok && com.config.chaveMapa).toBe("AbC123_-xyz");
  });

  it("refuses a malformed key by name only, and the NEXT_PUBLIC_ prefix", () => {
    expect(variaveisComErro(ambiente({ PAINEL_MAPTILER_KEY: "com espaço" }))).toEqual(["PAINEL_MAPTILER_KEY"]);
    const r = lerConfig(ambiente({ PAINEL_MAPTILER_KEY: "x y" }), "development");
    expect(JSON.stringify(r)).not.toContain("x y");
    expect(variaveisComErro(ambiente({ NEXT_PUBLIC_PAINEL_MAPTILER_KEY: "abcdefgh" }))).toEqual([
      "NEXT_PUBLIC_PAINEL_MAPTILER_KEY",
    ]);
  });
});

describe("obterConfig", () => {
  it("lanca ConfigInvalidaError que cita so os nomes", () => {
    const antes = { ...process.env };
    try {
      delete process.env.REPARA_API_BASE_URL;
      process.env.PAINEL_SESSION_SECRET = "curto-SENTINELA";
      delete process.env.PAINEL_MODO;
      let erro: unknown;
      try {
        obterConfig();
      } catch (e) {
        erro = e;
      }
      expect(erro).toBeInstanceOf(ConfigInvalidaError);
      const mensagem = (erro as ConfigInvalidaError).message;
      expect(mensagem).toContain("REPARA_API_BASE_URL");
      expect(mensagem).toContain("PAINEL_SESSION_SECRET");
      expect(mensagem).not.toContain("SENTINELA");
    } finally {
      for (const k of Object.keys(process.env)) delete process.env[k];
      Object.assign(process.env, antes);
    }
  });
});
