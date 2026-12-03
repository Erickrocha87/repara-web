import "server-only";

import type { ClienteBackend } from "@/server/api/client";
import { ok, type Resultado } from "@/server/api/falhas";

import {
  PAPEIS_DO_PAINEL,
  type Gestor,
  type InicioLogin,
  type Papel,
  type SessaoGestor,
} from "./dominio";
import type { AutenticacaoGestor } from "./portas";

/**
 * HTTP adapter of `AutenticacaoGestor` (spec "Login do servidor", AC-4 to AC-7,
 * AC-13, AC-15, AC-19). Routes and bodies: `POST /gestor/sessao/nonce`,
 * `POST /gestor/sessao {idToken, vinculo}`, `POST /gestor/sessao/senha {email, senha}`, `GET /gestor/me`,
 * `POST /gestor/sessao/encerrar` (backend `LoginGestorResource`, `GestorResource`).
 * Failures come from the shared client: `internalCode` mapping lives in
 * `erros.ts` (`TOKEN_GOOGLE_INVALIDO`, `GESTOR_NAO_AUTORIZADO`, 429 and so on), so
 * no server text, URL, body or token ever leaves this module. Nothing is logged here.
 */

const ROTA_NONCE = "/gestor/sessao/nonce";
const ROTA_SESSAO = "/gestor/sessao";
const ROTA_SENHA = "/gestor/sessao/senha";
const ROTA_ME = "/gestor/me";
const ROTA_ENCERRAR = "/gestor/sessao/encerrar";

const NONCE_VALIDO = /^[A-Za-z0-9_.-]{1,256}$/;
const VINCULO_VALIDO = /^[A-Za-z0-9_-]{43}$/;
const MAX_TOKEN = 4096;
const MAX_NOME = 200;

function ehObjeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === "object" && valor !== null && !Array.isArray(valor);
}

function objeto(json: unknown): Record<string, unknown> | undefined {
  return ehObjeto(json) ? json : undefined;
}

function instanteValido(valor: unknown): valor is string {
  return typeof valor === "string" && Number.isFinite(Date.parse(valor));
}

function lerPapel(valor: unknown): Papel | undefined {
  return PAPEIS_DO_PAINEL.find((papel) => papel === valor);
}

function lerGestor(json: unknown): Gestor | undefined {
  const corpo = objeto(json);
  if (corpo === undefined) return undefined;
  const { nome } = corpo;
  const papel = lerPapel(corpo.papel);
  if (typeof nome !== "string" || nome === "" || nome.length > MAX_NOME) return undefined;
  if (papel === undefined) return undefined;
  return { nome, papel };
}

function lerInicio(json: unknown): InicioLogin | undefined {
  const corpo = objeto(json);
  if (corpo === undefined) return undefined;
  const { nonce, vinculo, expiraEm } = corpo;
  if (typeof nonce !== "string" || !NONCE_VALIDO.test(nonce)) return undefined;
  if (typeof vinculo !== "string" || !VINCULO_VALIDO.test(vinculo)) return undefined;
  if (!instanteValido(expiraEm)) return undefined;
  return { nonce, vinculo, expiraEm };
}

function lerSessao(json: unknown): SessaoGestor | undefined {
  const corpo = objeto(json);
  if (corpo === undefined) return undefined;
  const { accessToken, accessTokenExpiraEm } = corpo;
  if (typeof accessToken !== "string" || accessToken === "" || accessToken.length > MAX_TOKEN) {
    return undefined;
  }
  if (!instanteValido(accessTokenExpiraEm)) return undefined;
  const gestor = lerGestor(corpo.gestor);
  if (gestor === undefined) return undefined;
  return { token: accessToken, expiraEm: accessTokenExpiraEm, gestor };
}

/** `ipCliente` is forwarded by the client only to `/gestor/**` and only with a panel key. */
function comIp(ipCliente: string | undefined): { ipCliente?: string } {
  return ipCliente === undefined ? {} : { ipCliente };
}

export function criarAutenticacaoHttp(cliente: ClienteBackend): AutenticacaoGestor {
  return {
    iniciar(ipCliente) {
      // No body: the client sends `Content-Length: 0` for a bodiless POST, which
      // the backend requires on this route.
      return cliente.requisitar({
        metodo: "POST",
        caminho: ROTA_NONCE,
        rotaLog: ROTA_NONCE,
        ...comIp(ipCliente),
        ler: lerInicio,
      });
    },

    entrar(pedido, ipCliente) {
      return cliente.requisitar({
        metodo: "POST",
        caminho: ROTA_SESSAO,
        rotaLog: ROTA_SESSAO,
        corpo: { idToken: pedido.idToken, vinculo: pedido.vinculo },
        ...comIp(ipCliente),
        ler: lerSessao,
      });
    },

    entrarComSenha(pedido, ipCliente) {
      // One request, never resent. E-mail and password go only in the JSON body.
      return cliente.requisitar({
        metodo: "POST",
        caminho: ROTA_SENHA,
        rotaLog: ROTA_SENHA,
        corpo: { email: pedido.email, senha: pedido.senha },
        ...comIp(ipCliente),
        ler: lerSessao,
      });
    },

    gestorAtual(token) {
      return cliente.requisitar({
        metodo: "GET",
        caminho: ROTA_ME,
        rotaLog: ROTA_ME,
        token,
        ler: lerGestor,
      });
    },

    async encerrar(token): Promise<Resultado<void>> {
      const resultado = await cliente.requisitar({
        metodo: "POST",
        caminho: ROTA_ENCERRAR,
        rotaLog: ROTA_ENCERRAR,
        token,
      });
      // 401 means the session is already revoked or expired: the goal is met (AC-20).
      if (!resultado.ok && resultado.falha.tipo === "naoAutenticado") {
        return ok(undefined);
      }
      return resultado;
    },
  };
}
