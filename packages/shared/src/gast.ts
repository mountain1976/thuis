/**
 * Gastweergave (App-Gast.dc.html): alleen kijken naar live energie, kamertemperaturen en de
 * standen van airco, cv en lampen. Bewust GEEN historie, logboek, aanwezigheid of systeemstatus.
 */

export interface GastRuimte {
  naam: string;
  temperatuurC: number | null;
  /** Bijv. "Airco verwarmt · doel 20°" of "Airco uit". */
  stand: string;
  /** Voor de kleur: oranje bij verwarmen, blauw bij koelen. */
  modus: 'verwarmen' | 'koelen' | 'uit';
}

export interface GastWeergave {
  zonW: number;
  opgewektVandaagKwh: number;
  ruimtes: GastRuimte[];
  /** Tot wanneer de gast toegang heeft (ISO 8601); null = onbekend. */
  geldigTot: string | null;
}
