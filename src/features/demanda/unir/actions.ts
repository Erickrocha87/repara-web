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
import type { DemandaDetalhe } from "@/server/painel/dominio";
import { executarComoAdministrador } from "@/server/session/dal";

import { estaEncerrada } from "../CabecalhoDemanda";
import { lerIdDemanda } from "../parametros";
import {
  mensagemDeSucesso,
  MSG_BUSCA_INVALIDA,
  MSG_CONFIRME,
  MSG_CONFLITO,
  MSG_ENCERRADA,
  MSG_INDISPONIVEL,
  MSG_NAO_ENCONTRADA,
  MSG_ORIGEM_INDISPONIVEL,
  MSG_ORIGEM_INVALIDA,
  MSG_REVISE,
  MSG_SO_ADMIN,
  MSG_UMA_ENCERRADA,
  type CandidataVista,
  type EstadoUniao,
  type ResultadoBusca,
} from "./estado";
import { bloqueioDeUniao, mensagemDeBloqueio, podeInverter } from "./regra";
import { lerBusca, lerPedidoUniao } from "./validacao";

/**
 * "Unir demandas" (WD6 AC-6). Same order as `alterarSituacao`, on purpose; the first refusal
 * is the answer:
 *
 * 1. the session AND the role (`executarComoAdministrador`, WD6 AC-5): without a valid
 *    administrator session nothing else runs and the repository is not called (a forged action
 *    gets `MSG_SO_ADMIN`). The backend's `403` stays the authority;
 * 2. the input, with own code (`lerPedidoUniao`): ids, both versions, no merge into itself,
 *    and the confirmation that the union cannot be undone;
 * 3. the surviving demanda as the repository has it now: it must exist, match the `versao`
 *    the user saw (otherwise a conflict) and be open;
 * 4. the candidates the repository offers for it now (same search text as the list on screen):
 *    the chosen id must be listed, with the same category (the browser's list is not trusted)
 *    and the `versaoOrigem` the user saw;
 * 5. the panel guard (`bloqueioDeUniao`, a product rule, not a security boundary) on both
 *    fresh reads;
 * 6. the merge, with both versions taken from the form. It is sent once; when it ends with an
 *    unknown outcome (`resultadoIncerto`) the screen is stale for this purpose (WD7).
 *
 * The pre-checks are UX; the backend is the atomic authority (`docs/API_CONTRACT.md`,
 * "Mutations"). Messages are app-owned pt-BR text chosen by the failure kind. A session failure
 * (401) goes to `/entrar?expirou=1`. A repository that throws is not swallowed: it reaches
 * `error.tsx`. When what the user saw is stale (`atualizar`) and on success, both details, the
 * queue and (through the layout) the menu counters are revalidated; on success the page stays on
 * the surviving demanda (the current one).
 */

function revalidarUniao(demandaId: number, origemId?: number): void {
  revalidatePath(`/demandas/${demandaId}`);
  if (origemId !== undefined) revalidatePath(`/demandas/${origemId}`);
  revalidatePath("/demandas");
  revalidatePath("/", "layout");
}

type Recusa = Extract<EstadoUniao, { tipo: "erro" }>;

function erroGeral(mensagem: string): Recusa {
  return { tipo: "erro", causa: "geral", mensagem, campos: {} };
}

function erroDaEscolha(mensagem: string): Recusa {
  return { tipo: "erro", causa: "campo", mensagem: MSG_REVISE, campos: { origemId: mensagem } };
}

const SEM_CONFIRMACAO: Recusa = {
  tipo: "erro",
  causa: "campo",
  mensagem: MSG_REVISE,
  campos: { confirmacao: MSG_CONFIRME },
};

const CONFLITO: Recusa = { tipo: "erro", causa: "conflito", mensagem: MSG_CONFLITO, campos: {} };

/** What the user saw is stale (changed, closed or gone): it is refreshed so they see the truth. */
function desatualizada(recusa: Recusa): Recusa {
  return { ...recusa, atualizar: true };
}

/**
 * The failures of the merge itself that mean something on this form (a refusal, or an unknown
 * outcome); `undefined` for any other failure, which is shown as the common text. Only for the
 * answer of the merge: a failure of a read made before it is never an unknown outcome.
 */
function recusaDaUniao(falha: PainelFailure): Recusa | undefined {
  // Sent, and nobody knows whether it was applied: refresh and say so; never resend.
  if (resultadoIncerto(falha)) return desatualizada(erroGeral(MENSAGEM_RESULTADO_INCERTO));
  switch (falha.tipo) {
    case "conflito":
      return desatualizada(
        falha.causa === "demandaEncerrada" ? erroGeral(MSG_UMA_ENCERRADA) : CONFLITO,
      );
    case "naoEncontrado":
      return desatualizada(erroGeral(MSG_INDISPONIVEL));
    case "requisicaoInvalida":
      // Only the field the form owns is accepted from a failure; anything else is generic.
      return falha.campos.includes("origemId")
        ? desatualizada(erroDaEscolha(MSG_ORIGEM_INVALIDA))
        : undefined;
    default:
      return undefined;
  }
}

export async function unirDemandas(
  _anterior: EstadoUniao,
  formData: FormData,
): Promise<EstadoUniao> {
  // Filled inside the session callback; an object so the assignment is visible to the compiler.
  const lido: { demandaId?: number; origemId?: number; recusa?: Recusa } = {};

  const resposta = await executarComoAdministrador<DemandaDetalhe>(async ({ repositorio }) => {
    // The failure only ends the callback: the answer is the recorded refusal.
    const recusar = (recusa: Recusa) => {
      lido.recusa = recusa;
      return falhou({ tipo: "requisicaoInvalida", campos: [] });
    };
    // A 404 on either read is about the surviving demanda.
    const falhaDeLeitura = (falha: PainelFailure) =>
      falha.tipo === "naoEncontrado"
        ? recusar(desatualizada(erroGeral(MSG_NAO_ENCONTRADA)))
        : falhou(falha);

    const leitura = lerPedidoUniao(formData);
    if (!leitura.ok) {
      if (leitura.campos.includes("origemId")) return recusar(erroDaEscolha(MSG_ORIGEM_INVALIDA));
      return recusar(
        leitura.campos.includes("confirmacao") ? SEM_CONFIRMACAO : erroGeral(MSG_REVISE),
      );
    }
    const { pedido, busca } = leitura;
    lido.demandaId = pedido.demandaId;
    lido.origemId = pedido.origemId;

    const destino = await repositorio.demanda(pedido.demandaId);
    if (!destino.ok) return falhaDeLeitura(destino.falha);
    if (destino.valor.versao !== pedido.versao) return recusar(desatualizada(CONFLITO));
    if (estaEncerrada(destino.valor)) {
      return recusar(desatualizada(erroGeral(MSG_ENCERRADA)));
    }

    // The choice must be one the dialog could have offered: a result of the candidates search
    // for the current demanda (the same search text the user saw). A forged id of some other,
    // far-away demanda is refused, and so is one that was closed or merged meanwhile.
    const oferecidas = await repositorio.candidatasUniao(
      pedido.demandaId,
      busca === "" ? undefined : busca,
    );
    if (!oferecidas.ok) return falhaDeLeitura(oferecidas.falha);
    const escolhida = oferecidas.valor.find(
      (candidata) => candidata.demanda.id === pedido.origemId,
    );
    if (
      escolhida === undefined ||
      escolhida.demanda.categoria.id !== destino.valor.categoria.id
    ) {
      return recusar(desatualizada(erroDaEscolha(MSG_ORIGEM_INDISPONIVEL)));
    }
    if (escolhida.versao !== pedido.versaoOrigem) return recusar(desatualizada(CONFLITO));

    // Both versions matched, so what the user saw is current: nothing to refresh.
    const bloqueio = bloqueioDeUniao(destino.valor, escolhida.demanda);
    if (bloqueio !== undefined) {
      const inversa = podeInverter(destino.valor, escolhida.demanda);
      return recusar(erroDaEscolha(mensagemDeBloqueio(bloqueio, pedido.origemId, inversa)));
    }

    const unida = await repositorio.unir(pedido);
    // Returned as it is: the DAL must still see a refused session.
    if (!unida.ok) lido.recusa = recusaDaUniao(unida.falha);
    return unida;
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
    return erroGeral(MSG_REVISE);
  }

  if (lido.recusa !== undefined) {
    if (lido.recusa.atualizar && lido.demandaId !== undefined) {
      revalidarUniao(lido.demandaId, lido.origemId);
    }
    return lido.recusa;
  }
  if (resposta.falha.tipo === "naoAutenticado") return redirect("/entrar?expirou=1");
  if (resposta.falha.tipo === "acessoNegado") return erroGeral(MSG_SO_ADMIN);
  return erroGeral(mensagemDaFalha(resposta.falha));
}

/**
 * Candidates of "Unir demandas" (same category, open, other than the current one, nearest
 * first; the text search is done by the repository, i.e. on the server: protocol or demanda id
 * in api mode). Called by the dialog as a function, so every argument is validated again here;
 * the session and the administrator role come first (WD6 AC-5). Only display fields go back to
 * the browser. The search text is passed to the repository as a separate argument (the HTTP adapter must bind it as a query parameter, never
 * concatenate it: `src/server/painel/README.md`, requirement 13).
 */
export async function buscarCandidatasUniao(
  demandaId: number,
  busca: string,
): Promise<ResultadoBusca> {
  const resposta = await executarComoAdministrador<readonly CandidataVista[]>(async ({ repositorio }) => {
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
            ...(candidata.demanda.numeroProtocolo === undefined
              ? {}
              : { numeroProtocolo: candidata.demanda.numeroProtocolo }),
            versao: candidata.versao,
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
    case "acessoNegado":
      return { tipo: "erro", mensagem: MSG_SO_ADMIN };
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
