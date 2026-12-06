import { describe, expect, it } from 'vitest';
import { REGELAAR_STANDAARD as R } from '@thuis/shared';
import { BEGINTOESTAND, beschrijf, beslis, doel, seizoen, type Meting, type Toestand } from './beslis.js';
import { SchaduwRegelaar, type RegelaarMeting } from './regelaar.js';

const MIN = 60_000;
/** 15 april 2026, 13:00 in Nederland. */
const T0 = Date.parse('2026-04-15T11:00:00Z');

function meting(over: Partial<Meting> & { minuut?: number } = {}): Meting {
  const moment = new Date(T0 + (over.minuut ?? 0) * MIN);
  return {
    moment,
    uur: 13,
    nettoW: 0,
    buitenC: 11,
    kamerC: { woonkamer: 19.4, slaapkamer: 17.8 },
    ...over,
  };
}

const vol = (gemiddeldNettoW: number) => ({ gemiddeldNettoW, vol: true });

function aan(kamer: 'woonkamer' | 'slaapkamer', sindsMinuut: number, t: Toestand = BEGINTOESTAND): Toestand {
  return {
    ...t,
    airco: { ...t.airco, [kamer]: { aan: true, modus: 'verwarmen', sinds: T0 + sindsMinuut * MIN } },
  };
}

describe('seizoen en doel', () => {
  it('verwarmt onder 15°, koelt boven 20°, daartussen niets', () => {
    expect(seizoen(11, R)).toBe('verwarmen');
    expect(seizoen(17, R)).toBe('geen');
    expect(seizoen(25, R)).toBe('koelen');
    expect(seizoen(null, R)).toBe('geen');
  });

  it('geeft de woonkamer vóór 17:00 1° extra', () => {
    expect(doel('woonkamer', 'verwarmen', 13, R)).toBe(21);
    expect(doel('woonkamer', 'verwarmen', 18, R)).toBe(20);
    expect(doel('woonkamer', 'koelen', 13, R)).toBe(22);
    expect(doel('slaapkamer', 'verwarmen', 13, R)).toBe(19);
  });
});

describe('beslis', () => {
  it('doet niets zolang er geen 10 minuten aan metingen zijn', () => {
    expect(beslis(BEGINTOESTAND, meting(), { gemiddeldNettoW: 2000, vol: false }, R).acties).toEqual([]);
  });

  it('start de woonkamer bij overschot boven 800 W en zet de cv 1° lager', () => {
    const { toestand, acties } = beslis(BEGINTOESTAND, meting(), vol(1240), R);
    expect(acties.map(beschrijf)).toEqual([
      'Zou airco woonkamer starten · verwarmen naar 21° · overschot 1.240 W > 800 W (10 min gem.), vóór 17:00 1° extra',
      'Zou Atag ONE 1° lager zetten · airco woonkamer verwarmt op zon',
    ]);
    expect(toestand.airco.woonkamer.aan).toBe(true);
    expect(toestand.cvVerlaagd).toBe(true);
  });

  it('start niet bij te weinig overschot, buiten het seizoen of als de kamer al warm is', () => {
    expect(beslis(BEGINTOESTAND, meting(), vol(700), R).acties).toEqual([]);
    expect(beslis(BEGINTOESTAND, meting({ buitenC: 17 }), vol(2000), R).acties).toEqual([]);
    expect(beslis(BEGINTOESTAND, meting({ kamerC: { woonkamer: 21.2, slaapkamer: 19.2 } }), vol(2000), R).acties).toEqual([]);
  });

  it('start de slaapkamer pas als de woonkamer draait en er restruimte boven 700 W is', () => {
    const t = { ...aan('woonkamer', -20), cvVerlaagd: true };
    const { acties } = beslis(t, meting(), vol(750), R);
    expect(acties.map(beschrijf)).toEqual([
      'Zou airco slaapkamer starten · verwarmen naar 19° · restruimte 750 W > 700 W (10 min gem.)',
    ]);
  });

  it('stopt bij afname eerst de slaapkamer en na 10 minuten de woonkamer', () => {
    let t: Toestand = { ...aan('slaapkamer', -40, aan('woonkamer', -60)), cvVerlaagd: true };
    let r = beslis(t, meting(), vol(-400), R);
    expect(r.acties.map(beschrijf)).toEqual(['Zou airco slaapkamer stoppen · afname 400 W > 300 W (10 min gem.)']);
    t = r.toestand;
    expect(beslis(t, meting({ minuut: 5 }), vol(-400), R).acties).toEqual([]);
    r = beslis(t, meting({ minuut: 10 }), vol(-400), R);
    expect(r.acties.map(beschrijf)).toEqual([
      'Zou airco woonkamer stoppen · afname 400 W > 300 W (10 min gem.)',
      'Zou Atag ONE terugzetten naar het normale doel · airco woonkamer verwarmt niet meer',
    ]);
  });

  it('laat een airco minstens 30 minuten aan en 15 minuten uit', () => {
    const net = { ...aan('woonkamer', -10), cvVerlaagd: true };
    expect(beslis(net, meting(), vol(-1000), R).acties).toEqual([]);
    const netUit: Toestand = {
      ...BEGINTOESTAND,
      airco: { ...BEGINTOESTAND.airco, woonkamer: { aan: false, modus: null, sinds: T0 - 5 * MIN } },
    };
    expect(beslis(netUit, meting(), vol(2000), R).acties).toEqual([]);
  });

  it('stopt als het doel bereikt is', () => {
    const t = { ...aan('woonkamer', -45), cvVerlaagd: true };
    const r = beslis(t, meting({ kamerC: { woonkamer: 21.1, slaapkamer: 17.8 } }), vol(1500), R);
    expect(beschrijf(r.acties[0]!)).toBe('Zou airco woonkamer stoppen · doel bereikt: woonkamer 21.1° (doel 21°)');
  });

  it('koelt in de zomer naar 22° vóór 17:00', () => {
    const r = beslis(BEGINTOESTAND, meting({ buitenC: 26, kamerC: { woonkamer: 24.5, slaapkamer: 23 } }), vol(1500), R);
    expect(beschrijf(r.acties[0]!)).toMatch(/^Zou airco woonkamer starten · koelen naar 22°/);
    expect(r.acties.some((a) => a.soort === 'cv-lager')).toBe(false);
  });
});

describe('SchaduwRegelaar', () => {
  function regelaar(metingen: (minuut: number) => RegelaarMeting | Error) {
    let minuut = 0;
    const r = new SchaduwRegelaar({
      meet: async () => {
        const m = metingen(minuut);
        if (m instanceof Error) throw m;
        return m;
      },
    });
    return {
      r,
      async loop(totMinuut: number) {
        for (; minuut <= totMinuut; minuut++) await r.stap(new Date(T0 + minuut * MIN));
      },
    };
  }

  const zonnig = (): RegelaarMeting => ({ nettoW: 1240, buitenC: 11, kamerC: { woonkamer: 19.4, slaapkamer: 17.8 } });

  it('logt na 10 minuten overschot dat hij de woonkamer zou starten, zonder iets te bedienen', async () => {
    const { r, loop } = regelaar(zonnig);
    await loop(7);
    expect(r.logboek()).toEqual([]);
    await loop(9);
    const teksten = r.logboek().map((l) => l.tekst);
    expect(teksten).toContain('Zou Atag ONE 1° lager zetten · airco woonkamer verwarmt op zon');
    expect(teksten.at(-1)).toMatch(/^Zou airco woonkamer starten · verwarmen naar 21° · overschot 1.240 W/);
  });

  it('rekent het geschatte verbruik van een virtuele airco mee, zodat de slaapkamer niet meteen volgt', async () => {
    const { r, loop } = regelaar(zonnig);
    await loop(40);
    expect(r.logboek().some((l) => l.tekst.includes('slaapkamer starten'))).toBe(false);
    expect(r.samenvatting().aan).toEqual({ woonkamer: true, slaapkamer: false });
  });

  it('meldt een meetfout één keer en daarna het herstel', async () => {
    const { r, loop } = regelaar((m) => (m < 3 ? new Error('HA weg') : zonnig()));
    await loop(4);
    expect(r.logboek().map((l) => l.tekst)).toEqual(['Zonnesturing meet weer', 'Zonnesturing kan niet meten: HA weg']);
  });
});

describe('metRegelaar', () => {
  it('zet het logboek en de overweging van de schaduwregelaar in de schermen', async () => {
    const { voorbeeldBron } = await import('../bron.js');
    const { metRegelaar } = await import('./bron.js');
    const r = new SchaduwRegelaar({
      meet: async () => ({ nettoW: 1240, buitenC: 11, kamerC: { woonkamer: 19.4, slaapkamer: 17.8 } }),
    });
    for (let m = 0; m <= 9; m++) await r.stap(new Date(T0 + m * MIN));
    const bron = metRegelaar(voorbeeldBron, r);
    const o = await bron.overzicht(new Date(T0 + 9 * MIN));
    expect(o.zonnesturing).toEqual({ status: 'schaduw', tekst: 'Zonnesturing in schaduwmodus' });
    expect(o.logboek[0]?.tekst).toMatch(/^Zou (airco woonkamer starten|Atag ONE)/);
    const woonkamer = o.klimaat.find((k) => k.id === 'woonkamer')!;
    expect(woonkamer.status).toBe('Zou nu draaien (schaduw)');
    expect(woonkamer.modus).toBe('verwarmen'); // voorbeelddata; live blijft dit 'uit'
    expect((await bron.energie(new Date())).zonnesturing).toMatch(/^schaduwmodus/);
    expect(await bron.logboek(new Date())).toEqual(r.logboek());
  });
});
