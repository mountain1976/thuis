import type { Klimaat } from '../klimaat.js';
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
  };
}
