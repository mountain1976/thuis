import {
  API_PREFIX,
  type Verlichting as VerlichtingData,
  type Energie,
  type Gas,
  type GastWeergave,
  type HealthResponse,
  type Klimaat,
  type LogRegel,
  type MeResponse,
  type Overzicht,
} from '@thuis/shared';

async function haal<T>(pad: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(`${API_PREFIX}${pad}`, { signal, headers: { Accept: 'application/json' } });
  if (res.status === 403) throw new Error('Je hebt geen toegang tot deze app.');
  if (!res.ok) {
    // De API geeft een Nederlandse melding mee (bijv. als Home Assistant niet bereikbaar is).
    const body = (await res.json().catch(() => null)) as { message?: unknown } | null;
    throw new Error(typeof body?.message === 'string' ? body.message : `De server antwoordde met status ${res.status}`);
  }
  return (await res.json()) as T;
}

export const fetchHealth = (signal?: AbortSignal) => haal<HealthResponse>('/health', signal);

export const fetchMe = (signal?: AbortSignal) => haal<MeResponse>('/me', signal);

export const fetchOverzicht = (signal?: AbortSignal) => haal<Overzicht>('/overzicht', signal);

export const fetchEnergie = (signal?: AbortSignal) => haal<Energie>('/energie', signal);

export const fetchKlimaat = (signal?: AbortSignal) => haal<Klimaat>('/klimaat', signal);

export const fetchLogboek = (signal?: AbortSignal) => haal<LogRegel[]>('/logboek', signal);

export const fetchGast = (signal?: AbortSignal) => haal<GastWeergave>('/gast', signal);

export const fetchGas = (signal?: AbortSignal) => haal<Gas>('/gas', signal);

export const fetchVerlichting = (signal?: AbortSignal) => haal<VerlichtingData>('/verlichting', signal);
