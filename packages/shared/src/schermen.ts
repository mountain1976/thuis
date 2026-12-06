import type { Rol } from './rollen.js';

/**
 * Schermen van de app, in de volgorde van het hoofdmenu.
 * Bron: docs/design/schermen/Main.dc.html (zijbalk) en App-Overzicht.dc.html (tabbalk).
 */
export type SchermId =
  | 'overzicht'
  | 'energie'
  | 'klimaat'
  | 'zonnesturing'
  | 'verlichting'
  | 'logboek'
  | 'beheer';

export interface Scherm {
  id: SchermId;
  pad: string;
  titel: string;
  /** Extra tekst in het menu, bijv. "fase 2". */
  fase?: string;
  /** Staat in de tabbalk onderaan op de telefoon. */
  inTabbalk: boolean;
  /** Rollen die het scherm mogen openen. */
  rollen: readonly Rol[];
}

const ALLEEN_BEHEERDER = ['beheerder'] as const;

export const SCHERMEN: readonly Scherm[] = [
  { id: 'overzicht', pad: '/', titel: 'Overzicht', inTabbalk: true, rollen: ['beheerder', 'gast'] },
  { id: 'energie', pad: '/energie', titel: 'Energie', inTabbalk: true, rollen: ALLEEN_BEHEERDER },
  { id: 'klimaat', pad: '/klimaat', titel: 'Klimaat', inTabbalk: true, rollen: ALLEEN_BEHEERDER },
  { id: 'zonnesturing', pad: '/zonnesturing', titel: 'Zonnesturing', inTabbalk: false, rollen: ALLEEN_BEHEERDER },
  { id: 'verlichting', pad: '/verlichting', titel: 'Verlichting', fase: 'fase 2', inTabbalk: false, rollen: ALLEEN_BEHEERDER },
  { id: 'logboek', pad: '/logboek', titel: 'Logboek', inTabbalk: false, rollen: ALLEEN_BEHEERDER },
  { id: 'beheer', pad: '/beheer', titel: 'Beheer', inTabbalk: true, rollen: ALLEEN_BEHEERDER },
];

export function schermenVoor(rol: Rol): Scherm[] {
  return SCHERMEN.filter((s) => s.rollen.includes(rol));
}
