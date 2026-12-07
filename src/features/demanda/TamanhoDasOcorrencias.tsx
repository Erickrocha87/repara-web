"use client";

import { useRouter } from "next/navigation";

import { SeletorDeTamanho } from "@/features/demandas/TamanhoDaPagina";

import { hrefDasOcorrencias, OPCOES_TAMANHO_OCORRENCIAS } from "./parametros";

/**
 * "Exibir [10|25|50] por página" of the occurrences. A change navigates inside the app, like the
 * page links, so it lands on the list (`#ocorrencias`); a submitted form reloads the page and the
 * browser left it at the top. Without JavaScript the form's "Aplicar" still works (page 1).
 */
export function TamanhoDasOcorrencias({ demandaId, tamanho }: { demandaId: number; tamanho: number }) {
  const router = useRouter();
  return (
    <SeletorDeTamanho
      acao={hrefDasOcorrencias(demandaId, 1, OPCOES_TAMANHO_OCORRENCIAS[0])}
      valor={tamanho}
      opcoes={OPCOES_TAMANHO_OCORRENCIAS}
      aoEscolher={(formulario) => {
        const escolhido = Number(new FormData(formulario).get("tamanho"));
        router.push(hrefDasOcorrencias(demandaId, 1, escolhido));
      }}
    />
  );
}
