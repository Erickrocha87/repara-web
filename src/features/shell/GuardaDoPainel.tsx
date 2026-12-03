import type { ReactNode } from "react";

import { NOME_ORGAO_PADRAO, obterConfig } from "@/server/config";
import { lerSessaoPainel } from "@/server/session/dal";

import { DemoBanner } from "./DemoBanner";
import { PaginaErroDeConfiguracao } from "./ErroDeConfiguracao";
import { SairButton } from "./SairButton";
import { sessaoOuTela } from "./sessao-ou-tela";
import { Sidebar } from "./Sidebar";

/**
 * Root of every panel page (mounted by `app/(painel)/layout.tsx`). It renders the
 * configuration error page (AC-1), or checks the session (redirect to `/entrar`
 * when dead) and shows the demo banner (AC-2) and the shell: side bar plus the
 * page. A failure that is not a redirect (no permission, session unavailable)
 * shows its screen with "Sair", so a user with the wrong role is never trapped.
 * Pages still call `sessaoOuTela()` themselves: a layout does not re-render on
 * every navigation, so it is never the only check.
 */
export async function GuardaDoPainel({ children }: { children: ReactNode }) {
  const lida = await lerSessaoPainel();
  if (!lida.ok && lida.falha.motivo === "configuracao") {
    return <PaginaErroDeConfiguracao erro={lida.falha.erro} />;
  }
  const resultado = await sessaoOuTela();
  if (!resultado.ok) {
    return (
      <>
        {resultado.tela}
        <div className="mx-auto max-w-xl px-8 pb-8">
          <SairButton />
        </div>
      </>
    );
  }
  const { gestor, modo, repositorio } = resultado.sessao;
  let orgao = NOME_ORGAO_PADRAO;
  try {
    orgao = obterConfig().nomeOrgao;
  } catch {
    // Validated above (lerSessaoPainel); an unreadable config only loses the agency name here.
  }
  return (
    <>
      <DemoBanner modo={modo} />
      <div className="flex min-h-screen">
        {/* Only name and role cross into the tree: never the session or its token. */}
        <Sidebar
          gestor={{ nome: gestor.nome, papel: gestor.papel }}
          repositorio={repositorio}
          orgao={orgao}
        />
        <div className="min-w-0 flex-1">{children}</div>
      </div>
    </>
  );
}
