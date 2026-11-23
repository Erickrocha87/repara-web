import { RecarregarPagina } from "./RecarregarPagina";

/**
 * Screens for the two session failures that are not a redirect. Rendered by a
 * Server Component (see `sessao-ou-tela.tsx`): an `error.tsx` boundary would only
 * receive a masked error in production (RSC drops `message` and `name`).
 * App-owned pt-BR text only.
 */

export const MSG_ACESSO_NEGADO = "Você não tem permissão para esta ação.";
export const MSG_SESSAO_INDISPONIVEL = "Não foi possível conferir sua sessão agora.";

export function TelaAcessoNegado() {
  return (
    <main className="mx-auto max-w-xl p-8">
      <div role="alert">
        <h1 className="text-[28px] font-extrabold tracking-[-0.03em] text-ink">
          {MSG_ACESSO_NEGADO}
        </h1>
      </div>
    </main>
  );
}

export function TelaSessaoIndisponivel() {
  return (
    <main className="mx-auto max-w-xl p-8">
      <div role="alert" className="space-y-4">
        <h1 className="text-[28px] font-extrabold tracking-[-0.03em] text-ink">
          {MSG_SESSAO_INDISPONIVEL}
        </h1>
        <RecarregarPagina />
      </div>
    </main>
  );
}
