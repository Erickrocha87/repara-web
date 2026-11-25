import "server-only";

import type { ClienteBackend } from "@/server/api/client";
import { falhou, type Resultado } from "@/server/api/falhas";

import {
  PAPEIS_AUTORIZAVEIS,
  type PapelAutorizavel,
  type Servidor,
  type ServidorAutorizado,
} from "./dominio";
import type { AdministracaoServidores } from "./portas";

/**
 * HTTP adapter of `AdministracaoServidores` (spec AC-3 and AC-21, PW5). Routes, bodies and
 * statuses follow the backend contract (`GestorAdminResource`, backend `API_CONTRACT.md`,
 * "Administration"): `GET /gestor/admin/servidores`, `POST /gestor/admin/servidores`
 * `{email, papel}` (`201` new, `200` reactivated, `409` already active) and
 * `POST /gestor/admin/servidores/{id}/desativar` (`204`). `internalCode` and status mapping is
 * the shared one in `erros.ts`; no server text, URL, body or token leaves this module, and the
 * e-mail is never logged (`rotaLog` is a template). `RT`: not run against the real backend.
 */

const ROTA = "/gestor/admin/servidores";
const ROTA_DESATIVAR_LOG = "/gestor/admin/servidores/:id/desativar";

const MAX_ITENS = 1000;
const MAX_NOME = 200;
const MAX_EMAIL = 160;
const ID_VALIDO = /^[1-9][0-9]{0,15}$/;

function ehObjeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === "object" && valor !== null && !Array.isArray(valor);
}

function instanteValido(valor: unknown): valor is string {
  return typeof valor === "string" && Number.isFinite(Date.parse(valor));
}

function lerPapel(valor: unknown): PapelAutorizavel | undefined {
  return PAPEIS_AUTORIZAVEIS.find((papel) => papel === valor);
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

    autorizar(pedido) {
      return cliente.requisitar<ServidorAutorizado>({
        metodo: "POST",
        caminho: ROTA,
        rotaLog: ROTA,
        token,
        // Only the two documented fields; the acting administrator is the token.
        corpo: { email: pedido.email, papel: pedido.papel },
        ler: (json, status) => {
          // `201` new row, `200` reactivated row; nothing else is part of the contract.
          if (status !== 200 && status !== 201) return undefined;
          const servidor = lerServidor(json);
          return servidor === undefined ? undefined : { servidor, reativado: status === 200 };
        },
      });
    },

    async desativar(id): Promise<Resultado<void>> {
      // The id only ever comes from a validated number; the path is built from it alone.
      const texto = String(id);
      if (!ID_VALIDO.test(texto)) return falhou({ tipo: "requisicaoInvalida", campos: ["id"] });
      return cliente.requisitar({
        metodo: "POST",
        caminho: `${ROTA}/${texto}/desativar`,
        rotaLog: ROTA_DESATIVAR_LOG,
        token,
      });
    },
  };
}
