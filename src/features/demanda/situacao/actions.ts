"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { falhou, mensagemDaFalha, type PainelFailure } from "@/server/api/falhas";
import type { DemandaDetalhe } from "@/server/painel/dominio";
import { executarComSessao } from "@/server/session/dal";
import { rotuloSituacao } from "@/ui/StatusPill";

import { estaEncerrada } from "../CabecalhoDemanda";
import {
  mensagemDeSucesso,
  MSG_CONFLITO,
  MSG_ENCERRADA,
  MSG_NAO_ENCONTRADA,
  MSG_PROTOCOLO_OBRIGATORIO,
  MSG_REVISE,
  MSG_STATUS_INVALIDO,
  type CampoSituacao,
  type EstadoSituacao,
} from "./estado";
import { lerPedidoSituacao } from "./validacao";

/**
 * "Alterar situação" (spec AC-21, T11). Order, on purpose:
 *
 * 1. the session (DAL): without a valid one nothing else runs and the backend is not called;
 * 2. the input, with own code (`lerPedidoSituacao`): id, token, status, protocol;
 * 3. the demanda as the repository has it now: a different `versao` is a conflict, and the
 *    new status must be one of ITS `transicoesPermitidas` (the browser's list is not trusted);
 * 4. the change, with the `versao` the user saw.
 *
 * Messages are app-owned pt-BR text chosen by the failure kind; the server's text, URL,
 * body and token never reach the browser (AC-5, AC-6). A failure of the session (401) goes
 * to `/entrar?expirou=1` (the DAL already cleared the cookie, so it cannot loop). A
 * repository that throws is not swallowed: it reaches `error.tsx`.
 *
 * Cache: the panel keeps no `"use cache"` data of the manager, so there are no tags to
 * expire. `revalidatePath` (Server Function form) refreshes the detail and the queue and,
 * through the root layout, the menu counters (docs/RELATORIO_DECISOES.md, decision 11).
 */

function revalidarDemanda(id: number): void {
  revalidatePath(`/demandas/${id}`);
  revalidatePath("/demandas");
  revalidatePath("/", "layout");
}

const MENSAGENS_DE_CAMPO: Readonly<Record<CampoSituacao, string>> = {
  status: MSG_STATUS_INVALIDO,
  numeroProtocolo: MSG_PROTOCOLO_OBRIGATORIO,
};

/** Only field names the form owns are accepted from a failure; anything else is generic. */
function camposConhecidos(campos: readonly string[]): CampoSituacao[] {
  return (Object.keys(MENSAGENS_DE_CAMPO) as CampoSituacao[]).filter((campo) => campos.includes(campo));
}

function estadoDeFalha(falha: PainelFailure): EstadoSituacao {
  switch (falha.tipo) {
    case "naoAutenticado":
      return redirect("/entrar?expirou=1");
    case "conflito":
      return { tipo: "erro", causa: "conflito", mensagem: MSG_CONFLITO, campos: {} };
    case "naoEncontrado":
      return { tipo: "erro", causa: "geral", mensagem: MSG_NAO_ENCONTRADA, campos: {} };
    case "requisicaoInvalida": {
      const campos = camposConhecidos(falha.campos);
      if (campos.length === 0) {
        return { tipo: "erro", causa: "geral", mensagem: mensagemDaFalha(falha), campos: {} };
      }
      return {
        tipo: "erro",
        causa: "campo",
        mensagem: MSG_REVISE,
        campos: Object.fromEntries(campos.map((campo) => [campo, MENSAGENS_DE_CAMPO[campo]])),
      };
    }
    default:
      return { tipo: "erro", causa: "geral", mensagem: mensagemDaFalha(falha), campos: {} };
  }
}

export async function alterarSituacao(
  _anterior: EstadoSituacao,
  formData: FormData,
): Promise<EstadoSituacao> {
  // Filled inside the session callback; an object so the assignment is visible to the compiler.
  const lido: { demandaId?: number; encerrada?: boolean } = {};

  const resposta = await executarComSessao<DemandaDetalhe>(async ({ repositorio }) => {
    const leitura = lerPedidoSituacao(formData);
    if (!leitura.ok) return falhou({ tipo: "requisicaoInvalida", campos: leitura.campos });
    const { pedido } = leitura;
    lido.demandaId = pedido.demandaId;

    const atual = await repositorio.demanda(pedido.demandaId);
    if (!atual.ok) return atual;
    if (atual.valor.versao !== pedido.versao) return falhou({ tipo: "conflito" });
    // A closed demanda may list reopening transitions, but reopening is not offered yet (WD3).
    if (estaEncerrada(atual.valor) || atual.valor.transicoesPermitidas.length === 0) {
      // Closed (or no way out): say so instead of the generic "invalid status".
      lido.encerrada = true;
      return falhou({ tipo: "requisicaoInvalida", campos: ["status"] });
    }
    if (!atual.valor.transicoesPermitidas.includes(pedido.status)) {
      return falhou({ tipo: "requisicaoInvalida", campos: ["status"] });
    }

    return repositorio.alterarSituacao(pedido);
  });

  if (resposta.ok) {
    if (lido.demandaId !== undefined) revalidarDemanda(lido.demandaId);
    return {
      tipo: "sucesso",
      status: resposta.valor.status,
      mensagem: mensagemDeSucesso(rotuloSituacao(resposta.valor.status)),
    };
  }

  // The data on screen is stale (changed, closed or gone): refresh it so the user sees the truth.
  if (
    lido.demandaId !== undefined &&
    (lido.encerrada === true ||
      resposta.falha.tipo === "conflito" ||
      resposta.falha.tipo === "naoEncontrado")
  ) {
    revalidarDemanda(lido.demandaId);
  }
  if (lido.encerrada === true) {
    return { tipo: "erro", causa: "geral", mensagem: MSG_ENCERRADA, campos: {} };
  }
  return estadoDeFalha(resposta.falha);
}
