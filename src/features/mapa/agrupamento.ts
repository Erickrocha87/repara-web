/**
 * Screen-space clustering of map markers (pure, no Leaflet): points closer than `raioPx` on screen
 * join one group. Greedy and stable: the input order decides which point seeds a group, so the
 * caller passes the demandas in queue order (most reports first) and the seed is the most relevant.
 */

export type PontoNaTela<T> = { item: T; x: number; y: number };

export type Grupo<T> = {
  /** Members in input order; never empty. */
  itens: readonly T[];
  /** Screen position of the group: the mean of its members. */
  x: number;
  y: number;
};

export function agrupar<T>(pontos: readonly PontoNaTela<T>[], raioPx: number): Grupo<T>[] {
  const grupos: { itens: T[]; somaX: number; somaY: number; semente: PontoNaTela<T> }[] = [];
  const raio2 = raioPx * raioPx;
  for (const ponto of pontos) {
    let alvo: (typeof grupos)[number] | undefined;
    for (const grupo of grupos) {
      const dx = grupo.semente.x - ponto.x;
      const dy = grupo.semente.y - ponto.y;
      if (dx * dx + dy * dy <= raio2) {
        alvo = grupo;
        break;
      }
    }
    if (alvo === undefined) {
      grupos.push({ itens: [ponto.item], somaX: ponto.x, somaY: ponto.y, semente: ponto });
    } else {
      alvo.itens.push(ponto.item);
      alvo.somaX += ponto.x;
      alvo.somaY += ponto.y;
    }
  }
  return grupos.map((grupo) => ({
    itens: grupo.itens,
    x: grupo.somaX / grupo.itens.length,
    y: grupo.somaY / grupo.itens.length,
  }));
}

/**
 * Share of each category in a group, as `conic-gradient` stops with a 2° white gap between slices
 * (design "mk-mix"). `cores` maps a category code to its colour.
 */
export function fatiasConicas(
  contagens: readonly { codigo: string; quantidade: number }[],
  cor: (codigo: string) => string,
): string {
  const total = contagens.reduce((soma, c) => soma + c.quantidade, 0);
  if (total === 0) return "#FFFFFF";
  if (contagens.length === 1) return cor(contagens[0]?.codigo ?? "");
  const partes: string[] = [];
  let inicio = 0;
  for (const { codigo, quantidade } of contagens) {
    const fim = inicio + (quantidade / total) * 360;
    const corte = Math.max(inicio, fim - 2);
    partes.push(`${cor(codigo)} ${inicio.toFixed(1)}deg ${corte.toFixed(1)}deg`);
    partes.push(`#FFFFFF ${corte.toFixed(1)}deg ${fim.toFixed(1)}deg`);
    inicio = fim;
  }
  return `conic-gradient(${partes.join(", ")})`;
}

/** Counts per category code, in the order the codes first appear. */
export function contarPorCategoria<T>(
  itens: readonly T[],
  codigo: (item: T) => string,
): { codigo: string; quantidade: number }[] {
  const contagem = new Map<string, number>();
  for (const item of itens) {
    const chave = codigo(item);
    contagem.set(chave, (contagem.get(chave) ?? 0) + 1);
  }
  return [...contagem].map(([chave, quantidade]) => ({ codigo: chave, quantidade }));
}
