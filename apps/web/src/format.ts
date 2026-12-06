/** Toont een duur in seconden als leesbare Nederlandse tekst, bijv. "2 d 3 u 4 min". */
export function formatDuur(seconden: number): string {
  const d = Math.floor(seconden / 86_400);
  const u = Math.floor((seconden % 86_400) / 3_600);
  const m = Math.floor((seconden % 3_600) / 60);
  if (d > 0) return `${d} d ${u} u ${m} min`;
  if (u > 0) return `${u} u ${m} min`;
  if (m > 0) return `${m} min`;
  return `${seconden} s`;
}

export function formatTijd(iso: string): string {
  return new Date(iso).toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}
