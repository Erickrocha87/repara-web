"use server";

import { redirect } from "next/navigation";

import { contemCodigoRastreio, normalizarCodigoRastreio } from "@/lib/format/codigo";
import { mensagemDaFalha, ok } from "@/server/api/falhas";
import { executarComSessao } from "@/server/session/dal";

import { MSG_CODIGO_NAO_ENCONTRADO, MSG_CODIGO_NO_TEXTO, type EstadoBusca } from "./estado-busca";
import { hrefDaFila, lerParametrosFila, parametrosDeFormulario } from "./parametros";

/**
 * Search box of the queue (spec AC-15). A text that normalizes to a tracking code
 * is looked up here and the browser goes to `/demandas/{id}`: the code is a read
 * capability, so it never goes into a URL. Any other text becomes `q` in the
 * queue's own URL (the current filters ride along as hidden fields, the page
 * goes back to 1). Messages are app-owned; no server text is returned.
 *
 * A code-shaped text that matches no demanda is an error and never becomes `q`
 * (decision A-14: a real tracking code must not reach the URL, history or logs). The
 * typed text goes back only in the action state. A text that carries a code in another
 * form is refused the same way, without a lookup.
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
  // Without a `bairro`, the non-code path skips the DAL on purpose: it only builds a
  // URL for the queue page, reads no data and calls no backend. The page it redirects
  // to checks the session itself (`sessaoOuTela`), so nothing is exposed without it.
  // The uncut field is checked too: the length cap must not leave part of a code in `q`.
  const digitado = formData.get("q");
  if (
    q !== undefined &&
    codigo === undefined &&
    (contemCodigoRastreio(q) || (typeof digitado === "string" && contemCodigoRastreio(digitado)))
  ) {
    return { tipo: "erro", mensagem: MSG_CODIGO_NO_TEXTO, q };
  }
  if (q === undefined || codigo === undefined) {
    // `bairro` goes into the URL only if the repository backs it (the parser already
    // dropped one carrying a code). Only then is the DAL needed.
    let bairro = parametros.bairro;
    if (bairro !== undefined) {
      const apoio = await executarComSessao(async (sessao) =>
        ok(sessao.repositorio.suportaBairro),
      );
      if (!apoio.ok && apoio.falha.tipo === "naoAutenticado") redirect("/entrar?expirou=1");
      // Any other failure drops the filter; the queue page reports the failure itself.
      if (!apoio.ok || !apoio.valor) bairro = undefined;
    }
    redirect(hrefDaFila(parametros, { bairro, pagina: 1 }));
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
