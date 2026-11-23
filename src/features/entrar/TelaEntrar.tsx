import { redirect } from "next/navigation";

import { DemoBanner } from "@/features/shell/DemoBanner";
import { PaginaErroDeConfiguracao } from "@/features/shell/ErroDeConfiguracao";
import { obterPainel } from "@/server/painel/repositorio";
import { lerSessaoPainel } from "@/server/session/dal";
import { Panel } from "@/ui/Panel";

import { FormularioEntrar } from "./FormularioEntrar";

export type ParametrosDeEntrar = { expirou?: string | string[] };

/**
 * Entrar screen (spec AC-11, AC-12, AC-1, AC-2). A valid session goes straight to
 * `/demandas` with nothing rendered. An invalid environment shows the
 * configuration error page. The demo banner and the demo credentials hint exist
 * only in demo mode, and the hint comes from the panel port (`credenciaisDemo`),
 * never from the demo module (AC-2).
 */
export async function TelaEntrar({
  searchParams,
}: {
  searchParams: Promise<ParametrosDeEntrar>;
}) {
  const { expirou } = await searchParams;
  const sessao = await lerSessaoPainel(); // reads cookies first (obterPainel contract)
  if (sessao.ok) redirect("/demandas");
  if (sessao.falha.motivo === "configuracao") {
    return <PaginaErroDeConfiguracao erro={sessao.falha.erro} />;
  }

  const painel = await obterPainel();
  const sessaoExpirou = (Array.isArray(expirou) ? expirou[0] : expirou) === "1";
  const demo = painel.modo === "demo" ? painel.credenciaisDemo : undefined;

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
          <FormularioEntrar />
        </Panel>
        {demo ? (
          <p className="text-[13.5px] text-ink-3">
            Demonstração: use <strong>{demo.email}</strong> e a senha <strong>{demo.senha}</strong>.
          </p>
        ) : null}
      </main>
    </>
  );
}
