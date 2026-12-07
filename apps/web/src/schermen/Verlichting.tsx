import { useState } from 'react';
import {
  SOORT_LABEL,
  type Apparaat,
  type BedienActie,
  type BedienUitkomst,
  type Ruimte,
  type Verdieping,
  type Verlichting as VerlichtingData,
} from '@thuis/shared';
import { bedien as bedienApi, ruimteUit as ruimteUitApi } from '../api';
import type { Laadstatus } from '../usePeriodiek';

/**
 * Verlichting: per ruimte (HA-gebied) de lampen, stekkers, schakelaars en scènes met hun
 * stand. Er is geen ontwerp voor dit scherm in docs/design/schermen/; het volgt de
 * kaartstijl van Klimaat en Beheer. Alleen beheerders: verraadt aanwezigheid.
 *
 * Bedienen kan alleen als de API het toestaat (bedienen = 'aan') en per apparaat
 * `bedienbaar` is (huis.json). Na een actie tonen we de stand die HA teruggeeft.
 */

const VERDIEPING_TITEL: Record<Verdieping, string> = { beneden: 'Beneden', boven: 'Boven', zolder: 'Zolder' };

const getal = new Intl.NumberFormat('nl-NL');

type Bedien = (a: Apparaat, actie: BedienActie, waarde?: number) => Promise<void>;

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

/** Schuif die pas verstuurt bij loslaten (niet bij elke pixel). */
function Schuif({
  label,
  min,
  max,
  stap,
  waarde,
  eenheid,
  bezig,
  opKies,
}: {
  label: string;
  min: number;
  max: number;
  stap: number;
  waarde: number;
  eenheid: string;
  bezig: boolean;
  opKies: (w: number) => void;
}) {
  const [lokaal, setLokaal] = useState(waarde);
  // Nieuwe waarde van de server: schuif volgt (patroon "state uit vorige props").
  const [vorige, setVorige] = useState(waarde);
  if (waarde !== vorige) {
    setVorige(waarde);
    setLokaal(waarde);
  }
  const verstuur = () => {
    if (lokaal !== waarde) opKies(lokaal);
  };
  return (
    <label className="schuif">
      <span className="heel-klein zacht">
        {label}: {getal.format(lokaal)}
        {eenheid}
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={stap}
        value={lokaal}
        disabled={bezig}
        onChange={(e) => setLokaal(Number(e.target.value))}
        onPointerUp={verstuur}
        onKeyUp={verstuur}
        onBlur={verstuur}
      />
    </label>
  );
}

function ApparaatRij({ a, kanBedienen, bezig, bedien }: { a: Apparaat; kanBedienen: boolean; bezig: boolean; bedien: Bedien }) {
  const bedienbaar = kanBedienen && a.bedienbaar && a.stand !== 'niet beschikbaar';
  return (
    <div className="apparaat-rij">
      <div className="rij-tekst">
        <div className="vet">{a.naam}</div>
        <div className="heel-klein zacht">{details(a)}</div>
        {!bedienbaar && a.helderheidProcent !== null && (
          <div className="helderheid" aria-hidden="true">
            <div style={{ width: `${a.helderheidProcent}%` }} />
          </div>
        )}
        {bedienbaar && a.stand === 'aan' && a.dimbaar && (
          <Schuif
            label="Helderheid"
            min={1}
            max={100}
            stap={1}
            waarde={a.helderheidProcent ?? 100}
            eenheid="%"
            bezig={bezig}
            opKies={(w) => void bedien(a, 'helderheid', w)}
          />
        )}
        {bedienbaar && a.stand === 'aan' && a.kleurtemperatuurBereikK && (
          <Schuif
            label="Kleurtemperatuur"
            min={a.kleurtemperatuurBereikK[0]}
            max={a.kleurtemperatuurBereikK[1]}
            stap={100}
            waarde={a.kleurtemperatuurK ?? a.kleurtemperatuurBereikK[0]}
            eenheid=" K"
            bezig={bezig}
            opKies={(w) => void bedien(a, 'kleurtemperatuur', w)}
          />
        )}
      </div>
      {bedienbaar ? (
        <button
          type="button"
          className={`knop schakel ${a.stand === 'aan' ? 'schakel-aan' : ''}`}
          aria-pressed={a.stand === 'aan'}
          aria-label={`${a.naam} ${a.stand === 'aan' ? 'uitzetten' : 'aanzetten'}`}
          disabled={bezig}
          onClick={() => void bedien(a, a.stand === 'aan' ? 'uit' : 'aan')}
        >
          {bezig ? '…' : a.stand === 'aan' ? 'Aan' : 'Uit'}
        </button>
      ) : (
        <StandLabel a={a} />
      )}
    </div>
  );
}

function RuimteKaart({ ruimte, kanBedienen }: { ruimte: Ruimte; kanBedienen: boolean }) {
  // Stand na een actie (uit HA) tot de volgende verversing.
  const [na, setNa] = useState<Record<string, Apparaat>>({});
  const [bezig, setBezig] = useState<string | null>(null);
  const [melding, setMelding] = useState<{ fout: boolean; tekst: string } | null>(null);
  const [bevestig, setBevestig] = useState(false);
  // Verse gegevens van de server vervangen de stand van na de actie.
  const [vorigeRuimte, setVorigeRuimte] = useState(ruimte);
  if (ruimte !== vorigeRuimte) {
    setVorigeRuimte(ruimte);
    setNa({});
  }

  const apparaten = ruimte.apparaten.map((a) => na[a.id] ?? a);
  const schakelbaar = apparaten.filter((a) => a.soort !== 'scene');
  const scenes = apparaten.filter((a) => a.soort === 'scene');
  const aan = schakelbaar.filter((a) => a.stand === 'aan').length;
  const uitDoel = schakelbaar.filter((a) => a.bedienbaar && a.stand === 'aan');
  const kopId = `ruimte-${ruimte.gebied ?? 'zonder'}`;

  const verwerk = (u: BedienUitkomst) => {
    setNa((v) => ({ ...v, ...Object.fromEntries(u.apparaten.map((a) => [a.id, a])) }));
    setMelding(u.melding ? { fout: !u.gelukt, tekst: u.melding } : null);
  };
  const doe = async (sleutel: string, werk: () => Promise<BedienUitkomst>) => {
    setBezig(sleutel);
    setMelding(null);
    try {
      verwerk(await werk());
    } catch (err) {
      setMelding({ fout: true, tekst: err instanceof Error ? err.message : String(err) });
    } finally {
      setBezig(null);
    }
  };
  const bedien: Bedien = (a, actie, waarde) =>
    doe(a.id, () => bedienApi({ apparaat: a.id, actie, ...(waarde !== undefined ? { waarde } : {}) }));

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
        <ApparaatRij key={a.id} a={a} kanBedienen={kanBedienen} bezig={bezig !== null} bedien={bedien} />
      ))}
      {scenes.length > 0 && (
        <div className="scenes">
          <span className="heel-klein zacht">Scènes</span>
          <ul>
            {scenes.map((s) =>
              kanBedienen && s.bedienbaar && s.stand !== 'niet beschikbaar' ? (
                <li key={s.id}>
                  <button type="button" className="knop scene-knop" disabled={bezig !== null} onClick={() => void bedien(s, 'activeer')}>
                    {s.naam}
                  </button>
                </li>
              ) : (
                <li key={s.id} className={`scene-label ${s.stand === 'niet beschikbaar' ? 'zacht' : ''}`}>
                  {s.naam}
                  {s.stand === 'niet beschikbaar' && ' · niet beschikbaar'}
                </li>
              ),
            )}
          </ul>
        </div>
      )}
      {kanBedienen && ruimte.gebied && uitDoel.length > 0 && (
        <div className="ruimte-uit">
          {bevestig ? (
            <div role="group" aria-label={`Alles uit in ${ruimte.naam} bevestigen`} className="bevestig">
              <p className="klein">
                {uitDoel.length === 1 ? '1 apparaat' : `${uitDoel.length} apparaten`} in {ruimte.naam} uitzetten:{' '}
                {uitDoel.map((a) => a.naam).join(', ')}?
              </p>
              <div className="knoppen">
                <button
                  type="button"
                  className="knop"
                  disabled={bezig !== null}
                  onClick={() => {
                    setBevestig(false);
                    void doe('ruimte', () => ruimteUitApi({ gebied: ruimte.gebied!, bevestigd: true }));
                  }}
                >
                  Ja, alles uit
                </button>
                <button type="button" className="knop" onClick={() => setBevestig(false)}>
                  Annuleren
                </button>
              </div>
            </div>
          ) : (
            <button type="button" className="knop" disabled={bezig !== null} onClick={() => setBevestig(true)}>
              Alles uit…
            </button>
          )}
        </div>
      )}
      {melding && (
        <p className={melding.fout ? 'label label-fout' : 'klein zacht'} role={melding.fout ? 'alert' : 'status'}>
          {melding.fout && <span className="bol" aria-hidden="true" />} {melding.tekst}
        </p>
      )}
    </section>
  );
}

export function Verlichting({ status }: { status: Laadstatus<VerlichtingData> }) {
  const data = 'data' in status ? status.data : undefined;
  const kanBedienen = data?.bedienen === 'aan';
  const groepen: { titel: string; ruimtes: Ruimte[] }[] = [];
  if (data) {
    for (const v of ['beneden', 'boven', 'zolder'] as const) {
      const r = data.ruimtes.filter((x) => x.verdieping === v);
      if (r.length) groepen.push({ titel: VERDIEPING_TITEL[v], ruimtes: r });
    }
    const overig = data.ruimtes.filter((x) => x.verdieping === null);
    if (overig.length) groepen.push({ titel: 'Overige ruimtes', ruimtes: overig });
  }
  const ondertitel =
    data?.bedienen === 'aan'
      ? 'Lampen, stekkers en schakelaars per ruimte'
      : data?.bedienen === 'uit'
        ? 'Bedienen staat uit (noodstop BEDIENEN_UIT) · alleen kijken'
        : 'Lampen, stekkers en schakelaars per ruimte · alleen kijken';

  return (
    <>
      <header className="paginakop">
        <div>
          <h1>Verlichting</h1>
          <p className="ondertitel zacht">
            {ondertitel}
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
              <RuimteKaart key={r.gebied ?? 'zonder'} ruimte={r} kanBedienen={kanBedienen} />
            ))}
          </div>
        </section>
      ))}
    </>
  );
}
