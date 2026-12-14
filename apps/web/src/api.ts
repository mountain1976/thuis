import {
  API_PREFIX,
  type Beheer as BeheerData,
  type BedienUitkomst,
  type CvInstelUitkomst,
  type CvInstelVerzoek,
  type BedienVerzoek,
  type VerdiepingVerzoek,
  type RuimteUitVerzoek,
  type Verlichting as VerlichtingData,
  type Energie,
  type EnergiePeriode,
  type Gas,
  type GastWeergave,
  type HealthResponse,
  type Klimaat,
  type LogRegel,
  type MeResponse,
  type Overzicht,
} from '@thuis/shared';
import { apiFetch } from './sessie';

async function haal<T>(pad: string, signal?: AbortSignal): Promise<T> {
  const res = await apiFetch(`${API_PREFIX}${pad}`, { signal, headers: { Accept: 'application/json' } });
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

/** Energie van vandaag (standaard) of gisteren. */
export const fetchEnergie = (periode: EnergiePeriode = 'vandaag', signal?: AbortSignal) =>
  haal<Energie>(periode === 'vandaag' ? '/energie' : `/energie?periode=${periode}`, signal);

export const fetchKlimaat = (signal?: AbortSignal) => haal<Klimaat>('/klimaat', signal);

export const fetchLogboek = (signal?: AbortSignal) => haal<LogRegel[]>('/logboek', signal);

export const fetchBeheer = (signal?: AbortSignal) => haal<BeheerData>('/beheer', signal);

export const fetchGast = (signal?: AbortSignal) => haal<GastWeergave>('/gast', signal);

/** Gas van vandaag (standaard) of gisteren. */
export const fetchGas = (periode: EnergiePeriode = 'vandaag', signal?: AbortSignal) =>
  haal<Gas>(periode === 'vandaag' ? '/gas' : `/gas?periode=${periode}`, signal);

export const fetchVerlichting = (signal?: AbortSignal) => haal<VerlichtingData>('/verlichting', signal);

/**
 * Schrijfactie (alleen beheerders). Ook als HA niet reageert (502) geeft de API de echte
 * stand terug met een melding; die tonen we, in plaats van een stille fout.
 */
async function stuur(pad: string, body: unknown): Promise<BedienUitkomst> {
  const res = await apiFetch(`${API_PREFIX}${pad}`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => null)) as (Partial<BedienUitkomst> & { message?: unknown }) | null;
  if (data && typeof data.gelukt === 'boolean' && Array.isArray(data.apparaten)) return data as BedienUitkomst;
  if (res.status === 403 && typeof data?.message !== 'string') throw new Error('Alleen beheerders kunnen iets bedienen.');
  throw new Error(typeof data?.message === 'string' ? data.message : `De server antwoordde met status ${res.status}`);
}

export const bedien = (v: BedienVerzoek) => stuur('/bediening', v);

export const ruimteUit = (v: RuimteUitVerzoek) => stuur('/bediening/ruimte-uit', v);

/** Snelknop: alles aan of uit op een verdieping (de API kiest de apparaten). */
export const verdiepingSchakel = (v: VerdiepingVerzoek) => stuur('/bediening/verdieping', v);

/** Setpoint van de Atag ONE (alleen beheerders, na bevestiging). */
export async function cvInstellen(v: CvInstelVerzoek): Promise<CvInstelUitkomst> {
  const res = await apiFetch(`${API_PREFIX}/bediening/cv`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify(v),
  });
  const data = (await res.json().catch(() => null)) as (Partial<CvInstelUitkomst> & { message?: unknown }) | null;
  if (data && typeof data.gelukt === 'boolean') return data as CvInstelUitkomst;
  throw new Error(typeof data?.message === 'string' ? data.message : `De server antwoordde met status ${res.status}`);
}
