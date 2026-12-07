import { cn } from "@/ui/cn";
import { Icon, type IconName } from "@/ui/Icon";

type Pino = {
  icone: IconName;
  /** Category hue (`--color-categoria-*-fg`), as a background and as the count text. */
  fundo: string;
  texto: string;
  relatos: number;
  /** Position as a fraction of the map area, like `Alignment` in the app. */
  x: number;
  y: number;
};

// The four pins of the app's entry hero (entrar_page.dart `_EntrarHero._pinos`). Fictional,
// decorative: they stand for "reports on a map" and carry no data.
const PINOS: readonly Pino[] = [
  { icone: "buraco", fundo: "bg-categoria-buraco-fg", texto: "text-categoria-buraco-fg", relatos: 7, x: 0.24, y: 0.42 },
  { icone: "poste", fundo: "bg-categoria-poste-caido-fg", texto: "text-categoria-poste-caido-fg", relatos: 2, x: 0.7, y: 0.28 },
  { icone: "esgoto", fundo: "bg-categoria-esgoto-fg", texto: "text-categoria-esgoto-fg", relatos: 4, x: 0.5, y: 0.72 },
  { icone: "dejeto", fundo: "bg-categoria-dejeto-fg", texto: "text-categoria-dejeto-fg", relatos: 1, x: 0.92, y: 0.8 },
];

/** Marker footprint (app `DemandMarker.visualSize`), used to keep pins inside the map area. */
const PINO_LARGURA = 56;
const PINO_ALTURA = 48;

/**
 * Illustrated map at the top of the Entrar art panel: the same cut of the city as the app's
 * entry screen (`_MapaHeroPainter`: blocks, a park, white streets and "Av. Ipiranga", plus four
 * demand pins). It bleeds from the top edge and fades into `brand-deep` towards the bottom.
 * Purely decorative: hidden from assistive tech and from the pointer.
 *
 * Colors go through Tailwind classes (`fill-mapa-*`, `stroke-mapa-*`), never as `var()` in SVG
 * attributes: Tailwind 4 only emits the theme variables some class uses, so a bare `var()` of an
 * unused token resolves to nothing and the map paints black.
 */
export function MapaDaEntrada({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      data-testid="mapa-da-entrada"
      className={cn(
        "pointer-events-none absolute inset-x-0 top-0 h-[64%] select-none",
        "[mask-image:linear-gradient(to_bottom,#000_0%,#000_38%,rgba(0,0,0,0.55)_62%,rgba(0,0,0,0.18)_82%,transparent_100%)]",
        className,
      )}
    >
      <svg
        focusable="false"
        viewBox="0 0 840 560"
        preserveAspectRatio="xMidYMin slice"
        className="absolute inset-0 block size-full"
      >
        <rect x="-200" y="-200" width="1240" height="960" className="fill-mapa-fundo" />
        <g className="fill-mapa-quadra">
          <rect x="554" y="28" width="168" height="84" rx="8" />
          <rect x="336" y="235" width="134" height="112" rx="8" />
          <rect x="655" y="202" width="143" height="106" rx="8" />
          <rect x="0" y="437" width="118" height="95" rx="8" />
        </g>
        <rect x="34" y="67" width="151" height="123" rx="8" className="fill-mapa-parque" />
        <g className="stroke-white" strokeWidth="12">
          <line x1="143" y1="-40" x2="126" y2="600" />
          <line x1="302" y1="-40" x2="286" y2="600" />
          <line x1="504" y1="-40" x2="487" y2="600" />
          <line x1="630" y1="-40" x2="613" y2="600" />
          <line x1="815" y1="-40" x2="798" y2="600" />
          <line x1="-200" y1="226" x2="1040" y2="106" />
        </g>
        <line x1="-200" y1="471" x2="1040" y2="291" className="stroke-mapa-avenida-borda" strokeWidth="30" />
        <line x1="-200" y1="471" x2="1040" y2="291" className="stroke-mapa-avenida" strokeWidth="25" />
        <text
          x="660"
          y="346"
          transform="rotate(-8.28 660 346)"
          textAnchor="middle"
          dominantBaseline="central"
          fontSize="12.5"
          className="fill-ink-3"
        >
          Av. Ipiranga
        </text>
      </svg>

      {PINOS.map((pino) => (
        <div
          key={pino.icone}
          className="absolute flex justify-center"
          style={{
            width: PINO_LARGURA,
            height: PINO_ALTURA,
            left: `calc(${pino.x} * (100% - ${PINO_LARGURA}px))`,
            top: `calc(${pino.y} * (100% - ${PINO_ALTURA}px))`,
          }}
        >
          <div
            className={cn(
              "flex h-9 items-center rounded-pill bg-white p-1 shadow-[0_2px_6px_rgba(16,40,30,0.18),0_1px_2px_rgba(16,40,30,0.12)]",
              pino.relatos > 1 && "pr-1.5",
            )}
          >
            <span className={cn("flex size-7 items-center justify-center rounded-full text-white", pino.fundo)}>
              <Icon name={pino.icone} size={18} />
            </span>
            {pino.relatos > 1 ? (
              <span className={cn("ml-1 text-[12px] leading-none font-bold tabular-nums", pino.texto)}>
                {pino.relatos}
              </span>
            ) : null}
          </div>
          <span className="absolute top-[35px] left-[22px] h-2 w-3 bg-white [clip-path:polygon(0_0,100%_0,50%_100%)]" />
        </div>
      ))}
    </div>
  );
}
