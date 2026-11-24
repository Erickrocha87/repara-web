"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { falhou, mensagemDaFalha, ok, type PainelFailure } from "@/server/api/falhas";
import { executarComoAdministrador } from "@/server/session/dal";

import {
  MSG_AUTORIZADO,
  MSG_DESATIVADO,
  MSG_EMAIL_INVALIDO,
  MSG_JA_AUTORIZADO,
  MSG_NAO_ENCONTRADO,
  MSG_NAO_PODE_DESATIVAR,
  MSG_PAPEL_INVALIDO,
  MSG_REATIVADO,
  MSG_REVISE,
  type EstadoAutorizacao,
  type EstadoDesativacao,
} from "./estado";
import {
  ehLinhaDoGestor,
  ehUltimoAdministrador,
  lerIdServidor,
  lerPedidoAutorizacao,
} from "./validacao";

/**
 * Staff administration (spec AC-21, PW5). Same order as the other panel actions, on purpose:
 *
 * 1. the session AND the role (`executarComoAdministrador`): without a valid administrator
 *    session nothing else runs and the backend is not called (a forged action gets `acessoNegado`);
 * 2. the input, with own code (`validacao.ts`): the e-mail rule of the backend, the two roles,
 *    a plain positive integer id;
 * 3. for a deactivation, a fresh read of the list: an unknown id is "not found", the last active
 *    administrator and the caller's own row are refused (UX only: the backend is the atomic
 *    authority and answers `409`; the list does not say which row is the caller's, so the own-row
 *    check goes by a unique name and the backend covers the rest);
 * 4. the call, built only from the validated fields (never from the raw form).
 *
 * Messages are app-owned pt-BR text chosen by the failure type; the e-mail typed or returned is
 * never put in a message. A `401` goes to `/entrar?expirou=1`. A repository that throws is not
 * swallowed: it reaches `error.tsx`. `revalidatePath` refreshes the list after a write and also
 * after a `409` or `404` (the list on screen is stale then).
 */

const CAMINHO = "/admin/servidores";

function revalidar(): void {
  revalidatePath(CAMINHO);
}

function geral(falha: PainelFailure): { causa: "geral"; mensagem: string } {
  return { causa: "geral", mensagem: mensagemDaFalha(falha) };
}

export async function autorizarServidor(
  _anterior: EstadoAutorizacao,
  formData: FormData,
): Promise<EstadoAutorizacao> {
  // Filled inside the session callback: our own field messages (the failure carries names only).
  const lido: { campos?: Readonly<Partial<Record<"email" | "papel", string>>> } = {};
  const resposta = await executarComoAdministrador(async ({ administracao }) => {
    const leitura = lerPedidoAutorizacao(formData);
    if (!leitura.ok) {
      lido.campos = leitura.campos;
      return falhou({ tipo: "requisicaoInvalida", campos: Object.keys(leitura.campos) });
    }
    return administracao().autorizar(leitura.pedido);
  });

  if (resposta.ok) {
    revalidar();
    return { tipo: "sucesso", mensagem: resposta.valor.reativado ? MSG_REATIVADO : MSG_AUTORIZADO };
  }

  const { falha } = resposta;
  switch (falha.tipo) {
    case "naoAutenticado":
      return redirect("/entrar?expirou=1");
    case "conflito":
      revalidar();
      return { tipo: "erro", causa: "conflito", mensagem: MSG_JA_AUTORIZADO, campos: {} };
    case "requisicaoInvalida": {
      if (lido.campos !== undefined) {
        return { tipo: "erro", causa: "campo", mensagem: MSG_REVISE, campos: lido.campos };
      }
      // From the backend: only the fields the form owns are accepted; the text is ours.
      const campos: { email?: string; papel?: string } = {};
      if (falha.campos.includes("email")) campos.email = MSG_EMAIL_INVALIDO;
      if (falha.campos.includes("papel")) campos.papel = MSG_PAPEL_INVALIDO;
      if (campos.email !== undefined || campos.papel !== undefined) {
        return { tipo: "erro", causa: "campo", mensagem: MSG_REVISE, campos };
      }
      return { tipo: "erro", ...geral(falha), campos: {} };
    }
    default:
      return { tipo: "erro", ...geral(falha), campos: {} };
  }
}

export async function desativarServidor(
  _anterior: EstadoDesativacao,
  formData: FormData,
): Promise<EstadoDesativacao> {
  const resposta = await executarComoAdministrador(async ({ administracao, gestor }) => {
    const id = lerIdServidor(formData.get("id"));
    if (id === undefined) return falhou({ tipo: "requisicaoInvalida", campos: ["id"] });

    const porta = administracao();
    const lista = await porta.listar();
    if (!lista.ok) return lista;
    const alvo = lista.valor.find((s) => s.id === id);
    if (alvo === undefined) return falhou({ tipo: "naoEncontrado" });
    if (
      alvo.ativo &&
      (ehLinhaDoGestor(lista.valor, alvo, gestor.nome) || ehUltimoAdministrador(lista.valor, alvo))
    ) {
      return falhou({ tipo: "conflito" });
    }
    const desativado = await porta.desativar(id);
    return desativado.ok ? ok(undefined) : desativado;
  });

  if (resposta.ok) {
    revalidar();
    return { tipo: "sucesso", mensagem: MSG_DESATIVADO };
  }

  const { falha } = resposta;
  switch (falha.tipo) {
    case "naoAutenticado":
      return redirect("/entrar?expirou=1");
    case "conflito":
      revalidar();
      return { tipo: "erro", causa: "conflito", mensagem: MSG_NAO_PODE_DESATIVAR };
    case "naoEncontrado":
      revalidar();
      return { tipo: "erro", causa: "naoEncontrado", mensagem: MSG_NAO_ENCONTRADO };
    default:
      return { tipo: "erro", ...geral(falha) };
  }
}
