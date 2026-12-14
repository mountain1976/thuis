import { useState } from 'react';
import {
  SOORT_LABEL,
  VERDIEPINGEN,
  type Apparaat,
  type ApparaatStand,
  type BedienActie,
  type BedienUitkomst,
  type Ruimte,
  type Verdieping,
  type Verlichting as VerlichtingData,
} from '@thuis/shared';
import { bedien as bedienApi, ruimteUit as ruimteUitApi, verdiepingSchakel } from '../api';
import type { Laadstatus } from '../usePeriodiek';
import { Foutmelding } from '../onderdelen/Foutmelding';

/**
 * Verlichting: per ruimte (HA-gebied) de lampen, stekkers en schakelaars met hun stand.
 * Er is geen ontwerp voor dit scherm in docs/design/schermen/; het volgt de kaartstijl van
 * Klimaat en Beheer. Alleen beheerders: verraadt aanwezigheid.
 *
 * Bedienen is alleen aan/uit per apparaat, "Alles uit" per ruimte (met bevestiging) en de
 * snelknoppen per verdieping onderaan (zonder bevestiging). Het kan alleen als de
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

/** Voert een actie uit met optimistische stand; geeft een foutmelding terug, of null. */
type VoerUit = (ids: string[], doel: ApparaatStand, werk: () => Promise<BedienUitkomst>) => Promise<string | null>;

/**
 * Gedeelde stand van alle apparaten op het scherm, zodat een snelknop per verdieping en de
 * schakelaars in de ruimtes hetzelfde tonen. `na` = echte stand uit HA na een actie (tot de
 * volgende verversing), `verwacht` = optimistische stand terwijl een actie loopt.
 */
function useBediening(data: VerlichtingData | undefined) {
  const [na, setNa] = useState<Record<string, Apparaat>>({});
  const [verwacht, setVerwacht] = useState<Record<string, ApparaatStand>>({});
  // Verse gegevens van de server vervangen de stand van na de actie.
  const [vorige, setVorige] = useState(data);
  if (data !== vorige) {
    setVorige(data);
    setNa({});
  }

  const toon = (a: Apparaat): Apparaat => {
    const echt = na[a.id] ?? a;
    const v = verwacht[a.id];
    return v ? { ...echt, stand: v } : echt;
  };

  const zetVerwacht = (ids: string[], stand: ApparaatStand | null) =>
    setVerwacht((v) => {
      const n = { ...v };
      for (const id of ids) {
        if (stand === null) delete n[id];
        else n[id] = stand;
      }
      return n;
    });

  const voerUit: VoerUit = async (ids, doel, werk) => {
    zetVerwacht(ids, doel);
    try {
      const u = await werk();
      // De echte stand uit HA, ook als het mislukte: de schakelaar springt dan terug.
      setNa((v) => ({ ...v, ...Object.fromEntries(u.apparaten.map((a) => [a.id, a])) }));
      return u.gelukt ? null : (u.melding ?? 'Het schakelen is niet gelukt.');
    } catch (err) {
      return `Niet gelukt: ${err instanceof Error ? err.message : String(err)}`;
    } finally {
      zetVerwacht(ids, null);
    }
  };

  return { toon, bezig: (id: string) => id in verwacht, voerUit };
}

function RuimteKaart({
  ruimte,
  apparaten,
  kanBedienen,
  bezig,
  voerUit,
}: {
  ruimte: Ruimte;
  /** Met de stand zoals het scherm die toont (optimistisch / na een actie). */
  apparaten: Apparaat[];
  kanBedienen: boolean;
  bezig: (id: string) => boolean;
  voerUit: VoerUit;
}) {
  const [melding, setMelding] = useState<{ fout: boolean; tekst: string } | null>(null);
  const [bevestig, setBevestig] = useState(false);

  const aan = apparaten.filter((a) => a.stand === 'aan').length;
  const uitDoel = apparaten.filter((a) => a.bedienbaar && a.stand === 'aan');
  const kopId = `ruimte-${ruimte.gebied ?? 'zonder'}`;
  const ruimteBezig = apparaten.some((a) => bezig(a.id));

  const start = async (ids: string[], doel: ApparaatStand, werk: () => Promise<BedienUitkomst>) => {
    setMelding(null);
    const fout = await voerUit(ids, doel, werk);
    if (fout) setMelding({ fout: true, tekst: fout });
  };

  const schakel = (a: Apparaat) => {
    const actie = a.stand === 'aan' ? 'uit' : 'aan';
    void start([a.id], actie, () => bedienApi({ apparaat: a.id, actie }));
  };

  const allesUit = () => {
    setBevestig(false);
    void start(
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
        <ApparaatRij key={a.id} a={a} kanBedienen={kanBedienen} bezig={bezig(a.id)} schakel={schakel} />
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

/**
 * Snelknoppen per verdieping, in een vaste balk onderaan (boven de tabbalk). Eén tik voert
 * direct uit, zonder bevestiging. Alleen bedienbare apparaten tellen mee; niet-beschikbare
 * worden overgeslagen. Iets aan: "Alles uit"; alles uit: "Alles aan"; gemengd: allebei.
 */
function VerdiepingBalk({
  verdiepingen,
  bezig,
  voerUit,
}: {
  verdiepingen: { id: Verdieping; apparaten: Apparaat[] }[];
  bezig: (id: string) => boolean;
  voerUit: VoerUit;
}) {
  const [melding, setMelding] = useState<string | null>(null);
  const zichtbaar = verdiepingen
    .map((v) => ({ ...v, doel: v.apparaten.filter((a) => a.bedienbaar && a.stand !== 'niet beschikbaar') }))
    .filter((v) => v.doel.length > 0);
  if (zichtbaar.length === 0) return null;

  const druk = async (v: Verdieping, doel: Apparaat[], actie: BedienActie) => {
    setMelding(null);
    const ids = doel.filter((a) => a.stand !== actie).map((a) => a.id);
    const fout = await voerUit(ids, actie, () => verdiepingSchakel({ verdieping: v, actie }));
    if (fout) setMelding(`${VERDIEPING_TITEL[v]}: ${fout}`);
  };

  return (
    <section className="verdieping-balk" aria-label="Snelknoppen per verdieping">
      {melding && (
        <p className="label label-fout verdieping-melding" role="alert">
          <span className="bol" aria-hidden="true" /> {melding}
        </p>
      )}
      <div className="verdieping-knoppen" style={{ gridTemplateColumns: `repeat(${zichtbaar.length}, minmax(0, 1fr))` }}>
        {zichtbaar.map((v) => {
          const aan = v.doel.filter((a) => a.stand === 'aan').length;
          const loopt = v.doel.some((a) => bezig(a.id));
          const titel = VERDIEPING_TITEL[v.id];
          return (
            <div key={v.id} role="group" aria-label={titel} className="verdieping-groep">
              <div className="verdieping-naam">
                <span className="vet">{titel}</span> <span className="zacht">{aan} aan</span>
              </div>
              {aan < v.doel.length && (
                <button
                  type="button"
                  className="knop knop-snel"
                  aria-label={`${titel}: alles aan`}
                  disabled={loopt}
                  onClick={() => void druk(v.id, v.doel, 'aan')}
                >
                  Alles aan
                </button>
              )}
              {aan > 0 && (
                <button
                  type="button"
                  className="knop knop-snel knop-donker"
                  aria-label={`${titel}: alles uit`}
                  disabled={loopt}
                  onClick={() => void druk(v.id, v.doel, 'uit')}
                >
                  Alles uit
                </button>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

export function Verlichting({ status }: { status: Laadstatus<VerlichtingData> }) {
  const data = 'data' in status ? status.data : undefined;
  const kanBedienen = data?.bedienen === 'aan';
  const { toon, bezig, voerUit } = useBediening(data);
  const balk = VERDIEPINGEN.map((v) => ({
    id: v,
    apparaten: (data?.ruimtes ?? []).filter((r) => r.verdieping === v).flatMap((r) => r.apparaten.map(toon)),
  }));
  const groepen: { titel: string; ruimtes: Ruimte[] }[] = [];
  if (data) {
    for (const v of VERDIEPINGEN) {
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
              <RuimteKaart
                key={r.gebied ?? 'zonder'}
                ruimte={r}
                apparaten={r.apparaten.map(toon)}
                kanBedienen={kanBedienen}
                bezig={bezig}
                voerUit={voerUit}
              />
            ))}
          </div>
        </section>
      ))}
      {kanBedienen && <VerdiepingBalk verdiepingen={balk} bezig={bezig} voerUit={voerUit} />}
    </>
  );
}
