/**
 * Rollen en rechten. Bron: docs/design/README.md ("Rollen").
 *
 * - Beheerder (2): ziet en bedient alles, inclusief regels en gebruikersbeheer.
 *   Logt in met Google (tweestapsverificatie) via Cloudflare Access.
 * - Gast: alleen kijken naar live energie, kamertemperaturen en de standen van airco,
 *   cv en lampen. Logt in met een eenmalige code per e-mail; toegang verloopt.
 *   Gasten zien geen aanwezigheid, historie, logboek of systeemstatus.
 */

export type Rol = 'beheerder' | 'gast';

export const ROL_LABEL: Record<Rol, string> = {
  beheerder: 'Beheerder',
  gast: 'Gast',
};

export interface Rechten {
  /** Iets bedienen: airco, cv, lampen, pauzeren, overrulen. */
  bedienen: boolean;
  /** Regels van de zonnesturing en gebruikers beheren. */
  beheren: boolean;
  /** Historie, logboek, aanwezigheid en systeemstatus zien. */
  historieEnSysteem: boolean;
}

export const RECHTEN: Record<Rol, Rechten> = {
  beheerder: { bedienen: true, beheren: true, historieEnSysteem: true },
  gast: { bedienen: false, beheren: false, historieEnSysteem: false },
};
