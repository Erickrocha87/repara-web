import type { SVGProps } from "react";

// Paths copied from the <symbol> set of the design reference (Servidor.dc.html),
// all drawn on a 24x24 grid with stroke="currentColor".
const PATHS = {
  buraco: (
    <>
      <path d="M3 18.5h18" />
      <path d="M5.6 13.6c.4-2.1 3-3.5 6.3-3.5 3.4 0 6.1 1.4 6.6 3.3.4 1.8-2 3-6.5 3s-6.8-1-6.4-2.8Z" />
      <path d="M12 10.1 11.2 6.6M15.9 10.8l1.7-2.4M8.1 11 6.3 8.9" />
    </>
  ),
  esgoto: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M6.2 9h11.6M4.6 12h14.8M6.2 15h11.6" />
    </>
  ),
  poste: (
    <>
      <path d="M3 20.5h8" />
      <path d="M6.5 20.5 15.8 6" />
      <path d="M15.8 6l3.7 1.7" />
      <path d="M18.3 7.2l-1 2.5 2.4 1 1-2.5" />
    </>
  ),
  dejeto: (
    <>
      <path d="M9 3.8c1 .9 2 1.4 3 1.4s2-.5 3-1.4" />
      <path d="M10 6.4h4" />
      <path d="M10 6.4C6.7 8.2 5 11.4 5 14.6 5 18.2 7.9 20.4 12 20.4s7-2.2 7-5.8c0-3.2-1.7-6.4-5-8.2" />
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
} as const;

export type IconName = keyof typeof PATHS;

export type IconProps = Omit<SVGProps<SVGSVGElement>, "children"> & {
  name: IconName;
  size?: number;
};

/** Decorative icon (hidden from assistive tech); pair it with visible text. */
export function Icon({ name, size = 18, ...rest }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      {PATHS[name]}
    </svg>
  );
}
