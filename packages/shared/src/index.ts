/** Gedeelde types en constanten tussen API en web. */

import type { Rol } from './rollen.js';

export * from './rollen.js';
export * from './schermen.js';
export * from './tarieven.js';
export * from './overzicht.js';
export * from './energie.js';
export * from './zonnesturing.js';
export * from './klimaat.js';
export * from './beheer.js';
export * from './huis.js';
export * from './verlichting.js';
export * from './gast.js';
export * from './voorbeeld/overzicht.js';
export * from './voorbeeld/energie.js';
export * from './voorbeeld/klimaat.js';

export const API_PREFIX = '/api';

export type HealthStatus = 'ok';

export interface HealthResponse {
  status: HealthStatus;
  /** Versie van de app (uit package.json of APP_VERSION). */
  version: string;
  /** Seconden sinds de start van het proces. */
  uptimeSeconds: number;
  /** Tijdstip van de meting, ISO 8601. */
  time: string;
  /** Of de Cloudflare Access-controle aanstaat. */
  accessCheck: boolean;
}

export interface ApiError {
  error: string;
  message: string;
}

export interface MeResponse {
  /** E-mailadres uit de Cloudflare Access-token; null als de controle uitstaat. */
  email: string | null;
  /** Rol uit de eigen gebruikerslijst; beheerder als de controle uitstaat (lokale ontwikkeling). */
  rol: Rol;
  accessCheck: boolean;
}
export * from './voorbeeld/verlichting.js';
export * from './lucht.js';
export * from './cv.js';
export * from './gas.js';
