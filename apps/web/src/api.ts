import { API_PREFIX, type HealthResponse } from '@thuis/shared';

export async function fetchHealth(signal?: AbortSignal): Promise<HealthResponse> {
  const res = await fetch(`${API_PREFIX}/health`, { signal, headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`De server antwoordde met status ${res.status}`);
  return (await res.json()) as HealthResponse;
}
