import { readFileSync } from 'node:fs';

export interface AppConfig {
  host: string;
  port: number;
  logLevel: string;
  version: string;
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

/** Leest de configuratie uit omgevingsvariabelen (zie .env.example). */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  return {
    host: env.HOST || '0.0.0.0',
    port: parsePort(env.PORT, 3000),
    logLevel: env.LOG_LEVEL || 'info',
    version: env.APP_VERSION || readVersion(),
  };
}
