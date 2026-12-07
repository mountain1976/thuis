import type { MouseEvent } from 'react';
import { verdelingZon, type KlimaatKaart, type Overzicht as OverzichtData } from '@thuis/shared';
import {
  formatDagLang,
  formatEuro,
  formatGraden,
  formatKlok,
  formatKw,
  formatKwh,
  formatProcent,
  formatWatt,
  groet,
  hoofdletter,
} from '../format';
import { Bed, Sneeuwvlok, Thermometer, Vlam } from '../onderdelen/Iconen';
import { TelefoonOmgeving } from '../onderdelen/Omgeving';
import type { Laadstatus } from '../usePeriodiek';

/**
 * Overzicht volgens docs/design/schermen/Main.dc.html (website) en
 * App-Overzicht.dc.html (telefoon). Op telefoonbreedte toont de CSS de compacte variant.
 */

/** Uitleg bij knoppen die nog niets bedienen. */
export const NOG_NIET_BEDIENEN = 'Bedienen kan nog niet: er zijn nog geen airco’s en de zonnesturing draait in schaduwmodus.';

interface OverzichtProps {
  nu: Date;
  status: Laadstatus<OverzichtData>;
  ga: (pad: string) => void;
}

export function Overzicht({ nu, status, ga }: OverzichtProps) {
  const data = 'data' in status ? status.data : undefined;

  return (
    <>
      <header className="paginakop">
        <div>
          <h1 className="alleen-website-kop">{groet(nu)}</h1>
          <p className="ondertitel zacht">
            {hoofdletter(formatDagLang(nu))} · {formatKlok(nu)}
            {data?.weer.buitenC != null && ` · buiten ${formatGraden(data.weer.buitenC, 0).slice(0, -1)} °C`}
            {data?.bron === 'voorbeeld' && ' · voorbeeldwaarden'}
          </p>
        </div>
        {data && (
          <div className="kop-acties">
            <span className={`label ${data.zonnesturing.status === 'actief' ? 'label-ok' : 'label-neutraal'}`}>
              <span className="bol" aria-hidden="true" />
              {data.zonnesturing.tekst}
            </span>
            <button className="knop" type="button" disabled title={NOG_NIET_BEDIENEN}>
              Pauzeer 1 uur
            </button>
          </div>
        )}
      </header>

      {status.kind === 'fout' && (
        <p className="label label-fout" role="alert">
          <span className="bol" aria-hidden="true" /> {data ? 'Verversen mislukt' : 'Overzicht ophalen mislukt'}:{' '}
          {status.message}
        </p>
      )}
      {status.kind === 'laden' && <p className="zacht">Overzicht ophalen…</p>}

      {data && (
        <>
          <div className="alleen-website">
            <OverzichtWebsite data={data} ga={ga} />
          </div>
          <div className="alleen-telefoon">
            <OverzichtTelefoon nu={nu} data={data} ga={ga} />
          </div>
        </>
      )}
    </>
  );
}

/* ---------------------------------------------------------------- website */

function OverzichtWebsite({ data, ga }: { data: OverzichtData; ga: (pad: string) => void }) {
  const { stroom, vandaag } = data;
  const verdeling = verdelingZon(stroom);
  const metAirco = stroom.aircoW !== null;

  return (
    <div className="stapel">
      <section aria-labelledby="nu" className="raster-3">
        <div className="kaart span-2">
          <div className="kaart-kop">
            <h2 id="nu">Stroom nu</h2>
            <span className="klein zacht">{data.bron === 'live' ? 'live · lokaal' : 'voorbeeldwaarden'}</span>
          </div>
          <div className={metAirco ? 'tegels-4' : 'tegels-3'}>
            <div className="tegel tegel-zon">
              <div className="tegel-label">Zonnepanelen</div>
              <div className="tegel-waarde">{formatKw(stroom.zonW)}</div>
            </div>
            <div className="tegel">
              <div className="tegel-label">Huis</div>
              <div className="tegel-waarde">{formatKw(stroom.huisW)}</div>
            </div>
            {metAirco && (
              <div className="tegel tegel-warm">
                <div className="tegel-label">Airco</div>
                <div className="tegel-waarde">{formatKw(stroom.aircoW)}</div>
              </div>
            )}
            {stroom.afnameW > 0 ? (
              <div className="tegel">
                <div className="tegel-label">Van het net</div>
                <div className="tegel-waarde">{formatKw(stroom.afnameW)}</div>
              </div>
            ) : (
              <div className="tegel tegel-groen">
                <div className="tegel-label">Teruglevering</div>
                <div className="tegel-waarde">{formatKw(stroom.terugleveringW)}</div>
              </div>
            )}
          </div>
          <Verdeling verdeling={verdeling} terugleveringW={stroom.terugleveringW} metAirco={metAirco} />
        </div>

        <div className="kaart">
          <h2>Vandaag</h2>
          <div className="cijfers-2">
            <Cijfer label="Opgewekt" waarde={formatKwh(vandaag.opgewektKwh)} />
            <Cijfer label="Zelfverbruik" waarde={formatProcent(vandaag.zelfverbruikProcent)} />
            <Cijfer label="Bespaard" waarde={formatEuro(vandaag.bespaardEuro)} />
            {vandaag.verwachtKwh === null ? (
              <div>
                <div className="klein zacht">Verwacht vandaag</div>
                <div className="klein zacht cijfer-leeg">Verwachting nog niet beschikbaar</div>
              </div>
            ) : (
              <Cijfer label="Verwacht vandaag" waarde={formatKwh(vandaag.verwachtKwh, 1)} />
            )}
          </div>
          <p className="klein zacht">Bespaard = zelf verbruikt × het Eneco-tarief van dat uur (voordeel 10–17 en 22–05 u)</p>
        </div>
      </section>

      <section aria-labelledby="klimaat" className="stapel-klein">
        <h2 id="klimaat">Klimaat</h2>
        <div className="raster-3">
          {data.klimaat.map((kaart) => (
            <KlimaatKaartWebsite key={kaart.id} kaart={kaart} />
          ))}
        </div>
      </section>

      <section className="raster-2">
        <div className="kaart">
          <div className="kaart-kop">
            <h2>Zon vandaag</h2>
            <span className="klein zacht">
              {data.zonPerUur.some((u) => u.verwachtKwh !== null)
                ? 'opgewekt · verwachting (lichter)'
                : 'opgewekt · verwachting nog niet beschikbaar'}
            </span>
          </div>
          <ZonPerUur uren={data.zonPerUur} />
        </div>
        <div className="kaart">
          <div className="kaart-kop">
            <h2>Panelen nu</h2>
            <span className="klein zacht">
              {data.panelen.length} × IQ8MC · {panelenNormaal(data) ? 'alles normaal' : 'controleer de panelen'}
            </span>
          </div>
          <div className="panelen">
            {data.panelen.map((p) => (
              <div key={p.naam} className="paneel">
                <div className="paneel-waarde">{formatWatt(p.vermogenW)}</div>
                <div className="paneel-naam">{p.naam}</div>
              </div>
            ))}
          </div>
          <p className="klein zacht">Melding als een paneel meer dan 15% achterblijft bij de rest.</p>
        </div>
      </section>

      <section aria-labelledby="log" className="kaart">
        <div className="kaart-kop">
          <h2 id="log">Logboek</h2>
          <a href="/logboek" className="link" onClick={(e) => volg(e, ga, '/logboek')}>
            Alles bekijken
          </a>
        </div>
        {data.logboek.length === 0 ? (
          <p className="zacht">Nog niets gebeurd.</p>
        ) : (
          <div className="logboek">
            {data.logboek.map((regel, i) => (
              <div key={`${regel.tijd}-${i}`} className="logregel">
                <span className="zacht">{formatKlok(regel.tijd)}</span>
                <span>{regel.tekst}</span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function volg(e: MouseEvent<HTMLAnchorElement>, ga: (pad: string) => void, pad: string) {
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
  e.preventDefault();
  ga(pad);
}

/** Paneel wijkt af als het meer dan 15% onder het gemiddelde van de rest zit. */
export function panelenNormaal(data: Pick<OverzichtData, 'panelen'>): boolean {
  const waarden = data.panelen.map((p) => p.vermogenW).filter((w): w is number => w !== null);
  if (waarden.length < 2) return true;
  return waarden.every((w, i) => {
    const rest = waarden.filter((_, j) => j !== i);
    const gemiddeld = rest.reduce((a, b) => a + b, 0) / rest.length;
    return gemiddeld < 20 || w >= gemiddeld * 0.85;
  });
}

function Cijfer({ label, waarde }: { label: string; waarde: string }) {
  return (
    <div>
      <div className="klein zacht">{label}</div>
      <div className="cijfer">{waarde}</div>
    </div>
  );
}

function Verdeling({
  verdeling,
  terugleveringW,
  metAirco,
  donker = false,
}: {
  verdeling: ReturnType<typeof verdelingZon>;
  terugleveringW: number;
  metAirco: boolean;
  donker?: boolean;
}) {
  if (!verdeling) return <p className="klein zacht">De panelen leveren nu niets.</p>;
  const label = metAirco
    ? `Verdeling zonnestroom: ${verdeling.huis} procent huis, ${verdeling.airco} procent airco, ${verdeling.net} procent net`
    : `Verdeling zonnestroom: ${verdeling.huis} procent huis, ${verdeling.net} procent net`;
  return (
    <div>
      <div className={`verdeling${donker ? ' verdeling-donker' : ''}`} role="img" aria-label={label}>
        <div className="deel-huis" style={{ width: `${verdeling.huis}%` }} />
        {metAirco && <div className="deel-airco" style={{ width: `${verdeling.airco}%` }} />}
        <div className="deel-net" style={{ width: `${verdeling.net}%` }} />
      </div>
      {!donker && (
        <div className="verdeling-legenda klein zacht">
          <span>Huis {verdeling.huis}%</span>
          {metAirco && <span>Airco {verdeling.airco}%</span>}
          <span>
            Net {verdeling.net}%{terugleveringW > 0 && ` — ruimte voor slaapkamer: ${formatWatt(terugleveringW)}`}
          </span>
        </div>
      )}
    </div>
  );
}

function klimaatKlasse(kaart: KlimaatKaart): string {
  if (kaart.modus === 'verwarmen') return 'klimaat-warm';
  if (kaart.modus === 'koelen') return 'klimaat-koel';
  return '';
}

function KlimaatKaartWebsite({ kaart }: { kaart: KlimaatKaart }) {
  const knoppen =
    kaart.id === 'cv'
      ? [{ tekst: 'Thermostaat openen', breed: true }]
      : kaart.modus === 'uit'
        ? [
            { tekst: 'Nu starten', breed: true },
            { tekst: 'Overrulen…', breed: true },
          ]
        : [
            { tekst: '−', label: 'Doeltemperatuur lager' },
            { tekst: '+', label: 'Doeltemperatuur hoger' },
            { tekst: 'Overrulen…', breed: true },
          ];
  return (
    <div className={`kaart klimaat-kaart ${klimaatKlasse(kaart)}`}>
      <div className="kaart-kop">
        <h3>{kaart.titel}</h3>
        <span className="klimaat-status">{kaart.status}</span>
      </div>
      <div className="klimaat-temp">
        <span className="temp-groot">{formatGraden(kaart.temperatuurC)}</span>
        {kaart.doelC !== null && (
          <span className="zacht">
            → doel {formatGraden(kaart.doelC)}
            {kaart.doelToelichting && ` ${kaart.doelToelichting}`}
          </span>
        )}
      </div>
      <p className="klein zacht">{kaart.uitleg}</p>
      {kaart.aanwezig && (
        <div className="knoppen">
          {knoppen.map((k) => (
            <button
              key={k.tekst}
              className={`knop${'breed' in k && k.breed ? ' knop-breed' : ''}`}
              type="button"
              aria-label={'label' in k ? k.label : undefined}
              disabled
              title={NOG_NIET_BEDIENEN}
            >
              {k.tekst}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function ZonPerUur({ uren }: { uren: OverzichtData['zonPerUur'] }) {
  const max = Math.max(0.1, ...uren.map((u) => Math.max(u.opgewektKwh ?? 0, u.verwachtKwh ?? 0)));
  const piek = uren.reduce<(typeof uren)[number] | null>(
    (beste, u) => ((u.opgewektKwh ?? u.verwachtKwh ?? 0) > (beste ? (beste.opgewektKwh ?? beste.verwachtKwh ?? 0) : -1) ? u : beste),
    null,
  );
  const eerste = uren[0]?.uur;
  const laatste = uren.at(-1)?.uur;
  const label =
    piek && eerste !== undefined && laatste !== undefined
      ? `Opbrengst per uur van ${eerste} tot ${laatste} uur, piek rond ${piek.uur} uur met ongeveer ${formatKw((piek.opgewektKwh ?? piek.verwachtKwh ?? 0) * 1000)}`
      : 'Opbrengst per uur';
  return (
    <div className="staven" role="img" aria-label={label}>
      {uren.map((u) => {
        const verleden = u.opgewektKwh !== null;
        const waarde = u.opgewektKwh ?? u.verwachtKwh ?? 0;
        return (
          <div key={u.uur} className="staaf-kolom">
            <div
              className={verleden ? 'staaf staaf-zon' : 'staaf staaf-verwacht'}
              style={{ height: `${Math.round((waarde / max) * 110) + 2}px` }}
            />
            <span className="heel-klein zacht">{u.uur}</span>
          </div>
        );
      })}
    </div>
  );
}

/* --------------------------------------------------------------- telefoon */

function OverzichtTelefoon({ nu, data, ga }: { nu: Date; data: OverzichtData; ga: (pad: string) => void }) {
  const { stroom } = data;
  const verdeling = verdelingZon(stroom);
  const metAirco = stroom.aircoW !== null;
  const zonnesturingAan = data.zonnesturing.status === 'actief';

  return (
    <div className="stapel-telefoon">
      <TelefoonOmgeving nu={nu} weer={data.weer} kamers={data.kamers} />

      <div className="kaart-donker">
        <div className="kaart-kop">
          <span className="donker-label">Zonnepanelen nu</span>
          <span className={zonnesturingAan ? 'donker-ok' : 'donker-label klein'}>
            {zonnesturingAan ? 'Zonnesturing aan' : data.zonnesturing.tekst}
          </span>
        </div>
        <div className="zon-groot">{formatKw(stroom.zonW)}</div>
        <Verdeling verdeling={verdeling} terugleveringW={stroom.terugleveringW} metAirco={metAirco} donker />
        <div className={metAirco ? 'donker-cijfers-3' : 'donker-cijfers-2'}>
          <div>
            Huis<div className="donker-waarde">{formatKw(stroom.huisW)}</div>
          </div>
          {metAirco && (
            <div>
              Airco<div className="donker-waarde">{formatKw(stroom.aircoW)}</div>
            </div>
          )}
          {stroom.afnameW > 0 ? (
            <div>
              Van net<div className="donker-waarde">{formatKw(stroom.afnameW)}</div>
            </div>
          ) : (
            <div>
              Naar net<div className="donker-waarde">{formatKw(stroom.terugleveringW)}</div>
            </div>
          )}
        </div>
      </div>

      <h2 className="kop-telefoon">Klimaat</h2>
      {data.klimaat.map((kaart) => {
        const inhoud = <KlimaatRij kaart={kaart} />;
        return kaart.id === 'woonkamer' ? (
          <a
            key={kaart.id}
            href="/klimaat"
            className={`klimaat-rij ${klimaatKlasse(kaart)}`}
            onClick={(e) => volg(e, ga, '/klimaat')}
          >
            {inhoud}
          </a>
        ) : (
          <div key={kaart.id} className={`klimaat-rij ${klimaatKlasse(kaart)}`}>
            {inhoud}
          </div>
        );
      })}
    </div>
  );
}

function KlimaatRij({ kaart }: { kaart: KlimaatKaart }) {
  const actief = kaart.modus !== 'uit';
  const kleur = kaart.modus === 'verwarmen' ? 'var(--warm)' : kaart.modus === 'koelen' ? 'var(--koel)' : 'var(--zacht)';
  let icoon;
  if (kaart.id === 'cv') icoon = <Thermometer kleur={kleur} />;
  else if (kaart.modus === 'koelen') icoon = <Sneeuwvlok kleur={kleur} />;
  else if (kaart.id === 'woonkamer') icoon = <Vlam kleur={kleur} />;
  else icoon = <Bed kleur={kleur} />;
  return (
    <>
      <div className={`rij-icoon ${actief ? `rij-icoon-${kaart.modus}` : ''}`}>{icoon}</div>
      <div className="rij-tekst">
        <div className="vet">{kaart.titel}</div>
        <div className={`klein ${actief ? `tekst-${kaart.modus}` : 'zacht'}`}>{kaart.kort}</div>
      </div>
      <div className="rij-temp">{formatGraden(kaart.temperatuurC)}</div>
    </>
  );
}
