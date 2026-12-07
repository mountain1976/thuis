import { describe, expect, it } from 'vitest';
import { openOpslag } from '../opslag.js';
import { beslis, BEGINTOESTAND } from '../regelaar/beslis.js';
import { REGELAAR_STANDAARD } from '@thuis/shared';
import { urenVoorGrafiek } from './berekening.js';
import { HaBron } from './bron.js';
import { zonVerwachtingUitAntwoord, type HaLezer, type HaState } from './client.js';
import { verwachtingVandaag, verwachtKomendeUren, verwachtTotaal, ZonOpslag } from './verwachting.js';

/** 15 april 2026, 13:42 NL (zomertijd, UTC+2). */
const NU = new Date('2026-04-15T11:42:00Z');

/** Antwoord van energy/solar_forecast: Wh per uur, sleutel = begin van het uur. */
const ANTWOORD = {
  abc: {
    wh_hours: {
      '2026-04-15T05:00:00+00:00': 100, // 07:00 NL
      '2026-04-15T10:00:00+00:00': 1500, // 12:00 NL
      '2026-04-15T11:00:00+00:00': 1600, // 13:00 NL
      '2026-04-15T12:00:00+00:00': 1400, // 14:00 NL
      '2026-04-15T16:00:00+00:00': 200, // 18:00 NL
      '2026-04-16T10:00:00+00:00': 999, // morgen
    },
  },
  def: { wh_hours: { '2026-04-15T10:00:00+00:00': 500 } }, // tweede dakvlak
};

describe('Forecast.Solar-verwachting', () => {
  const v = zonVerwachtingUitAntwoord(ANTWOORD);

  it('telt de koppelingen op en zet ze om naar uren van vandaag (NL) in kWh', () => {
    const perUur = verwachtingVandaag(v, NU)!;
    expect([...perUur]).toEqual([
      [7, 0.1],
      [12, 2],
      [13, 1.6],
      [14, 1.4],
      [18, 0.2],
    ]);
    expect(verwachtTotaal(perUur)).toBe(5.3);
    expect(verwachtKomendeUren(v, NU, 2)).toBe(3);
  });

  it('geeft null (niet 0) zonder verwachting', () => {
    expect(zonVerwachtingUitAntwoord({})).toBeNull();
    expect(zonVerwachtingUitAntwoord(null)).toBeNull();
    expect(verwachtingVandaag(null, NU)).toBeNull();
    expect(verwachtTotaal(null)).toBeNull();
    expect(verwachtKomendeUren(null, NU)).toBeNull();
    const uren = urenVoorGrafiek(new Map(), 13);
    expect(uren.every((u) => u.verwachtKwh === null)).toBe(true);
  });

  it('loopt in de grafiek door tot het laatste uur met zon; komende uren alleen verwachting', () => {
    const uren = urenVoorGrafiek(new Map([[12, { opwek: 1.8, afname: 0.2, terug: 1 }]]), 13, verwachtingVandaag(v, NU));
    expect(uren.map((u) => u.uur)).toEqual(Array.from({ length: 19 }, (_, i) => i));
    expect(uren[12]).toEqual({ uur: 12, opgewektKwh: 1.8, verbruiktKwh: 1, verwachtKwh: 2 });
    expect(uren[14]).toEqual({ uur: 14, opgewektKwh: null, verbruiktKwh: null, verwachtKwh: 1.4 });
    expect(uren[3]!.verwachtKwh).toBe(0);
  });
});

describe('ZonOpslag', () => {
  it('bewaart verwachting naast werkelijk; de verwachting van een begonnen uur ligt vast', () => {
    const opslag = new ZonOpslag(openOpslag(':memory:'));
    opslag.bewaar(NU, new Map([[13, 1.6], [14, 1.4]]), new Map([[13, 0.9]]));
    // Later een nieuwe verwachting: 13 uur is al begonnen, 14 uur nog niet.
    opslag.bewaar(NU, new Map([[13, 9], [14, 1.2]]), new Map([[13, 1.1]]));
    expect(opslag.dag('2026-04-15')).toEqual([
      { datum: '2026-04-15', uur: 13, verwachtKwh: 1.6, werkelijkKwh: 1.1 },
      { datum: '2026-04-15', uur: 14, verwachtKwh: 1.2, werkelijkKwh: null },
    ]);
  });
});

describe('HaBron met verwachting', () => {
  const STATES: HaState[] = [
    { entity_id: 'sensor.energy_production_today', state: '18.43', attributes: { unit_of_measurement: 'kWh', friendly_name: 'Estimated energy production - today' } },
    { entity_id: 'sensor.dak_envoy_1_energieproductie_vandaag', state: '4.1', attributes: { unit_of_measurement: 'kWh' } },
  ];
  const lezer = (zon?: HaLezer['zonVerwachting']): HaLezer =>
    ({
      states: async () => STATES,
      statistieken: async () => ({}),
      weersverwachting: async () => [],
      ...(zon ? { zonVerwachting: zon } : {}),
    }) as unknown as HaLezer;

  it('toont de verwachting per uur en het totaal in Energie en Overzicht, en bewaart ze', async () => {
    const db = openOpslag(':memory:');
    const bron = new HaBron({ lezer: lezer(async () => zonVerwachtingUitAntwoord(ANTWOORD)), zonOpslag: new ZonOpslag(db) });
    const e = await bron.energie(NU);
    expect(e.verwachtTotaalKwh).toBe(5.3);
    expect(e.perUur.find((u) => u.uur === 14)?.verwachtKwh).toBe(1.4);
    expect((await bron.overzicht(NU)).vandaag.verwachtKwh).toBe(5.3);
    expect(new ZonOpslag(db).dag('2026-04-15').find((r) => r.uur === 14)?.verwachtKwh).toBe(1.4);
  });

  it('valt voor het totaal terug op de sensor van Forecast.Solar (niet de Envoy)', async () => {
    const e = await new HaBron({ lezer: lezer() }).energie(NU);
    expect(e.verwachtTotaalKwh).toBe(18.4);
    expect(e.perUur.every((u) => u.verwachtKwh === null)).toBe(true);
  });

  it('een fout bij ophalen geeft "geen verwachting", geen 0', async () => {
    const e = await new HaBron({
      lezer: lezer(async () => {
        throw new Error('Unknown command');
      }),
    }).energie(NU);
    expect(e.perUur.every((u) => u.verwachtKwh === null)).toBe(true);
  });

});

describe('regelaar weegt de verwachting mee in zijn log', () => {
  it('noemt de verwachting van de komende 2 uur bij een start', () => {
    const meting = {
      moment: NU,
      uur: 13,
      nettoW: 0,
      buitenC: 11,
      kamerC: { woonkamer: 19.4, slaapkamer: 17.8 },
      verwachtKomendKwh: 3,
    };
    const r = beslis(BEGINTOESTAND, meting, { gemiddeldNettoW: 1240, vol: true }, REGELAAR_STANDAARD);
    expect(r.acties[0]!.reden).toMatch(/verwachting komende 2 uur 3 kWh$/);
    const zonder = beslis(BEGINTOESTAND, { ...meting, verwachtKomendKwh: null }, { gemiddeldNettoW: 1240, vol: true }, REGELAAR_STANDAARD);
    expect(zonder.acties[0]!.reden).toMatch(/verwachting nog niet beschikbaar$/);
  });
});
