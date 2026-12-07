import "server-only";

import type { ClienteBackend } from "@/server/api/client";
import { falhou, type Resultado } from "@/server/api/falhas";

import {
  PAPEIS_AUTORIZAVEIS,
  type ConvitePendente,
  type LinkGerado,
  type PapelAutorizavel,
  type Servidor,
  type ServidorConvidado,
} from "./dominio";
import type { AdministracaoServidores } from "./portas";

/**
 * HTTP adapter of `AdministracaoServidores` (spec AC-3 and AC-21, PW5; access by invitation,
 * spec 2026-12-04-acesso-por-convite). Routes, bodies and statuses follow the backend contract
 * (`GestorAdminResource`, backend `API_CONTRACT.md`, "Administration" and "Access by
 * invitation"): `GET /gestor/admin/servidores`; `POST .../convites` `{email, papel}` (`201` new,
 * `200` invited again, `409` already accepted and active); `POST .../{id}/convite` (resend),
 * `DELETE .../{id}/convite` (`204`), `POST .../{id}/redefinicao` and `POST .../{id}/desativar`
 * (`204`). `internalCode` and status mapping is the shared one in `erros.ts`; no server text,
 * URL, body or token leaves this module, the e-mail and the link are never logged (`rotaLog` is a
 * template). `RT`: not run against the real backend.
 */

const ROTA = "/gestor/admin/servidores";
const ROTA_CONVITES = `${ROTA}/convites`;
const LOG_DESATIVAR = `${ROTA}/:id/desativar`;
const LOG_CONVITE = `${ROTA}/:id/convite`;
const LOG_REDEFINICAO = `${ROTA}/:id/redefinicao`;

const MAX_ITENS = 1000;
const MAX_NOME = 200;
const MAX_EMAIL = 160;
const MAX_LINK = 600;
const ID_VALIDO = /^[1-9][0-9]{0,15}$/;
/** `https://…/convite#<43 base64url>`, `http://localhost…` in development, or relative. */
const LINK_VALIDO = /^(?:https:\/\/[^\s#?]+|http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?)?\/convite#[A-Za-z0-9_-]{43}$/;

function ehObjeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === "object" && valor !== null && !Array.isArray(valor);
}

function instanteValido(valor: unknown): valor is string {
  return typeof valor === "string" && Number.isFinite(Date.parse(valor));
}

function lerPapel(valor: unknown): PapelAutorizavel | undefined {
  return PAPEIS_AUTORIZAVEIS.find((papel) => papel === valor);
}

function lerConvite(valor: unknown): ConvitePendente | undefined {
  if (!ehObjeto(valor) || typeof valor.valido !== "boolean") return undefined;
  if (valor.expiraEm !== undefined && !instanteValido(valor.expiraEm)) return undefined;
  return {
    valido: valor.valido,
    ...(valor.expiraEm === undefined ? {} : { expiraEm: valor.expiraEm }),
  };
}

function lerServidor(json: unknown): Servidor | undefined {
  if (!ehObjeto(json)) return undefined;
  const { id, nome, email, ativo, vinculado, eu, criadoEm, ultimoLoginEm } = json;
  const papel = lerPapel(json.papel);
  if (typeof id !== "number" || !Number.isSafeInteger(id) || id < 1) return undefined;
  if (typeof nome !== "string" || nome === "" || nome.length > MAX_NOME) return undefined;
  if (typeof email !== "string" || email === "" || email.length > MAX_EMAIL) return undefined;
  if (papel === undefined) return undefined;
  if (typeof ativo !== "boolean" || typeof vinculado !== "boolean") return undefined;
  // `eu` is a boolean; an older backend that omits it reads as `false` (the backend's 409 on the
  // caller's own row stays the safety net). A present but non-boolean value is invalid.
  if (eu !== undefined && typeof eu !== "boolean") return undefined;
  if (!instanteValido(criadoEm)) return undefined;
  // `ultimoLoginEm` is omitted until the first login; a present but bad value is invalid.
  if (ultimoLoginEm !== undefined && !instanteValido(ultimoLoginEm)) return undefined;
  // `convite` only on a pending row; a present but malformed one is invalid.
  const convite = json.convite === undefined ? undefined : lerConvite(json.convite);
  if (json.convite !== undefined && convite === undefined) return undefined;
  return {
    id,
    nome,
    email,
    papel,
    ativo,
    vinculado,
    eu: eu === true,
    criadoEm,
    ...(ultimoLoginEm === undefined ? {} : { ultimoLoginEm }),
    ...(convite === undefined ? {} : { convite }),
  };
}

function lerLista(json: unknown): readonly Servidor[] | undefined {
  if (!ehObjeto(json) || !Array.isArray(json.itens) || json.itens.length > MAX_ITENS) {
    return undefined;
  }
  const itens: Servidor[] = [];
  for (const bruto of json.itens as unknown[]) {
    const servidor = lerServidor(bruto);
    if (servidor === undefined) return undefined;
    itens.push(servidor);
  }
  return itens;
}

/** The answer of every link route. A link is required when no e-mail went out, and only then. */
export function lerLinkGerado(json: unknown): LinkGerado | undefined {
  if (!ehObjeto(json)) return undefined;
  const servidor = lerServidor(json.servidor);
  const { emailEnviado, link, expiraEm } = json;
  if (servidor === undefined || typeof emailEnviado !== "boolean" || !instanteValido(expiraEm)) {
    return undefined;
  }
  if (emailEnviado) {
    return link === undefined ? { servidor, emailEnviado, expiraEm } : undefined;
  }
  if (typeof link !== "string" || link.length > MAX_LINK || !LINK_VALIDO.test(link)) return undefined;
  return { servidor, emailEnviado, link, expiraEm };
}

function idDoCaminho(id: number): string | undefined {
  // The id only ever comes from a validated number; the path is built from it alone.
  const texto = String(id);
  return ID_VALIDO.test(texto) ? texto : undefined;
}

export function criarAdministracaoHttp(
  cliente: ClienteBackend,
  token: string,
): AdministracaoServidores {
  return {
    listar() {
      return cliente.requisitar({
        metodo: "GET",
        caminho: ROTA,
        rotaLog: ROTA,
        token,
        ler: lerLista,
      });
    },

    convidar(pedido) {
      return cliente.requisitar<ServidorConvidado>({
        metodo: "POST",
        caminho: ROTA_CONVITES,
        rotaLog: ROTA_CONVITES,
        token,
        // Only the two documented fields; the acting administrator is the token.
        corpo: { email: pedido.email, papel: pedido.papel },
        ler: (json, status) => {
          // `201` new row, `200` invited again; nothing else is part of the contract.
          if (status !== 200 && status !== 201) return undefined;
          const gerado = lerLinkGerado(json);
          return gerado === undefined ? undefined : { ...gerado, novo: status === 201 };
        },
      });
    },

    async reenviarConvite(id): Promise<Resultado<LinkGerado>> {
      const texto = idDoCaminho(id);
      if (texto === undefined) return falhou({ tipo: "requisicaoInvalida", campos: ["id"] });
      return cliente.requisitar({
        metodo: "POST",
        caminho: `${ROTA}/${texto}/convite`,
        rotaLog: LOG_CONVITE,
        token,
        ler: lerLinkGerado,
      });
    },

    async cancelarConvite(id): Promise<Resultado<void>> {
      const texto = idDoCaminho(id);
      if (texto === undefined) return falhou({ tipo: "requisicaoInvalida", campos: ["id"] });
      return cliente.requisitar({
        metodo: "DELETE",
        caminho: `${ROTA}/${texto}/convite`,
        rotaLog: LOG_CONVITE,
        token,
      });
    },

    async gerarRedefinicao(id): Promise<Resultado<LinkGerado>> {
      const texto = idDoCaminho(id);
      if (texto === undefined) return falhou({ tipo: "requisicaoInvalida", campos: ["id"] });
      return cliente.requisitar({
        metodo: "POST",
        caminho: `${ROTA}/${texto}/redefinicao`,
        rotaLog: LOG_REDEFINICAO,
        token,
        ler: lerLinkGerado,
      });
    },

    async desativar(id): Promise<Resultado<void>> {
      const texto = idDoCaminho(id);
      if (texto === undefined) return falhou({ tipo: "requisicaoInvalida", campos: ["id"] });
      return cliente.requisitar({
        metodo: "POST",
        caminho: `${ROTA}/${texto}/desativar`,
        rotaLog: LOG_DESATIVAR,
        token,
      });
    },
  };
}
