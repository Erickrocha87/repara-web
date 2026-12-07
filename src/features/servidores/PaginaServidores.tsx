import { ErroDaDemanda } from "@/features/demanda/ErroDaDemanda";
import { TelaSoAdministradores } from "@/features/shell/TelasDeFalhaDeSessao";
import { sessaoOuTela } from "@/features/shell/sessao-ou-tela";
import { mensagemDaFalha } from "@/server/api/falhas";
import { ehAdministrador } from "@/server/session/dal";

import { AreaServidores } from "./AreaServidores";

/**
 * Staff administration, `/admin/servidores` (spec AC-21, PW5). Server Component mounted by the
 * page behind Suspense (`cacheComponents`). It calls the DAL itself (`sessaoOuTela`: a layout is
 * not re-rendered on client navigations) and then checks the ROLE: anyone who is not an
 * administrator gets the "no permission" screen and the list is never requested (the backend
 * would answer `403` anyway). A backend 401 shows "Entrar novamente"; other failures show
 * app-owned text. A repository that throws goes to `error.tsx`.
 *
 * Only display data goes to the Client Component: the rows (each carries `eu`, the backend's
 * marker of the manager's own row). No token, no repository.
 */
export async function PaginaServidores() {
  const resultado = await sessaoOuTela();
  if (!resultado.ok) return resultado.tela;
  const { gestor, administracao } = resultado.sessao;
  if (!ehAdministrador(gestor)) return <TelaSoAdministradores />;

  const lista = await administracao().listar();
  return (
    <main className="flex flex-col gap-6 px-10 pt-7 pb-10">
      <h1 className="text-[30px] leading-[1.15] font-extrabold tracking-[-0.03em] text-ink">Servidores</h1>
      {lista.ok ? (
        <AreaServidores servidores={lista.valor} />
      ) : (
        <ErroDaDemanda
          titulo="Não foi possível carregar os servidores."
          mensagem={mensagemDaFalha(lista.falha)}
          reentrar={lista.falha.tipo === "naoAutenticado"}
        />
      )}
    </main>
  );
}
