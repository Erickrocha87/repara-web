import "server-only";

import type { ClienteBackend } from "@/server/api/client";
import { falhou, ok, type Resultado } from "@/server/api/falhas";

import {
  PAPEIS_DO_PAINEL,
  type ConsultaConvite,
  type Gestor,
  type Papel,
  type SessaoGestor,
} from "./dominio";
import type { AutenticacaoGestor } from "./portas";

/**
 * HTTP adapter of `AutenticacaoGestor` (spec "Login do servidor", AC-13, AC-15, AC-19; access by
 * invitation, ADR-021). Routes and bodies: `POST /gestor/sessao/senha {email, senha}`,
 * `POST /gestor/convite/consultar {token}`, `POST /gestor/convite/aceitar {token, senha}`,
 * `GET /gestor/me`, `POST /gestor/sessao/encerrar`. The staff Google routes of the backend
 * (`/gestor/sessao/nonce`, `/gestor/sessao`) are not used by the panel any more.
 * Failures come from the shared client: `internalCode` mapping lives in
 * `erros.ts` (`CREDENCIAIS_INVALIDAS`, `CONVITE_INVALIDO`, 429 and so on), so
 * no server text, URL, body or token ever leaves this module. Nothing is logged here.
 */

const ROTA_SENHA = "/gestor/sessao/senha";
const ROTA_CONVITE_CONSULTAR = "/gestor/convite/consultar";
const ROTA_CONVITE_ACEITAR = "/gestor/convite/aceitar";
const TOKEN_CONVITE = /^[A-Za-z0-9_-]{43}$/;
const EMAIL_MASCARADO = /^[^\s@]{1,2}\*\*\*@[^\s@]{1,255}$/;
const ROTA_ME = "/gestor/me";
const ROTA_ENCERRAR = "/gestor/sessao/encerrar";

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
  // The photo version is optional; a present but unreadable one is ignored (initials shown).
  const { fotoVersao } = corpo;
  const versaoValida = typeof fotoVersao === "string" && Number.isFinite(Date.parse(fotoVersao));
  return versaoValida ? { nome, papel, fotoVersao } : { nome, papel };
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

/** `{tipo, papel, emailMascarado}` of `POST /gestor/convite/consultar`; anything else is invalid. */
function lerConsultaConvite(json: unknown): ConsultaConvite | undefined {
  if (typeof json !== "object" || json === null || Array.isArray(json)) return undefined;
  const { tipo, papel, emailMascarado, expiraEm } = json as Record<string, unknown>;
  if (tipo !== "CONVITE" && tipo !== "REDEFINICAO") return undefined;
  if (papel !== "SERVIDOR_PUBLICO" && papel !== "ADMINISTRADOR") return undefined;
  if (typeof emailMascarado !== "string" || !EMAIL_MASCARADO.test(emailMascarado)) return undefined;
  // The expiry is optional (older backend); a present but unreadable one is invalid.
  if (expiraEm !== undefined && (typeof expiraEm !== "string" || !Number.isFinite(Date.parse(expiraEm)))) {
    return undefined;
  }
  return { tipo, papel, emailMascarado, ...(expiraEm === undefined ? {} : { expiraEm }) };
}

/** `ipCliente` is forwarded by the client only to `/gestor/**` and only with a panel key. */
function comIp(ipCliente: string | undefined): { ipCliente?: string } {
  return ipCliente === undefined ? {} : { ipCliente };
}

export function criarAutenticacaoHttp(cliente: ClienteBackend): AutenticacaoGestor {
  return {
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

    async consultarConvite(pedido, ipCliente): Promise<Resultado<ConsultaConvite>> {
      // A malformed token never leaves the panel: the backend's answer would be the same refusal.
      if (!TOKEN_CONVITE.test(pedido.token)) return falhou({ tipo: "conviteInvalido" });
      return cliente.requisitar({
        metodo: "POST",
        caminho: ROTA_CONVITE_CONSULTAR,
        rotaLog: ROTA_CONVITE_CONSULTAR,
        // The token travels only in the body, never in a URL or a log.
        corpo: { token: pedido.token },
        ...comIp(ipCliente),
        ler: lerConsultaConvite,
      });
    },

    async aceitarConvite(pedido, ipCliente): Promise<Resultado<SessaoGestor>> {
      if (!TOKEN_CONVITE.test(pedido.token)) return falhou({ tipo: "conviteInvalido" });
      // One request, never resent: a used link cannot be used again.
      return cliente.requisitar({
        metodo: "POST",
        caminho: ROTA_CONVITE_ACEITAR,
        rotaLog: ROTA_CONVITE_ACEITAR,
        corpo: { token: pedido.token, senha: pedido.senha },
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
