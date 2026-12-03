"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import {
  falhou,
  mensagemDaFalha,
  MENSAGEM_RESULTADO_INCERTO,
  ok,
  resultadoIncerto,
  type PainelFailure,
} from "@/server/api/falhas";
import { STATUS_ENCERRADOS, type DemandaResumo } from "@/server/painel/dominio";
import { executarComSessao } from "@/server/session/dal";

import {
  mensagemDeAssociada,
  mensagemDeNova,
  MSG_CANDIDATA_ENCERRADA,
  MSG_CANDIDATA_INDISPONIVEL,
  MSG_CANDIDATA_INVALIDA,
  MSG_CONFLITO,
  MSG_DECIDIDA,
  MSG_REPROCESSADA,
  MSG_REVISE,
  MSG_RODADA_MUDOU,
  type EstadoRevisao,
} from "./estado";
import { lerPedidoRevisao } from "./validacao";

/**
 * "É o mesmo problema" / "São problemas diferentes" / "Reprocessar" (spec AC-27, T14; WD4).
 * Same order as the other panel actions, on purpose:
 *
 * 1. the session (DAL): without a valid one nothing else runs and the backend is not called;
 * 2. the input, with own code (`validacao.ts`): ids, `rodada` and the decision word;
 * 3. the item as the repository has it now: an occurrence that is no longer waiting for review
 *    was decided by someone else. A round other than the form's means the candidates changed.
 *    To associate, the chosen demanda must be one of the candidates the repository offers for
 *    THIS occurrence (the browser's list is not trusted) and still open;
 * 4. the decision, built only from the validated fields (never from the raw form), with the
 *    form's `rodada`. It is sent once. When it ends with an unknown outcome
 *    (`resultadoIncerto`, an answer about another decision included) the screens are refreshed
 *    and the user stays on the item and is asked to check (WD7).
 *
 * The pre-check above is UX: the backend is the atomic authority (`409` when already decided
 * or of another round; `src/server/painel/README.md`). A "not found" or a `409` moves the
 * screen on with a notice. A changed round, a candidate no longer offered (a backend `400` on
 * `demandaId`, A-10) or a closed candidate keep the user on the item and refresh the review
 * screens. Messages are app-owned pt-BR text. A session failure (401) goes to
 * `/entrar?expirou=1`. A repository that throws is not swallowed: it reaches `error.tsx`.
 * Cache: no `"use cache"` manager data exists, so `revalidatePath` refreshes the review screens
 * and, when something was decided, the demanda that received the occurrence, the queue and,
 * through the root layout, the menu counters.
 */

/** What the repository's answer means for this screen. */
type Motivo =
  | "decidida"
  | "conflito"
  | "rodadaMudou"
  | "candidataIndisponivel"
  | "candidataEncerrada";

/** An object so the assignment inside the session callback is visible to the compiler. */
type Lido = { motivo?: Motivo; enviado?: true };

type Decidido = { mensagem: string; demandaId?: number };

function revalidarTelasDeRevisao(): void {
  revalidatePath("/revisao", "layout");
}

function revalidarDecisao(demandaId?: number): void {
  revalidarTelasDeRevisao();
  if (demandaId !== undefined) revalidatePath(`/demandas/${demandaId}`);
  revalidatePath("/demandas");
  revalidatePath("/", "layout");
}

const encerrada = (demanda: DemandaResumo): boolean =>
  STATUS_ENCERRADOS.includes(demanda.status) || demanda.encerradoEm !== undefined;

function motivoDaFalha(falha: PainelFailure): Motivo | undefined {
  switch (falha.tipo) {
    case "naoEncontrado":
      return "decidida";
    case "conflito":
      if (falha.causa === "demandaEncerrada") return "candidataEncerrada";
      return falha.causa === undefined ? "conflito" : undefined;
    case "requisicaoInvalida":
      if (falha.causa === "demandaEncerrada") return "candidataEncerrada";
      return falha.causa === undefined && falha.campos.includes("demandaId")
        ? "candidataIndisponivel"
        : undefined;
    default:
      return undefined;
  }
}

function erroDeCampo(mensagem: string): EstadoRevisao {
  return { tipo: "erro", causa: "campo", mensagem: MSG_REVISE, campos: { demandaId: mensagem } };
}

function erroSemCampo(
  causa: "conflito" | "recarregar" | "geral",
  mensagem: string,
): EstadoRevisao {
  return { tipo: "erro", causa, mensagem, campos: {} };
}

/** The state of a repository answer that has its own meaning, refreshing what became stale. */
function estadoDoMotivo(motivo: Motivo): EstadoRevisao {
  switch (motivo) {
    case "decidida":
      revalidarDecisao();
      return erroSemCampo("conflito", MSG_DECIDIDA);
    case "conflito":
      revalidarDecisao();
      return erroSemCampo("conflito", MSG_CONFLITO);
    case "rodadaMudou":
      revalidarTelasDeRevisao();
      return erroSemCampo("recarregar", MSG_RODADA_MUDOU);
    case "candidataIndisponivel":
      revalidarTelasDeRevisao();
      return erroSemCampo("recarregar", MSG_CANDIDATA_INDISPONIVEL);
    case "candidataEncerrada":
      revalidarTelasDeRevisao();
      return erroDeCampo(MSG_CANDIDATA_ENCERRADA);
  }
}

function estadoDeFalha(falha: PainelFailure): EstadoRevisao {
  switch (falha.tipo) {
    case "naoAutenticado":
      return redirect("/entrar?expirou=1");
    case "requisicaoInvalida":
      // Only the field the form owns is accepted from a failure; anything else is generic.
      if (falha.campos.includes("demandaId")) return erroDeCampo(MSG_CANDIDATA_INVALIDA);
      return erroSemCampo("geral", mensagemDaFalha(falha));
    default:
      return erroSemCampo("geral", mensagemDaFalha(falha));
  }
}

export async function decidirRevisao(
  _anterior: EstadoRevisao,
  formData: FormData,
): Promise<EstadoRevisao> {
  // Filled inside the session callback.
  const lido: Lido = {};

  const resposta = await executarComSessao<Decidido>(async ({ repositorio }) => {
    const leitura = lerPedidoRevisao(formData);
    if (!leitura.ok) return falhou({ tipo: "requisicaoInvalida", campos: leitura.campos });
    const { pedido } = leitura;

    const item = await repositorio.revisao(pedido.ocorrenciaId);
    if (!item.ok) {
      lido.motivo = motivoDaFalha(item.falha);
      return item;
    }

    // The user chose while looking at another round: nothing is sent.
    if (item.valor.rodada !== pedido.rodada) {
      lido.motivo = "rodadaMudou";
      return falhou({ tipo: "conflito" });
    }

    if (pedido.decisao === "ASSOCIAR") {
      const candidata = item.valor.candidatas.find((c) => c.demanda.id === pedido.demandaId);
      if (candidata === undefined) {
        lido.motivo = "candidataIndisponivel";
        return falhou({ tipo: "requisicaoInvalida", campos: ["demandaId"] });
      }
      if (encerrada(candidata.demanda)) {
        lido.motivo = "candidataEncerrada";
        return falhou({ tipo: "requisicaoInvalida", campos: ["demandaId"] });
      }
    }

    // `pedido` holds only validated fields; its `rodada` is the one the user was looking at.
    lido.enviado = true;
    const decidida = await repositorio.decidirRevisao(pedido);
    if (!decidida.ok) {
      lido.motivo = motivoDaFalha(decidida.falha);
      return decidida;
    }
    const resultado = decidida.valor;
    // The answer must be about the decision that was sent.
    if (resultado.decisao !== pedido.decisao) return falhou({ tipo: "respostaInvalida" });
    if (resultado.decisao === "REPROCESSAR") return ok({ mensagem: MSG_REPROCESSADA });
    const { demandaId } = resultado;
    return ok({
      demandaId,
      mensagem:
        resultado.decisao === "ASSOCIAR"
          ? mensagemDeAssociada(demandaId)
          : mensagemDeNova(demandaId),
    });
  });

  if (resposta.ok) {
    revalidarDecisao(resposta.valor.demandaId);
    return { tipo: "sucesso", ...resposta.valor };
  }

  // Sent, and nobody knows whether it was applied: refresh and say so; never resend.
  if (lido.enviado && resultadoIncerto(resposta.falha)) {
    revalidarDecisao();
    return {
      tipo: "erro",
      causa: "recarregar",
      mensagem: MENSAGEM_RESULTADO_INCERTO,
      campos: {},
      incerto: true,
    };
  }

  return lido.motivo === undefined ? estadoDeFalha(resposta.falha) : estadoDoMotivo(lido.motivo);
}
