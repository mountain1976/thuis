import type { KamerId, Regelaarinstellingen } from '@thuis/shared';

/**
 * Beslisregels van de zonnesturing (docs/design/README.md, "Zonnesturing").
 * Pure functie: krijgt de metingen en de huidige (virtuele) toestand en geeft terug wat
 * de regelaar zou doen. Uitvoeren gebeurt NIET: in schaduwmodus wordt alleen gelogd.
 */

export type Seizoen = 'verwarmen' | 'koelen' | 'geen';

export interface Meting {
  moment: Date;
  /** Uur in Nederlandse tijd (0–23). */
  uur: number;
  /** Teruglevering min afname, in W (positief = overschot). */
  nettoW: number;
  buitenC: number | null;
  kamerC: Record<KamerId, number | null>;
  /** Verwachte zonne-opwek komende uren (kWh); weegt mee in de uitleg, niet in de beslissing. */
  verwachtKomendKwh?: number | null;
}

export interface AircoToestand {
  aan: boolean;
  modus: Exclude<Seizoen, 'geen'> | null;
  /** Sinds wanneer aan of uit (ms sinds epoch); null = onbekend (sinds start van de app). */
  sinds: number | null;
}

export interface Toestand {
  airco: Record<KamerId, AircoToestand>;
  /** Of de Atag ONE (virtueel) 1° lager staat. */
  cvVerlaagd: boolean;
}

export interface Actie {
  soort: 'start' | 'stop' | 'cv-lager' | 'cv-terug';
  kamer?: KamerId;
  modus?: Exclude<Seizoen, 'geen'>;
  doelC?: number;
  /** Waarom, met de getallen: "overschot 1.240 W > 800 W". */
  reden: string;
}

export interface Venster {
  /** Gemiddeld netto vermogen over het venster (W). */
  gemiddeldNettoW: number;
  /** Of het venster vol is (genoeg metingen over de hele periode). */
  vol: boolean;
}

export const BEGINTOESTAND: Toestand = {
  airco: {
    woonkamer: { aan: false, modus: null, sinds: null },
    slaapkamer: { aan: false, modus: null, sinds: null },
  },
  cvVerlaagd: false,
};

const KAMERNAAM: Record<KamerId, string> = { woonkamer: 'woonkamer', slaapkamer: 'slaapkamer' };

function w(n: number): string {
  return `${Math.round(n).toLocaleString('nl-NL')} W`;
}

export function seizoen(buitenC: number | null, r: Regelaarinstellingen): Seizoen {
  if (buitenC === null) return 'geen';
  if (buitenC < r.seizoen.verwarmenOnderC) return 'verwarmen';
  if (buitenC > r.seizoen.koelenBovenC) return 'koelen';
  return 'geen';
}

/** Doeltemperatuur; bij overschot vóór 17:00 mag de woonkamer 1° verder (regel 9). */
export function doel(kamer: KamerId, modus: Exclude<Seizoen, 'geen'>, uur: number, r: Regelaarinstellingen): number {
  const regels = r.ruimtes[kamer];
  const extra = kamer === 'woonkamer' && uur < r.extraVoorUur ? r.extraGradenVoorAvond : 0;
  return modus === 'verwarmen' ? regels.verwarmenTotC + extra : regels.koelenTotC - extra;
}

function opDoel(temp: number | null, modus: Exclude<Seizoen, 'geen'>, doelC: number): boolean {
  if (temp === null) return false;
  return modus === 'verwarmen' ? temp >= doelC : temp <= doelC;
}

function minuten(sinds: number | null, nu: number): number {
  return sinds === null ? Infinity : (nu - sinds) / 60_000;
}

/**
 * Bepaalt wat de regelaar nu zou doen. Hooguit één start- of stopactie per keer;
 * de cv volgt de woonkamer.
 */
export function beslis(
  toestand: Toestand,
  meting: Meting,
  venster: Venster,
  r: Regelaarinstellingen,
): { toestand: Toestand; acties: Actie[] } {
  const nu = meting.moment.getTime();
  const acties: Actie[] = [];
  const airco = { woonkamer: { ...toestand.airco.woonkamer }, slaapkamer: { ...toestand.airco.slaapkamer } };
  const s = seizoen(meting.buitenC, r);
  const gem = venster.gemiddeldNettoW;
  const minuutVenster = `${r.gemiddeldOverMinuten} min gem.`;
  const verwachting =
    meting.verwachtKomendKwh === undefined
      ? ''
      : meting.verwachtKomendKwh === null
        ? ', verwachting nog niet beschikbaar'
        : `, verwachting komende 2 uur ${meting.verwachtKomendKwh.toLocaleString('nl-NL', { maximumFractionDigits: 1 })} kWh`;

  const kanUit = (k: KamerId) => minuten(airco[k].sinds, nu) >= r.minimaalAanMinuten;
  const kanAan = (k: KamerId) => minuten(airco[k].sinds, nu) >= r.minimaalUitMinuten;
  const stop = (k: KamerId, reden: string) => {
    airco[k] = { aan: false, modus: null, sinds: nu };
    acties.push({ soort: 'stop', kamer: k, reden });
  };
  const start = (k: KamerId, modus: Exclude<Seizoen, 'geen'>, doelC: number, reden: string) => {
    airco[k] = { aan: true, modus, sinds: nu };
    acties.push({ soort: 'start', kamer: k, modus, doelC, reden });
  };

  // 1. Stoppen: buiten het seizoen, doel bereikt, of te veel van het net.
  for (const k of ['slaapkamer', 'woonkamer'] as const) {
    const a = airco[k];
    if (!a.aan || !a.modus || !kanUit(k)) continue;
    const d = doel(k, a.modus, meting.uur, r);
    if (s !== a.modus) {
      stop(k, s === 'geen' ? `buiten ${meting.buitenC}°: geen ${a.modus} nodig` : `seizoen is nu ${s}`);
    } else if (opDoel(meting.kamerC[k], a.modus, d)) {
      stop(k, `doel bereikt: ${KAMERNAAM[k]} ${meting.kamerC[k]}° (doel ${d}°)`);
    }
  }
  if (acties.length === 0 && venster.vol && -gem > r.stopAfnameW) {
    const sk = airco.slaapkamer;
    const wk = airco.woonkamer;
    const reden = `afname ${w(-gem)} > ${w(r.stopAfnameW)} (${minuutVenster})`;
    if (sk.aan && kanUit('slaapkamer')) {
      stop('slaapkamer', reden);
    } else if (wk.aan && kanUit('woonkamer') && !sk.aan && minuten(sk.sinds, nu) >= r.stopWoonkamerNaMinuten) {
      stop('woonkamer', reden);
    }
  }

  // 2. Starten: eerst de woonkamer, de slaapkamer alleen bij restcapaciteit.
  if (acties.length === 0 && venster.vol && s !== 'geen') {
    const wk = airco.woonkamer;
    const wkDoel = doel('woonkamer', s, meting.uur, r);
    const wkOpDoel = opDoel(meting.kamerC.woonkamer, s, wkDoel);
    const wkDrempel = r.ruimtes.woonkamer.startOverschotW;
    if (!wk.aan && !wkOpDoel && meting.kamerC.woonkamer !== null && gem > wkDrempel && kanAan('woonkamer')) {
      const extra = wkDoel !== doel('woonkamer', s, 23, r) ? `, vóór ${r.extraVoorUur}:00 ${r.extraGradenVoorAvond}° extra` : '';
      start('woonkamer', s, wkDoel, `overschot ${w(gem)} > ${w(wkDrempel)} (${minuutVenster})${extra}${verwachting}`);
    } else {
      const sk = airco.slaapkamer;
      const skDoel = doel('slaapkamer', s, meting.uur, r);
      const skDrempel = r.ruimtes.slaapkamer.startOverschotW;
      if (
        (wk.aan || wkOpDoel) &&
        !sk.aan &&
        meting.kamerC.slaapkamer !== null &&
        !opDoel(meting.kamerC.slaapkamer, s, skDoel) &&
        gem > skDrempel &&
        kanAan('slaapkamer')
      ) {
        start('slaapkamer', s, skDoel, `restruimte ${w(gem)} > ${w(skDrempel)} (${minuutVenster})${verwachting}`);
      }
    }
  }

  // 3. Cv: verwarmt de airco de woonkamer op zon, dan de Atag ONE 1° lager (regel 7).
  let cvVerlaagd = toestand.cvVerlaagd;
  const wkVerwarmt = airco.woonkamer.aan && airco.woonkamer.modus === 'verwarmen';
  if (wkVerwarmt && !cvVerlaagd) {
    cvVerlaagd = true;
    acties.push({ soort: 'cv-lager', reden: `${r.cvVerlagingC}° lager · airco woonkamer verwarmt op zon` });
  } else if (!wkVerwarmt && cvVerlaagd) {
    cvVerlaagd = false;
    acties.push({ soort: 'cv-terug', reden: 'terugzetten naar het normale doel · airco woonkamer verwarmt niet meer' });
  }

  return { toestand: { airco, cvVerlaagd }, acties };
}

/** Logregel voor een actie, met "zou" omdat er in schaduwmodus niets gebeurt. */
export function beschrijf(actie: Actie): string {
  switch (actie.soort) {
    case 'start':
      return `Zou airco ${KAMERNAAM[actie.kamer!]} starten · ${actie.modus} naar ${actie.doelC}° · ${actie.reden}`;
    case 'stop':
      return `Zou airco ${KAMERNAAM[actie.kamer!]} stoppen · ${actie.reden}`;
    case 'cv-lager':
      return `Zou Atag ONE ${actie.reden.replace(' · ', ' zetten · ')}`;
    case 'cv-terug':
      return `Zou Atag ONE ${actie.reden}`;
  }
}

