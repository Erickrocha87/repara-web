const FUSO = "America/Sao_Paulo";
const MS_DIA = 86_400_000;

/** Days open at or above this value get the warning style (spec A6). */
export const LIMITE_ALERTA_DIAS = 30;

const FORMATO_DIA = new Intl.DateTimeFormat("en-US", {
  timeZone: FUSO,
  year: "numeric",
  month: "numeric",
  day: "numeric",
});

/** Calendar day in `America/Sao_Paulo` as a day number, or `undefined` for an invalid date. */
function diaCivil(data: Date): number | undefined {
  if (Number.isNaN(data.getTime())) return undefined;
  const partes = FORMATO_DIA.formatToParts(data);
  const valor = (tipo: string): number =>
    Number(partes.find((parte) => parte.type === tipo)?.value);
  return Date.UTC(valor("year"), valor("month") - 1, valor("day")) / MS_DIA;
}

/**
 * Whole calendar days (São Paulo time) from `criadoEm` (ISO-8601) to `ate`.
 * `undefined` when `criadoEm` is not a date; never negative.
 */
export function diasEmAberto(criadoEm: string, ate: Date): number | undefined {
  const inicio = diaCivil(new Date(criadoEm));
  const fim = diaCivil(ate);
  if (inicio === undefined || fim === undefined) return undefined;
  return Math.max(0, fim - inicio);
}

/** "Hoje", "1 dia" or "N dias". */
export function rotuloDias(dias: number): string {
  if (dias === 0) return "Hoje";
  return dias === 1 ? "1 dia" : `${dias} dias`;
}
