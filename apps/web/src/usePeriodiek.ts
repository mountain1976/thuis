import { useEffect, useState } from 'react';

export type Laadstatus<T> =
  | { kind: 'laden' }
  | { kind: 'ok'; data: T }
  /** Ophalen mislukt; `data` is de laatste goede waarde, als die er is. */
  | { kind: 'fout'; message: string; data?: T };

/**
 * Haalt gegevens op en ververst ze elke `intervalMs`. Slaat een verversing over
 * zolang het tabblad verborgen is. Bij een fout blijft de laatste goede waarde staan.
 */
export function usePeriodiek<T>(
  haal: (signal: AbortSignal) => Promise<T>,
  intervalMs: number,
  actief = true,
): Laadstatus<T> {
  const [status, setStatus] = useState<Laadstatus<T>>({ kind: 'laden' });

  useEffect(() => {
    if (!actief) return;
    const controller = new AbortController();
    const laad = () =>
      haal(controller.signal).then(
        (data) => setStatus({ kind: 'ok', data }),
        (err: unknown) => {
          if (controller.signal.aborted) return;
          const message = err instanceof Error ? err.message : String(err);
          setStatus((vorig) => ({ kind: 'fout', message, data: 'data' in vorig ? vorig.data : undefined }));
        },
      );
    void laad();
    const timer = setInterval(() => {
      if (!document.hidden) void laad();
    }, intervalMs);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [haal, intervalMs, actief]);

  return status;
}

/** Huidige tijd, elke `intervalMs` bijgewerkt (voor de klok). */
export function useNu(intervalMs = 10_000): Date {
  const [nu, setNu] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNu(new Date()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return nu;
}
