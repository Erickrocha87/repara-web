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
 *
 * A code-shaped text that matches no demanda (an 8-letter word such as a street
 * name can look like a code) falls back to the text search instead of a dead end:
 * AC-15 read literally says "a code goes to the demanda", the fallback only adds
 * a way out when there is no such demanda (docs/RELATORIO_DECISOES.md, decision 13).
 * It sends `literal=1` so the page keeps this `q`; a text that was never confirmed
 * unknown is never put in the URL.
 */
export async function buscarDemanda(
  _anterior: EstadoBusca,
  formData: FormData,
): Promise<EstadoBusca> {
  // Shape-only checks here (no category list): the page validates again on load.
  // `aceitarCodigo`: this action must see the typed code to look it up.
  const parametros = lerParametrosFila(parametrosDeFormulario(formData), {
    suportaBairro: true,
    aceitarCodigo: true,
  });
  const q = parametros.q;

  const codigo = q === undefined ? undefined : normalizarCodigoRastreio(q);
  // The non-code path skips the DAL on purpose: it only builds a URL for the
  // queue page, reads no data and calls no backend. The page it redirects to
  // checks the session itself (`sessaoOuTela`), so nothing is exposed without it.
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
      return redirect(hrefDaFila(parametros, { pagina: 1, textoLivre: true }));
    case "requisicaoInvalida":
      return { tipo: "erro", mensagem: MSG_CODIGO_NAO_ENCONTRADO, q };
    default:
      return { tipo: "erro", mensagem: mensagemDaFalha(resposta.falha), q };
  }
}
