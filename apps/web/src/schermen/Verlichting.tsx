import {
  SOORT_LABEL,
  type Apparaat,
  type Ruimte,
  type Verdieping,
  type Verlichting as VerlichtingData,
} from '@thuis/shared';
import type { Laadstatus } from '../usePeriodiek';

/**
 * Verlichting: per ruimte (HA-gebied) de lampen, stekkers, schakelaars en scènes met hun
 * stand. Nog alleen kijken. Er is geen ontwerp voor dit scherm in docs/design/schermen/;
 * het volgt de kaartstijl van Klimaat en Beheer. Alleen beheerders: verraadt aanwezigheid.
 */

const VERDIEPING_TITEL: Record<Verdieping, string> = { beneden: 'Beneden', boven: 'Boven', zolder: 'Zolder' };

const getal = new Intl.NumberFormat('nl-NL');

function details(a: Apparaat): string {
  const delen: string[] = [SOORT_LABEL[a.soort]];
  if (a.helderheidProcent !== null) delen.push(`${a.helderheidProcent}%`);
  if (a.kleurtemperatuurK !== null) delen.push(`${getal.format(a.kleurtemperatuurK)} K`);
  if (a.vermogenW !== null) delen.push(`${getal.format(a.vermogenW)} W`);
  return delen.join(' · ');
}

function StandLabel({ a }: { a: Apparaat }) {
  if (a.stand === null) return null;
  const tekst = a.stand === 'aan' ? 'Aan' : a.stand === 'uit' ? 'Uit' : 'Niet beschikbaar';
  return <span className={`stand stand-${a.stand === 'niet beschikbaar' ? 'weg' : a.stand}`}>{tekst}</span>;
}

function RuimteKaart({ ruimte }: { ruimte: Ruimte }) {
  const schakelbaar = ruimte.apparaten.filter((a) => a.soort !== 'scene');
  const scenes = ruimte.apparaten.filter((a) => a.soort === 'scene');
  const aan = schakelbaar.filter((a) => a.stand === 'aan').length;
  const kopId = `ruimte-${ruimte.gebied ?? 'zonder'}`;
  return (
    <section className="kaart ruimte-kaart" aria-labelledby={kopId}>
      <div className="kaart-kop">
        <h2 id={kopId} className="h2-klein">
          {ruimte.naam}
        </h2>
        {schakelbaar.length > 0 && (
          <span className="klein zacht">
            {aan} van {schakelbaar.length} aan
          </span>
        )}
      </div>
      {schakelbaar.map((a) => (
        <div key={a.id} className="apparaat-rij">
          <div className="rij-tekst">
            <div className="vet">{a.naam}</div>
            <div className="heel-klein zacht">{details(a)}</div>
            {a.helderheidProcent !== null && (
              <div className="helderheid" aria-hidden="true">
                <div style={{ width: `${a.helderheidProcent}%` }} />
              </div>
            )}
          </div>
          <StandLabel a={a} />
        </div>
      ))}
      {scenes.length > 0 && (
        <div className="scenes">
          <span className="heel-klein zacht">Scènes</span>
          <ul>
            {scenes.map((s) => (
              <li key={s.id} className={s.stand === 'niet beschikbaar' ? 'zacht' : ''}>
                {s.naam}
                {s.stand === 'niet beschikbaar' && ' · niet beschikbaar'}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

export function Verlichting({ status }: { status: Laadstatus<VerlichtingData> }) {
  const data = 'data' in status ? status.data : undefined;
  const groepen: { titel: string; ruimtes: Ruimte[] }[] = [];
  if (data) {
    for (const v of ['beneden', 'boven', 'zolder'] as const) {
      const r = data.ruimtes.filter((x) => x.verdieping === v);
      if (r.length) groepen.push({ titel: VERDIEPING_TITEL[v], ruimtes: r });
    }
    const overig = data.ruimtes.filter((x) => x.verdieping === null);
    if (overig.length) groepen.push({ titel: 'Overige ruimtes', ruimtes: overig });
  }

  return (
    <>
      <header className="paginakop">
        <div>
          <h1>Verlichting</h1>
          <p className="ondertitel zacht">
            Lampen, stekkers en schakelaars per ruimte · alleen kijken
            {data?.bron === 'voorbeeld' && ' · voorbeeldwaarden'}
          </p>
        </div>
      </header>
      {status.kind === 'fout' && (
        <p className="label label-fout" role="alert">
          <span className="bol" aria-hidden="true" /> {data ? 'Verversen mislukt' : 'Verlichting ophalen mislukt'}: {status.message}
        </p>
      )}
      {status.kind === 'laden' && <p className="zacht">Verlichting ophalen…</p>}
      {data && data.ruimtes.length === 0 && (
        <section className="kaart">
          <p className="zacht">Geen lampen of schakelaars gevonden in Home Assistant.</p>
        </section>
      )}
      {groepen.map((g) => (
        <section key={g.titel} className="verdieping" aria-label={g.titel}>
          <h2 className="kop-telefoon">{g.titel}</h2>
          <div className="raster-2">
            {g.ruimtes.map((r) => (
              <RuimteKaart key={r.gebied ?? 'zonder'} ruimte={r} />
            ))}
          </div>
        </section>
      ))}
    </>
  );
}
