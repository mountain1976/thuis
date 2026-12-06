import type { GastWeergave } from '@thuis/shared';
import { formatDagLang, formatGraden, formatKw, formatKwh } from '../format';
import type { Laadstatus } from '../usePeriodiek';

/**
 * Gastweergave volgens docs/design/schermen/App-Gast.dc.html: alleen kijken.
 * Geen menu, geen historie, logboek, aanwezigheid of systeemstatus, en geen knoppen.
 */

function Oog() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

export function Gast({ status }: { status: Laadstatus<GastWeergave> }) {
  const data = 'data' in status ? status.data : undefined;
  const tot = data?.geldigTot ? ` · tot ${formatDagLang(new Date(data.geldigTot)).replace(/^\S+ /, '')}` : '';
  return (
    <main className="gast">
      <div>
        <h1>Welkom</h1>
        <p className="label label-info gast-label">
          <Oog />
          Alleen kijken{tot}
        </p>
      </div>

      {status.kind === 'fout' && (
        <p className="label label-fout" role="alert">
          <span className="bol" aria-hidden="true" /> {status.message}
        </p>
      )}
      {status.kind === 'laden' && <p className="zacht">Laden…</p>}

      {data && (
        <>
          <div className="kaart-donker">
            <span className="donker-label">Zonnepanelen nu</span>
            <div className="zon-groot zon-gast">{formatKw(data.zonW)}</div>
            <div className="klein donker-label">Vandaag {formatKwh(data.opgewektVandaagKwh)} opgewekt</div>
          </div>

          <h2 className="kop-telefoon">Temperatuur</h2>
          {data.ruimtes.map((r) => (
            <div key={r.naam} className="klimaat-rij gast-rij">
              <div className="rij-tekst">
                <div className="vet">{r.naam}</div>
                <div className={`klein ${r.modus === 'uit' ? 'zacht' : `tekst-${r.modus}`}`}>{r.stand}</div>
              </div>
              <div className="rij-temp">{formatGraden(r.temperatuurC)}</div>
            </div>
          ))}
        </>
      )}

      <p className="gast-noot">Je ziet hier alleen de stand van het huis. Iets aanpassen? Vraag het aan een beheerder.</p>
    </main>
  );
}
