import type { ReactNode } from "react";

import { lerSessaoPainel } from "@/server/session/dal";

import { DemoBanner } from "./DemoBanner";
import { PaginaErroDeConfiguracao } from "./ErroDeConfiguracao";
import { sessaoOuTela } from "./sessao-ou-tela";

/**
 * Root of every panel page (mounted by `app/(painel)/layout.tsx`, T7 adds the
 * sidebar). It renders the configuration error page (AC-1), or checks the
 * session (redirect to `/entrar` when dead) and shows the demo banner (AC-2).
 * Pages still call `getGestorAtual()` themselves: a layout does not re-render on
 * every navigation, so it is never the only check.
 */
export async function GuardaDoPainel({ children }: { children: ReactNode }) {
  const lida = await lerSessaoPainel();
  if (!lida.ok && lida.falha.motivo === "configuracao") {
    return <PaginaErroDeConfiguracao erro={lida.falha.erro} />;
  }
  const resultado = await sessaoOuTela();
  if (!resultado.ok) return resultado.tela;
  return (
    <>
      <DemoBanner modo={resultado.sessao.modo} />
      {children}
    </>
  );
}
