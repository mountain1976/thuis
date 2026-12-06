import { TIJDZONE } from '../tarieven.js';
import type { Overzicht } from '../overzicht.js';

/**
 * Voorbeeldwaarden uit docs/design/schermen/Main.dc.html (een zonnige middag in april).
 * Tijden in het logboek en de uitleg liggen relatief aan `nu`, zodat ze passen bij de klok.
 */

const WOONKAMER_24U = [
  18.9, 18.7, 18.5, 18.4, 18.3, 18.2, 18.1, 18.0, 18.3, 18.6, 18.7, 18.8, 18.9, 19.0, 19.2, 19.4, 19.4, 19.3, 19.2,
  19.1, 19.0, 19.0, 18.9, 18.9,
];
const SLAAPKAMER_24U = [
  17.9, 17.8, 17.7, 17.6, 17.5, 17.4, 17.3, 17.2, 17.3, 17.5, 17.6, 17.7, 17.8, 17.8, 17.9, 18.0, 18.1, 18.0, 17.9,
  17.9, 17.8, 17.8, 17.8, 17.8,
];
const OPGEWEKT = [0.5, 1.2, 1.9, 2.6, 3.0, 3.1, 1.8];
const VERWACHT = [0.5, 1.1, 1.8, 2.5, 2.9, 3.1, 3.0, 2.7, 2.1, 1.4, 0.7, 0.2, 0.0];
const PANELEN_W = [288, 286, 287, 285, 284, 281, 283, 279, 252, 255];

const MINUUT = 60_000;

const tijdFormatter = new Intl.DateTimeFormat('nl-NL', { timeZone: TIJDZONE, hour: '2-digit', minute: '2-digit' });
const datumFormatter = new Intl.DateTimeFormat('en-CA', { timeZone: TIJDZONE, year: 'numeric', month: '2-digit', day: '2-digit' });

function geleden(nu: Date, minuten: number): Date {
  return new Date(nu.getTime() - minuten * MINUUT);
}

function dagErna(nu: Date, dagen: number): string {
  return datumFormatter.format(new Date(nu.getTime() + dagen * 24 * 60 * MINUUT));
}

export function voorbeeldOverzicht(nu: Date): Overzicht {
  const startAirco = geleden(nu, 47);
  const startTekst = tijdFormatter.format(startAirco);

  return {
    bron: 'voorbeeld',
    tijd: nu.toISOString(),
    weer: {
      buitenC: 11,
      omschrijving: 'Half bewolkt',
      icoon: 'half-bewolkt',
      maxC: 14,
      minC: 6,
      neerslagMm: 0,
      verwachting: [
        { datum: dagErna(nu, 1), maxC: 13, minC: 5 },
        { datum: dagErna(nu, 2), maxC: 12, minC: 7 },
        { datum: dagErna(nu, 3), maxC: 9, minC: 4 },
      ],
    },
    kamers: [
      {
        id: 'woonkamer',
        naam: 'Woonkamer',
        temperatuurC: 19.4,
        vochtigheidProcent: 48,
        co2Ppm: 640,
        modus: 'verwarmen',
        stand: 'verwarmt',
        verloop24u: WOONKAMER_24U,
      },
      {
        id: 'slaapkamer',
        naam: 'Slaapkamer',
        temperatuurC: 17.8,
        vochtigheidProcent: 55,
        co2Ppm: 820,
        modus: 'uit',
        stand: 'airco uit',
        verloop24u: SLAAPKAMER_24U,
      },
    ],
    stroom: { zonW: 2840, huisW: 620, aircoW: 950, terugleveringW: 1270, afnameW: 0 },
    vandaag: { opgewektKwh: 14.2, zelfverbruikProcent: 58, bespaardEuro: 2.03, verwachtKwh: 22 },
    klimaat: [
      {
        id: 'woonkamer',
        titel: 'Woonkamer',
        status: 'Verwarmt op zon',
        modus: 'verwarmen',
        temperatuurC: 19.4,
        doelC: 20,
        uitleg: `Gestart ${startTekst} · overschot 1.240 W was 10 min boven 800 W`,
        kort: 'Verwarmt op zon → 20°',
        aanwezig: true,
      },
      {
        id: 'slaapkamer',
        titel: 'Slaapkamer',
        status: 'Wacht op restruimte',
        modus: 'uit',
        temperatuurC: 17.8,
        doelC: 19,
        uitleg: 'Start als teruglevering nog 6 min boven 700 W blijft',
        kort: 'Wacht op restruimte',
        aanwezig: true,
      },
      {
        id: 'cv',
        titel: 'Cv · Atag ONE',
        status: 'Ketel uit',
        modus: 'uit',
        temperatuurC: 19.4,
        doelC: 19,
        doelToelichting: '(−1°)',
        uitleg: 'Tijdelijk 1° lager zolang de airco op zon verwarmt · warm water 58°',
        kort: 'Doel 19° · tijdelijk −1°',
        aanwezig: true,
      },
    ],
    zonPerUur: VERWACHT.map((verwachtKwh, i) => ({
      uur: 7 + i,
      opgewektKwh: OPGEWEKT[i] ?? null,
      verwachtKwh,
    })),
    panelen: PANELEN_W.map((vermogenW, i) => ({ naam: i < 8 ? `Dak ${i + 1}` : `Plat ${i - 7}`, vermogenW })),
    logboek: [
      { tijd: startAirco.toISOString(), tekst: 'Zonnesturing startte airco woonkamer · verwarmen naar 20°' },
      { tijd: startAirco.toISOString(), tekst: 'Atag ONE tijdelijk 1° lager gezet' },
      { tijd: geleden(nu, 270).toISOString(), tekst: 'Partner zette slaapkamer handmatig uit tot 12:00' },
      { tijd: geleden(nu, 642).toISOString(), tekst: 'Back-up geslaagd · lokaal en extern' },
    ],
    zonnesturing: { status: 'actief', tekst: 'Zonnesturing actief' },
  };
}
