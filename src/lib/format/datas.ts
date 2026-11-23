const FUSO = "America/Sao_Paulo";

const FORMATO_DIA_MES = new Intl.DateTimeFormat("pt-BR", {
  timeZone: FUSO,
  day: "numeric",
  month: "short",
});

const FORMATO_DATA_HORA = new Intl.DateTimeFormat("pt-BR", {
  timeZone: FUSO,
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function lerData(iso: string): Date | undefined {
  const data = new Date(iso);
  return Number.isNaN(data.getTime()) ? undefined : data;
}

/** "D mmm" in São Paulo time (for example "1 nov"), or `undefined` when `iso` is not a date. */
export function formatarDiaMes(iso: string): string | undefined {
  const data = lerData(iso);
  if (data === undefined) return undefined;
  const partes = FORMATO_DIA_MES.formatToParts(data);
  const valor = (tipo: string): string => partes.find((parte) => parte.type === tipo)?.value ?? "";
  return `${valor("day")} ${valor("month").replace(".", "")}`;
}

/** "dd/mm/aaaa hh:mm" in São Paulo time, or `undefined` when `iso` is not a date. */
export function formatarDataHora(iso: string): string | undefined {
  const data = lerData(iso);
  if (data === undefined) return undefined;
  const partes = FORMATO_DATA_HORA.formatToParts(data);
  const valor = (tipo: string): string => partes.find((parte) => parte.type === tipo)?.value ?? "";
  return `${valor("day")}/${valor("month")}/${valor("year")} ${valor("hour")}:${valor("minute")}`;
}
