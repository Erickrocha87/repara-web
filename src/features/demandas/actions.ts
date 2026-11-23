"use server";

import { redirect } from "next/navigation";

import { normalizarCodigoRastreio } from "@/lib/format/codigo";
import { mensagemDaFalha } from "@/server/api/falhas";
import { executarComSessao } from "@/server/session/dal";

import { MSG_CODIGO_NAO_ENCONTRADO, type EstadoBusca } from "./estado-busca";
import { hrefDaFila, lerParametrosFila, parametrosDeFormulario } from "./parametros";

/**
 * Search box of the queue (spec AC-15). A text that normalizes to a tracking code
 * is looked up here and the browser goes to `/demandas/{id}`: the code is a read
 * capability, so it never goes into a URL. Any other text becomes `q` in the
 * queue's own URL (the current filters ride along as hidden fields, the page
 * goes back to 1). Messages are app-owned; no server text is returned.
 */
export async function buscarDemanda(
  _anterior: EstadoBusca,
  formData: FormData,
): Promise<EstadoBusca> {
  // Shape-only checks here (no category list): the page validates again on load.
  const parametros = lerParametrosFila(parametrosDeFormulario(formData), { suportaBairro: true });
  const q = parametros.q;

  const codigo = q === undefined ? undefined : normalizarCodigoRastreio(q);
  if (q === undefined || codigo === undefined) {
    redirect(hrefDaFila(parametros, { pagina: 1 }));
  }

  const resposta = await executarComSessao((sessao) => sessao.repositorio.demandaPorCodigo(codigo));
  if (resposta.ok) redirect(`/demandas/${resposta.valor.id}`);

  switch (resposta.falha.tipo) {
    case "naoAutenticado":
      // `executarComSessao` already cleared the cookie, so this cannot loop.
      return redirect("/entrar?expirou=1");
    case "naoEncontrado":
    case "requisicaoInvalida":
      return { tipo: "erro", mensagem: MSG_CODIGO_NAO_ENCONTRADO, q };
    default:
      return { tipo: "erro", mensagem: mensagemDaFalha(resposta.falha), q };
  }
}
