/** Gegevens voor het scherm Beheer (App-Beheer.dc.html). Alleen voor beheerders. */

import type { Rol } from './rollen.js';

export type StatusToon = 'ok' | 'let-op' | 'onbekend';

export interface StatusRegel {
  naam: string;
  waarde: string;
  toon: StatusToon;
}

export interface BeheerGebruiker {
  email: string;
  rol: Rol;
  /** Bijv. "Beheerder · via Google (Cloudflare Access)". */
  toelichting: string;
}

export interface Beheer {
  gebruikers: BeheerGebruiker[];
  beveiliging: StatusRegel[];
  koppelingen: StatusRegel[];
}
