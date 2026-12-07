import { redirect } from "next/navigation";

import { DemoBanner } from "@/features/shell/DemoBanner";
import { PaginaErroDeConfiguracao } from "@/features/shell/ErroDeConfiguracao";
import { obterPainel } from "@/server/painel/repositorio";
import { lerSessaoPainel } from "@/server/session/dal";
import { MarcaRepara } from "@/ui/MarcaRepara";

import { AvisoSessaoExpirada } from "./AvisoSessaoExpirada";
import { FormularioEntrar } from "./FormularioEntrar";
import { MapaDaEntrada } from "./MapaDaEntrada";

export type ParametrosDeEntrar = {
  expirou?: string | string[];
};

/**
 * Entrar screen (spec AC-18, AC-19, AC-1, AC-2). A valid session goes straight to
 * `/demandas` with nothing rendered. An invalid environment shows the
 * configuration error page. The demo banner exists only in demo mode. Sign-in is by e-mail and
 * password (access by invitation, ADR-021).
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

  return (
    <>
      <DemoBanner modo={painel.modo} />
      <main className="flex min-h-screen flex-col bg-white lg:flex-row">
        <PainelDaMarca />

        <div className="order-1 flex flex-1 flex-col justify-center gap-7 px-8 py-12 lg:order-2 lg:w-[600px] lg:flex-none lg:px-[88px] lg:py-14">
          {/* Brand above the action, as on the app's entry screen: the positive mark on white. */}
          <div className="mb-3 flex items-center gap-3">
            <MarcaRepara size={40} />
            <span className="text-[24px] font-extrabold tracking-[-0.03em] text-ink">Repara</span>
          </div>

          <div className="flex flex-col gap-2">
            <h1 className="text-[36px] leading-[1.1] font-extrabold tracking-[-0.03em] text-ink">Entrar</h1>
            <p className="text-[15.5px] leading-[1.5] text-ink-2">Use a conta institucional cadastrada.</p>
          </div>

          {sessaoExpirou ? <AvisoSessaoExpirada /> : null}

          <FormularioEntrar modo={painel.modo} />
        </div>
      </main>
    </>
  );
}

/**
 * Art panel (design "Entrar · com o mapa do app"): `brand-deep` with the app's illustrated map
 * bleeding from the top and fading into the green, then the product line and one paragraph at the
 * bottom. The logo lives in the form column. Left half on wide viewports, below the form on narrow
 * ones.
 */
function PainelDaMarca() {
  return (
    <div className="relative order-2 flex min-h-[460px] flex-col justify-end overflow-hidden bg-brand-deep px-8 py-12 text-white lg:order-1 lg:min-h-0 lg:flex-1 lg:px-16 lg:py-14">
      <MapaDaEntrada />

      <div className="relative flex max-w-[540px] flex-col gap-3.5">
        <p className="text-[40px] leading-[1.08] font-extrabold tracking-[-0.03em] text-balance">
          Os relatos da cidade, em uma fila só.
        </p>
        <p className="text-[17px] leading-[1.55] text-white/80">
          Cada demanda reúne os relatos independentes do mesmo problema, com fotos e localização.
        </p>
      </div>
    </div>
  );
}
