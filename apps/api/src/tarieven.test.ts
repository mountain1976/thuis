import { describe, expect, it } from 'vitest';
import { TARIEVEN, stroomprijsPerKwh, teruglevertarief, tijdvakVoor, tijdvakVoorUur } from '@thuis/shared';

// De tarieven staan in packages/shared; die heeft geen eigen testrunner, dus ze worden hier getest.
describe('Eneco-tijdvakken', () => {
  it.each([
    [4, 'voordeel'],
    [5, 'standaard'],
    [9, 'standaard'],
    [10, 'voordeel'],
    [16, 'voordeel'],
    [17, 'standaard'],
    [21, 'standaard'],
    [22, 'voordeel'],
    [0, 'voordeel'],
  ] as const)('uur %i valt in het %s-tijdvak', (uur, tijdvak) => {
    expect(tijdvakVoorUur(uur)).toBe(tijdvak);
  });

  it('rekent in Nederlandse tijd, ook in de zomertijd', () => {
    // 15 april 13:42 lokaal = 11:42 UTC (zomertijd): voordeel.
    expect(tijdvakVoor(new Date('2026-04-15T11:42:00Z'))).toBe('voordeel');
    // 15 april 08:30 UTC = 10:30 lokaal: voordeel; 07:30 UTC = 09:30 lokaal: standaard.
    expect(tijdvakVoor(new Date('2026-04-15T07:30:00Z'))).toBe('standaard');
    // Winter: 16:30 UTC = 17:30 lokaal: standaard.
    expect(stroomprijsPerKwh(new Date('2026-12-06T16:30:00Z'))).toBe(TARIEVEN.standaardPerKwh);
  });

  it('weigert een ongeldig uur', () => {
    expect(() => tijdvakVoorUur(24)).toThrow(RangeError);
  });
});

describe('teruglevering', () => {
  it('wisselt op 1 januari 2027 (Nederlandse tijd) naar de nieuwe tarieven', () => {
    expect(teruglevertarief(new Date('2026-12-31T22:59:00Z'))).toEqual({ vergoedingPerKwh: 0.15088, kostenPerKwh: 0.14088 });
    expect(teruglevertarief(new Date('2026-12-31T23:00:00Z'))).toEqual({ vergoedingPerKwh: 0.0746, kostenPerKwh: 0.04505 });
  });
});
