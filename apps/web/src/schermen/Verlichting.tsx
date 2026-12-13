import { useState } from 'react';
import {
  SOORT_LABEL,
  type Apparaat,
  type ApparaatStand,
  type BedienUitkomst,
  type Ruimte,
  type Verdieping,
  type Verlichting as VerlichtingData,
} from '@thuis/shared';
import { bedien as bedienApi, ruimteUit as ruimteUitApi } from '../api';
import type { Laadstatus } from '../usePeriodiek';
import { Foutmelding } from '../onderdelen/Foutmelding';

/**
 * Verlichting: per ruimte (HA-gebied) de lampen, stekkers en schakelaars met hun stand.
 * Er is geen ontwerp voor dit scherm in docs/design/schermen/; het volgt de kaartstijl van
 * Klimaat en Beheer. Alleen beheerders: verraadt aanwezigheid.
 *
 * Bedienen is alleen aan/uit per apparaat en "Alles uit" per ruimte. Het kan alleen als de
 * API het toestaat (bedienen = 'aan') en het apparaat `bedienbaar` is (huis.json).
 * Een tik zet de schakelaar meteen om (optimistisch); daarna tonen we de echte stand die HA
 * teruggeeft. Mislukt het, dan gaat de schakelaar terug en staat er een duidelijke melding.
 */

const VERDIEPING_TITEL: Record<Verdieping, string> = { beneden: 'Beneden', boven: 'Boven', zolder: 'Zolder' };

const getal = new Intl.NumberFormat('nl-NL');

function details(a: Apparaat): string {
  const delen: string[] = [SOORT_LABEL[a.soort]];
  if (a.stand === 'niet beschikbaar') delen.push('niet beschikbaar');
  if (a.helderheidProcent !== null) delen.push(`${a.helderheidProcent}%`);
  if (a.vermogenW !== null) delen.push(`${getal.format(a.vermogenW)} W`);
  return delen.join(' · ');
}

function StandLabel({ stand }: { stand: ApparaatStand }) {
  if (stand === 'niet beschikbaar') return null;
  return <span className={`stand stand-${stand}`}>{stand === 'aan' ? 'Aan' : 'Uit'}</span>;
}

function ApparaatRij({
  a,
  kanBedienen,
  bezig,
  schakel,
}: {
  a: Apparaat;
  kanBedienen: boolean;
  bezig: boolean;
  schakel: (a: Apparaat) => void;
}) {
  const weg = a.stand === 'niet beschikbaar';
  const bedienbaar = kanBedienen && a.bedienbaar && !weg;
  const aan = a.stand === 'aan';
  const naamId = `naam-${a.id}`;
  return (
    <div className={`apparaat-rij${weg ? ' apparaat-weg' : ''}`}>
      <div className="rij-tekst">
        <div className="vet" id={naamId}>
          {a.naam}
        </div>
        <div className="heel-klein zacht">{details(a)}</div>
      </div>
      {bedienbaar ? (
        <button
          type="button"
          role="switch"
          aria-checked={aan}
          aria-labelledby={naamId}
          aria-busy={bezig || undefined}
          className={`schakelaar-knop${aan ? ' schakelaar-aan' : ''}${bezig ? ' schakelaar-bezig' : ''}`}
          disabled={bezig}
          onClick={() => schakel(a)}
        >
          <span className="schakelaar-tekst" aria-hidden="true">
            {aan ? 'Aan' : 'Uit'}
          </span>
          <span className="schakelaar-baan" aria-hidden="true">
            <span className="schakelaar-bol" />
          </span>
        </button>
      ) : (
        <StandLabel stand={a.stand} />
      )}
    </div>
  );
}

function RuimteKaart({ ruimte, kanBedienen }: { ruimte: Ruimte; kanBedienen: boolean }) {
  // Echte stand uit HA na een actie, tot de volgende verversing.
  const [na, setNa] = useState<Record<string, Apparaat>>({});
  // Optimistische stand per apparaat terwijl de actie loopt.
  const [verwacht, setVerwacht] = useState<Record<string, ApparaatStand>>({});
  const [melding, setMelding] = useState<{ fout: boolean; tekst: string } | null>(null);
  const [bevestig, setBevestig] = useState(false);
  // Verse gegevens van de server vervangen de stand van na de actie.
  const [vorigeRuimte, setVorigeRuimte] = useState(ruimte);
  if (ruimte !== vorigeRuimte) {
    setVorigeRuimte(ruimte);
    setNa({});
  }

  const apparaten = ruimte.apparaten.map((a) => {
    const echt = na[a.id] ?? a;
    const v = verwacht[a.id];
    return v ? { ...echt, stand: v } : echt;
  });
  const aan = apparaten.filter((a) => a.stand === 'aan').length;
  const uitDoel = apparaten.filter((a) => a.bedienbaar && a.stand === 'aan');
  const kopId = `ruimte-${ruimte.gebied ?? 'zonder'}`;
  const ruimteBezig = Object.keys(verwacht).length > 0;

  const zetVerwacht = (ids: string[], stand: ApparaatStand | null) =>
    setVerwacht((v) => {
      const n = { ...v };
      for (const id of ids) {
        if (stand === null) delete n[id];
        else n[id] = stand;
      }
      return n;
    });

  const voerUit = async (ids: string[], doel: ApparaatStand, werk: () => Promise<BedienUitkomst>) => {
    setMelding(null);
    zetVerwacht(ids, doel);
    try {
      const u = await werk();
      // De echte stand uit HA, ook als het mislukte: de schakelaar springt dan terug.
      setNa((v) => ({ ...v, ...Object.fromEntries(u.apparaten.map((a) => [a.id, a])) }));
      if (!u.gelukt) setMelding({ fout: true, tekst: u.melding ?? 'Het schakelen is niet gelukt.' });
    } catch (err) {
      setMelding({ fout: true, tekst: `Niet gelukt: ${err instanceof Error ? err.message : String(err)}` });
    } finally {
      zetVerwacht(ids, null);
    }
  };

  const schakel = (a: Apparaat) => {
    const actie = a.stand === 'aan' ? 'uit' : 'aan';
    void voerUit([a.id], actie, () => bedienApi({ apparaat: a.id, actie }));
  };

  const allesUit = () => {
    setBevestig(false);
    void voerUit(
      uitDoel.map((a) => a.id),
      'uit',
      () => ruimteUitApi({ gebied: ruimte.gebied!, bevestigd: true }),
    );
  };

  return (
    <section className="kaart ruimte-kaart" aria-labelledby={kopId}>
      <div className="kaart-kop">
        <h2 id={kopId} className="h2-klein">
          {ruimte.naam}
        </h2>
        {apparaten.length > 0 && (
          <span className="klein zacht">
            {aan} van {apparaten.length} aan
          </span>
        )}
      </div>
      {apparaten.map((a) => (
        <ApparaatRij key={a.id} a={a} kanBedienen={kanBedienen} bezig={a.id in verwacht} schakel={schakel} />
      ))}
      {kanBedienen && ruimte.gebied && (uitDoel.length > 0 || bevestig) && (
        <div className="ruimte-uit">
          {bevestig ? (
            <div role="group" aria-label={`Alles uit in ${ruimte.naam} bevestigen`} className="bevestig">
              <p className="klein">
                {uitDoel.length === 1 ? '1 apparaat' : `${uitDoel.length} apparaten`} in {ruimte.naam} uitzetten:{' '}
                {uitDoel.map((a) => a.naam).join(', ')}?
              </p>
              <div className="knoppen">
                <button type="button" className="knop knop-donker" disabled={ruimteBezig || uitDoel.length === 0} onClick={allesUit}>
                  Ja, alles uit
                </button>
                <button type="button" className="knop" onClick={() => setBevestig(false)}>
                  Annuleren
                </button>
              </div>
            </div>
          ) : (
            <button type="button" className="knop knop-breed" disabled={ruimteBezig} onClick={() => setBevestig(true)}>
              Alles uit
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
      <Foutmelding status={status} wat="Verlichting" />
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
