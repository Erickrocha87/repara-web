/**
 * The Repara mark of the design ("Marca.dc.html", symbols `mark` and `mark-inv`): a pin with a sun
 * bar on a rounded tile. `invertida` is the white tile with a brand pin, for dark brand surfaces.
 * Decorative.
 */
export function MarcaRepara({ size = 32, invertida = false }: { size?: number; invertida?: boolean }) {
  const traco = invertida ? "var(--color-brand)" : "var(--color-white)";
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      className="shrink-0"
      data-variante={invertida ? "invertida" : "padrao"}
    >
      <rect width="40" height="40" rx="11" fill={invertida ? "var(--color-white)" : "var(--color-brand)"} />
      <path
        d="M20 7.2c-5.3 0-9.6 4.1-9.6 9.3 0 6.8 9.6 16.3 9.6 16.3s9.6-9.5 9.6-16.3c0-5.2-4.3-9.3-9.6-9.3Z"
        stroke={traco}
        strokeWidth="2.6"
        strokeLinejoin="round"
      />
      {/* The sun token is used for nothing but this bar. */}
      <path d="M15.6 16.6h8.8" stroke="var(--color-sun)" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}
