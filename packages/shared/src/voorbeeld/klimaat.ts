import type { Klimaat } from '../klimaat.js';
import { LUCHT_STANDAARD, type LuchtUur } from '../lucht.js';
import { TIJDZONE } from '../tarieven.js';
import { REGELAAR_STANDAARD } from '../zonnesturing.js';

const tijd = new Intl.DateTimeFormat('nl-NL', { timeZone: TIJDZONE, hour: '2-digit', minute: '2-digit' });

const ONECTA = 'Via Daikin Onecta (cloud): opdrachten met max. 1 per 10 min. Met Faikin wordt dit direct en lokaal.';

/** Voorbeeldwaarden uit docs/design/schermen/App-Woonkamer.dc.html. */
export function voorbeeldKlimaat(nu: Date): Klimaat {
  const start = tijd.format(new Date(nu.getTime() - 47 * 60_000));
  return {
    bron: 'voorbeeld',
    tijd: nu.toISOString(),
    aircos: [
      {
        kamer: 'woonkamer',
        naam: 'Airco woonkamer',
        model: 'Daikin Perfera FTXM35R',
        modus: 'warm',
        doelC: 20,
        nuC: 19.4,
        vochtigheidProcent: 48,
        vermogenW: 950,
        status: 'Verwarmt op zon',
        zonnesturingAan: true,
        waarom: `Waarom aan: sinds ${start} gemiddeld 1.240 W teruglevering. Stopt als het huis 10 min meer dan 300 W van het net haalt.`,
        overruledTot: null,
        koppeling: ONECTA,
      },
      {
        kamer: 'slaapkamer',
        naam: 'Airco slaapkamer',
        model: 'Daikin Perfera',
        modus: 'uit',
        doelC: 19,
        nuC: 17.8,
        vochtigheidProcent: 55,
        vermogenW: 0,
        status: 'Wacht op restruimte',
        zonnesturingAan: true,
        waarom: 'Waarom uit: start als de teruglevering nog 6 min boven 700 W blijft.',
        overruledTot: null,
        koppeling: ONECTA,
      },
    ],
    kamers: [
      { kamer: 'woonkamer', naam: 'Woonkamer', nuC: 19.4, vochtigheidProcent: 48 },
      { kamer: 'slaapkamer', naam: 'Slaapkamer', nuC: 17.8, vochtigheidProcent: 55 },
    ],
    regels: REGELAAR_STANDAARD,
    schaduwmodus: false,
    lucht: {
      buiten: { buitenC: 11, omschrijving: 'Half bewolkt', icoon: 'half-bewolkt' },
      kamers: [
        { kamer: 'woonkamer', naam: 'Woonkamer', temperatuurC: 19.4, co2Ppm: 823, vochtigheidProcent: 48, historie: historie(nu, 19.4, 823, 48, 0) },
        { kamer: 'slaapkamer', naam: 'Slaapkamer', temperatuurC: 17.8, co2Ppm: 1520, vochtigheidProcent: 63, historie: historie(nu, 17.8, 1520, 63, 7) },
      ],
      grenzen: LUCHT_STANDAARD,
    },
    cv: {
      naam: 'Atag ONE',
      beschikbaar: true,
      kamerC: 19.4,
      doelC: 20,
      verwarmt: true,
      sinds: new Date(nu.getTime() - 25 * 60_000).toISOString(),
      laatstVerwarmd: null,
      verwarmdVandaagMin: 134,
      tapwater: { temperatuurC: 52, doelC: 55, stand: 'Eco' },
      waterdrukBar: 1.6,
      branderuren: 4821,
      vlamProcent: 38,
      storing: null,
      storingBekend: false,
      bedienen: 'niet-gekoppeld',
    },
  };
}

/** Voorbeeldverloop over 24 uur: 's nachts loopt de CO2 op, overdag zakt hij. */
function historie(nu: Date, temp: number, co2: number, vocht: number, fase: number): LuchtUur[] {
  const uur = Math.floor(nu.getTime() / 3_600_000) * 3_600_000;
  return Array.from({ length: 24 }, (_, i) => {
    const golf = Math.sin(((i + fase) / 24) * 2 * Math.PI);
    return {
      tijd: new Date(uur - (23 - i) * 3_600_000).toISOString(),
      temperatuurC: Math.round((temp - 0.8 + golf * 0.8) * 10) / 10,
      co2Ppm: Math.round(co2 * (0.75 + 0.25 * golf)),
      vochtigheidProcent: Math.round(vocht - 4 + golf * 4),
    };
  });
}
