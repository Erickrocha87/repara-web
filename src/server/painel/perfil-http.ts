import "server-only";

import type { ClienteBackend } from "@/server/api/client";
import { falhou, type Resultado } from "@/server/api/falhas";

import { PAPEIS_DO_PAINEL, type Papel, type PerfilDoGestor, type TokenSessao } from "./dominio";
import { baixarFoto, type OpcoesFotoHttp } from "./foto-http";
import type { PerfilGestor } from "./portas";

/**
 * HTTP adapter of `PerfilGestor` (backend `GestorResource`, "Own profile", V19):
 * `GET`/`POST /gestor/me/perfil`, `POST`/`DELETE /gestor/me/foto` (multipart field `foto`) and
 * `GET /gestor/me/foto` (bytes, through the photo adapter's own fetch). The backend takes the row
 * from the token. Nothing from the browser request is forwarded; the name and the photo are never
 * logged (`rotaLog` is the route).
 */

const ROTA_PERFIL = "/gestor/me/perfil";
const ROTA_FOTO = "/gestor/me/foto";
const MAX_NOME = 200;
const MAX_EMAIL = 160;
/**
 * 4 MB: the backend accepts 5, but Vercel Functions refuse request bodies above 4.5 MB, so the
 * form's rule (`features/perfil/estado.ts`) is the panel's. A bigger file is refused here without a request.
 */
export const MAX_BYTES_FOTO_PERFIL = 4 * 1024 * 1024;
export const TIPOS_FOTO_PERFIL: readonly string[] = ["image/jpeg", "image/png"];

function lerPapel(valor: unknown): Papel | undefined {
  return PAPEIS_DO_PAINEL.find((papel) => papel === valor);
}

export function lerPerfil(json: unknown): PerfilDoGestor | undefined {
  if (typeof json !== "object" || json === null || Array.isArray(json)) return undefined;
  const { nome, email, fotoVersao } = json as Record<string, unknown>;
  const papel = lerPapel((json as Record<string, unknown>).papel);
  if (typeof nome !== "string" || nome === "" || nome.length > MAX_NOME) return undefined;
  if (typeof email !== "string" || email === "" || email.length > MAX_EMAIL) return undefined;
  if (papel === undefined) return undefined;
  if (fotoVersao !== undefined && (typeof fotoVersao !== "string" || !Number.isFinite(Date.parse(fotoVersao)))) {
    return undefined;
  }
  return { nome, email, papel, ...(fotoVersao === undefined ? {} : { fotoVersao }) };
}

export function criarPerfilHttp(
  cliente: ClienteBackend,
  opcoesFoto: OpcoesFotoHttp,
  token: TokenSessao,
): PerfilGestor {
  return {
    perfil() {
      return cliente.requisitar({ metodo: "GET", caminho: ROTA_PERFIL, rotaLog: ROTA_PERFIL, token, ler: lerPerfil });
    },

    atualizarNome(nome) {
      return cliente.requisitar({
        metodo: "POST",
        caminho: ROTA_PERFIL,
        rotaLog: ROTA_PERFIL,
        token,
        corpo: { nome },
        ler: lerPerfil,
      });
    },

    async trocarFoto(foto): Promise<Resultado<PerfilDoGestor>> {
      // The backend checks the real type from the bytes; these only spare a useless upload.
      if (foto.size === 0 || foto.size > MAX_BYTES_FOTO_PERFIL || !TIPOS_FOTO_PERFIL.includes(foto.type)) {
        return falhou({ tipo: "requisicaoInvalida", campos: ["foto"] });
      }
      const formulario = new FormData();
      formulario.set("foto", foto, foto.type === "image/png" ? "foto.png" : "foto.jpg");
      return cliente.requisitar({
        metodo: "POST",
        caminho: ROTA_FOTO,
        rotaLog: ROTA_FOTO,
        token,
        formulario,
        ler: lerPerfil,
      });
    },

    removerFoto() {
      return cliente.requisitar({ metodo: "DELETE", caminho: ROTA_FOTO, rotaLog: ROTA_FOTO, token, ler: lerPerfil });
    },

    foto() {
      return baixarFoto(opcoesFoto, token, ROTA_FOTO, ROTA_FOTO);
    },
  };
}
