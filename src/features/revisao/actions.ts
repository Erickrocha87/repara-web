"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { falhou, mensagemDaFalha, ok, type PainelFailure } from "@/server/api/falhas";
import { STATUS_ENCERRADOS, type DemandaResumo } from "@/server/painel/dominio";
import { executarComSessao } from "@/server/session/dal";

import {
  mensagemDeAssociada,
  mensagemDeNova,
  MSG_CANDIDATA_ENCERRADA,
  MSG_CANDIDATA_INVALIDA,
  MSG_DECIDIDA,
  MSG_REVISE,
  type EstadoRevisao,
} from "./estado";
import { lerPedidoRevisao } from "./validacao";

/**
 * "É o mesmo problema" / "São problemas diferentes" (spec AC-27, T14). Same order as the other
 * panel actions, on purpose:
 *
 * 1. the session (DAL): without a valid one nothing else runs and the backend is not called;
 * 2. the input, with own code (`validacao.ts`): ids and the decision word;
 * 3. the item as the repository has it now: an occurrence that is no longer waiting for review
 *    was decided by someone else (a conflict, never a second decision). To associate, the
 *    chosen demanda must be one of the candidates the repository offers for THIS occurrence (the
 *    browser's list is not trusted) and still open;
 * 4. the decision, built only from the validated fields (never from the raw form).
 *
 * The port (B11) carries no `versao`: the pre-check above is UX and the backend must be the
 * atomic authority (`409` when already decided; `src/server/painel/README.md`). A `409` or a
 * "not found" at any point is the same answer: "Outra pessoa já decidiu esta ocorrência." and the
 * screen moves on. Messages are app-owned pt-BR text. A session failure (401) goes to
 * `/entrar?expirou=1`. A repository that throws is not swallowed: it reaches `error.tsx`.
 * Cache: no `"use cache"` manager data exists, so `revalidatePath` refreshes the review screens,
 * the demanda that received the occurrence, the queue and, through the root layout, the menu
 * counters.
 */

type Motivo = "candidataInvalida" | "candidataEncerrada" | "decidida";

type Lido = { ocorrenciaId?: number; demandaId?: number; motivo?: Motivo };

function revalidarRevisao(demandaId?: number): void {
  revalidatePath("/revisao", "layout");
  if (demandaId !== undefined) revalidatePath(`/demandas/${demandaId}`);
  revalidatePath("/demandas");
  revalidatePath("/", "layout");
}

const encerrada = (demanda: DemandaResumo): boolean =>
  STATUS_ENCERRADOS.includes(demanda.status) || demanda.encerradoEm !== undefined;

function campo(mensagem: string): EstadoRevisao {
  return { tipo: "erro", causa: "campo", mensagem: MSG_REVISE, campos: { demandaId: mensagem } };
}

function estadoDeFalha(falha: PainelFailure, motivo: Motivo | undefined): EstadoRevisao {
  switch (motivo) {
    case "decidida":
      return { tipo: "erro", causa: "conflito", mensagem: MSG_DECIDIDA, campos: {} };
    case "candidataInvalida":
      return campo(MSG_CANDIDATA_INVALIDA);
    case "candidataEncerrada":
      return campo(MSG_CANDIDATA_ENCERRADA);
    case undefined:
      break;
  }
  switch (falha.tipo) {
    case "naoAutenticado":
      return redirect("/entrar?expirou=1");
    case "conflito":
    case "naoEncontrado":
      // The item was read a moment ago: what is gone now is its place in the review queue.
      return { tipo: "erro", causa: "conflito", mensagem: MSG_DECIDIDA, campos: {} };
    case "requisicaoInvalida":
      // Only the field the form owns is accepted from a failure; anything else is generic.
      if (falha.campos.includes("demandaId")) return campo(MSG_CANDIDATA_INVALIDA);
      return { tipo: "erro", causa: "geral", mensagem: mensagemDaFalha(falha), campos: {} };
    default:
      return { tipo: "erro", causa: "geral", mensagem: mensagemDaFalha(falha), campos: {} };
  }
}

export async function decidirRevisao(
  _anterior: EstadoRevisao,
  formData: FormData,
): Promise<EstadoRevisao> {
  // Filled inside the session callback; an object so the assignment is visible to the compiler.
  const lido: Lido = {};

  const resposta = await executarComSessao<{ demandaId: number; associada: boolean }>(
    async ({ repositorio }) => {
      const leitura = lerPedidoRevisao(formData);
      if (!leitura.ok) return falhou({ tipo: "requisicaoInvalida", campos: leitura.campos });
      const { pedido } = leitura;
      lido.ocorrenciaId = pedido.ocorrenciaId;

      const item = await repositorio.revisao(pedido.ocorrenciaId);
      if (!item.ok) {
        if (item.falha.tipo === "naoEncontrado") lido.motivo = "decidida";
        return item;
      }

      if (pedido.decisao === "ASSOCIAR") {
        const candidata = item.valor.candidatas.find(
          (c) => c.demanda.id === pedido.demandaId,
        );
        if (candidata === undefined) {
          lido.motivo = "candidataInvalida";
          return falhou({ tipo: "requisicaoInvalida", campos: ["demandaId"] });
        }
        if (encerrada(candidata.demanda)) {
          lido.motivo = "candidataEncerrada";
          return falhou({ tipo: "requisicaoInvalida", campos: ["demandaId"] });
        }
      }

      const decidida = await repositorio.decidirRevisao(
        pedido.decisao === "ASSOCIAR"
          ? { decisao: "ASSOCIAR", ocorrenciaId: pedido.ocorrenciaId, demandaId: pedido.demandaId }
          : { decisao: "NAO_ASSOCIAR", ocorrenciaId: pedido.ocorrenciaId },
      );
      if (!decidida.ok) return decidida;
      return ok({
        demandaId: decidida.valor.demandaId,
        associada: pedido.decisao === "ASSOCIAR",
      });
    },
  );

  if (resposta.ok) {
    revalidarRevisao(resposta.valor.demandaId);
    return {
      tipo: "sucesso",
      demandaId: resposta.valor.demandaId,
      mensagem: resposta.valor.associada
        ? mensagemDeAssociada(resposta.valor.demandaId)
        : mensagemDeNova(resposta.valor.demandaId),
    };
  }

  // The queue on screen is stale (decided, gone): refresh it so the user sees the truth.
  if (
    lido.ocorrenciaId !== undefined &&
    (lido.motivo === "decidida" ||
      resposta.falha.tipo === "conflito" ||
      resposta.falha.tipo === "naoEncontrado")
  ) {
    revalidarRevisao();
  }
  return estadoDeFalha(resposta.falha, lido.motivo);
}
