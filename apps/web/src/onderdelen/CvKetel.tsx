import { useState } from 'react';
import { CV_INSTELLEN, WATERDRUK_LABEL, waterdrukNiveau, type CvKetel as CvData } from '@thuis/shared';
import { cvInstellen as cvInstellenApi } from '../api';
import { formatGraden, formatKlok } from '../format';

/**
 * Cv-ketel (Atag ONE), alleen lezen: kamertemperatuur, setpoint, of de ketel verwarmt
 * (oranje = verwarmen) en sinds wanneer, warm tapwater, waterdruk en branderuren.
 * Beheerders kunnen het setpoint instellen (12–23 °C, stap 0,5, na bevestiging) als de API
 * dat toestaat (bedienen = 'aan'); anders alleen kijken.
 */

function duur(min: number): string {
  const u = Math.floor(min / 60);
  const m = min % 60;
  return u === 0 ? `${m} min` : `${u} u ${String(m).padStart(2, '0')} min`;
}

const DRUK_VORM = { 'te-laag': '▼', goed: '●', hoog: '▲' } as const;

export function CvKetel({ cv }: { cv: CvData }) {
  const status =
    !cv.beschikbaar ? 'Niet beschikbaar' : cv.verwarmt === null ? 'Stand onbekend' : cv.verwarmt ? 'Verwarmt' : 'Verwarmt niet';
  const wanneer = !cv.beschikbaar
    ? null
    : cv.verwarmt && cv.sinds
      ? `sinds ${formatKlok(cv.sinds)}`
      : cv.laatstVerwarmd
        ? `laatst verwarmd om ${formatKlok(cv.laatstVerwarmd)}`
        : cv.verwarmt === false && cv.verwarmdVandaagMin === 0
          ? 'vandaag nog niet verwarmd'
          : null;
  const druk = cv.waterdrukBar === null ? null : waterdrukNiveau(cv.waterdrukBar);
  return (
    <section className="kaart cv-kaart" aria-labelledby="cv-kop">
      <div className="kaart-kop">
        <h2 id="cv-kop" className="h2-klein">
          Cv-ketel · {cv.naam}
        </h2>
        {!(cv.bedienen === 'aan' && cv.beschikbaar) && <span className="klein zacht">alleen kijken</span>}
      </div>
      <div className={`klein vet ${cv.verwarmt ? 'tekst-verwarmen' : 'zacht'}`} role="status">
        {cv.verwarmt && <span aria-hidden="true">▲ </span>}
        {status}
        {wanneer && ` · ${wanneer}`}
      </div>
      <div className="cv-cijfers">
        <div>
          <div className="klein zacht">Kamer</div>
          <div className="cijfer">{cv.kamerC === null ? 'geen meting' : formatGraden(cv.kamerC)}</div>
        </div>
        <div>
          <div className="klein zacht">Ingesteld</div>
          <div className="cijfer">{cv.doelC === null ? '—' : formatGraden(cv.doelC)}</div>
        </div>
        <div>
          <div className="klein zacht">Verwarmd vandaag</div>
          <div className="cijfer">{cv.verwarmdVandaagMin === null ? '—' : duur(cv.verwarmdVandaagMin)}</div>
        </div>
      </div>
      {cv.bedienen === 'aan' && cv.beschikbaar && cv.doelC !== null && <CvInstellen huidig={cv.doelC} />}
      {cv.bedienen === 'uit' && <p className="klein zacht">Instellen staat uit (noodstop BEDIENEN_UIT).</p>}
      <dl className="cv-lijst">
        {cv.tapwater && (
          <div>
            <dt>Warm tapwater</dt>
            <dd>
              {cv.tapwater.temperatuurC === null ? 'geen meting' : formatGraden(cv.tapwater.temperatuurC, 0)}
              {cv.tapwater.doelC !== null && ` (ingesteld ${formatGraden(cv.tapwater.doelC, 0)})`}
              {cv.tapwater.stand && ` · ${cv.tapwater.stand}`}
            </dd>
          </div>
        )}
        {cv.waterdrukBar !== null && druk && (
          <div>
            <dt>Waterdruk</dt>
            <dd>
              {cv.waterdrukBar.toLocaleString('nl-NL', { minimumFractionDigits: 1 })} bar ·{' '}
              <span className={druk === 'goed' ? 'tekst-ok' : 'tekst-let-op'}>
                <span aria-hidden="true">{DRUK_VORM[druk]} </span>
                {WATERDRUK_LABEL[druk]}
              </span>
            </dd>
          </div>
        )}
        {cv.vlamProcent !== null && (
          <div>
            <dt>Vlam</dt>
            <dd>{cv.vlamProcent}%</dd>
          </div>
        )}
        {cv.branderuren !== null && (
          <div>
            <dt>Branderuren (totaal)</dt>
            <dd>{cv.branderuren.toLocaleString('nl-NL')} uur</dd>
          </div>
        )}
        <div>
          <dt>Storing</dt>
          <dd>
            {cv.storing ? (
              <span className="tekst-let-op">■ {cv.storing}</span>
            ) : cv.storingBekend ? (
              'Geen storing'
            ) : (
              <span className="zacht">De Atag-koppeling meldt geen storingen</span>
            )}
          </dd>
        </div>
      </dl>
    </section>
  );
}

/** Setpoint instellen: kiezen met − en +, dan bevestigen. Daarna "terug naar vorige waarde". */
function CvInstellen({ huidig }: { huidig: number }) {
  const [gekozen, setGekozen] = useState(huidig);
  const [bezig, setBezig] = useState(false);
  const [uitkomst, setUitkomst] = useState<{ fout: boolean; tekst: string; vorige: number | null } | null>(null);
  // Laatst bekende setpoint: van de server, of wat HA na instellen meldde.
  const [bekend, setBekend] = useState(huidig);
  const [vorigeProp, setVorigeProp] = useState(huidig);
  if (huidig !== vorigeProp) {
    // Nieuw setpoint bij verversen: de keuze volgt.
    setVorigeProp(huidig);
    setBekend(huidig);
    setGekozen(huidig);
  }
  const zet = async (doelC: number) => {
    setBezig(true);
    try {
      const u = await cvInstellenApi({ doelC, bevestigd: true });
      if (u.doelC !== null) {
        setBekend(u.doelC);
        setGekozen(u.doelC);
      }
      setUitkomst(
        u.gelukt
          ? { fout: false, tekst: `Ingesteld op ${formatGraden(u.doelC)} (was ${formatGraden(u.vorigeDoelC)})`, vorige: u.vorigeDoelC }
          : { fout: true, tekst: u.melding ?? 'Atag ONE reageert niet', vorige: null },
      );
    } catch (err) {
      setUitkomst({ fout: true, tekst: err instanceof Error ? err.message : String(err), vorige: null });
    } finally {
      setBezig(false);
    }
  };
  const stap = (richting: 1 | -1) =>
    setGekozen((g) => Math.min(CV_INSTELLEN.maxC, Math.max(CV_INSTELLEN.minC, Math.round((g + richting * CV_INSTELLEN.stapC) * 2) / 2)));

  return (
    <div className="cv-instellen" role="group" aria-label="Temperatuur instellen">
      <div className="doel-rij">
        <button className="seg seg-rond" type="button" aria-label="Halve graad lager" disabled={bezig || gekozen <= CV_INSTELLEN.minC} onClick={() => stap(-1)}>
          −
        </button>
        <div className="midden-tekst">
          <div className="cijfer" aria-live="polite">
            {formatGraden(gekozen)}
          </div>
          <div className="heel-klein zacht">
            {CV_INSTELLEN.minC}–{CV_INSTELLEN.maxC}° · stap 0,5°
          </div>
        </div>
        <button className="seg seg-rond" type="button" aria-label="Halve graad hoger" disabled={bezig || gekozen >= CV_INSTELLEN.maxC} onClick={() => stap(1)}>
          +
        </button>
      </div>
      {gekozen !== bekend && (
        <div className="knoppen">
          <button type="button" className="knop" disabled={bezig} onClick={() => void zet(gekozen)}>
            {bezig ? 'Bezig…' : `Zet op ${formatGraden(gekozen)}`}
          </button>
          <button type="button" className="knop" disabled={bezig} onClick={() => setGekozen(bekend)}>
            Annuleren
          </button>
        </div>
      )}
      {uitkomst && (
        <div className={uitkomst.fout ? 'label label-fout' : 'klein'} role={uitkomst.fout ? 'alert' : 'status'}>
          {uitkomst.fout && <span className="bol" aria-hidden="true" />} {uitkomst.tekst}
          {!uitkomst.fout && uitkomst.vorige !== null && uitkomst.vorige !== bekend && (
            <button type="button" className="knop cv-terug" disabled={bezig} onClick={() => void zet(uitkomst.vorige!)}>
              Terug naar {formatGraden(uitkomst.vorige)}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
