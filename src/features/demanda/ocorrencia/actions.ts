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
  type Resultado,
} from "@/server/api/falhas";
import type { DemandaDetalhe, ResultadoCategoria } from "@/server/painel/dominio";
import type { PainelRepositorio } from "@/server/painel/portas";
import { executarComSessao } from "@/server/session/dal";

import { estaEncerrada } from "../CabecalhoDemanda";
import {
  mensagemDeCategoria,
  mensagemDeSeparar,
  MSG_CATEGORIA_ATUAL,
  MSG_CATEGORIA_INVALIDA,
  MSG_CONFLITO,
  MSG_ENCERRADA,
  MSG_NAO_ENCONTRADA,
  MSG_OCORRENCIA_AUSENTE,
  MSG_REVISE,
  MSG_UNICA,
  type EstadoOcorrencia,
} from "./estado";
import {
  lerPedidoCategoria,
  lerPedidoSeparar,
  type LeituraOcorrencia,
  type PedidoOcorrencia,
} from "./validacao";

/**
 * "Separar em nova demanda" and "Corrigir categoria" of one occurrence (spec AC-23, AC-24,
 * T13). Same order as `alterarSituacao` and `unirDemandas`, on purpose:
 *
 * 1. the session (DAL): without a valid one nothing else runs and the backend is not called;
 * 2. the input, with own code (`validacao.ts`): ids, version, category;
 * 3. the demanda as the repository has it now: a different `versao` is a conflict (checked
 *    first, so stale data never reads as another error) and it must be open. A split also needs
 *    at least two occurrences (A12); a category change needs a category of the repository's list
 *    that differs from the current one;
 * 4. the change. The port carries the occurrence, the `demandaId` and the `versao` the user saw
 *    (and the category). The pre-checks above are UX: the backend is the atomic authority and
 *    refuses an occurrence that is not in `demandaId` (`docs/API_CONTRACT.md`, "Mutations").
 *    It is sent once; when it ends with an unknown outcome (`resultadoIncerto`) the screen is
 *    refreshed and the user is asked to check (WD7).
 *
 * Messages are app-owned pt-BR text chosen by the failure kind. A session failure (401) goes
 * to `/entrar?expirou=1`. A repository that throws is not swallowed: it reaches `error.tsx`.
 * Cache: no `"use cache"` data of the manager exists, so `revalidatePath` refreshes the detail
 * (and the new demanda), the queue and, through the root layout, the menu counters.
 */

/** `ausente` and `categoriaRecusada` are answers of the change itself, not of the pre-checks. */
type Motivo =
  | "encerrada"
  | "unica"
  | "ausente"
  | "demandaAusente"
  | "categoriaInvalida"
  | "categoriaRecusada"
  | "categoriaAtual";

/** `enviado`: the change itself was called, so its failure may hide an applied change. */
type Lido = { demandaId?: number; categoriaNome?: string; motivo?: Motivo; enviado?: true };

function revalidarDemanda(demandaId: number, novaId?: number): void {
  revalidatePath(`/demandas/${demandaId}`);
  if (novaId !== undefined) revalidatePath(`/demandas/${novaId}`);
  revalidatePath("/demandas");
  revalidatePath("/", "layout");
}

/** The receiving demanda (existing or new) is not known to the port: refresh every detail too. */
function revalidarCategoria(demandaId: number): void {
  revalidarDemanda(demandaId);
  revalidatePath("/demandas/[id]", "page");
}

function motivoDeFalha(motivo: Motivo): EstadoOcorrencia {
  switch (motivo) {
    case "encerrada":
      return { tipo: "erro", causa: "geral", mensagem: MSG_ENCERRADA, campos: {} };
    case "unica":
      return { tipo: "erro", causa: "geral", mensagem: MSG_UNICA, campos: {} };
    case "ausente":
      return { tipo: "erro", causa: "geral", mensagem: MSG_OCORRENCIA_AUSENTE, campos: {} };
    case "demandaAusente":
      return { tipo: "erro", causa: "geral", mensagem: MSG_NAO_ENCONTRADA, campos: {} };
    case "categoriaInvalida":
    case "categoriaRecusada":
      return {
        tipo: "erro",
        causa: "campo",
        mensagem: MSG_REVISE,
        campos: { categoriaId: MSG_CATEGORIA_INVALIDA },
      };
    case "categoriaAtual":
      return {
        tipo: "erro",
        causa: "campo",
        mensagem: MSG_REVISE,
        campos: { categoriaId: MSG_CATEGORIA_ATUAL },
      };
  }
}

function estadoDeFalha(falha: PainelFailure, motivo: Motivo | undefined): EstadoOcorrencia {
  if (motivo !== undefined) return motivoDeFalha(motivo);
  switch (falha.tipo) {
    case "naoAutenticado":
      return redirect("/entrar?expirou=1");
    case "conflito":
      if (falha.causa === "demandaEncerrada") return motivoDeFalha("encerrada");
      if (falha.causa === "ocorrenciaUnica") return motivoDeFalha("unica");
      return { tipo: "erro", causa: "conflito", mensagem: MSG_CONFLITO, campos: {} };
    case "requisicaoInvalida":
      // Only the field the form owns is accepted from a failure; anything else is generic.
      if (falha.campos.includes("categoriaId")) return motivoDeFalha("categoriaInvalida");
      return { tipo: "erro", causa: "geral", mensagem: mensagemDaFalha(falha), campos: {} };
    default:
      return { tipo: "erro", causa: "geral", mensagem: mensagemDaFalha(falha), campos: {} };
  }
}

/**
 * Step 3: the demanda now, its version, open state (and, for a split, that it has two or more
 * occurrences). Order: version, then closed, then the rest.
 */
async function conferirDemanda(
  repositorio: PainelRepositorio,
  pedido: PedidoOcorrencia,
  lido: Lido,
  opcoes: { exigeVarias: boolean },
): Promise<Resultado<DemandaDetalhe>> {
  const demanda = await repositorio.demanda(pedido.demandaId);
  if (!demanda.ok) {
    if (demanda.falha.tipo === "naoEncontrado") lido.motivo = "demandaAusente";
    return demanda;
  }
  if (demanda.valor.versao !== pedido.versao) return falhou({ tipo: "conflito" });
  if (estaEncerrada(demanda.valor)) {
    lido.motivo = "encerrada";
    return falhou({ tipo: "requisicaoInvalida", campos: [] });
  }
  if (opcoes.exigeVarias && demanda.valor.totalOcorrencias < 2) {
    lido.motivo = "unica";
    return falhou({ tipo: "requisicaoInvalida", campos: [] });
  }
  return demanda;
}

/** Notes what a failure of the change itself means for this occurrence and this form. */
function anotarRecusa<T>(resposta: Resultado<T>, lido: Lido): Resultado<T> {
  if (resposta.ok) return resposta;
  const { falha } = resposta;
  if (falha.tipo === "naoEncontrado") lido.motivo = "ausente";
  if (falha.tipo === "requisicaoInvalida" && falha.campos.includes("categoriaId")) {
    lido.motivo = "categoriaRecusada";
  }
  return resposta;
}

/** The data on screen is stale (changed, closed, gone): refresh it so the user sees the truth. */
function precisaAtualizar(lido: Lido, falha: PainelFailure): boolean {
  return (
    lido.motivo === "encerrada" ||
    lido.motivo === "unica" ||
    lido.motivo === "ausente" ||
    lido.motivo === "demandaAusente" ||
    // The category list on screen no longer matches the backend's.
    lido.motivo === "categoriaRecusada" ||
    // Includes the closed demanda and the only occurrence answered by the change.
    falha.tipo === "conflito"
  );
}

const RESULTADO_INCERTO: EstadoOcorrencia = {
  tipo: "erro",
  causa: "geral",
  mensagem: MENSAGEM_RESULTADO_INCERTO,
  campos: {},
  incerto: true,
};

function ler<T>(leitura: LeituraOcorrencia<T>): Resultado<T> {
  return leitura.ok
    ? ok(leitura.pedido)
    : falhou({ tipo: "requisicaoInvalida", campos: leitura.campos });
}

export async function separarOcorrencia(
  _anterior: EstadoOcorrencia,
  formData: FormData,
): Promise<EstadoOcorrencia> {
  // Filled inside the session callback; an object so the assignment is visible to the compiler.
  const lido: Lido = {};

  const resposta = await executarComSessao<{ demandaNovaId: number }>(async ({ repositorio }) => {
    const leitura = ler(lerPedidoSeparar(formData));
    if (!leitura.ok) return leitura;
    const pedido = leitura.valor;
    lido.demandaId = pedido.demandaId;

    const conferida = await conferirDemanda(repositorio, pedido, lido, { exigeVarias: true });
    if (!conferida.ok) return conferida;

    const { ocorrenciaId, demandaId, versao } = pedido;
    lido.enviado = true;
    return anotarRecusa(await repositorio.separar({ ocorrenciaId, demandaId, versao }), lido);
  });

  if (resposta.ok) {
    if (lido.demandaId !== undefined) revalidarDemanda(lido.demandaId, resposta.valor.demandaNovaId);
    return {
      tipo: "sucesso",
      mensagem: mensagemDeSeparar(resposta.valor.demandaNovaId),
      demandaNovaId: resposta.valor.demandaNovaId,
    };
  }

  // Sent, and nobody knows whether it was applied: refresh and say so; never resend.
  if (lido.demandaId !== undefined && lido.enviado && resultadoIncerto(resposta.falha)) {
    revalidarDemanda(lido.demandaId);
    return RESULTADO_INCERTO;
  }

  if (lido.demandaId !== undefined && precisaAtualizar(lido, resposta.falha)) {
    revalidarDemanda(lido.demandaId);
  }
  return estadoDeFalha(resposta.falha, lido.motivo);
}

export async function corrigirCategoriaOcorrencia(
  _anterior: EstadoOcorrencia,
  formData: FormData,
): Promise<EstadoOcorrencia> {
  const lido: Lido = {};

  const resposta = await executarComSessao<ResultadoCategoria>(async ({ repositorio }) => {
    const leitura = ler(lerPedidoCategoria(formData));
    if (!leitura.ok) return leitura;
    const pedido = leitura.valor;
    lido.demandaId = pedido.demandaId;

    const conferida = await conferirDemanda(repositorio, pedido, lido, { exigeVarias: false });
    if (!conferida.ok) return conferida;

    // The category must be one of the repository's list (the browser's list is not trusted).
    const categorias = await repositorio.categorias();
    if (!categorias.ok) return categorias;
    const escolhida = categorias.valor.find((categoria) => categoria.id === pedido.categoriaId);
    if (escolhida === undefined) {
      lido.motivo = "categoriaInvalida";
      return falhou({ tipo: "requisicaoInvalida", campos: ["categoriaId"] });
    }
    if (escolhida.id === conferida.valor.categoria.id) {
      lido.motivo = "categoriaAtual";
      return falhou({ tipo: "requisicaoInvalida", campos: ["categoriaId"] });
    }
    lido.categoriaNome = escolhida.nome;

    const { ocorrenciaId, demandaId, versao, categoriaId } = pedido;
    lido.enviado = true;
    return anotarRecusa(
      await repositorio.corrigirCategoria({ ocorrenciaId, demandaId, versao, categoriaId }),
      lido,
    );
  });

  if (resposta.ok) {
    if (lido.demandaId !== undefined) revalidarCategoria(lido.demandaId);
    return {
      tipo: "sucesso",
      mensagem: mensagemDeCategoria(lido.categoriaNome ?? "", resposta.valor.reavaliacao),
    };
  }

  // Sent, and nobody knows whether it was applied: refresh and say so; never resend.
  if (lido.demandaId !== undefined && lido.enviado && resultadoIncerto(resposta.falha)) {
    revalidarCategoria(lido.demandaId);
    return RESULTADO_INCERTO;
  }

  if (lido.demandaId !== undefined && precisaAtualizar(lido, resposta.falha)) {
    revalidarDemanda(lido.demandaId);
  }
  return estadoDeFalha(resposta.falha, lido.motivo);
}
