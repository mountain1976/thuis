import { describe, expect, it } from 'vitest';
import {
  formatDagKort,
  formatDagLang,
  formatDuur,
  formatEuro,
  formatGraden,
  formatKlok,
  formatKw,
  formatKwh,
  formatWatt,
  formatWeekdag,
  groet,
} from './format';

describe('formatDuur', () => {
  it('toont dagen, uren en minuten', () => {
    expect(formatDuur(42)).toBe('42 s');
    expect(formatDuur(125)).toBe('2 min');
    expect(formatDuur(3_660)).toBe('1 u 1 min');
    expect(formatDuur(90_061)).toBe('1 d 1 u 1 min');
  });
});

describe('getallen zoals in het ontwerp', () => {
  it('vermogen en energie', () => {
    expect(formatKw(2840)).toBe('2,84 kW');
    expect(formatWatt(1270)).toBe('1.270 W');
    expect(formatKwh(14.2)).toBe('14,2 kWh');
    expect(formatKwh(22, 0)).toBe('22 kWh');
    expect(formatKw(null)).toBe('–');
  });

  it('temperatuur en geld', () => {
    expect(formatGraden(19.4)).toBe('19,4°');
    expect(formatGraden(11, 0)).toBe('11°');
    expect(formatEuro(2.03)).toBe('€ 2,03');
  });
});

describe('datum en tijd in Nederlandse tijd', () => {
  // 15 april 2026, 13:42 in Nederland (zomertijd, UTC+2).
  const moment = new Date('2026-04-15T11:42:00Z');

  it('klok en datum', () => {
    expect(formatKlok(moment)).toBe('13:42');
    expect(formatDagLang(moment)).toBe('woensdag 15 april');
    expect(formatDagKort(moment)).toBe('wo 15 april');
    expect(formatWeekdag('2026-04-16')).toBe('do');
  });

  it('groet bij het uur', () => {
    expect(groet(moment)).toBe('Goedemiddag');
    expect(groet(new Date('2026-04-15T06:00:00Z'))).toBe('Goedemorgen');
    expect(groet(new Date('2026-04-15T19:00:00Z'))).toBe('Goedenavond');
    expect(groet(new Date('2026-04-15T01:00:00Z'))).toBe('Goedenacht');
  });
});
