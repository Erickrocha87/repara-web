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
import { executarComoAdministrador } from "@/server/session/dal";

import type { LinkGerado } from "@/server/painel/dominio";

import {
  MSG_CONVITE_CANCELADO,
  MSG_CONVITE_ENVIADO,
  MSG_CONVITE_PARA_COPIAR,
  MSG_DESATIVADO,
  MSG_EMAIL_INVALIDO,
  MSG_ESTADO_MUDOU,
  MSG_JA_AUTORIZADO,
  MSG_NAO_ENCONTRADO,
  MSG_NAO_PODE_DESATIVAR,
  MSG_PAPEL_INVALIDO,
  MSG_REDEFINICAO_ENVIADA,
  MSG_REDEFINICAO_PARA_COPIAR,
  MSG_REVISE,
  type AcaoServidor,
  type EstadoAcaoServidor,
  type EstadoAutorizacao,
  type LinkParaCopiar,
} from "./estado";
import {
  acoesDisponiveis,
  lerAcao,
  lerIdServidor,
  lerPedidoAutorizacao,
} from "./validacao";

/**
 * Staff administration (spec AC-21, PW5; access by invitation, spec 2026-12-04). Same order as the
 * other panel actions, on purpose:
 *
 * 1. the session AND the role (`executarComoAdministrador`): without a valid administrator
 *    session nothing else runs and the backend is not called (a forged action gets `acessoNegado`);
 * 2. the input, with own code (`validacao.ts`): the e-mail rule of the backend, the two roles,
 *    a plain positive integer id;
 * 3. for a row action, a fresh read of the list: an unknown id is "not found", and an action the
 *    row's current state does not allow (own row, last administrator, not pending, …) is refused
 *    (UX only: the backend is the atomic authority and answers `409`); "invite again" takes the
 *    e-mail and role from that list, never from the form;
 * 4. the call, built only from the validated fields (never from the raw form). It is sent once;
 *    when it ends with an unknown outcome (`resultadoIncerto`) the list is refreshed and the
 *    user is asked to check (WD7).
 *
 * Messages are app-owned pt-BR text chosen by the failure type; the e-mail typed or returned is
 * never put in a message. A link comes back only when the backend sent no e-mail; it is handed to
 * the page once (the state of this call) and never stored or logged. A `401` goes to `/entrar?expirou=1`. A repository that throws is not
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

function paraCopiar(gerado: LinkGerado, tipo: LinkParaCopiar["tipo"]): LinkParaCopiar | undefined {
  return gerado.link === undefined
    ? undefined
    : { link: gerado.link, expiraEm: gerado.expiraEm, tipo, nome: gerado.servidor.nome };
}

function sucessoDoLink(gerado: LinkGerado, tipo: LinkParaCopiar["tipo"]) {
  const link = paraCopiar(gerado, tipo);
  const mensagem =
    tipo === "convite"
      ? link === undefined
        ? MSG_CONVITE_ENVIADO
        : MSG_CONVITE_PARA_COPIAR
      : link === undefined
        ? MSG_REDEFINICAO_ENVIADA
        : MSG_REDEFINICAO_PARA_COPIAR;
  return { tipo: "sucesso" as const, mensagem, ...(link === undefined ? {} : { link }) };
}

export async function convidarServidor(
  _anterior: EstadoAutorizacao,
  formData: FormData,
): Promise<EstadoAutorizacao> {
  // Filled inside the session callback: our own field messages (the failure carries names only).
  const lido: { campos?: Readonly<Partial<Record<"email" | "papel", string>>>; enviado?: true } = {};
  const resposta = await executarComoAdministrador(async ({ administracao }) => {
    const leitura = lerPedidoAutorizacao(formData);
    if (!leitura.ok) {
      lido.campos = leitura.campos;
      return falhou({ tipo: "requisicaoInvalida", campos: Object.keys(leitura.campos) });
    }
    const porta = administracao();
    lido.enviado = true;
    return porta.convidar(leitura.pedido);
  });

  if (resposta.ok) {
    revalidar();
    return sucessoDoLink(resposta.valor, "convite");
  }

  const { falha } = resposta;
  // Sent, and nobody knows whether it was applied: refresh and say so; never resend.
  if (lido.enviado && resultadoIncerto(falha)) {
    revalidar();
    return { tipo: "erro", causa: "geral", mensagem: MENSAGEM_RESULTADO_INCERTO, campos: {} };
  }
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

/**
 * One action for every row action confirmed in a dialog: `desativar`, `reenviar` (a new
 * invitation link), `cancelar` (the open invitation), `redefinir` (a new-password link) and
 * `reconvidar` (a deactivated row invited again, with the e-mail and role of the list).
 */
export async function agirSobreServidor(
  _anterior: EstadoAcaoServidor,
  formData: FormData,
): Promise<EstadoAcaoServidor> {
  // Filled inside the session callback.
  const lido: { enviado?: true; acao?: AcaoServidor } = {};
  const resposta = await executarComoAdministrador(
    async ({ administracao }): Promise<Resultado<EstadoAcaoServidor>> => {
      const id = lerIdServidor(formData.get("id"));
      const acao = lerAcao(formData.get("acao"));
      if (id === undefined || acao === undefined) {
        return falhou({ tipo: "requisicaoInvalida", campos: id === undefined ? ["id"] : ["acao"] });
      }
      lido.acao = acao;

      const porta = administracao();
      const lista = await porta.listar();
      if (!lista.ok) return lista;
      const alvo = lista.valor.find((s) => s.id === id);
      if (alvo === undefined) return falhou({ tipo: "naoEncontrado" });
      // Own row, last administrator, wrong state: refused before the call (the backend's 409
      // remains the safety net).
      // Deactivating an already deactivated row goes on: the backend answers it as a no-op (204).
      const jaDesativado = acao === "desativar" && !alvo.ativo;
      if (!jaDesativado && !acoesDisponiveis(lista.valor, alvo).includes(acao)) {
        return falhou({ tipo: "conflito" });
      }

      lido.enviado = true;
      switch (acao) {
        case "desativar": {
          const feito = await porta.desativar(id);
          return feito.ok ? ok({ tipo: "sucesso", mensagem: MSG_DESATIVADO }) : feito;
        }
        case "cancelar": {
          // Deactivating a pending row cancels its links too (backend), and the row leaves the
          // pending ones: what "cancel the invitation" means on this screen.
          const feito = await porta.desativar(id);
          return feito.ok ? ok({ tipo: "sucesso", mensagem: MSG_CONVITE_CANCELADO }) : feito;
        }
        case "reenviar": {
          const feito = await porta.reenviarConvite(id);
          return feito.ok ? ok(sucessoDoLink(feito.valor, "convite")) : feito;
        }
        case "reconvidar": {
          const feito = await porta.convidar({ email: alvo.email, papel: alvo.papel });
          return feito.ok ? ok(sucessoDoLink(feito.valor, "convite")) : feito;
        }
        case "redefinir": {
          const feito = await porta.gerarRedefinicao(id);
          return feito.ok ? ok(sucessoDoLink(feito.valor, "redefinicao")) : feito;
        }
      }
    },
  );

  if (resposta.ok) {
    revalidar();
    return resposta.valor;
  }

  const { falha } = resposta;
  // Sent, and nobody knows whether it was applied: refresh and say so; never resend.
  if (lido.enviado && resultadoIncerto(falha)) {
    revalidar();
    return { tipo: "erro", causa: "geral", mensagem: MENSAGEM_RESULTADO_INCERTO };
  }
  switch (falha.tipo) {
    case "naoAutenticado":
      return redirect("/entrar?expirou=1");
    case "conflito":
      revalidar();
      return {
        tipo: "erro",
        causa: "conflito",
        mensagem: lido.acao === "desativar" ? MSG_NAO_PODE_DESATIVAR : MSG_ESTADO_MUDOU,
      };
    case "naoEncontrado":
      revalidar();
      return { tipo: "erro", causa: "naoEncontrado", mensagem: MSG_NAO_ENCONTRADO };
    default:
      return { tipo: "erro", ...geral(falha) };
  }
}
