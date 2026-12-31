/** Two identical bars, two matching reports, joined into a K. Drawn on the 64-unit grid in design/logo. */
export function LogoMark({ reversed = false, className = '' }: { reversed?: boolean; className?: string }) {
  return (
    <svg viewBox="8 8 48 48" aria-hidden className={className}>
      <path className={reversed ? 'fill-white' : 'fill-ink'} d="M8 8h8v48H8zM20 8h8v48h-8z" />
      <path className={reversed ? 'fill-mint' : 'fill-accent'} d="M44 8h12L36 32l20 24H44L28 36.8v-9.6z" />
    </svg>
  );
}
