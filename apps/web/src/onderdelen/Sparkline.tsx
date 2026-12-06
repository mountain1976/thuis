import { formatGraden } from '../format';

/** Punten voor een polyline in een vak van 220 × 34, zoals in het ontwerp. */
export function sparkPunten(waarden: readonly number[]): string {
  if (waarden.length < 2) return '';
  const lo = Math.min(...waarden);
  const hi = Math.max(...waarden);
  const bereik = hi - lo || 1;
  const stap = 220 / (waarden.length - 1);
  return waarden.map((t, i) => `${(i * stap).toFixed(1)},${(31 - ((t - lo) / bereik) * 28).toFixed(1)}`).join(' ');
}

interface SparklineProps {
  naam: string;
  waarden: readonly number[];
  kleur: string;
  hoogte?: number;
  dikte?: number;
}

/** Temperatuurverloop van de laatste 24 uur. */
export function Sparkline({ naam, waarden, kleur, hoogte = 34, dikte = 2 }: SparklineProps) {
  if (waarden.length < 2) return null;
  const lo = Math.min(...waarden);
  const hi = Math.max(...waarden);
  return (
    <svg
      width="100%"
      height={hoogte}
      viewBox="0 0 220 34"
      preserveAspectRatio="none"
      role="img"
      aria-label={`${naam} laatste 24 uur, van ${formatGraden(lo).slice(0, -1)} tot ${formatGraden(hi).slice(0, -1)} graden`}
    >
      <polyline points={sparkPunten(waarden)} fill="none" stroke={kleur} strokeWidth={dikte} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
