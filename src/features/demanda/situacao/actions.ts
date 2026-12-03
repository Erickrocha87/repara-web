"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import {
  falhou,
  mensagemDaFalha,
  MENSAGEM_RESULTADO_INCERTO,
  resultadoIncerto,
  type PainelFailure,
} from "@/server/api/falhas";
import { STATUS_ENCERRADOS, type DemandaDetalhe } from "@/server/painel/dominio";
import { executarComSessao } from "@/server/session/dal";
import { rotuloSituacao } from "@/ui/StatusPill";

import { estaEncerrada } from "../CabecalhoDemanda";
import {
  mensagemDeSucesso,
  MSG_CONFLITO,
  MSG_ENCERRADA,
  MSG_MOTIVO_INVALIDO,
  MSG_MOTIVO_OBRIGATORIO,
  MSG_NAO_ENCONTRADA,
  MSG_PROTOCOLO_DEFINIDO,
  MSG_PROTOCOLO_EM_USO,
  MSG_PROTOCOLO_INVALIDO,
  MSG_PROTOCOLO_OBRIGATORIO,
  MSG_REVISE,
  MSG_SEM_OPCOES,
  MSG_STATUS_INVALIDO,
  MSG_TRANSICAO_INVALIDA,
  type CampoSituacao,
  type EstadoSituacao,
} from "./estado";
import { lerPedidoSituacao, reabre, type PedidoSituacao } from "./validacao";

/**
 * "Alterar situação" (spec AC-21, T11, WD3). Order, on purpose:
 *
 * 1. the session (DAL): without a valid one nothing else runs and the backend is not called;
 * 2. the input, with own code (`lerPedidoSituacao`): id, token, status, protocol, reason;
 * 3. the demanda as the repository has it now: a different `versao` is a conflict, and the
 *    new status must be one of ITS `transicoesPermitidas` (the browser's list is not trusted).
 *    This read also decides the free text: the reason is required when reopening and dropped
 *    otherwise; the protocol is never sent when the demanda has one, and is required for
 *    "Em andamento" when it has none;
 * 4. the change, with the `versao` the user saw. It is sent once; when it ends with an unknown
 *    outcome (`resultadoIncerto`) the screen is refreshed and the user is asked to check (WD7).
 *
 * Messages are app-owned pt-BR text chosen by the failure kind; the server's text, URL,
 * body and token never reach the browser (AC-5, AC-6). The protocol and the reason are never
 * logged, persisted or echoed in the returned state. A failure of the session (401) goes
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

const CAMPOS: readonly CampoSituacao[] = ["status", "numeroProtocolo", "motivo"];

/** Only field names the form owns are accepted from a failure; anything else is generic. */
function camposConhecidos(campos: readonly string[]): CampoSituacao[] {
  return CAMPOS.filter((campo) => campos.includes(campo));
}

/** App text of a refused field: a free-text field left empty is "required", else "invalid". */
function mensagemDoCampo(campo: CampoSituacao, pedido: PedidoSituacao | undefined): string {
  switch (campo) {
    case "status":
      return MSG_STATUS_INVALIDO;
    case "numeroProtocolo":
      return pedido?.protocolo.tipo === "vazio" ? MSG_PROTOCOLO_OBRIGATORIO : MSG_PROTOCOLO_INVALIDO;
    case "motivo":
      return pedido?.motivo.tipo === "vazio" ? MSG_MOTIVO_OBRIGATORIO : MSG_MOTIVO_INVALIDO;
  }
}

function erroGeral(mensagem: string): EstadoSituacao {
  return { tipo: "erro", causa: "geral", mensagem, campos: {} };
}

/** The screen is stale: the page data is refreshed along with this state. */
function erroDeDadosAntigos(mensagem: string): EstadoSituacao {
  return { tipo: "erro", causa: "conflito", mensagem, campos: {} };
}

function erroDeCampos(campos: Partial<Record<CampoSituacao, string>>): EstadoSituacao {
  return { tipo: "erro", causa: "campo", mensagem: MSG_REVISE, campos };
}

function estadoDeFalha(falha: PainelFailure, pedido: PedidoSituacao | undefined): EstadoSituacao {
  switch (falha.tipo) {
    case "naoAutenticado":
      return redirect("/entrar?expirou=1");
    case "conflito":
      if (falha.causa === "protocoloEmUso") {
        return erroDeCampos({ numeroProtocolo: MSG_PROTOCOLO_EM_USO });
      }
      return erroDeDadosAntigos(
        falha.causa === "protocoloDefinido" ? MSG_PROTOCOLO_DEFINIDO : MSG_CONFLITO,
      );
    case "naoEncontrado":
      return erroGeral(MSG_NAO_ENCONTRADA);
    case "requisicaoInvalida": {
      if (falha.causa === "transicaoInvalida") return erroDeDadosAntigos(MSG_TRANSICAO_INVALIDA);
      const campos = camposConhecidos(falha.campos);
      if (campos.length === 0) return erroGeral(mensagemDaFalha(falha));
      return erroDeCampos(
        Object.fromEntries(campos.map((campo) => [campo, mensagemDoCampo(campo, pedido)])),
      );
    }
    default:
      return erroGeral(mensagemDaFalha(falha));
  }
}

/** Whether the failure means the data on screen is no longer true (changed or gone). */
function telaDesatualizada(falha: PainelFailure): boolean {
  switch (falha.tipo) {
    case "conflito":
      // A duplicate protocol is not stale data: the user fixes the value.
      return falha.causa !== "protocoloEmUso";
    case "naoEncontrado":
      return true;
    case "requisicaoInvalida":
      return falha.causa === "transicaoInvalida";
    default:
      return false;
  }
}

export async function alterarSituacao(
  _anterior: EstadoSituacao,
  formData: FormData,
): Promise<EstadoSituacao> {
  // Filled inside the session callback; an object so the assignment is visible to the compiler.
  const lido: { pedido?: PedidoSituacao; semSaida?: string; enviado?: true } = {};

  const resposta = await executarComSessao<DemandaDetalhe>(async ({ repositorio }) => {
    const leitura = lerPedidoSituacao(formData);
    if (!leitura.ok) return falhou({ tipo: "requisicaoInvalida", campos: leitura.campos });
    const { pedido } = leitura;
    lido.pedido = pedido;
    const { demandaId, status, versao, protocolo, motivo } = pedido;

    const atual = await repositorio.demanda(demandaId);
    if (!atual.ok) return atual;
    if (atual.valor.versao !== versao) return falhou({ tipo: "conflito" });
    if (atual.valor.transicoesPermitidas.length === 0) {
      // No way out: say so instead of the generic "invalid status".
      lido.semSaida = estaEncerrada(atual.valor) ? MSG_ENCERRADA : MSG_SEM_OPCOES;
      return falhou({ tipo: "requisicaoInvalida", campos: ["status"] });
    }
    if (!atual.valor.transicoesPermitidas.includes(status)) {
      return falhou({ tipo: "requisicaoInvalida", campos: ["status"] });
    }

    const semProtocolo = atual.valor.numeroProtocolo === undefined;
    // By status only (AC-5): `encerradoEm` on an open status is not a reopening, and the
    // backend refuses a reason there.
    const reabertura = reabre(STATUS_ENCERRADOS.includes(atual.valor.status), status);
    const recusados: CampoSituacao[] = [];
    if (
      semProtocolo &&
      (protocolo.tipo === "invalido" || (protocolo.tipo === "vazio" && status === "EM_ANDAMENTO"))
    ) {
      recusados.push("numeroProtocolo");
    }
    if (reabertura && motivo.tipo !== "valido") recusados.push("motivo");
    if (recusados.length > 0) return falhou({ tipo: "requisicaoInvalida", campos: recusados });

    // Built field by field: text that does not apply to this change is dropped.
    lido.enviado = true;
    return repositorio.alterarSituacao({
      demandaId,
      status,
      versao,
      ...(semProtocolo && protocolo.tipo === "valido" ? { numeroProtocolo: protocolo.valor } : {}),
      ...(reabertura && motivo.tipo === "valido" ? { motivo: motivo.valor } : {}),
    });
  });

  const demandaId = lido.pedido?.demandaId;
  if (resposta.ok) {
    if (demandaId !== undefined) revalidarDemanda(demandaId);
    return {
      tipo: "sucesso",
      status: resposta.valor.status,
      mensagem: mensagemDeSucesso(rotuloSituacao(resposta.valor.status)),
    };
  }

  // Sent, and nobody knows whether it was applied: refresh and say so; never resend.
  if (demandaId !== undefined && lido.enviado && resultadoIncerto(resposta.falha)) {
    revalidarDemanda(demandaId);
    return erroGeral(MENSAGEM_RESULTADO_INCERTO);
  }

  // The data on screen is stale: refresh it so the user sees the truth.
  if (
    demandaId !== undefined &&
    (lido.semSaida !== undefined || telaDesatualizada(resposta.falha))
  ) {
    revalidarDemanda(demandaId);
  }
  if (lido.semSaida !== undefined) return erroGeral(lido.semSaida);
  return estadoDeFalha(resposta.falha, lido.pedido);
}
