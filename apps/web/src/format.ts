import { TIJDZONE } from '@thuis/shared';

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
  return new Date(iso).toLocaleTimeString('nl-NL', {
    timeZone: TIJDZONE,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

const LEEG = '–';

function getal(waarde: number, decimalen: number): string {
  return waarde.toLocaleString('nl-NL', { minimumFractionDigits: decimalen, maximumFractionDigits: decimalen });
}

/** 2840 → "2,84 kW". */
export function formatKw(watt: number | null): string {
  return watt === null ? LEEG : `${getal(watt / 1000, 2)} kW`;
}

/** 1270 → "1.270 W". */
export function formatWatt(watt: number | null): string {
  return watt === null ? LEEG : `${getal(Math.round(watt), 0)} W`;
}

/** 14.2 → "14,2 kWh" (standaard één decimaal). */
export function formatKwh(kwh: number | null, decimalen = 1): string {
  return kwh === null ? LEEG : `${getal(kwh, decimalen)} kWh`;
}

/** 19.4 → "19,4°"; met decimalen = 0: 11 → "11°". */
export function formatGraden(c: number | null, decimalen = 1): string {
  return c === null ? `${LEEG}°` : `${getal(c, decimalen)}°`;
}

/** 2.03 → "€ 2,03". */
export function formatEuro(euro: number | null, decimalen = 2): string {
  return euro === null ? LEEG : `€ ${getal(euro, decimalen)}`;
}

/** 58 → "58%". */
export function formatProcent(p: number | null): string {
  return p === null ? LEEG : `${Math.round(p)}%`;
}

const klokFormatter = new Intl.DateTimeFormat('nl-NL', { timeZone: TIJDZONE, hour: '2-digit', minute: '2-digit' });
const dagLangFormatter = new Intl.DateTimeFormat('nl-NL', { timeZone: TIJDZONE, weekday: 'long', day: 'numeric', month: 'long' });
const dagKortFormatter = new Intl.DateTimeFormat('nl-NL', { timeZone: TIJDZONE, weekday: 'short', day: 'numeric', month: 'long' });
const weekdagFormatter = new Intl.DateTimeFormat('nl-NL', { timeZone: 'UTC', weekday: 'short' });
const uurFormatter = new Intl.DateTimeFormat('nl-NL', { timeZone: TIJDZONE, hour: 'numeric', hourCycle: 'h23' });

/** "13:42". */
export function formatKlok(moment: Date | string): string {
  return klokFormatter.format(typeof moment === 'string' ? new Date(moment) : moment);
}

/** "woensdag 15 april". */
export function formatDagLang(moment: Date): string {
  return dagLangFormatter.format(moment);
}

/** "wo 15 april". */
export function formatDagKort(moment: Date): string {
  return dagKortFormatter.format(moment).replace('.', '');
}

/** "2026-04-16" → "do". */
export function formatWeekdag(datum: string): string {
  return weekdagFormatter.format(new Date(`${datum}T12:00:00Z`)).replace('.', '');
}

export function hoofdletter(tekst: string): string {
  return tekst.charAt(0).toUpperCase() + tekst.slice(1);
}

/** Groet bij het uur in Nederland. */
export function groet(moment: Date): string {
  const uur = Number(uurFormatter.format(moment));
  if (uur < 6) return 'Goedenacht';
  if (uur < 12) return 'Goedemorgen';
  if (uur < 18) return 'Goedemiddag';
  return 'Goedenavond';
}
