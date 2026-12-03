import "server-only";

/**
 * Server environment (spec AC-1, AC-2). Only variable names are ever reported,
 * never values. None of these variables may use the `NEXT_PUBLIC_` prefix.
 */

export type PainelModo = "api" | "demo";

export type PainelConfig = {
  modo: PainelModo;
  /** Backend base URL without trailing slash. Present only in `api` mode. */
  apiBaseUrl?: string;
  /** Raw secret bytes used to seal the session cookie (at least 32). */
  chaveSessao: Uint8Array;
  nomeOrgao: string;
  /** `vercel` reads the client IP from `x-forwarded-for` (spec AC-12). */
  ipCliente: "desligado" | "vercel";
  /** Key sent with the client IP to `/gestor/**`. Present only with `vercel`. */
  chaveIp?: string;
  /** Google OAuth client of the panel (spec AC-18). Present only when all three variables are set. */
  google?: ConfigGoogle;
  /**
   * MapTiler key for the map tiles (`PAINEL_MAPTILER_KEY`, optional). The browser requests the tiles,
   * so this key is public by nature: restrict it to the panel's origin in the MapTiler dashboard.
   * Absent: the map uses the OpenStreetMap demo tiles (the same fallback as the mobile app).
   */
  chaveMapa?: string;
};

export type ConfigGoogle = {
  clientId: string;
  /** Server only. Never logged, never `NEXT_PUBLIC_`. */
  clientSecret: string;
  /** Public origin of the panel, no trailing slash; the redirect URI is built from it. */
  urlPublica: string;
};

export type ErroDeConfig = { variavel: string; mensagem: string };

export type ResultadoDeConfig =
  | { ok: true; config: PainelConfig }
  | { ok: false; erros: ErroDeConfig[] };

export type Ambiente = Readonly<Record<string, string | undefined>>;

export const NOME_ORGAO_PADRAO = "Painel da prefeitura";
const MIN_BYTES_SEGREDO = 32;
const VARIAVEIS = [
  "PAINEL_MODO",
  "REPARA_API_BASE_URL",
  "PAINEL_SESSION_SECRET",
  "PAINEL_NOME_ORGAO",
  "PAINEL_IP_CLIENTE",
  "PAINEL_CHAVE_IP",
  "PAINEL_GOOGLE_CLIENT_ID",
  "PAINEL_GOOGLE_CLIENT_SECRET",
  "PAINEL_URL_PUBLICA",
  "PAINEL_MAPTILER_KEY",
] as const;
const MIN_CARACTERES_CHAVE_IP = 32;
const HOSTS_HTTP_LOCAL = new Set(["localhost", "127.0.0.1"]);

function valor(env: Ambiente, nome: string): string | undefined {
  const bruto = env[nome];
  return bruto === undefined || bruto === "" ? undefined : bruto;
}

function lerBase(
  texto: string | undefined,
  producao: boolean,
): { base?: string; erro?: string } {
  if (texto === undefined) return { erro: "Defina o endereço do backend." };
  const invalida = { erro: "Use uma URL https://host válida, sem usuário, parâmetros ou fragmento." };
  if (texto.includes("?") || texto.includes("#")) return invalida;
  let url: URL;
  try {
    url = new URL(texto);
  } catch {
    return invalida;
  }
  if (url.username !== "" || url.password !== "" || url.hostname === "") {
    return invalida;
  }
  if (url.protocol === "https:") {
    // ok
  } else if (url.protocol === "http:") {
    if (producao || !HOSTS_HTTP_LOCAL.has(url.hostname)) {
      return {
        erro: "http só é aceito para localhost ou 127.0.0.1 fora de produção. Use https.",
      };
    }
  } else {
    return invalida;
  }
  return { base: `${url.origin}${url.pathname}`.replace(/\/+$/, "") };
}

/** Public origin of the panel: same rules as the backend base, but no path. */
function lerUrlPublica(
  texto: string,
  producao: boolean,
): { base?: string; erro?: string } {
  const resultado = lerBase(texto, producao);
  if (resultado.base === undefined) return resultado;
  if (new URL(resultado.base).pathname !== "/") {
    return { erro: "Use apenas a origem (https://host), sem caminho." };
  }
  return { base: new URL(resultado.base).origin };
}

const CLIENT_ID_VALIDO = /^[A-Za-z0-9._-]{1,256}$/;
const CLIENT_SECRET_VALIDO = /^[\x21-\x7E]{8,256}$/;

/**
 * The three Google variables go together: none (login unavailable in `api`
 * mode) or all. A partial set is a configuration error naming the missing ones.
 */
function lerGoogle(
  env: Ambiente,
  producao: boolean,
  erros: ErroDeConfig[],
): ConfigGoogle | undefined {
  const clientId = valor(env, "PAINEL_GOOGLE_CLIENT_ID");
  const clientSecret = valor(env, "PAINEL_GOOGLE_CLIENT_SECRET");
  const urlPublica = valor(env, "PAINEL_URL_PUBLICA");
  if (clientId === undefined && clientSecret === undefined && urlPublica === undefined) {
    return undefined;
  }
  const antes = erros.length;
  const faltando = [
    ["PAINEL_GOOGLE_CLIENT_ID", clientId],
    ["PAINEL_GOOGLE_CLIENT_SECRET", clientSecret],
    ["PAINEL_URL_PUBLICA", urlPublica],
  ] as const;
  for (const [variavel, conteudo] of faltando) {
    if (conteudo === undefined) {
      erros.push({
        variavel,
        mensagem: "Defina as três variáveis do login com Google ou nenhuma delas.",
      });
    }
  }
  if (clientId !== undefined && !CLIENT_ID_VALIDO.test(clientId)) {
    erros.push({
      variavel: "PAINEL_GOOGLE_CLIENT_ID",
      mensagem: "O identificador do cliente tem caracteres inválidos.",
    });
  }
  if (clientSecret !== undefined && !CLIENT_SECRET_VALIDO.test(clientSecret)) {
    erros.push({
      variavel: "PAINEL_GOOGLE_CLIENT_SECRET",
      mensagem: "O segredo do cliente deve ter de 8 a 256 caracteres visíveis, sem espaços.",
    });
  }
  let base: string | undefined;
  if (urlPublica !== undefined) {
    const lida = lerUrlPublica(urlPublica, producao);
    if (lida.erro !== undefined) {
      erros.push({ variavel: "PAINEL_URL_PUBLICA", mensagem: lida.erro });
    }
    base = lida.base;
  }
  if (erros.length > antes) return undefined;
  if (clientId === undefined || clientSecret === undefined || base === undefined) {
    return undefined;
  }
  return { clientId, clientSecret, urlPublica: base };
}

function lerSegredo(
  texto: string | undefined,
): { chave?: Uint8Array; erro?: string } {
  if (texto === undefined) return { erro: "Defina o segredo de sessão." };
  if (!/^[A-Za-z0-9+/_-]+={0,2}$/.test(texto)) {
    return { erro: "O segredo deve estar em base64." };
  }
  const bytes = Buffer.from(texto, "base64");
  if (bytes.length < MIN_BYTES_SEGREDO) {
    return {
      erro: `O segredo deve ter ao menos ${MIN_BYTES_SEGREDO} bytes depois de decodificar.`,
    };
  }
  return { chave: new Uint8Array(bytes) };
}

/**
 * Pure validation of an environment map. `nodeEnv` is passed explicitly so
 * tests do not depend on the process.
 */
export function lerConfig(
  env: Ambiente,
  nodeEnv: string | undefined,
): ResultadoDeConfig {
  const erros: ErroDeConfig[] = [];
  const producao = nodeEnv === "production";

  for (const nome of VARIAVEIS) {
    if (valor(env, `NEXT_PUBLIC_${nome}`) !== undefined) {
      erros.push({
        variavel: `NEXT_PUBLIC_${nome}`,
        mensagem: "Não use o prefixo NEXT_PUBLIC_: o navegador não pode receber esta variável.",
      });
    }
  }

  const modoBruto = valor(env, "PAINEL_MODO") ?? "api";
  let modo: PainelModo = "api";
  if (modoBruto !== "api" && modoBruto !== "demo") {
    erros.push({ variavel: "PAINEL_MODO", mensagem: "Use api ou demo." });
  } else {
    modo = modoBruto;
    if (modo === "demo" && producao) {
      erros.push({
        variavel: "PAINEL_MODO",
        mensagem: "O modo demo não é permitido em produção.",
      });
    }
  }

  let apiBaseUrl: string | undefined;
  if (modo === "api") {
    const { base, erro } = lerBase(valor(env, "REPARA_API_BASE_URL"), producao);
    if (erro !== undefined) {
      erros.push({ variavel: "REPARA_API_BASE_URL", mensagem: erro });
    }
    apiBaseUrl = base;
  }

  const { chave, erro: erroSegredo } = lerSegredo(valor(env, "PAINEL_SESSION_SECRET"));
  if (erroSegredo !== undefined) {
    erros.push({ variavel: "PAINEL_SESSION_SECRET", mensagem: erroSegredo });
  }

  const ipBruto = valor(env, "PAINEL_IP_CLIENTE") ?? "desligado";
  let ipCliente: PainelConfig["ipCliente"] = "desligado";
  let chaveIp: string | undefined;
  if (ipBruto !== "desligado" && ipBruto !== "vercel") {
    erros.push({ variavel: "PAINEL_IP_CLIENTE", mensagem: "Use desligado ou vercel." });
  } else {
    ipCliente = ipBruto;
    if (ipCliente === "vercel") {
      const bruta = valor(env, "PAINEL_CHAVE_IP");
      if (bruta === undefined) {
        erros.push({
          variavel: "PAINEL_CHAVE_IP",
          mensagem: "Defina a chave do IP do cliente (obrigatória com PAINEL_IP_CLIENTE=vercel).",
        });
      } else if (bruta.length < MIN_CARACTERES_CHAVE_IP || !/^[\x21-\x7E]+$/.test(bruta)) {
        erros.push({
          variavel: "PAINEL_CHAVE_IP",
          mensagem: `A chave deve ter ao menos ${MIN_CARACTERES_CHAVE_IP} caracteres, sem espaços nem caracteres de controle.`,
        });
      } else {
        chaveIp = bruta;
      }
    }
  }

  const google = lerGoogle(env, producao, erros);

  const chaveMapaBruta = valor(env, "PAINEL_MAPTILER_KEY");
  let chaveMapa: string | undefined;
  if (chaveMapaBruta !== undefined) {
    if (/^[A-Za-z0-9_-]{8,128}$/.test(chaveMapaBruta)) {
      chaveMapa = chaveMapaBruta;
    } else {
      erros.push({
        variavel: "PAINEL_MAPTILER_KEY",
        mensagem: "Use a chave do MapTiler como fornecida (letras, números, - e _).",
      });
    }
  }

  if (erros.length > 0 || chave === undefined) return { ok: false, erros };
  return {
    ok: true,
    config: {
      modo,
      ipCliente,
      ...(google === undefined ? {} : { google }),
      ...(chaveMapa === undefined ? {} : { chaveMapa }),
      ...(chaveIp === undefined ? {} : { chaveIp }),
      ...(apiBaseUrl === undefined ? {} : { apiBaseUrl }),
      chaveSessao: chave,
      nomeOrgao: valor(env, "PAINEL_NOME_ORGAO") ?? NOME_ORGAO_PADRAO,
    },
  };
}

/** Thrown by `obterConfig`; the message lists variable names only. */
export class ConfigInvalidaError extends Error {
  readonly erros: readonly ErroDeConfig[];

  constructor(erros: readonly ErroDeConfig[]) {
    super(
      `Configuração inválida: ${erros.map((e) => e.variavel).join(", ")}.`,
    );
    this.name = "ConfigInvalidaError";
    this.erros = erros;
  }
}

/** Reads and validates `process.env`. Throws `ConfigInvalidaError`. */
export function obterConfig(): PainelConfig {
  const resultado = lerConfig(process.env, process.env.NODE_ENV);
  if (!resultado.ok) throw new ConfigInvalidaError(resultado.erros);
  return resultado.config;
}
