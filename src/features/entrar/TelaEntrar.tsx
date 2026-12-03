import { redirect } from "next/navigation";

import { DemoBanner } from "@/features/shell/DemoBanner";
import { PaginaErroDeConfiguracao } from "@/features/shell/ErroDeConfiguracao";
import { obterPainel } from "@/server/painel/repositorio";
import { lerSessaoPainel } from "@/server/session/dal";
import { MarcaRepara } from "@/ui/MarcaRepara";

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
      <main className="flex min-h-screen bg-white">
        <PainelDaMarca />

        <div className="flex flex-1 flex-col justify-center px-8 py-12 lg:w-[560px] lg:flex-none lg:px-20">
          <div className="flex w-full max-w-[400px] flex-col">
              <div className="flex items-center gap-2.5">
                <MarcaRepara />
                <span className="text-[18px] font-extrabold tracking-[-0.025em] text-ink">Repara</span>
                <span className="text-[14px] text-ink-3">Painel da prefeitura</span>
              </div>

              <h1 className="mt-8 text-[32px] font-extrabold tracking-[-0.03em] text-ink">Entrar</h1>
              <p className="mt-1.5 text-[15px] text-ink-2">
                Use a conta institucional cadastrada.
              </p>

              {sessaoExpirou ? (
                <p role="status" className="mt-5 text-[14.5px] font-semibold text-ink-2">
                  Sua sessão expirou. Entre novamente.
                </p>
              ) : null}

              <div className="mt-8">
                <FormularioEntrar
                  modo={painel.modo}
                  {...(estadoInicial === undefined ? {} : { estadoInicial })}
                />
              </div>
          </div>
        </div>
      </main>
    </>
  );
}

/**
 * Left half of the screen on wide viewports: brand green with a faint street map
 * drawn inline (no image asset) and the product line. Hidden below `lg`.
 */
function PainelDaMarca() {
  return (
    <div className="relative hidden flex-1 overflow-hidden bg-[#ECEFEC] lg:block">
      {/* The design's street drawing (Servidor.dc.html, "map-mini"), scaled to cover. */}
      <svg
        aria-hidden="true"
        focusable="false"
        viewBox="0 0 360 220"
        preserveAspectRatio="xMidYMid slice"
        className="pointer-events-none absolute inset-0 size-full"
      >
        <rect width="360" height="220" fill="#ECEFEC" />
        <path d="M250 0 L360 0 L360 70 C320 60 290 40 250 0Z" fill="#D5E7D7" />
        <g fill="#E3E7E4">
          <rect x="30" y="30" width="60" height="44" rx="4" />
          <rect x="200" y="140" width="70" height="50" rx="4" />
          <rect x="40" y="150" width="56" height="44" rx="4" />
        </g>
        <g stroke="#FFFFFF" strokeWidth="7" fill="none" strokeLinecap="round">
          <path d="M-10 52 L370 30" />
          <path d="M-10 188 L370 170" />
          <path d="M118 -10 L104 230" />
          <path d="M290 -10 L306 230" />
        </g>
        <path d="M-10 118 L370 98" stroke="#DCE1DE" strokeWidth="18" fill="none" />
        <path d="M-10 118 L370 98" stroke="#FFFFFF" strokeWidth="13" fill="none" />
        <path d="M196 -10 L206 230" stroke="#DCE1DE" strokeWidth="16" fill="none" />
        <path d="M196 -10 L206 230" stroke="#FFFFFF" strokeWidth="11" fill="none" />
      </svg>
      <div className="absolute inset-0 bg-[linear-gradient(90deg,rgba(7,92,66,0.9),rgba(7,92,66,0.72))]" />

      <div className="absolute right-16 bottom-16 left-16 flex max-w-[520px] flex-col gap-3.5 text-white">
        <p className="text-[40px] leading-[1.05] font-extrabold tracking-[-0.035em]">
          Os relatos da cidade, organizados em uma fila só.
        </p>
        <p className="text-[16px] leading-[1.55] text-white/85">
          Cada demanda reúne os relatos independentes do mesmo problema, com fotos e localização.
        </p>
      </div>
    </div>
  );
}
