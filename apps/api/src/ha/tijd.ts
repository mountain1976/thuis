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
