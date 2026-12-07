import { cn } from "./cn";
import { Icon, type IconName } from "./Icon";

type Visual = { icon: IconName; classes: string };

// A Map so codes like "constructor" never hit Object.prototype.
const CATEGORIAS: ReadonlyMap<string, Visual> = new Map<string, Visual>(Object.entries({
  BURACO: { icon: "buraco", classes: "bg-categoria-buraco-bg text-categoria-buraco-fg" },
  ESGOTO: { icon: "esgoto", classes: "bg-categoria-esgoto-bg text-categoria-esgoto-fg" },
  POSTE_CAIDO: {
    icon: "poste",
    classes: "bg-categoria-poste-caido-bg text-categoria-poste-caido-fg",
  },
  DEJETO: { icon: "dejeto", classes: "bg-categoria-dejeto-bg text-categoria-dejeto-fg" },
}));

// Unknown codigo (the backend may add categories): ink-2 on canvas, generic icon.
const GENERICA: Visual = { icon: "tag", classes: "bg-soft text-ink-2" };

/** Round icon tile for a categoria, selected by its stable `codigo`. */
export function CategoriaIcon({
  codigo,
  size = 34,
  className,
  titulo,
}: {
  codigo: string;
  size?: number;
  className?: string;
  /** Accessible name when the icon stands alone; without it the icon is decorative. */
  titulo?: string;
}) {
  const visual = CATEGORIAS.get(codigo) ?? GENERICA;
  return (
    <span
      role={titulo ? "img" : undefined}
      aria-label={titulo}
      className={cn(
        "inline-flex shrink-0 items-center justify-center",
        // Design ".cat": radius 9 / 10 / 14 for 30 / 34 / 56 px tiles.
        size <= 30 ? "rounded-9" : size >= 52 ? "rounded-14" : "rounded-10",
        visual.classes,
        className,
      )}
      style={{ width: size, height: size }}
    >
      <Icon name={visual.icon} size={Math.round(size * 0.55)} />
    </span>
  );
}

/** Icon plus the categoria name (text is always present). */
export function CategoriaBadge({
  codigo,
  nome,
  className,
}: {
  codigo: string;
  nome: string;
  className?: string;
}) {
  return (
    <span className={cn("inline-flex items-center gap-2.5 font-bold", className)}>
      <CategoriaIcon codigo={codigo} />
      <span>{nome}</span>
    </span>
  );
}
