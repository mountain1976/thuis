import { useEffect, useState } from 'react';
import { SessieVerlopenFout } from './sessie';

export type Laadstatus<T> =
  | { kind: 'laden' }
  /** `bijgewerkt`: moment van het laatste goede antwoord (ISO). */
  | { kind: 'ok'; data: T; bijgewerkt?: string }
  /** Ophalen mislukt; `data` is de laatste goede waarde (van `bijgewerkt`), als die er is. */
  | { kind: 'fout'; message: string; sessieVerlopen?: boolean; data?: T; bijgewerkt?: string };

/**
 * Haalt gegevens op en ververst ze elke `intervalMs`. Slaat een verversing over
 * zolang het tabblad verborgen is en ververst direct als het weer zichtbaar wordt. Bij een
 * fout blijft de laatste goede waarde staan, met het moment van die waarde.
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
        (data) => setStatus({ kind: 'ok', data, bijgewerkt: new Date().toISOString() }),
        (err: unknown) => {
          if (controller.signal.aborted) return;
          const message = err instanceof Error ? err.message : String(err);
          const sessieVerlopen = err instanceof SessieVerlopenFout;
          setStatus((vorig) =>
            'data' in vorig && vorig.data !== undefined
              ? { kind: 'fout', message, sessieVerlopen, data: vorig.data, bijgewerkt: vorig.bijgewerkt }
              : { kind: 'fout', message, sessieVerlopen },
          );
        },
      );
    void laad();
    const timer = setInterval(() => {
      if (!document.hidden) void laad();
    }, intervalMs);
    const opZichtbaar = () => {
      if (!document.hidden) void laad();
    };
    document.addEventListener('visibilitychange', opZichtbaar);
    return () => {
      controller.abort();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', opZichtbaar);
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
