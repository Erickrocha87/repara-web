import { cn } from "./cn";

type Visual = { label: string; classes: string };

// A Map (not a plain object lookup) so codes like "constructor" never hit Object.prototype.
// Full class names are written out so Tailwind can detect them.
const SITUACOES: ReadonlyMap<string, Visual> = new Map<string, Visual>(Object.entries({
  ABERTA: {
    label: "Aberta",
    classes: "bg-situacao-aberta-bg text-situacao-aberta-fg",
  },
  EM_ANDAMENTO: {
    label: "Em andamento",
    classes: "bg-situacao-em-andamento-bg text-situacao-em-andamento-fg",
  },
  RESOLVIDA: {
    label: "Resolvida",
    classes: "bg-situacao-resolvida-bg text-situacao-resolvida-fg",
  },
  REJEITADA: {
    label: "Rejeitada",
    classes: "bg-situacao-rejeitada-bg text-situacao-rejeitada-fg",
  },
}));

const NEUTRO = "bg-situacao-rejeitada-bg text-situacao-rejeitada-fg";

/** Returns the pt-BR label of a demanda status; unknown values keep their own text. */
export function rotuloSituacao(status: string): string {
  return SITUACOES.get(status)?.label ?? status;
}

/** Status pill. The text is always shown, so color is never the only signal. */
export function StatusPill({ status, className }: { status: string; className?: string }) {
  const visual = SITUACOES.get(status);
  return (
    <span
      className={cn(
        "inline-flex h-[26px] shrink-0 items-center gap-1.5 rounded-pill px-2.5 text-[13px] font-bold whitespace-nowrap",
        "before:size-[7px] before:rounded-full before:bg-current before:content-['']",
        visual?.classes ?? NEUTRO,
        className,
      )}
    >
      {visual?.label ?? status}
    </span>
  );
}
