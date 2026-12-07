/** Cv-ketel (Atag ONE), alleen lezen. Getoond op Klimaat. */

export type WaterdrukNiveau = 'te-laag' | 'goed' | 'hoog';

/** Waterdruk van de cv: onder 1,0 bar bijvullen; boven 2,5 bar hoog. */
export const WATERDRUK = { bijvullenOnder: 1.0, hoogBoven: 2.5 };

export const WATERDRUK_LABEL: Record<WaterdrukNiveau, string> = {
  'te-laag': 'Te laag – bijvullen',
  goed: 'Goed',
  hoog: 'Hoog',
};

export function waterdrukNiveau(bar: number): WaterdrukNiveau {
  if (bar < WATERDRUK.bijvullenOnder) return 'te-laag';
  if (bar > WATERDRUK.hoogBoven) return 'hoog';
  return 'goed';
}

export interface CvKetel {
  /** Bijv. "Atag ONE". */
  naam: string;
  /** Thermostaat bereikbaar in HA. */
  beschikbaar: boolean;
  kamerC: number | null;
  doelC: number | null;
  /** true = de ketel verwarmt nu (hvac_action heating); null = onbekend. */
  verwarmt: boolean | null;
  /** Sinds wanneer de huidige stand (verwarmen of niet) geldt (ISO 8601), uit de HA-geschiedenis. */
  sinds: string | null;
  /** Wanneer de ketel voor het laatst verwarmde (eind van de laatste periode, ISO); null = vandaag niet. */
  laatstVerwarmd: string | null;
  /** Minuten verwarmd vandaag (sinds 00:00 NL); null = geschiedenis niet beschikbaar. */
  verwarmdVandaagMin: number | null;
  /** Warm tapwater: temperatuur en stand, als de integratie die heeft. */
  tapwater: { temperatuurC: number | null; doelC: number | null; stand: string | null } | null;
  waterdrukBar: number | null;
  /** Totaal aantal branderuren (teller van de ketel). */
  branderuren: number | null;
  /** Vlam/modulatie nu (%). */
  vlamProcent: number | null;
  /** Storingsmelding van de ketel; null = geen storing gemeld of niet beschikbaar (zie storingBekend). */
  storing: string | null;
  /** Of de integratie überhaupt een storing kan melden. */
  storingBekend: boolean;
}
