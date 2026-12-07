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
  /**
   * MapTiler key for the map tiles (`PAINEL_MAPTILER_KEY`, optional). The browser requests the tiles,
   * so this key is public by nature: restrict it to the panel's origin in the MapTiler dashboard.
   * Absent: the map uses the OpenStreetMap demo tiles (the same fallback as the mobile app).
   */
  chaveMapa?: string;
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
    // On a Vercel production build every request reaches the backend from Vercel's shared egress
    // IPs: without `vercel`, all staff share one per-IP budget, and anyone could lock the sign-in
    // for everybody. `VERCEL` is set by the platform (also by `vercel env pull`, hence production only).
    if (ipCliente === "desligado" && producao && modo === "api" && valor(env, "VERCEL") === "1") {
      erros.push({
        variavel: "PAINEL_IP_CLIENTE",
        mensagem: "Na Vercel, use vercel (e defina PAINEL_CHAVE_IP).",
      });
    }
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
