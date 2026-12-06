import type { MouseEvent } from 'react';
import type { Beheer as BeheerData, StatusRegel } from '@thuis/shared';
import { Terug } from '../onderdelen/Iconen';
import { Systeemstatus } from '../Systeemstatus';
import type { Laadstatus } from '../usePeriodiek';

/**
 * Beheer volgens docs/design/schermen/App-Beheer.dc.html: gebruikers, beveiliging,
 * koppelingen en de systeemstatus. Gasten uitnodigen komt met de gebruikerstabel.
 */

const GAST_LATER = 'Gasten uitnodigen komt met de gebruikerstabel (mijlpaal 4).';
/** Uitloggen bij Cloudflare Access (beëindigt de sessie voor deze app). */
export const UITLOG_URL = '/cdn-cgi/access/logout';

function Rij({ regel }: { regel: StatusRegel }) {
  return (
    <div className="rij">
      <span>{regel.naam}</span>
      <span className={`pil pil-${regel.toon}`}>{regel.waarde}</span>
    </div>
  );
}

export function Beheer({ status, ga }: { status: Laadstatus<BeheerData>; ga: (pad: string) => void }) {
  const data = 'data' in status ? status.data : undefined;
  const terug = (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    ga('/');
  };

  return (
    <>
      <header className="paginakop paginakop-terug">
        <a href="/" className="terugknop alleen-telefoon-flex" aria-label="Terug naar overzicht" onClick={terug}>
          <Terug />
        </a>
        <h1>Beheer</h1>
      </header>

      {status.kind === 'fout' && (
        <p className="label label-fout" role="alert">
          <span className="bol" aria-hidden="true" /> Beheer ophalen mislukt: {status.message}
        </p>
      )}
      {status.kind === 'laden' && <p className="zacht">Beheer ophalen…</p>}

      <div className="raster-2 klimaat-raster">
        {data && (
          <section className="kaart beheer-kaart" aria-labelledby="gebruikers">
            <div className="kaart-kop">
              <h2 id="gebruikers" className="h2-klein">
                Gebruikers
              </h2>
              <button type="button" className="tekstknop" disabled title={GAST_LATER}>
                + Gast uitnodigen
              </button>
            </div>
            {data.gebruikers.length === 0 && (
              <div className="rij zacht">Geen beheerders ingesteld (BEHEERDERS in .env)</div>
            )}
            {data.gebruikers.map((g) => (
              <div key={g.email} className="rij">
                <div>
                  <div className="vet breekbaar">{g.email}</div>
                  <div className="heel-klein zacht">{g.toelichting}</div>
                </div>
                <span className="pil pil-ok">Actief</span>
              </div>
            ))}
          </section>
        )}

        {data && (
          <section className="kaart beheer-kaart" aria-labelledby="beveiliging">
            <h2 id="beveiliging" className="h2-klein">
              Beveiliging
            </h2>
            {data.beveiliging.map((r) => (
              <Rij key={r.naam} regel={r} />
            ))}
          </section>
        )}

        {data && data.koppelingen.length > 0 && (
          <section className="kaart beheer-kaart" aria-labelledby="koppelingen">
            <h2 id="koppelingen" className="h2-klein">
              Koppelingen
            </h2>
            {data.koppelingen.map((r) => (
              <Rij key={r.naam} regel={r} />
            ))}
          </section>
        )}

        <Systeemstatus />
      </div>

      <a href={UITLOG_URL} className="uitlogknop">
        Uitloggen
      </a>
    </>
  );
}
