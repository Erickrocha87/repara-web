import { cn } from "./cn";
import { Icon, type IconName } from "./Icon";

type Visual = { label: string; classes: string; glyph: IconName };

// A Map (not a plain object lookup) so codes like "constructor" never hit Object.prototype.
// Full class names are written out so Tailwind can detect them.
const SITUACOES: ReadonlyMap<string, Visual> = new Map<string, Visual>(Object.entries({
  ABERTA: {
    label: "Aberta",
    classes: "bg-situacao-aberta-bg text-situacao-aberta-fg",
    glyph: "s-open",
  },
  EM_ANDAMENTO: {
    label: "Em andamento",
    classes: "bg-situacao-em-andamento-bg text-situacao-em-andamento-fg",
    glyph: "s-half",
  },
  RESOLVIDA: {
    label: "Resolvida",
    classes: "bg-situacao-resolvida-bg text-situacao-resolvida-fg",
    glyph: "check",
  },
  REJEITADA: {
    label: "Rejeitada",
    classes: "bg-situacao-rejeitada-bg text-situacao-rejeitada-fg",
    glyph: "s-rej",
  },
}));

const NEUTRO = "bg-situacao-rejeitada-bg text-situacao-rejeitada-fg";

/** Returns the pt-BR label of a demanda status; unknown values keep their own text. */
export function rotuloSituacao(status: string): string {
  return SITUACOES.get(status)?.label ?? status;
}

/** Glyph of a status ("s-open" ring, "s-half", "check", "s-rej"), or undefined for an unknown one. */
export function glifoSituacao(status: string): IconName | undefined {
  return SITUACOES.get(status)?.glyph;
}

/** Status pill. The glyph shape and the text are always shown, so color is never the only signal. */
export function StatusPill({ status, className }: { status: string; className?: string }) {
  const visual = SITUACOES.get(status);
  return (
    <span
      className={cn(
        "inline-flex h-7 shrink-0 items-center gap-1.5 rounded-pill pr-[11px] text-[13.5px] font-bold whitespace-nowrap",
        visual ? "pl-2" : "pl-[11px]",
        visual?.classes ?? NEUTRO,
        className,
      )}
    >
      {visual ? <Icon name={visual.glyph} size={14} strokeWidth={visual.glyph === "check" ? 2.4 : undefined} /> : null}
      {visual?.label ?? status}
    </span>
  );
}
