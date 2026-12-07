/** One step of the top bar's trail: a link, or the current page (`href` absent). */
export type PassoDaTrilha = { rotulo: string; href?: string };

/** Context shown before every trail ("Console Prefeitura / Fila de demandas / …"). */
export const CONTEXTO_DA_TRILHA = "Console Prefeitura";

const RAIZES: ReadonlyArray<{ prefixo: string; rotulo: string }> = [
  { prefixo: "/demandas", rotulo: "Fila de demandas" },
  { prefixo: "/revisao", rotulo: "Em revisão" },
  { prefixo: "/mapa", rotulo: "Mapa" },
  { prefixo: "/admin/servidores", rotulo: "Servidores" },
  { prefixo: "/perfil", rotulo: "Meu perfil" },
];

/**
 * Trail of a panel path, for the top bar (owner decision 2026-12-04): the menu section, then the
 * item when the path names one ("/demandas/3222" → Fila de demandas › Demanda 3222). Every step
 * but the last is a link. An unknown path gives no steps (only the context shows).
 */
export function trilhaDoCaminho(caminho: string): PassoDaTrilha[] {
  const limpo = caminho.split(/[?#]/)[0]?.replace(/\/+$/, "") ?? "";
  const raiz = RAIZES.find(({ prefixo }) => limpo === prefixo || limpo.startsWith(`${prefixo}/`));
  if (raiz === undefined) return [];
  const resto = limpo.slice(raiz.prefixo.length).split("/").filter(Boolean);
  const item = resto.length === 1 ? decodeURIComponent(resto[0] ?? "") : undefined;
  if (item === undefined || item === "") return [{ rotulo: raiz.rotulo }];
  const rotuloDoItem =
    raiz.prefixo === "/demandas" ? `Demanda #${item}` : raiz.prefixo === "/revisao" ? `Ocorrência #${item}` : item;
  return [{ rotulo: raiz.rotulo, href: raiz.prefixo }, { rotulo: rotuloDoItem }];
}
