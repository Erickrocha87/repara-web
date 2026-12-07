import { ErroDaDemanda } from "@/features/demanda/ErroDaDemanda";
import { sessaoOuTela } from "@/features/shell/sessao-ou-tela";
import { mensagemDaFalha } from "@/server/api/falhas";
import { LoadingRegion, Skeleton } from "@/ui/Skeleton";

import { FormularioPerfil } from "./FormularioPerfil";

/**
 * "Meu perfil" (`/perfil`): the signed-in manager's own name and photo (backend V19). It calls the
 * DAL itself, then reads the profile. Only display data goes to the Client Component: no token, no
 * port.
 */
export async function PaginaPerfil() {
  const resultado = await sessaoOuTela();
  if (!resultado.ok) return resultado.tela;
  const lido = await resultado.sessao.perfil().perfil();

  return (
    <main className="mx-auto flex w-full max-w-[800px] flex-col gap-6 px-10 pt-7 pb-10">
      <div className="flex flex-col gap-1.5">
        <h1 className="text-[30px] leading-[1.15] font-extrabold tracking-[-0.03em] text-ink">Meu perfil</h1>
        <p className="text-[15.5px] text-ink-2">O nome e a foto aparecem no painel e no histórico das demandas.</p>
      </div>
      {lido.ok ? (
        <FormularioPerfil perfil={lido.valor} />
      ) : (
        <ErroDaDemanda
          titulo="Não foi possível carregar o seu perfil."
          mensagem={mensagemDaFalha(lido.falha)}
          reentrar={lido.falha.tipo === "naoAutenticado"}
        />
      )}
    </main>
  );
}

export function CarregandoPerfil() {
  return (
    <main className="mx-auto flex w-full max-w-[800px] flex-col gap-6 px-10 pt-7 pb-10">
      <LoadingRegion label="Carregando o seu perfil…" className="flex flex-col gap-6">
        <Skeleton className="h-9 w-56 rounded-10" />
        <Skeleton className="h-72 w-full rounded-14" />
      </LoadingRegion>
    </main>
  );
}
