import type { LogRegel } from '@thuis/shared';
import { formatDagLang, formatKlok, hoofdletter } from '../format';
import type { Laadstatus } from '../usePeriodiek';

/**
 * Logboek: wat er automatisch gebeurde (of in schaduwmodus zou gebeuren), met de reden.
 * Opmaak als het logboek op het Overzicht (Main.dc.html), gegroepeerd per dag.
 */
export function Logboek({ status }: { status: Laadstatus<LogRegel[]> }) {
  const regels = 'data' in status ? status.data : undefined;
  const perDag = new Map<string, LogRegel[]>();
  for (const r of regels ?? []) {
    const dag = hoofdletter(formatDagLang(new Date(r.tijd)));
    perDag.set(dag, [...(perDag.get(dag) ?? []), r]);
  }

  return (
    <>
      <header className="paginakop">
        <div>
          <h1>Logboek</h1>
          <p className="ondertitel zacht">Wat de zonnesturing deed of in schaduwmodus zou doen, met de reden</p>
        </div>
      </header>
      {status.kind === 'fout' && (
        <p className="label label-fout" role="alert">
          <span className="bol" aria-hidden="true" /> Logboek ophalen mislukt: {status.message}
        </p>
      )}
      {status.kind === 'laden' && <p className="zacht">Logboek ophalen…</p>}
      {regels && regels.length === 0 && (
        <section className="kaart">
          <p className="zacht">Nog niets gebeurd.</p>
        </section>
      )}
      {[...perDag].map(([dag, lijst]) => (
        <section key={dag} className="kaart" aria-label={dag}>
          <h2>{dag}</h2>
          <div className="logboek">
            {lijst.map((r, i) => (
              <div key={`${r.tijd}-${i}`} className="logregel">
                <span className="zacht">{formatKlok(r.tijd)}</span>
                <span>{r.tekst}</span>
              </div>
            ))}
          </div>
        </section>
      ))}
    </>
  );
}
