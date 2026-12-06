/**
 * Regels van de zonnesturing (regelaar). Bron: docs/design/README.md ("Zonnesturing").
 * Dit zijn de standaardwaarden; later zijn ze instelbaar in de app.
 *
 * Zolang er geen airco's zijn, draait de regelaar in schaduwmodus: hij rekent en logt,
 * maar bedient niets.
 */

import type { KamerId } from './overzicht.js';

export interface RuimteRegels {
  /** 1 = eerst; 2 = alleen bij restcapaciteit. */
  prioriteit: 1 | 2;
  /** Verwarmen tot minimaal deze temperatuur. */
  verwarmenTotC: number;
  /** Koelen tot deze temperatuur. */
  koelenTotC: number;
  /** Starten als de teruglevering zo lang gemiddeld boven deze waarde blijft. */
  startOverschotW: number;
}

export interface Regelaarinstellingen {
  /** Verwarmen onder deze buitentemperatuur, koelen erboven; daartussen niets. */
  seizoen: { verwarmenOnderC: number; koelenBovenC: number };
  ruimtes: Record<KamerId, RuimteRegels>;
  /** Venster voor de gemiddelden bij starten en stoppen. */
  gemiddeldOverMinuten: number;
  /** Stoppen bij gemiddeld meer dan zoveel afname van het net. */
  stopAfnameW: number;
  /** Na de slaapkamer wacht de woonkamer nog zo lang voor hij stopt. */
  stopWoonkamerNaMinuten: number;
  /** Bescherming van de compressor. */
  minimaalAanMinuten: number;
  minimaalUitMinuten: number;
  /** Zoveel graden gaat het doel van de Atag ONE omlaag als de airco op zon verwarmt. */
  cvVerlagingC: number;
  /** Bij overschot vóór dit uur mag de woonkamer `extraGradenVoorAvond` verder dan het doel. */
  extraVoorUur: number;
  extraGradenVoorAvond: number;
  /** Keuzes voor handmatig overrulen. */
  overrulenUren: readonly number[];
}

export const REGELAAR_STANDAARD: Regelaarinstellingen = {
  seizoen: { verwarmenOnderC: 15, koelenBovenC: 20 },
  ruimtes: {
    woonkamer: { prioriteit: 1, verwarmenTotC: 20, koelenTotC: 23, startOverschotW: 800 },
    slaapkamer: { prioriteit: 2, verwarmenTotC: 19, koelenTotC: 22, startOverschotW: 700 },
  },
  gemiddeldOverMinuten: 10,
  stopAfnameW: 300,
  stopWoonkamerNaMinuten: 10,
  minimaalAanMinuten: 30,
  minimaalUitMinuten: 15,
  cvVerlagingC: 1,
  extraVoorUur: 17,
  extraGradenVoorAvond: 1,
  overrulenUren: [1, 2, 4],
};
