import { redirect } from "next/navigation";

import { DemoBanner } from "@/features/shell/DemoBanner";
import { PaginaErroDeConfiguracao } from "@/features/shell/ErroDeConfiguracao";
import { obterPainel } from "@/server/painel/repositorio";
import { lerSessaoPainel } from "@/server/session/dal";
import { Panel } from "@/ui/Panel";

import { erroDaUrl } from "./estado";
import { FormularioEntrar } from "./FormularioEntrar";

export type ParametrosDeEntrar = {
  expirou?: string | string[];
  /** Cause of a failed Google sign-in (closed set, see `estado.ts`). */
  erro?: string | string[];
  /** Seconds to wait, only with `erro=limite`. */
  espera?: string | string[];
};

/**
 * Entrar screen (spec AC-18, AC-19, AC-1, AC-2). A valid session goes straight to
 * `/demandas` with nothing rendered. An invalid environment shows the
 * configuration error page. The demo banner exists only in demo mode. A failed
 * Google round trip comes back as `?erro=<cause>`; only the closed set of causes is
 * read and the text is always app-owned.
 */
export async function TelaEntrar({
  searchParams,
}: {
  searchParams: Promise<ParametrosDeEntrar>;
}) {
  const { expirou, erro, espera } = await searchParams;
  const sessao = await lerSessaoPainel(); // reads cookies first (obterPainel contract)
  if (sessao.ok) redirect("/demandas");
  if (sessao.falha.motivo === "configuracao") {
    return <PaginaErroDeConfiguracao erro={sessao.falha.erro} />;
  }

  const painel = await obterPainel();
  const sessaoExpirou = (Array.isArray(expirou) ? expirou[0] : expirou) === "1";
  const estadoInicial = erroDaUrl(erro, espera);

  return (
    <>
      <DemoBanner modo={painel.modo} />
      <main className="mx-auto flex min-h-[80vh] max-w-md flex-col justify-center gap-4 p-6">
        <h1 className="text-[28px] font-extrabold tracking-[-0.03em] text-ink">
          Entrar no painel
        </h1>
        {sessaoExpirou ? (
          <p role="status" className="text-[14.5px] font-semibold text-ink-2">
            Sua sessão expirou. Entre novamente.
          </p>
        ) : null}
        <Panel>
          <FormularioEntrar
            modo={painel.modo}
            {...(estadoInicial === undefined ? {} : { estadoInicial })}
          />
        </Panel>
      </main>
    </>
  );
}
