import { unstable_rethrow } from "next/navigation";
import type { ReactNode } from "react";

import {
  AcessoNegadoError,
  getGestorAtual,
  SessaoIndisponivelError,
  type SessaoPainel,
} from "@/server/session/dal";

import { TelaAcessoNegado, TelaSessaoIndisponivel } from "./TelasDeFalhaDeSessao";

export type SessaoOuTela =
  | { ok: true; sessao: SessaoPainel }
  | { ok: false; tela: ReactNode };

/**
 * Calls the DAL (`getGestorAtual`) and turns its two non-redirect failures into
 * pt-BR screens, because errors thrown during an RSC render reach an error
 * boundary masked in production. `redirect()` and `notFound()` (and the framework's
 * request-time bailouts) are rethrown untouched with `unstable_rethrow`; any other
 * error is rethrown too. Pages and the layout guard call this, so the DAL check
 * still runs in every page (a layout is not re-rendered on client navigations).
 */
export async function sessaoOuTela(): Promise<SessaoOuTela> {
  try {
    return { ok: true, sessao: await getGestorAtual() };
  } catch (erro) {
    unstable_rethrow(erro);
    if (erro instanceof AcessoNegadoError) return { ok: false, tela: <TelaAcessoNegado /> };
    if (erro instanceof SessaoIndisponivelError) {
      return { ok: false, tela: <TelaSessaoIndisponivel /> };
    }
    throw erro;
  }
}
