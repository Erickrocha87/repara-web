import { falhou, type Resultado } from "@/server/api/falhas";
import type { FotoBytes } from "@/server/painel/dominio";
import { responderComFoto } from "@/server/painel/fotos";
import { executarComSessao } from "@/server/session/dal";

/**
 * The signed-in manager's own profile photo (top bar avatar, "Meu perfil"). Full session check
 * (DAL) first; the backend takes the row from the token, so there is no id to forge. The URL
 * carries `?v=<version>` only to change when the photo changes; the answer itself is private and
 * never stored by a shared cache. GET only (Next answers 405 for the rest).
 */
export async function GET(): Promise<Response> {
  let resultado: Resultado<FotoBytes>;
  try {
    resultado = await executarComSessao(({ perfil }) => perfil().foto());
  } catch {
    resultado = falhou({ tipo: "servidor" });
  }
  return responderComFoto(resultado);
}
