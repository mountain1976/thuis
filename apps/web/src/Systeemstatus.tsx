import { useEffect, useState } from 'react';
import type { HealthResponse } from '@thuis/shared';
import { fetchHealth } from './api';
import { formatDuur, formatTijd } from './format';

type State =
  | { kind: 'laden' }
  | { kind: 'ok'; health: HealthResponse }
  | { kind: 'fout'; message: string };

const VERVERS_MS = 30_000;

/** Systeemstatus van de app. Alleen voor beheerders (gasten zien geen systeemstatus). */
export function Systeemstatus() {
  const [state, setState] = useState<State>({ kind: 'laden' });
  // Ophogen start direct een nieuwe poging (knop "Opnieuw proberen").
  const [poging, setPoging] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const laad = () =>
      fetchHealth(controller.signal).then(
        (health) => setState({ kind: 'ok', health }),
        (err: unknown) => {
          if (controller.signal.aborted) return;
          setState({ kind: 'fout', message: err instanceof Error ? err.message : String(err) });
        },
      );
    void laad();
    const timer = setInterval(() => void laad(), VERVERS_MS);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [poging]);

  return (
    <section className="kaart" aria-labelledby="status-titel" aria-live="polite">
      <h2 id="status-titel">Systeemstatus</h2>
      {state.kind === 'laden' && <p>Status ophalen…</p>}

      {state.kind === 'ok' && (
        <>
          <p className="label label-ok">
            <span className="bol" aria-hidden="true" /> Alles in orde
          </p>
          <dl>
            <dt>Versie</dt>
            <dd>{state.health.version}</dd>
            <dt>Draait sinds</dt>
            <dd>{formatDuur(state.health.uptimeSeconds)}</dd>
            <dt>Toegangscontrole</dt>
            <dd>{state.health.accessCheck ? 'Aan' : 'Uit'}</dd>
            <dt>Laatst bijgewerkt</dt>
            <dd>{formatTijd(state.health.time)}</dd>
          </dl>
        </>
      )}

      {state.kind === 'fout' && (
        <>
          <p className="label label-fout">
            <span className="bol" aria-hidden="true" /> Geen verbinding met de server
          </p>
          <p className="zacht">{state.message}</p>
          <button type="button" className="knop" onClick={() => setPoging((p) => p + 1)}>
            Opnieuw proberen
          </button>
        </>
      )}
    </section>
  );
}
