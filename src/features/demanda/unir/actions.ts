"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { falhou, mensagemDaFalha, ok, type PainelFailure } from "@/server/api/falhas";
import { executarComSessao } from "@/server/session/dal";

import { estaEncerrada } from "../CabecalhoDemanda";
import { lerIdDemanda } from "../parametros";
import {
  mensagemDeSucesso,
  MSG_BUSCA_INVALIDA,
  MSG_CONFLITO,
  MSG_ENCERRADA,
  MSG_NAO_ENCONTRADA,
  MSG_ORIGEM_ENCERRADA,
  MSG_ORIGEM_INVALIDA,
  MSG_REVISE,
  type CandidataVista,
  type EstadoUniao,
  type ResultadoBusca,
} from "./estado";
import { lerBusca, lerPedidoUniao } from "./validacao";

/**
 * "Unir demandas" (spec AC-22, T12). Same order as `alterarSituacao`, on purpose:
 *
 * 1. the session (DAL): without a valid one nothing else runs and the backend is not called;
 * 2. the input, with own code (`lerPedidoUniao`): ids, version, no merge into itself;
 * 3. BOTH demandas as the repository has them now: the surviving one must exist, match the
 *    `versao` the user saw (otherwise a conflict) and be open; the absorbed one must exist, be
 *    open and have the same category (the browser's candidate list is not trusted), and must be
 *    one of the candidates the repository offers for the current demanda (same search text as
 *    the list on screen), so a forged id outside the offered list is refused;
 * 4. the merge, with the `versao` the user saw. The port (B6) carries one `versao`, the
 *    surviving demanda's; the absorbed one is only re-read here (docs/RELATORIO_DECISOES.md, 20).
 *
 * The pre-checks are UX; the backend must be the atomic authority (B6, T15 requirement 10).
 * Messages are app-owned pt-BR text chosen by the failure kind. A session failure (401) goes
 * to `/entrar?expirou=1`. A repository that throws is not swallowed: it reaches `error.tsx`.
 * On success the page stays on the surviving demanda (the current one); detail, the absorbed
 * demanda's detail, the queue and (through the layout) the menu counters are revalidated.
 */

function revalidarUniao(demandaId: number, origemId?: number): void {
  revalidatePath(`/demandas/${demandaId}`);
  if (origemId !== undefined) revalidatePath(`/demandas/${origemId}`);
  revalidatePath("/demandas");
  revalidatePath("/", "layout");
}

type Motivo = "encerrada" | "origemEncerrada";

function estadoDeFalha(falha: PainelFailure, motivo: Motivo | undefined): EstadoUniao {
  if (motivo === "encerrada") {
    return { tipo: "erro", causa: "geral", mensagem: MSG_ENCERRADA, campos: {} };
  }
  if (motivo === "origemEncerrada") {
    return {
      tipo: "erro",
      causa: "campo",
      mensagem: MSG_REVISE,
      campos: { origemId: MSG_ORIGEM_ENCERRADA },
    };
  }
  switch (falha.tipo) {
    case "naoAutenticado":
      return redirect("/entrar?expirou=1");
    case "conflito":
      return { tipo: "erro", causa: "conflito", mensagem: MSG_CONFLITO, campos: {} };
    case "naoEncontrado":
      return { tipo: "erro", causa: "geral", mensagem: MSG_NAO_ENCONTRADA, campos: {} };
    case "requisicaoInvalida":
      // Only the field the form owns is accepted from a failure; anything else is generic.
      if (falha.campos.includes("origemId")) {
        return {
          tipo: "erro",
          causa: "campo",
          mensagem: MSG_REVISE,
          campos: { origemId: MSG_ORIGEM_INVALIDA },
        };
      }
      return { tipo: "erro", causa: "geral", mensagem: mensagemDaFalha(falha), campos: {} };
    default:
      return { tipo: "erro", causa: "geral", mensagem: mensagemDaFalha(falha), campos: {} };
  }
}

export async function unirDemandas(
  _anterior: EstadoUniao,
  formData: FormData,
): Promise<EstadoUniao> {
  // Filled inside the session callback; an object so the assignment is visible to the compiler.
  const lido: { demandaId?: number; origemId?: number; motivo?: Motivo } = {};

  const resposta = await executarComSessao<void>(async ({ repositorio }) => {
    const leitura = lerPedidoUniao(formData);
    if (!leitura.ok) return falhou({ tipo: "requisicaoInvalida", campos: leitura.campos });
    const { pedido } = leitura;
    lido.demandaId = pedido.demandaId;
    lido.origemId = pedido.origemId;

    const destino = await repositorio.demanda(pedido.demandaId);
    if (!destino.ok) return destino;
    if (destino.valor.versao !== pedido.versao) return falhou({ tipo: "conflito" });
    if (estaEncerrada(destino.valor)) {
      lido.motivo = "encerrada";
      return falhou({ tipo: "requisicaoInvalida", campos: [] });
    }

    const origem = await repositorio.demanda(pedido.origemId);
    if (!origem.ok) {
      // The chosen demanda is gone: a choice problem, not "this demanda was not found".
      return origem.falha.tipo === "naoEncontrado"
        ? falhou({ tipo: "requisicaoInvalida", campos: ["origemId"] })
        : origem;
    }
    if (estaEncerrada(origem.valor)) {
      lido.motivo = "origemEncerrada";
      return falhou({ tipo: "requisicaoInvalida", campos: ["origemId"] });
    }
    if (origem.valor.categoria.id !== destino.valor.categoria.id) {
      return falhou({ tipo: "requisicaoInvalida", campos: ["origemId"] });
    }

    // The choice must be one the dialog could have offered: a result of the candidates search
    // for the current demanda (the same search text the user saw). A forged id of some other,
    // far-away demanda is refused even if it is open and of the same category.
    const oferecidas = await repositorio.candidatasUniao(
      pedido.demandaId,
      leitura.busca === "" ? undefined : leitura.busca,
    );
    if (!oferecidas.ok) return oferecidas;
    if (!oferecidas.valor.some((candidata) => candidata.demanda.id === pedido.origemId)) {
      return falhou({ tipo: "requisicaoInvalida", campos: ["origemId"] });
    }

    return repositorio.unir(pedido);
  });

  if (resposta.ok) {
    if (lido.demandaId !== undefined && lido.origemId !== undefined) {
      revalidarUniao(lido.demandaId, lido.origemId);
      return {
        tipo: "sucesso",
        origemId: lido.origemId,
        mensagem: mensagemDeSucesso(lido.origemId, lido.demandaId),
      };
    }
    // Unreachable: a success always passed the input check. Never report it as a failure of the user.
    return { tipo: "erro", causa: "geral", mensagem: MSG_REVISE, campos: {} };
  }

  // The data on screen is stale (changed, closed or gone): refresh it so the user sees the truth.
  if (
    lido.demandaId !== undefined &&
    (lido.motivo !== undefined ||
      resposta.falha.tipo === "conflito" ||
      resposta.falha.tipo === "naoEncontrado")
  ) {
    revalidarUniao(lido.demandaId, lido.origemId);
  }
  return estadoDeFalha(resposta.falha, lido.motivo);
}

/**
 * Candidates of "Unir demandas" (same category, open, other than the current one, nearest
 * first; text search by address or number done by the repository, i.e. on the server). Called
 * by the dialog as a function, so every argument is validated again here; the session comes
 * first. Only display fields go back to the browser. The search text is passed to the
 * repository as a separate argument (the HTTP adapter must bind it as a query parameter, never
 * concatenate it: `src/server/painel/README.md`, requirement 13).
 */
export async function buscarCandidatasUniao(
  demandaId: number,
  busca: string,
): Promise<ResultadoBusca> {
  const resposta = await executarComSessao<readonly CandidataVista[]>(async ({ repositorio }) => {
    const id = typeof demandaId === "number" ? lerIdDemanda(String(demandaId)) : undefined;
    const texto = lerBusca(busca);
    if (id === undefined) return falhou({ tipo: "requisicaoInvalida", campos: [] });
    if (texto === undefined) return falhou({ tipo: "requisicaoInvalida", campos: ["busca"] });

    const candidatas = await repositorio.candidatasUniao(id, texto === "" ? undefined : texto);
    if (!candidatas.ok) return candidatas;
    return ok(
      candidatas.valor
        // The repository is not trusted to leave the current demanda out.
        .filter((candidata) => candidata.demanda.id !== id)
        .map(
          (candidata): CandidataVista => ({
            id: candidata.demanda.id,
            ...(candidata.demanda.endereco === undefined ? {} : { endereco: candidata.demanda.endereco }),
            distanciaMetros: candidata.distanciaMetros,
            relatos: candidata.demanda.relatos,
            status: candidata.demanda.status,
          }),
        ),
    );
  });

  if (resposta.ok) return { tipo: "ok", candidatas: resposta.valor };

  switch (resposta.falha.tipo) {
    case "naoAutenticado":
      // No `redirect()`: the dialog calls this as a function inside a `try` and would show a
      // thrown redirect as "could not search". The client navigates (see `ResultadoBusca`).
      return { tipo: "sessaoExpirada" };
    case "naoEncontrado":
      return { tipo: "erro", mensagem: MSG_NAO_ENCONTRADA };
    case "requisicaoInvalida":
      return {
        tipo: "erro",
        mensagem: resposta.falha.campos.includes("busca")
          ? MSG_BUSCA_INVALIDA
          : mensagemDaFalha(resposta.falha),
      };
    default:
      return { tipo: "erro", mensagem: mensagemDaFalha(resposta.falha) };
  }
}
