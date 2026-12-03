/** The Repara mark of the design: a white pin with an amber stroke on a brand tile. Decorative. */
export function MarcaRepara({ size = 32 }: { size?: number }) {
  const icone = Math.round(size * 0.5625);
  return (
    <span
      aria-hidden="true"
      className="flex shrink-0 items-center justify-center rounded-9 bg-brand"
      style={{ width: size, height: size }}
    >
      <svg width={icone} height={icone} viewBox="0 0 20 20" fill="none" focusable="false">
        <path
          d="M10 2.6c-2.7 0-4.9 2.1-4.9 4.8 0 3.5 4.9 9.9 4.9 9.9s4.9-6.4 4.9-9.9c0-2.7-2.2-4.8-4.9-4.8Z"
          stroke="#FFFFFF"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <path d="M7.7 7.6h4.6" stroke="#F2A516" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    </span>
  );
}
