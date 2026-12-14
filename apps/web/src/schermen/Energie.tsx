import { GasKaart } from '../onderdelen/Gas';
import {
  EINDE_SALDERING,
  TARIEVEN,
  bespaardEuro,
  PERIODE_INFO,
  nettoTeruglevering,
  teruglevertarief,
  type Energie as EnergieData,
  type EnergiePeriode,
  type EnergieUur,
  type Gas,
} from '@thuis/shared';
import { formatDagLang, formatEuro, formatKw, formatKwh, formatProcent, hoofdletter } from '../format';
import { HuisIllustratie, type DagStromen } from '../onderdelen/HuisIllustratie';
import type { Laadstatus } from '../usePeriodiek';
import { Foutmelding } from '../onderdelen/Foutmelding';

/**
 * Energie volgens docs/design/schermen/Energie.dc.html (website) en App-Energie.dc.html
 * (telefoon). Op telefoonbreedte toont de CSS de compacte variant.
 */

/** Knoppen bovenaan: vandaag, gisteren, deze week, deze maand en dit jaar (tot nu). */
const KEUZES: { id: EnergiePeriode; lang: string; kort: string }[] = [
  { id: 'vandaag', lang: 'Vandaag', kort: 'Vandaag' },
  { id: 'gisteren', lang: 'Gisteren', kort: 'Gist.' },
  { id: 'week', lang: 'Week', kort: 'Wk' },
  { id: 'maand', lang: 'Maand', kort: 'Mnd' },
  { id: 'jaar', lang: 'Jaar', kort: 'Jaar' },
];
const MAAND_LETTERS = ['j', 'f', 'm', 'a', 'm', 'j', 'j', 'a', 's', 'o', 'n', 'd'];

/** Titel van de cijferkaarten: "Vandaag", "Gisteren", "Deze week", "Deze maand" of "Dit jaar". */
export const DAG_TITEL: Record<EnergiePeriode, string> = {
  vandaag: PERIODE_INFO.vandaag.titel,
  gisteren: PERIODE_INFO.gisteren.titel,
  week: PERIODE_INFO.week.titel,
  maand: PERIODE_INFO.maand.titel,
  jaar: PERIODE_INFO.jaar.titel,
};

const STAP_NAAM = { uur: 'uur', dag: 'dag', maand: 'maand' } as const;

/** Datumregel onder de titel: de dag, of bij week/maand/jaar het begin of de naam ervan. */
export function periodeRegel(periode: EnergiePeriode, start: Date): string {
  if (periode === 'week')
    return `Week van ${start.toLocaleDateString('nl-NL', { day: 'numeric', month: 'long', timeZone: 'Europe/Amsterdam' })} tot nu`;
  if (periode === 'maand')
    return (
      hoofdletter(start.toLocaleDateString('nl-NL', { month: 'long', year: 'numeric', timeZone: 'Europe/Amsterdam' })) + ' tot nu'
    );
  if (periode === 'jaar') return `${start.toLocaleDateString('nl-NL', { year: 'numeric', timeZone: 'Europe/Amsterdam' })} tot nu`;
  return hoofdletter(formatDagLang(start));
}

/** YYYY-MM-DD (NL) → Date op het middaguur, voor de datumregel. */
function dagDatum(dag: string): Date {
  return new Date(`${dag}T12:00:00Z`);
}

export function Energie({
  nu,
  status,
  gas,
  periode = 'vandaag',
  kiesPeriode = () => {},
}: {
  nu: Date;
  status: Laadstatus<EnergieData>;
  gas?: Laadstatus<Gas>;
  periode?: EnergiePeriode;
  kiesPeriode?: (p: EnergiePeriode) => void;
}) {
  const data = 'data' in status ? status.data : undefined;
  // Gegevens van een andere periode (net gewisseld) tonen we niet: eerst de juiste ophalen.
  const juist = data && (data.periode ?? 'vandaag') === periode ? data : undefined;
  const dag = juist ? dagDatum(juist.dag ?? '') : periode === 'vandaag' ? nu : new Date(nu.getTime() - 24 * 3_600_000);

  return (
    <>
      <header className="paginakop paginakop-energie">
        <div>
          <h1>Energie</h1>
          <p className="ondertitel zacht">
            {periodeRegel(
              juist ? periode : periode === 'gisteren' ? 'gisteren' : 'vandaag',
              Number.isNaN(dag.getTime()) ? nu : dag,
            )}
            {juist?.bron === 'voorbeeld' && ' · voorbeeldwaarden'}
          </p>
        </div>
        <div className="periode-rij">
          <div className="periode" role="group" aria-label="Periode">
            {KEUZES.map((k) => (
              <button
                key={k.id}
                type="button"
                className="seg"
                aria-pressed={periode === k.id}
                aria-label={k.lang}
                onClick={() => kiesPeriode(k.id)}
              >
                <span className="seg-lang">{k.lang}</span>
                <span className="seg-kort" aria-hidden="true">
                  {k.kort}
                </span>
              </button>
            ))}
          </div>
        </div>
      </header>

      <Foutmelding status={status} wat="Energie" />
      {(status.kind === 'laden' || (data && !juist && status.kind === 'ok')) && <p className="zacht">Energie ophalen…</p>}

      {juist && (
        <>
          <div className="alleen-website">
            <EnergieWebsite nu={nu} data={juist} />
          </div>
          <div className="alleen-telefoon">
            <EnergieTelefoon data={juist} />
          </div>
        </>
      )}
      {gas && <GasKaart status={gas} periode={periode} />}
    </>
  );
}

/**
 * Stromen over de hele gekozen periode, voor de huisillustratie. Niet bij vandaag: dan toont
 * de illustratie de stroom van nu (live). Zonder gegevens: undefined (dan ook live).
 */
export function dagStromen(data: EnergieData): DagStromen | undefined {
  const periode = data.periode ?? 'vandaag';
  if (periode === 'vandaag' || data.heeftGegevens === false) return undefined;
  return {
    naam: PERIODE_INFO[periode].klein,
    zonKwh: data.vandaag.opgewektKwh,
    huisKwh: data.vandaag.verbruiktKwh,
    naarNetKwh: data.vandaag.teruggeleverdKwh,
    vanNetKwh: data.vandaag.vanNetKwh,
  };
}

/** Geen uurwaarden voor de gekozen dag: een nette lege staat in plaats van nullen. */
function GeenGegevens({ data }: { data: EnergieData }) {
  return (
    <div className="lege-staat">
      <p className="vet">Geen gegevens voor {PERIODE_INFO[data.periode ?? 'vandaag'].klein}</p>
      <p className="klein zacht">
        {data.periode === 'vandaag' || !data.periode
          ? 'Na het eerste hele uur verschijnen hier opwek en verbruik.'
          : 'Home Assistant heeft voor deze periode geen uurwaarden van opwek en verbruik.'}
      </p>
    </div>
  );
}

/* ---------------------------------------------------------------- website */

function EnergieWebsite({ nu, data }: { nu: Date; data: EnergieData }) {
  const { vandaag } = data;
  const zv = vandaag.zelfVerbruiktKwh;
  const dag = dagStromen(data);
  const titel = DAG_TITEL[data.periode ?? 'vandaag'];
  const metGegevens = data.heeftGegevens !== false;
  const netto2027 = nettoTeruglevering(new Date(`${EINDE_SALDERING}T12:00:00Z`));
  const nuTarief =
    teruglevertarief(nu) === TARIEVEN.teruglevering.totEindeSaldering ? 'totEindeSaldering' : 'vanafEindeSaldering';
  const t = TARIEVEN.teruglevering;

  return (
    <div className="stapel">
      <section className="raster-3">
        <div className="kaart-nacht span-2">
          <div className="kaart-kop">
            <h2>{dag ? `Waar ging je stroom ${dag.naam} heen` : 'Waar gaat je stroom nu heen'}</h2>
            <span className="heel-klein nacht-zacht">
              {data.bron === 'live'
                ? dag
                  ? data.periode === 'gisteren'
                    ? 'hele dag · kWh'
                    : 'tot nu · kWh'
                  : 'live · lokaal'
                : 'voorbeeldwaarden'}
            </span>
          </div>
          <HuisIllustratie stroom={data.stroom} dag={dag} aircos={data.aircos} huis={data.huis} />
          {!dag && (
            <div className="nacht-regel klein">
              {data.gasM3PerUur !== null && (
                <span>
                  Gas nu{' '}
                  {data.gasM3PerUur.toLocaleString('nl-NL', {
                    minimumFractionDigits: 2,
                  })}{' '}
                  m³/u
                </span>
              )}
              {data.zonnesturing && <span>Zonnesturing: {data.zonnesturing}</span>}
            </div>
          )}
        </div>

        <div className="stapel-16">
          <div className="kaart cijfers-kaart">
            <h2 className="span-2">{titel}</h2>
            {metGegevens ? (
              <>
                <Cijfer label="Opgewekt" waarde={formatKwh(vandaag.opgewektKwh)} />
                <Cijfer label="Verbruikt" waarde={formatKwh(vandaag.verbruiktKwh)} />
                <Cijfer label="Teruggeleverd" waarde={formatKwh(vandaag.teruggeleverdKwh)} />
                <Cijfer label="Van het net" waarde={formatKwh(vandaag.vanNetKwh)} />
                <Cijfer label="Zelfverbruik" waarde={formatProcent(vandaag.zelfverbruikProcent)} />
                <Cijfer label="Zelfvoorzienend" waarde={formatProcent(vandaag.zelfvoorzienendProcent)} />
              </>
            ) : (
              <div className="span-2">
                <GeenGegevens data={data} />
              </div>
            )}
          </div>

          <div className="kaart-zon">
            <div className="kaart-kop">
              <h2 className="h2-klein">Stroomprijs</h2>
              <span className="heel-klein zon-tekst">Eneco · vast</span>
            </div>
            <div className="prijzen">
              <span>Standaard · 05–10 en 17–22 u</span>
              <span className="vet">{formatEuro(TARIEVEN.standaardPerKwh, 5)}</span>
              <span>Voordeel · 10–17 en 22–05 u</span>
              <span className="vet">{formatEuro(TARIEVEN.voordeelPerKwh, 5)}</span>
              <span className="prijzen-kop">
                Terugleveren per kWh · {nuTarief === 'totEindeSaldering' ? 'nu → vanaf 2027' : 'sinds 2027'}
              </span>
              <span>Vergoeding</span>
              <span className="vet">
                {formatEuro(t.totEindeSaldering.vergoedingPerKwh, 3)} →{' '}
                {t.vanafEindeSaldering.vergoedingPerKwh.toLocaleString('nl-NL', {
                  minimumFractionDigits: 3,
                  maximumFractionDigits: 3,
                })}
              </span>
              <span>Kosten</span>
              <span className="vet">
                {formatEuro(t.totEindeSaldering.kostenPerKwh, 3)} →{' '}
                {t.vanafEindeSaldering.kostenPerKwh.toLocaleString('nl-NL', {
                  minimumFractionDigits: 3,
                  maximumFractionDigits: 3,
                })}
              </span>
            </div>
            <div className="prijs-tegels">
              <div>
                <div className="klein zacht">Zelf verbruiken</div>
                <div className="prijs-groot">
                  €{' '}
                  {TARIEVEN.voordeelPerKwh.toLocaleString('nl-NL', {
                    maximumFractionDigits: 2,
                  })}
                  –
                  {TARIEVEN.standaardPerKwh.toLocaleString('nl-NL', {
                    maximumFractionDigits: 2,
                  })}
                </div>
                <div className="heel-klein zacht">per kWh, naar tijdvak</div>
              </div>
              <div>
                <div className="klein zacht">Terugleveren 2027</div>
                <div className="prijs-groot">{formatEuro(netto2027)}</div>
                <div className="heel-klein zacht">per kWh netto</div>
              </div>
            </div>
            {metGegevens && (
              <p className="heel-klein zon-tekst">
                {titel} bespaard: {formatKwh(zv.voordeel)} × {formatEuro(TARIEVEN.voordeelPerKwh, 5)} + {formatKwh(zv.standaard)}{' '}
                × {formatEuro(TARIEVEN.standaardPerKwh, 5)} = {formatEuro(bespaardEuro(zv))}
              </p>
            )}
          </div>
        </div>
      </section>

      <section className="kaart" aria-labelledby="per-uur">
        <div className="kaart-kop kaart-kop-wrap">
          <h2 id="per-uur">
            Opwek en verbruik per {STAP_NAAM[data.stap ?? 'uur']}
            {data.periode && data.periode !== 'vandaag' && ` · ${PERIODE_INFO[data.periode].klein}`}
          </h2>
          {metGegevens && (
            <Legenda metVerwachting={heeftVerwachting(data.perUur)} toonVerwachting={(data.periode ?? 'vandaag') === 'vandaag'} />
          )}
        </div>
        {metGegevens ? (
          <PerUur uren={data.perUur} verwachtTotaal={data.verwachtTotaalKwh} hoogte={180} />
        ) : (
          <GeenGegevens data={data} />
        )}
      </section>

      <section className="raster-2">
        {metGegevens ? <ZonBestemmingKaart data={data} /> : <div className="kaart" />}
        <div className="kaart">
          <div className="kaart-kop">
            <h2>Opbrengst per maand</h2>
            <span className="klein zacht">
              {data.perMaand.jaar} · {jaarTotaal(data)}
            </span>
          </div>
          <PerMaand data={data} />
        </div>
      </section>

      {data.panelenVandaag.length > 0 && (
        <section className="kaart">
          <div className="kaart-kop">
            <h2>Panelen vandaag</h2>
            <span className="klein zacht">kWh per paneel · {data.panelenVandaag.length} × JA Solar 430 Wp</span>
          </div>
          <div className="panelen panelen-10">
            {data.panelenVandaag.map((p) => (
              <div key={p.naam} className="paneel">
                <div className="paneel-waarde">
                  {p.kwh === null
                    ? '–'
                    : p.kwh.toLocaleString('nl-NL', {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                </div>
                <div className="paneel-naam">{p.naam}</div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function jaarTotaal(data: EnergieData): string {
  const kwh = data.perMaand.maanden.reduce((som, m) => som + (m.kwh ?? 0), 0);
  return `${(kwh / 1000).toLocaleString('nl-NL', { maximumFractionDigits: 1 })} MWh`;
}

function Cijfer({ label, waarde }: { label: string; waarde: string }) {
  return (
    <div>
      <div className="klein zacht">{label}</div>
      <div className="cijfer cijfer-22">{waarde}</div>
    </div>
  );
}

/** Zolang er geen Forecast.Solar is, is er geen verwachting per uur. */
export function heeftVerwachting(uren: EnergieUur[]): boolean {
  return uren.some((u) => u.verwachtKwh !== null);
}

/** Verwachting hoort alleen bij vandaag; bij gisteren (afgelopen dag) laten we hem weg. */
function Legenda({ metVerwachting, toonVerwachting = true }: { metVerwachting: boolean; toonVerwachting?: boolean }) {
  return (
    <div className="legenda klein zacht">
      <span>
        <span className="vlak vlak-zon" />
        Opgewekt
      </span>
      <span>
        <span className="vlak vlak-verbruik" />
        Verbruikt
      </span>
      {toonVerwachting && (
        <span>
          <span className="vlak vlak-verwacht" />
          {metVerwachting ? 'Verwachting' : 'Verwachting nog niet beschikbaar'}
        </span>
      )}
    </div>
  );
}

function perUurLabel(uren: EnergieUur[], verwachtTotaal: number | null): string {
  if (uren.length === 0) return 'Geen gegevens per uur';
  if (uren[0]!.label !== undefined) {
    const metWaarde = uren.filter((u) => u.opgewektKwh !== null);
    if (metWaarde.length === 0) return 'Nog geen gegevens';
    const piek = metWaarde.reduce((a, b) => ((b.opgewektKwh ?? 0) > (a.opgewektKwh ?? 0) ? b : a));
    const opwek = metWaarde.reduce((s, u) => s + (u.opgewektKwh ?? 0), 0);
    const verbruik = metWaarde.reduce((s, u) => s + (u.verbruiktKwh ?? 0), 0);
    return `Van ${uren[0]!.label} tot ${uren.at(-1)!.label}: ${formatKwh(opwek)} opgewekt en ${formatKwh(verbruik)} verbruikt; meeste opwek op ${piek.label} met ${formatKwh(piek.opgewektKwh ?? 0)}`;
  }
  const piek = uren.reduce((a, b) => ((b.opgewektKwh ?? b.verwachtKwh ?? 0) > (a.opgewektKwh ?? a.verwachtKwh ?? 0) ? b : a));
  const piekKwh = piek.opgewektKwh ?? piek.verwachtKwh ?? 0;
  let label = `Per uur van ${uren[0]!.uur} tot ${uren.at(-1)!.uur}: opwek piekt rond ${piek.uur} uur op ongeveer ${formatKwh(piekKwh, 0)}`;
  if (verwachtTotaal !== null) label += `, verwacht totaal ${formatKwh(verwachtTotaal, 0)}`;
  return label;
}

/** Staafjes per uur: opwek (amber, verwachting licht) naast verbruik (grijs). */
function PerUur({ uren, verwachtTotaal, hoogte }: { uren: EnergieUur[]; verwachtTotaal: number | null; hoogte: number }) {
  const max = Math.max(0.1, ...uren.map((u) => Math.max(u.opgewektKwh ?? 0, u.verwachtKwh ?? 0, u.verbruiktKwh ?? 0)));
  const schaal = hoogte - 30;
  return (
    <div className="staven staven-paar" style={{ height: hoogte }} role="img" aria-label={perUurLabel(uren, verwachtTotaal)}>
      {uren.map((u) => {
        const verleden = u.opgewektKwh !== null;
        const opwek = u.opgewektKwh ?? u.verwachtKwh ?? 0;
        // Bij een maand (28–31 staven) niet elk label: dat past niet.
        const tekst = u.label ?? String(u.uur);
        const toon = uren.length <= 24 || u.uur % Math.ceil(uren.length / 12) === 0;
        return (
          <div key={u.uur} className="staaf-kolom">
            <div className="staaf-paar">
              <div
                className={verleden ? 'staaf staaf-zon' : 'staaf staaf-verwacht'}
                style={{
                  // Nog te komen dag of maand (geen waarde, geen verwachting): geen staaf.
                  height: u.opgewektKwh === null && u.verwachtKwh === null ? 0 : `${Math.round((opwek / max) * schaal) + 2}px`,
                }}
              />
              <div
                className="staaf staaf-verbruik"
                style={{
                  height: u.verbruiktKwh === null ? 0 : `${Math.round((u.verbruiktKwh / max) * schaal) + 2}px`,
                }}
              />
            </div>
            <span className="heel-klein zacht">{toon ? tekst : ''}</span>
          </div>
        );
      })}
    </div>
  );
}

function ZonBestemmingKaart({ data }: { data: EnergieData }) {
  const b = data.zonBestemming;
  const totaal = data.vandaag.opgewektKwh;
  const delen = [
    { naam: 'Airco woonkamer', kwh: b.aircoWoonkamerKwh, klasse: 'deel-airco' },
    { naam: 'Rest van het huis', kwh: b.huisKwh, klasse: 'deel-huis' },
    { naam: 'Naar het net', kwh: b.netKwh, klasse: 'deel-net' },
  ];
  const zichtbaar = delen.filter((d): d is typeof d & { kwh: number } => d.kwh !== null && d.kwh > 0);
  const som = zichtbaar.reduce((s, d) => s + d.kwh, 0) || 1;
  const label = `Van ${formatKwh(totaal)}: ${zichtbaar.map((d) => `${d.naam.toLowerCase()} ${formatKwh(d.kwh).replace(' kWh', '')}`).join(', ')}`;
  const lijst: { naam: string; kwh: number | null }[] = [
    { naam: 'Airco woonkamer', kwh: b.aircoWoonkamerKwh },
    { naam: 'Airco slaapkamer', kwh: b.aircoSlaapkamerKwh },
    { naam: 'Rest van het huis', kwh: b.huisKwh },
    { naam: 'Naar het net', kwh: b.netKwh },
  ];
  return (
    <div className="kaart">
      <h2>Waar ging de zon {PERIODE_INFO[data.periode ?? 'vandaag'].klein} heen</h2>
      <div className="verdeling verdeling-dik" role="img" aria-label={label}>
        {zichtbaar.map((d) => (
          <div key={d.naam} className={d.klasse} style={{ width: `${Math.round((d.kwh / som) * 100)}%` }} />
        ))}
      </div>
      <div className="lijst-2">
        {lijst
          .filter((d) => d.kwh !== null)
          .map((d) => (
            <span key={d.naam}>
              {d.naam} · {formatKwh(d.kwh)}
            </span>
          ))}
      </div>
    </div>
  );
}

function PerMaand({ data }: { data: EnergieData }) {
  const maanden = data.perMaand.maanden;
  const max = Math.max(1, ...maanden.map((m) => m.kwh ?? 0));
  const piek = maanden.reduce((a, b) => ((b.kwh ?? 0) > (a.kwh ?? 0) ? b : a));
  const laag = maanden
    .filter((m) => m.kwh !== null)
    .reduce((a, b) => ((b.kwh ?? Infinity) < (a.kwh ?? Infinity) ? b : a), maanden[0]!);
  const naam = (m: number) => new Date(2000, m - 1, 1).toLocaleDateString('nl-NL', { month: 'long' });
  const label = `Opbrengst per maand ${data.perMaand.jaar}, piek in ${naam(piek.maand)} rond ${piek.kwh} kWh, laagst in ${naam(laag.maand)} rond ${laag.kwh} kWh`;
  return (
    <div className="staven staven-maand" role="img" aria-label={label}>
      {maanden.map((m) => (
        <div key={m.maand} className="staaf-kolom">
          <div className="staaf staaf-zon" style={{ height: `${Math.round(((m.kwh ?? 0) / max) * 96)}px` }} />
          <span className="heel-klein zacht">{MAAND_LETTERS[m.maand - 1]}</span>
        </div>
      ))}
    </div>
  );
}

/* --------------------------------------------------------------- telefoon */

function EnergieTelefoon({ data }: { data: EnergieData }) {
  const { stroom, vandaag } = data;
  const dag = dagStromen(data);
  const woonkamer = data.aircos.find((a) => a.kamer === 'woonkamer');
  const van = stroom.terugleveringW <= 0 && stroom.afnameW > 0;
  return (
    <div className="stapel-telefoon stapel-10">
      <div className="kaart-nacht kaart-nacht-telefoon">
        <div className="kaart-kop">
          <span className="nacht-titel">{dag ? `Stroom ${dag.naam}` : 'Stroom nu'}</span>
          <span className="heel-klein nacht-zacht">
            {data.bron === 'live' ? (dag ? 'hele dag · kWh' : 'live · lokaal') : 'voorbeeldwaarden'}
          </span>
        </div>
        <HuisIllustratie stroom={stroom} dag={dag} aircos={data.aircos} huis={data.huis} compact />
        {dag ? (
          <div className="nacht-tegels">
            <NachtTegel klasse="rand-zon" label="Zonnepanelen" waarde={formatKwh(dag.zonKwh)} />
            <NachtTegel klasse="rand-groen" label="Naar het net" waarde={formatKwh(dag.naarNetKwh)} />
            <NachtTegel klasse="rand-huis" label="Van het net" waarde={formatKwh(dag.vanNetKwh)} />
            <NachtTegel klasse="rand-huis" label="Verbruik huis" waarde={formatKwh(dag.huisKwh)} />
          </div>
        ) : (
          <div className="nacht-tegels">
            <NachtTegel klasse="rand-zon" label="Zonnepanelen" waarde={formatKw(stroom.zonW)} />
            <NachtTegel
              klasse={van ? 'rand-huis' : 'rand-groen'}
              label={van ? 'Van het net' : 'Naar het net'}
              waarde={formatKw(van ? stroom.afnameW : stroom.terugleveringW)}
            />
            {woonkamer && <NachtTegel klasse="rand-warm" label={woonkamer.naam} waarde={formatKw(woonkamer.vermogenW)} />}
            <NachtTegel klasse="rand-huis" label="Rest van het huis" waarde={formatKw(stroom.huisW)} />
          </div>
        )}
      </div>

      {data.heeftGegevens === false ? (
        <div className="kaart-compact">
          <GeenGegevens data={data} />
        </div>
      ) : (
        <>
          <div className="kaart-compact cijfers-3" role="group" aria-label={DAG_TITEL[data.periode ?? 'vandaag']}>
            <KleinCijfer label="Opgewekt" waarde={formatKwh(vandaag.opgewektKwh)} />
            <KleinCijfer label="Verbruikt" waarde={formatKwh(vandaag.verbruiktKwh)} />
            <KleinCijfer label="Teruggeleverd" waarde={formatKwh(vandaag.teruggeleverdKwh)} />
            <KleinCijfer label="Van het net" waarde={formatKwh(vandaag.vanNetKwh)} />
            <KleinCijfer label="Zelfverbruik" waarde={formatProcent(vandaag.zelfverbruikProcent)} />
            <KleinCijfer label="Zelfvoorzienend" waarde={formatProcent(vandaag.zelfvoorzienendProcent)} />
          </div>

          <div className="kaart-compact">
            <div className="kaart-kop">
              <span className="nacht-titel kop-donker">
                Per {STAP_NAAM[data.stap ?? 'uur']}
                {data.periode && data.periode !== 'vandaag' && ` · ${PERIODE_INFO[data.periode].klein}`}
              </span>
              <span className="heel-klein zacht">
                {(data.periode ?? 'vandaag') !== 'vandaag'
                  ? 'opwek · verbruik'
                  : `opwek · verbruik · ${heeftVerwachting(data.perUur) ? 'verwachting' : 'verwachting nog niet beschikbaar'}`}
              </span>
            </div>
            <PerUur uren={data.perUur} verwachtTotaal={data.verwachtTotaalKwh} hoogte={84} />
          </div>
        </>
      )}
    </div>
  );
}

function NachtTegel({ klasse, label, waarde }: { klasse: string; label: string; waarde: string }) {
  return (
    <div className={`nacht-tegel ${klasse}`}>
      <div className="heel-klein nacht-tegel-label">{label}</div>
      <div className="nacht-tegel-waarde">{waarde}</div>
    </div>
  );
}

function KleinCijfer({ label, waarde }: { label: string; waarde: string }) {
  return (
    <div>
      <div className="heel-klein zacht">{label}</div>
      <div className="cijfer cijfer-17">{waarde}</div>
    </div>
  );
}
