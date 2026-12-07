import type { Energie } from '../energie.js';

/** Voorbeeldwaarden uit docs/design/schermen/Energie.dc.html (een zonnige middag in april). */

const OPGEWEKT = [0.1, 0.5, 1.2, 1.9, 2.6, 3.0, 3.1, 1.8];
const VERWACHT = [0.1, 0.5, 1.1, 1.8, 2.5, 2.9, 3.1, 3.0, 2.7, 2.1, 1.4, 0.7, 0.2, 0.0, 0.0, 0.0];
const VERBRUIKT = [0.3, 0.6, 0.9, 1.4, 1.6, 1.1, 1.0, 1.5];
const MAANDEN = [105, 240, 490, 560, 625, 640, 570, 575, 405, 195, 170, 140];
const PANELEN = [1.47, 1.46, 1.47, 1.45, 1.45, 1.43, 1.44, 1.42, 1.28, 1.3];

export function voorbeeldEnergie(nu: Date): Energie {
  return {
    bron: 'voorbeeld',
    tijd: nu.toISOString(),
    stroom: { zonW: 2840, huisW: 620, aircoW: 950, terugleveringW: 1270, afnameW: 0 },
    aircos: [
      { kamer: 'woonkamer', naam: 'Airco woonkamer', vermogenW: 950, stand: 'verwarmt' },
      { kamer: 'slaapkamer', naam: 'Airco slaapkamer', vermogenW: 0, stand: 'wacht' },
    ],
    gasM3PerUur: 0,
    zonnesturing: 'slaapkamer start bij nog 700 W extra',
    // Zoals in het ontwerp: licht beneden, airco woonkamer verwarmt.
    huis: { licht: { beneden: true, boven: false, zolder: false }, airco: { woonkamer: 'verwarmen', slaapkamer: null } },
    vandaag: {
      opgewektKwh: 14.2,
      verbruiktKwh: 9.8,
      teruggeleverdKwh: 6.0,
      vanNetKwh: 1.6,
      zelfverbruikProcent: 58,
      zelfvoorzienendProcent: 84,
      zelfVerbruiktKwh: { voordeel: 6.6, standaard: 1.6 },
    },
    verwachtTotaalKwh: 22,
    perUur: VERWACHT.map((verwachtKwh, i) => ({
      uur: 6 + i,
      opgewektKwh: OPGEWEKT[i] ?? null,
      verbruiktKwh: VERBRUIKT[i] ?? null,
      verwachtKwh,
    })),
    zonBestemming: { aircoWoonkamerKwh: 2.1, aircoSlaapkamerKwh: 0, huisKwh: 6.1, netKwh: 6.0 },
    perMaand: { jaar: 2025, maanden: MAANDEN.map((kwh, i) => ({ maand: i + 1, kwh })) },
    panelenVandaag: PANELEN.map((kwh, i) => ({ naam: i < 8 ? `Dak ${i + 1}` : `Plat ${i - 7}`, kwh })),
  };
}
