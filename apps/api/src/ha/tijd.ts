import { TIJDZONE } from '@thuis/shared';

const delen = new Intl.DateTimeFormat('en-US', {
  timeZone: TIJDZONE,
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: 'numeric',
  minute: 'numeric',
  second: 'numeric',
  hourCycle: 'h23',
});

/** Kalenderdeel van een moment in Nederlandse tijd. */
export function nlDelen(moment: Date): { jaar: number; maand: number; dag: number; uur: number } {
  const p = Object.fromEntries(delen.formatToParts(moment).map((d) => [d.type, Number(d.value)])) as Record<string, number>;
  return { jaar: p.year!, maand: p.month!, dag: p.day!, uur: p.hour! };
}

/** Verschil tussen Nederlandse kloktijd en UTC op een moment, in ms (+1 u of +2 u). */
function nlVerschil(moment: Date): number {
  const p = Object.fromEntries(delen.formatToParts(moment).map((d) => [d.type, Number(d.value)])) as Record<string, number>;
  const alsUtc = Date.UTC(p.year!, p.month! - 1, p.day!, p.hour!, p.minute!, p.second!);
  return alsUtc - Math.floor(moment.getTime() / 1000) * 1000;
}

/** Het moment waarop het in Nederland die kloktijd is. */
export function nlMoment(jaar: number, maand: number, dag: number, uur = 0): Date {
  const gok = Date.UTC(jaar, maand - 1, dag, uur);
  // Twee stappen: het verschil kan rond de wisseling van zomer- en wintertijd net anders zijn.
  const eerste = gok - nlVerschil(new Date(gok));
  return new Date(gok - nlVerschil(new Date(eerste)));
}

/** Middernacht van vandaag in Nederland. */
export function middernacht(nu: Date): Date {
  const d = nlDelen(nu);
  return nlMoment(d.jaar, d.maand, d.dag);
}

/** 1 januari 00:00 van dit jaar in Nederland. */
export function beginJaar(nu: Date): Date {
  return nlMoment(nlDelen(nu).jaar, 1, 1);
}

/** Begin van een statistiekpunt (ms of ISO) als Date. */
export function puntStart(start: number | string): Date {
  return new Date(typeof start === 'number' ? start : Date.parse(start));
}

const dagLabelNl = new Intl.DateTimeFormat('nl-NL', { timeZone: TIJDZONE, weekday: 'short', day: 'numeric' });
const maandLabelNl = new Intl.DateTimeFormat('nl-NL', { timeZone: TIJDZONE, month: 'short' });

/** Een deel van een periode in de grafiek: een dag of een maand, met begin en label. */
export interface PeriodeDeel {
  start: Date;
  label: string;
}

/**
 * Begin van deze week (maandag), maand of dit jaar in NL-tijd, en de delen voor de grafiek:
 * week = 7 dagen (ma–zo), maand = alle dagen van de maand, jaar = 12 maanden.
 */
export function langePeriode(nu: Date, periode: 'week' | 'maand' | 'jaar'): { start: Date; delen: PeriodeDeel[] } {
  const d = nlDelen(nu);
  if (periode === 'jaar') {
    const delen = Array.from({ length: 12 }, (_, i) => {
      const start = nlMoment(d.jaar, i + 1, 1);
      return { start, label: maandLabelNl.format(new Date(start.getTime() + 12 * 3_600_000)).replace('.', '') };
    });
    return { start: delen[0]!.start, delen };
  }
  if (periode === 'maand') {
    const dagen = new Date(Date.UTC(d.jaar, d.maand, 0)).getUTCDate();
    const delen = Array.from({ length: dagen }, (_, i) => ({ start: nlMoment(d.jaar, d.maand, i + 1), label: String(i + 1) }));
    return { start: delen[0]!.start, delen };
  }
  const weekdag = (new Date(Date.UTC(d.jaar, d.maand - 1, d.dag)).getUTCDay() + 6) % 7; // ma = 0
  const delen = Array.from({ length: 7 }, (_, i) => {
    const start = nlMoment(d.jaar, d.maand, d.dag - weekdag + i);
    return { start, label: dagLabelNl.format(new Date(start.getTime() + 12 * 3_600_000)).replace('.', '') };
  });
  return { start: delen[0]!.start, delen };
}

/** Index van het deel waar een moment in valt (het laatste deel met start <= moment), of -1. */
export function deelVan(delen: PeriodeDeel[], moment: Date): number {
  let i = -1;
  for (let k = 0; k < delen.length; k++) if (delen[k]!.start.getTime() <= moment.getTime()) i = k;
  return i;
}
