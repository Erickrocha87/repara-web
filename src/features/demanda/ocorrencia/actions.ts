"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { falhou, mensagemDaFalha, ok, type PainelFailure, type Resultado } from "@/server/api/falhas";
import type { DemandaDetalhe } from "@/server/painel/dominio";
import type { PainelRepositorio } from "@/server/painel/portas";
import { executarComSessao } from "@/server/session/dal";

import { estaEncerrada } from "../CabecalhoDemanda";
import {
  MSG_BUSCA_INCOMPLETA,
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
 *    first, so stale data never reads as another error), it must be open, and the occurrence
 *    must belong to it (the port carries no demanda id, so the occurrence is looked up in the
 *    demanda's own listing; an id of another demanda's occurrence is refused). A split also
 *    needs at least two occurrences (A12); a category change needs a category of the
 *    repository's list that differs from the current one;
 * 4. the change. The ports (B7, B8) carry only the occurrence id (and the category), no
 *    `versao`: the pre-checks above are UX and the backend must be the atomic authority
 *    (`src/server/painel/README.md`, requirement 14).
 *
 * Messages are app-owned pt-BR text chosen by the failure kind. A session failure (401) goes
 * to `/entrar?expirou=1`. A repository that throws is not swallowed: it reaches `error.tsx`.
 * Cache: no `"use cache"` data of the manager exists, so `revalidatePath` refreshes the detail
 * (and the new demanda), the queue and, through the root layout, the menu counters.
 */

/** Occurrences are looked up in pages of this size, at most `MAX_PAGINAS_BUSCA` pages. */
const TAMANHO_BUSCA = 50;
const MAX_PAGINAS_BUSCA = 40;

type Motivo =
  | "encerrada"
  | "unica"
  | "ausente"
  | "incompleta"
  | "demandaAusente"
  | "categoriaInvalida"
  | "categoriaAtual";

type Lido = { demandaId?: number; novaId?: number; categoriaNome?: string; motivo?: Motivo };

function revalidarDemanda(demandaId: number, novaId?: number): void {
  revalidatePath(`/demandas/${demandaId}`);
  if (novaId !== undefined) revalidatePath(`/demandas/${novaId}`);
  revalidatePath("/demandas");
  revalidatePath("/", "layout");
}

function motivoDeFalha(motivo: Motivo): EstadoOcorrencia {
  switch (motivo) {
    case "encerrada":
      return { tipo: "erro", causa: "geral", mensagem: MSG_ENCERRADA, campos: {} };
    case "unica":
      return { tipo: "erro", causa: "geral", mensagem: MSG_UNICA, campos: {} };
    case "ausente":
      return { tipo: "erro", causa: "geral", mensagem: MSG_OCORRENCIA_AUSENTE, campos: {} };
    case "incompleta":
      return { tipo: "erro", causa: "geral", mensagem: MSG_BUSCA_INCOMPLETA, campos: {} };
    case "demandaAusente":
      return { tipo: "erro", causa: "geral", mensagem: MSG_NAO_ENCONTRADA, campos: {} };
    case "categoriaInvalida":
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
      return { tipo: "erro", causa: "conflito", mensagem: MSG_CONFLITO, campos: {} };
    case "naoEncontrado":
      // The demanda was read a moment ago: what is gone now is the occurrence (or its category).
      return { tipo: "erro", causa: "geral", mensagem: MSG_OCORRENCIA_AUSENTE, campos: {} };
    case "requisicaoInvalida":
      // Only the field the form owns is accepted from a failure; anything else is generic.
      if (falha.campos.includes("categoriaId")) return motivoDeFalha("categoriaInvalida");
      return { tipo: "erro", causa: "geral", mensagem: mensagemDaFalha(falha), campos: {} };
    default:
      return { tipo: "erro", causa: "geral", mensagem: mensagemDaFalha(falha), campos: {} };
  }
}

type Posse = "dentro" | "fora" | "incompleta";

/**
 * Whether the occurrence is in the demanda's own listing (the port has no lookup by id: a by-id
 * port, or the demanda id in B7/B8, would remove this scan; see RELATORIO_DECISOES, 22).
 *
 * The scan advances by the number of items actually RECEIVED, never by the requested size: a
 * backend may cap the page size below `TAMANHO_BUSCA`. When the first page comes back short
 * while more exist, later pages are asked with that observed size so that page boundaries line
 * up. It ends when everything announced was received or a page is empty ("fora"). Reaching the
 * page cap without an answer is "incompleta": not a verdict on the occurrence.
 */
async function pertenceADemanda(
  repositorio: PainelRepositorio,
  demandaId: number,
  ocorrenciaId: number,
): Promise<Resultado<Posse>> {
  let tamanho = TAMANHO_BUSCA;
  let recebidas = 0;
  for (let pagina = 1; pagina <= MAX_PAGINAS_BUSCA; pagina += 1) {
    const lista = await repositorio.ocorrencias(demandaId, { pagina, tamanho });
    if (!lista.ok) return lista;
    const itens = lista.valor.itens;
    if (itens.some((ocorrencia) => ocorrencia.id === ocorrenciaId)) return ok("dentro");
    if (itens.length === 0) return ok("fora");
    recebidas += itens.length;
    if (recebidas >= lista.valor.total) return ok("fora");
    if (pagina === 1 && itens.length < tamanho) tamanho = itens.length;
  }
  return ok("incompleta");
}

/**
 * Step 3, cheap part: the demanda now, its version, open state (and, for a split, that it has
 * two or more occurrences). Order: version, then closed, then the rest.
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

/** Step 3, expensive part (a scan of the listing): runs last, after every cheap check. */
async function conferirPosse(
  repositorio: PainelRepositorio,
  pedido: PedidoOcorrencia,
  lido: Lido,
): Promise<Resultado<void>> {
  const posse = await pertenceADemanda(repositorio, pedido.demandaId, pedido.ocorrenciaId);
  if (!posse.ok) return posse;
  if (posse.valor === "dentro") return ok(undefined);
  lido.motivo = posse.valor === "fora" ? "ausente" : "incompleta";
  return falhou({ tipo: "requisicaoInvalida", campos: [] });
}

/** The data on screen is stale (changed, closed, gone): refresh it so the user sees the truth. */
function precisaAtualizar(lido: Lido, falha: PainelFailure): boolean {
  return (
    lido.motivo === "encerrada" ||
    lido.motivo === "unica" ||
    lido.motivo === "ausente" ||
    lido.motivo === "demandaAusente" ||
    falha.tipo === "conflito" ||
    falha.tipo === "naoEncontrado"
  );
}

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
    const posse = await conferirPosse(repositorio, pedido, lido);
    if (!posse.ok) return posse;

    return repositorio.separar(pedido.ocorrenciaId);
  });

  if (resposta.ok) {
    if (lido.demandaId !== undefined) revalidarDemanda(lido.demandaId, resposta.valor.demandaNovaId);
    return {
      tipo: "sucesso",
      mensagem: mensagemDeSeparar(resposta.valor.demandaNovaId),
      demandaNovaId: resposta.valor.demandaNovaId,
    };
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

  const resposta = await executarComSessao<void>(async ({ repositorio }) => {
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

    // Last, because it is the expensive check (a scan of the demanda's occurrences).
    const posse = await conferirPosse(repositorio, pedido, lido);
    if (!posse.ok) return posse;

    return repositorio.corrigirCategoria(pedido.ocorrenciaId, pedido.categoriaId);
  });

  if (resposta.ok) {
    if (lido.demandaId !== undefined) {
      revalidarDemanda(lido.demandaId);
      // The receiving demanda (existing or new) is not known to the port: refresh every detail.
      revalidatePath("/demandas/[id]", "page");
    }
    return { tipo: "sucesso", mensagem: mensagemDeCategoria(lido.categoriaNome ?? "") };
  }

  if (lido.demandaId !== undefined && precisaAtualizar(lido, resposta.falha)) {
    revalidarDemanda(lido.demandaId);
  }
  return estadoDeFalha(resposta.falha, lido.motivo);
}
