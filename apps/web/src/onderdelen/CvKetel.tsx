import { WATERDRUK_LABEL, waterdrukNiveau, type CvKetel as CvData } from '@thuis/shared';
import { formatGraden, formatKlok } from '../format';

/**
 * Cv-ketel (Atag ONE), alleen lezen: kamertemperatuur, setpoint, of de ketel verwarmt
 * (oranje = verwarmen) en sinds wanneer, warm tapwater, waterdruk en branderuren.
 * Instellen komt later (punt 4b) en alleen met akkoord.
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
        <span className="klein zacht">alleen kijken</span>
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
