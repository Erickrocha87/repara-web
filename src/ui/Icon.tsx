import type { SVGProps } from "react";

// Paths drawn on a 24x24 grid with stroke="currentColor" (most from the <symbol> set of the
// design reference, Servidor.dc.html).
const PATHS = {
  // Category set "A · Na rua" (canvas "Repara — ícones das categorias"): each problem drawn
  // with a little street context. The app's CategoriaGlyphPainter draws the same strokes.
  buraco: (
    <>
      <path d="M4.5 21 9.2 3M19.5 21 14.8 3" />
      <path d="M12 3v2.2M12 18.6V21" />
      <ellipse cx="12" cy="12.4" rx="4.4" ry="2.5" />
      <path d="M9.2 13.4c1.6.9 4 .9 5.6 0" />
    </>
  ),
  esgoto: (
    <>
      <ellipse cx="12" cy="17" rx="8" ry="3.2" />
      <path d="M8.5 17h7M10 15.4h4M10 18.6h4" />
      <path d="M12 4c1.7 2.1 2.6 3.5 2.6 4.8a2.6 2.6 0 0 1-5.2 0C9.4 7.5 10.3 6.1 12 4Z" />
      <path d="M6.4 9c.9 1.1 1.4 1.9 1.4 2.6a1.4 1.4 0 0 1-2.8 0c0-.7.5-1.5 1.4-2.6Z" />
      <path d="M17.6 9c.9 1.1 1.4 1.9 1.4 2.6a1.4 1.4 0 0 1-2.8 0c0-.7.5-1.5 1.4-2.6Z" />
    </>
  ),
  poste: (
    <>
      <path d="M3 20.5h18" />
      <path d="M6 20.5v-2L15.6 7l3 1.3" />
      <path d="m18.2 8.1 2.6 1.1-1 2.3-2.4-1Z" />
      <path d="M10.4 4.2a9 9 0 0 1 3.4-.4M7.4 6.7a9 9 0 0 1 1.6-1.5" />
    </>
  ),
  dejeto: (
    <>
      <path d="m9.6 3.8 2.4 2.4 2.4-2.4" />
      <path d="M9.8 7.2h4.4" />
      <path d="M9.8 7.2C6.6 9 5 12 5 15.1 5 18.7 7.9 20.6 12 20.6s7-1.9 7-5.5c0-3.1-1.6-6.1-4.8-7.9" />
      <path d="M10.4 12c.7 1.6.6 3.6-.3 5.2" />
    </>
  ),
  tag: (
    <>
      <path d="M3.5 12.2V4.5a1 1 0 0 1 1-1h7.7l8.3 8.3a1.4 1.4 0 0 1 0 2l-6.7 6.7a1.4 1.4 0 0 1-2 0l-8.3-8.3Z" />
      <circle cx="8" cy="8" r="1.4" fill="currentColor" stroke="none" />
    </>
  ),
  queue: (
    <>
      <path d="M8.5 6.5h11M8.5 12h11M8.5 17.5h11" />
      <circle cx="4.6" cy="6.5" r="1" fill="currentColor" />
      <circle cx="4.6" cy="12" r="1" fill="currentColor" />
      <circle cx="4.6" cy="17.5" r="1" fill="currentColor" />
    </>
  ),
  review: (
    <>
      <rect x="3" y="5" width="7.5" height="14" rx="2" />
      <rect x="13.5" y="5" width="7.5" height="14" rx="2" />
    </>
  ),
  map: (
    <>
      <path d="M9 4 3.5 6v14L9 18l6 2 5.5-2V4L15 6 9 4Z" />
      <path d="M9 4v14M15 6v14" />
    </>
  ),
  locate: (
    <>
      <circle cx="12" cy="12" r="6.5" />
      <circle cx="12" cy="12" r="2.2" fill="currentColor" stroke="none" />
      <path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3" />
    </>
  ),
  auto: <path d="M12 3.5 13.8 9l5.7 1.5-5.7 1.6L12 17.5l-1.8-5.4-5.7-1.6L10.2 9 12 3.5Z" />,
  search: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m16 16 4 4" />
    </>
  ),
  down: <path d="m6.5 9.5 5.5 5.5 5.5-5.5" />,
  chev: <path d="M9.5 5.5 16 12l-6.5 6.5" />,
  back: <path d="M14.5 5.5 8 12l6.5 6.5" />,
  close: <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />,
  merge: (
    <>
      <path d="M6 4v4.5c0 2.5 2 4.5 4.5 4.5H12v7" />
      <path d="M18 4v4.5c0 2.5-2 4.5-4.5 4.5H12" />
      <path d="m9 17.5 3 3 3-3" />
    </>
  ),
  split: (
    <>
      <path d="M12 20v-7c0-2.5-2-4.5-4.5-4.5H5" />
      <path d="M12 13c0-2.5 2-4.5 4.5-4.5H19" />
      <path d="m7.5 5.5-3 3 3 3M16.5 5.5l3 3-3 3" />
    </>
  ),
  user: (
    <>
      <circle cx="12" cy="8.5" r="3.8" />
      <path d="M4.8 20c.9-3.6 3.7-5.5 7.2-5.5s6.3 1.9 7.2 5.5" />
    </>
  ),
  anon: (
    <>
      <circle cx="12" cy="12" r="8.5" strokeDasharray="3 2.6" />
      <circle cx="12" cy="10" r="2.6" />
      <path d="M7.8 17c.9-1.8 2.4-2.8 4.2-2.8s3.3 1 4.2 2.8" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  check: <path d="m5.5 12.5 4.2 4.2 8.8-9.4" />,
  copy: (
    <>
      <rect x="8.5" y="8.5" width="11" height="11" rx="2.2" />
      <path d="M15.5 8.5V6.7a2.2 2.2 0 0 0-2.2-2.2H6.7a2.2 2.2 0 0 0-2.2 2.2v6.6a2.2 2.2 0 0 0 2.2 2.2h1.8" />
    </>
  ),
  logout: (
    <>
      <path d="M14 4.5H7a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h7" />
      <path d="M11 12h9.5M17 8.5l3.5 3.5-3.5 3.5" />
    </>
  ),
  lock: (
    <>
      <rect x="5" y="10.5" width="14" height="10" rx="2.5" />
      <path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" />
    </>
  ),
  pin: (
    <>
      <path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11Z" />
      <circle cx="12" cy="10" r="2.4" />
    </>
  ),
  eye: (
    <>
      <path d="M3.5 12s3-6 8.5-6 8.5 6 8.5 6-3 6-8.5 6-8.5-6-8.5-6Z" />
      <circle cx="12" cy="12" r="2.6" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 11v5" />
      <circle cx="12" cy="8" r="1" fill="currentColor" stroke="none" />
    </>
  ),
  "eye-off": (
    <>
      <path d="M10.6 6.1A9.6 9.6 0 0 1 12 6c5.5 0 8.5 6 8.5 6a14.6 14.6 0 0 1-2.3 3.1M6.7 7.7C4.6 9.3 3.5 12 3.5 12s3 6 8.5 6a8.6 8.6 0 0 0 4.3-1.1" />
      <path d="M9.9 10a2.6 2.6 0 0 0 3.9 3.5" />
      <path d="m4 4 16 16" />
    </>
  ),
  alert: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7.5v5.5" />
      <circle cx="12" cy="16.5" r="1.1" fill="currentColor" stroke="none" />
    </>
  ),
  redo: (
    <>
      <path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3" />
      <path d="M19.5 4.5v4h-4" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  ext: (
    <>
      <path d="M14 4.5h5.5V10M19.5 4.5 11 13" />
      <path d="M17.5 14v4a1.5 1.5 0 0 1-1.5 1.5H6A1.5 1.5 0 0 1 4.5 18V8A1.5 1.5 0 0 1 6 6.5h4" />
    </>
  ),
  users: (
    <>
      <circle cx="9" cy="8.5" r="3.3" />
      <path d="M3 19.5c.8-3.2 3.2-5 6-5s5.2 1.8 6 5" />
      <circle cx="16.5" cy="9" r="2.6" />
      <path d="M16.5 14.2c2.3 0 4 1.5 4.6 4" />
    </>
  ),
  cloud: (
    <>
      <path d="M7 18.5h10.5a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.4 9.6 4.5 4.5 0 0 0 7 18.5Z" />
      <path d="m3.5 3.5 17 17" />
    </>
  ),
  unlink: (
    <>
      <rect x="3" y="5" width="7.5" height="14" rx="2" />
      <rect x="13.5" y="5" width="7.5" height="14" rx="2" strokeDasharray="2.5 2.5" />
    </>
  ),
  sort: <path d="M12 5v14M6.5 13.5 12 19l5.5-5.5" />,
} as const;

// Status glyphs (design "s-open", "s-half", "s-rej"), drawn on a 16x16 grid. The shape, not the
// color, tells the status apart: ring, half-filled circle, slashed circle (the check is "check").
const GLYPHS = {
  "s-open": <circle cx="8" cy="8" r="5.5" />,
  "s-half": (
    <>
      <circle cx="8" cy="8" r="5.5" />
      <path d="M8 2.5a5.5 5.5 0 0 1 0 11Z" fill="currentColor" stroke="none" />
    </>
  ),
  "s-rej": (
    <>
      <circle cx="8" cy="8" r="5.5" />
      <path d="M4.2 11.8 11.8 4.2" />
    </>
  ),
} as const;

export type IconName = keyof typeof PATHS | keyof typeof GLYPHS;

export type IconProps = Omit<SVGProps<SVGSVGElement>, "children"> & {
  name: IconName;
  size?: number;
};

/** Decorative icon (hidden from assistive tech); pair it with visible text. */
export function Icon({ name, size = 18, ...rest }: IconProps) {
  const glifo = name in GLYPHS;
  return (
    <svg
      viewBox={glifo ? "0 0 16 16" : "0 0 24 24"}
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={glifo ? 2 : 1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      {glifo ? GLYPHS[name as keyof typeof GLYPHS] : PATHS[name as keyof typeof PATHS]}
    </svg>
  );
}
