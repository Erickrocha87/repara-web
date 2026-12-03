"use server";

import { redirect } from "next/navigation";

import { lerIdDemanda } from "@/features/demanda/parametros";
import { falhou, ok, type Resultado } from "@/server/api/falhas";
import { executarComSessao } from "@/server/session/dal";

/** Photos shown in the map's side panel (design: three thumbnails, the last one with "+N"). */
const FOTOS_NO_PAINEL = 3;
/** Occurrences read to find them: the newest ones. */
const OCORRENCIAS_LIDAS = 10;

export type FotosDaDemanda = {
  /** Image ids of the newest occurrences, at most `FOTOS_NO_PAINEL`. */
  ids: readonly string[];
  /** Photos found beyond `ids` among the occurrences read. */
  mais: number;
};

/**
 * Thumbnails for the demanda selected on the map. The browser never calls the backend: this action
 * reads the newest occurrences through the session's repository and returns only image ids, which
 * the photo proxy (`/api/fotos/{id}`) serves. No description, code or citizen data leaves here.
 */
export async function fotosDaDemanda(idBruto: number): Promise<Resultado<FotosDaDemanda>> {
  const id = lerIdDemanda(String(idBruto));
  if (id === undefined) return falhou({ tipo: "requisicaoInvalida", campos: ["id"] });
  const resultado = await executarComSessao(async ({ repositorio }) => {
    const pagina = await repositorio.ocorrencias(id, { pagina: 1, tamanho: OCORRENCIAS_LIDAS });
    if (!pagina.ok) return pagina;
    const todas = pagina.valor.itens.flatMap((ocorrencia) => ocorrencia.imagens.map((imagem) => imagem.id));
    return ok({
      ids: todas.slice(0, FOTOS_NO_PAINEL),
      mais: Math.max(0, todas.length - FOTOS_NO_PAINEL),
    });
  });
  if (!resultado.ok && resultado.falha.tipo === "naoAutenticado") redirect("/entrar?expirou=1");
  return resultado;
}
