import type { ErroDeConfiguracaoPainel } from "@/server/painel/erro-configuracao";

/**
 * Configuration error page (spec AC-1). It shows the app-owned pt-BR text and
 * variable NAMES from `descreverErroDeConfiguracao`, never a value, a stack trace
 * or the original error. A Server Component renders it (an `error.tsx` boundary
 * would receive a masked error in production).
 */
export function PaginaErroDeConfiguracao({ erro }: { erro: ErroDeConfiguracaoPainel }) {
  return (
    <main className="mx-auto max-w-xl p-8">
      <h1 className="text-[30px] font-extrabold tracking-[-0.03em] text-ink">
        {erro.titulo}
      </h1>
      <p className="mt-3 text-[15px] text-ink-2">{erro.mensagem}</p>
      {erro.detalhes.length > 0 ? (
        <ul className="mt-6 space-y-3">
          {erro.detalhes.map((detalhe) => (
            <li
              key={detalhe.variavel}
              className="rounded-14 bg-white p-4 text-sm text-ink shadow-[inset_0_0_0_1px_var(--color-line)]"
            >
              <code className="font-bold">{detalhe.variavel}</code>
              <span className="block text-ink-2">{detalhe.mensagem}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </main>
  );
}
