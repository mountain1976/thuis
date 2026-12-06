import type { MouseEvent } from 'react';
import type { AircoDetail, AircoModus, Klimaat as KlimaatData, Regelaarinstellingen } from '@thuis/shared';
import { formatGraden, formatKlok, formatKw, formatWatt } from '../format';
import { Terug } from '../onderdelen/Iconen';
import type { Laadstatus } from '../usePeriodiek';
import { NOG_NIET_BEDIENEN } from './Overzicht';

/**
 * Klimaat volgens docs/design/schermen/App-Woonkamer.dc.html: per airco de stand,
 * de regels van de zonnesturing met de uitleg waarom, en handmatig overrulen.
 * Op de website staan de airco's naast elkaar. Bedienen is nog uitgeschakeld.
 */

const MODI: { id: AircoModus; naam: string }[] = [
  { id: 'warm', naam: 'Warm' },
  { id: 'koel', naam: 'Koel' },
  { id: 'auto', naam: 'Auto' },
  { id: 'uit', naam: 'Uit' },
];

function statusKlasse(airco: AircoDetail): string {
  if (airco.modus === 'warm') return 'tekst-verwarmen';
  if (airco.modus === 'koel') return 'tekst-koelen';
  return 'zacht';
}

export function Klimaat({ status, ga }: { status: Laadstatus<KlimaatData>; ga: (pad: string) => void }) {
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
        <div>
          <h1>Klimaat</h1>
          <p className="ondertitel zacht">
            Zonnesturing{data?.schaduwmodus ? ' in schaduwmodus: rekent en logt, bedient niets' : ''}
            {data?.bron === 'voorbeeld' && ' · voorbeeldwaarden'}
          </p>
        </div>
      </header>

      {status.kind === 'fout' && (
        <p className="label label-fout" role="alert">
          <span className="bol" aria-hidden="true" /> {data ? 'Verversen mislukt' : 'Klimaat ophalen mislukt'}: {status.message}
        </p>
      )}
      {status.kind === 'laden' && <p className="zacht">Klimaat ophalen…</p>}

      {data && data.aircos.length === 0 && <GeenAirco data={data} />}
      {data && data.aircos.length > 0 && (
        <div className="raster-2 klimaat-raster">
          {data.aircos.map((airco) => (
            <AircoKolom key={airco.kamer} airco={airco} regels={data.regels} />
          ))}
        </div>
      )}
    </>
  );
}

function GeenAirco({ data }: { data: KlimaatData }) {
  return (
    <div className="raster-2 klimaat-raster">
      <section className="kaart" aria-labelledby="kamers">
        <h2 id="kamers">Kamers</h2>
        <p className="zacht">
          Er zijn nog geen airco’s gekoppeld. De zonnesturing rekent in schaduwmodus mee en laat in het logboek zien wat
          hij zou doen.
        </p>
        {data.kamers.map((k) => (
          <div key={k.kamer} className="kamer-kop">
            <span className="vet">{k.naam}</span>
            <span>
              <span className="kamer-temp">{formatGraden(k.nuC)}</span>
              {k.vochtigheidProcent !== null && <span className="zacht"> · {k.vochtigheidProcent}%</span>}
            </span>
          </div>
        ))}
      </section>
      <section className="kaart" aria-labelledby="regels">
        <h2 id="regels">Regels zonnesturing</h2>
        {(['woonkamer', 'slaapkamer'] as const).map((kamer) => (
          <div key={kamer} className="stapel-klein">
            <h3 className="h3-klein">{kamer === 'woonkamer' ? 'Woonkamer' : 'Slaapkamer'}</h3>
            <RegelTegels regels={data.regels} kamer={kamer} />
          </div>
        ))}
      </section>
    </div>
  );
}

function RegelTegels({ regels, kamer }: { regels: Regelaarinstellingen; kamer: AircoDetail['kamer'] }) {
  const r = regels.ruimtes[kamer];
  const aantal = Object.keys(regels.ruimtes).length;
  return (
    <div className="regel-tegels">
      <div className="regel-tegel regel-warm">
        <div>Verwarmen tot</div>
        <div className="regel-waarde">min. {formatGraden(r.verwarmenTotC, 0)}</div>
      </div>
      <div className="regel-tegel regel-koel">
        <div>Koelen tot</div>
        <div className="regel-waarde">{formatGraden(r.koelenTotC, 0)}</div>
      </div>
      <div className="regel-tegel">
        <div className="zacht">Start bij overschot</div>
        <div className="regel-waarde">
          &gt; {formatWatt(r.startOverschotW)} · {regels.gemiddeldOverMinuten} min
        </div>
      </div>
      <div className="regel-tegel">
        <div className="zacht">Prioriteit</div>
        <div className="regel-waarde">
          {r.prioriteit} van {aantal}
        </div>
      </div>
    </div>
  );
}

function AircoKolom({ airco, regels }: { airco: AircoDetail; regels: Regelaarinstellingen }) {
  const kopId = `airco-${airco.kamer}`;
  return (
    <section className="stapel-telefoon" aria-labelledby={kopId}>
      <div>
        <h2 id={kopId} className="airco-naam">
          {airco.naam}
        </h2>
        <div className="klein zacht">{airco.model}</div>
      </div>

      <div className="kaart-telefoon airco-stand">
        <div className={`klein vet ${statusKlasse(airco)}`}>
          {airco.status}
          {airco.vermogenW ? ` · ${formatKw(airco.vermogenW)}` : ''}
        </div>
        <div className="doel-rij">
          <button className="seg seg-rond" type="button" aria-label="Lager" disabled title={NOG_NIET_BEDIENEN}>
            −
          </button>
          <div className="midden-tekst">
            <div className="doel-groot">{formatGraden(airco.doelC)}</div>
            <div className="klein zacht">
              nu {formatGraden(airco.nuC)}
              {airco.vochtigheidProcent !== null && ` · ${airco.vochtigheidProcent}% vocht`}
            </div>
          </div>
          <button className="seg seg-rond" type="button" aria-label="Hoger" disabled title={NOG_NIET_BEDIENEN}>
            +
          </button>
        </div>
        <div className="modi" role="group" aria-label={`Stand ${airco.naam.toLowerCase()}`}>
          {MODI.map((m) => (
            <button
              key={m.id}
              type="button"
              className={`seg${airco.modus === m.id ? ` seg-${m.id}` : ''}`}
              aria-pressed={airco.modus === m.id}
              disabled
              title={NOG_NIET_BEDIENEN}
            >
              {m.naam}
            </button>
          ))}
        </div>
      </div>

      <div className="kaart-telefoon">
        <div className="kaart-kop">
          <label htmlFor={`zon-${airco.kamer}`} className="h3-klein">
            Zonnesturing
          </label>
          <input
            id={`zon-${airco.kamer}`}
            type="checkbox"
            className="schakelaar"
            checked={airco.zonnesturingAan}
            disabled
            readOnly
            title={NOG_NIET_BEDIENEN}
          />
        </div>
        <RegelTegels regels={regels} kamer={airco.kamer} />
        <p className="klein zacht">{airco.waarom}</p>
      </div>

      <div className="kaart-telefoon">
        <h3 className="h3-klein">Handmatig overrulen</h3>
        <div className="modi">
          {regels.overrulenUren.map((u) => (
            <button key={u} className="seg" type="button" disabled title={NOG_NIET_BEDIENEN}>
              {u} uur
            </button>
          ))}
          <button className="seg klein" type="button" disabled title={NOG_NIET_BEDIENEN}>
            Morgen
          </button>
        </div>
        <p className="heel-klein zacht">
          {airco.overruledTot
            ? `Overruled tot ${formatKlok(airco.overruledTot)}; daarna neemt de zonnesturing het weer over.`
            : 'Daarna neemt de zonnesturing het weer over.'}
        </p>
      </div>

      {airco.koppeling && <div className="koppeling-noot">{airco.koppeling}</div>}
    </section>
  );
}
