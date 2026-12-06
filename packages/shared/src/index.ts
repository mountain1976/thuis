/** Gedeelde types en constanten tussen API en web. */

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
  accessCheck: boolean;
}
