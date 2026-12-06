import { readFileSync } from 'node:fs';

export interface AccessConfig {
  enabled: boolean;
  /** Bijv. https://<team>.cloudflareaccess.com (zonder slash aan het eind). */
  teamDomain: string;
  audience: string;
}

export interface AppConfig {
  host: string;
  port: number;
  logLevel: string;
  version: string;
  access: AccessConfig;
  /** E-mailadressen van de beheerders (kleine letters). Tijdelijk, tot de gebruikerstabel er is. */
  beheerders: string[];
  /** Map met de gebouwde web-app (apps/web/dist); null = geen statische bestanden. */
  webDistDir: string | null;
}

function readVersion(): string {
  try {
    const pkg = JSON.parse(
      readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
    ) as { version?: string };
    return pkg.version ?? 'onbekend';
  } catch {
    return 'onbekend';
  }
}

function parsePort(value: string | undefined, fallback: number): number {
  if (value === undefined || value === '') return fallback;
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`Ongeldige PORT: "${value}"`);
  }
  return port;
}

function parseBool(name: string, value: string | undefined, fallback: boolean): boolean {
  if (value === undefined || value === '') return fallback;
  const v = value.trim().toLowerCase();
  if (['true', '1', 'ja', 'aan'].includes(v)) return true;
  if (['false', '0', 'nee', 'uit'].includes(v)) return false;
  throw new Error(`Ongeldige waarde voor ${name}: "${value}" (gebruik true of false)`);
}

function normalizeTeamDomain(value: string): string {
  const trimmed = value.trim().replace(/\/+$/, '');
  if (trimmed === '') return '';
  return /^https?:\/\//.test(trimmed) ? trimmed : `https://${trimmed}`;
}

/** Leest de configuratie uit omgevingsvariabelen (zie .env.example). */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const access: AccessConfig = {
    // Standaard aan: uitzetten moet een bewuste keuze zijn.
    enabled: parseBool('CF_ACCESS_ENABLED', env.CF_ACCESS_ENABLED, true),
    teamDomain: normalizeTeamDomain(env.CF_ACCESS_TEAM_DOMAIN ?? ''),
    audience: (env.CF_ACCESS_AUD ?? '').trim(),
  };
  if (access.enabled && (!access.teamDomain || !access.audience)) {
    throw new Error(
      'CF_ACCESS_ENABLED staat aan, maar CF_ACCESS_TEAM_DOMAIN en/of CF_ACCESS_AUD ontbreken. ' +
        'Vul ze in of zet CF_ACCESS_ENABLED=false (alleen voor lokale ontwikkeling).',
    );
  }

  const beheerders = (env.BEHEERDERS ?? '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter((e) => e !== '');
  if (access.enabled && beheerders.length === 0) {
    throw new Error(
      'CF_ACCESS_ENABLED staat aan, maar BEHEERDERS is leeg. ' +
        'Zet de e-mailadressen van de beheerders in BEHEERDERS (komma-gescheiden).',
    );
  }

  return {
    host: env.HOST || '0.0.0.0',
    port: parsePort(env.PORT, 3000),
    logLevel: env.LOG_LEVEL || 'info',
    version: env.APP_VERSION || readVersion(),
    access,
    beheerders,
    webDistDir: env.WEB_DIST_DIR?.trim() || null,
  };
}
