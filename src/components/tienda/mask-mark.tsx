/**
 * Isotipo de Tésera: el antifaz en dos mitades (durazno y bordó). Los colores salen de
 * `--mask-a` / `--mask-b`, así el modo discreto los apaga. Mismo dibujo que el del hero.
 */
export function MaskMark({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="-2 16 104 68" aria-hidden="true" focusable="false" className={className}>
      <path
        transform="translate(-2 -4)"
        d="M2 50L50 22L54 42L46 58L50 78Z M16 50L29 43L40 50L29 57Z"
        fill="var(--mask-a, #E3A98A)"
        fillRule="evenodd"
      />
      <path
        transform="translate(2 4)"
        d="M50 22L98 50L50 78L46 58L54 42Z M60 50L71 43L84 50L71 57Z"
        fill="var(--mask-b, #8C2F3C)"
        fillRule="evenodd"
      />
    </svg>
  );
}
