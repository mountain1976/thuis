import { useId } from 'react';
import { VERDIEPINGEN, type AircoNu, type HuisStand, type StroomNu } from '@thuis/shared';
import { formatKw, formatKwh } from '../format';
import { HUIS_TEKENING } from './huisTekening';

/**
 * Isometrische huisillustratie met energiestromen (Energie.dc.html en App-Energie.dc.html).
 * De vaste tekening komt uit het ontwerp (scripts/maak-huis.mjs); stromen en labels volgen
 * de live waarden. Stromen bewegen alleen als er vermogen loopt en nooit bij
 * prefers-reduced-motion.
 */

// Paden uit het ontwerp.
const PAD_ZON = 'M-5.7 -23.8 L36.2 43.4 L-1.9 97.7 L-9.9 127.4 L-19.1 132.0 L-91.5 90.2 L-91.5 124.3';
const PAD_AIRCO_WOONKAMER = 'M-85.4 133.3 L-66.7 121.9 L-19.1 149.4 L22.9 125.2';
const PAD_HUIS = 'M-85.4 142.1 L-45.7 165.0';
const PAD_NET = 'M-91.5 144.1 L-91.5 166.1 L-101.0 181.1 L28.6 256.3';
const PAD_AIRCO_SLAAPKAMER = 'M-9.9 99.0 L29.5 75.6';

// Kleuren van de illustratie (donkere achtergrond); betekenis zoals overal in de app.
const ZON = 'var(--zon-fel)';
const WARM = 'var(--warm-fel)';
const GROEN = 'var(--groen-fel)';
const HUIS = 'var(--huis-licht)';
const UIT = 'var(--nacht-zacht)';
const P1 = 'var(--p1)';

function Stroom({ pad, kleur, glow, terug = false }: { pad: string; kleur: string; glow: string; terug?: boolean }) {
  return (
    <>
      <path
        d={pad}
        fill="none"
        stroke={kleur}
        strokeOpacity="0.28"
        strokeWidth="5"
        strokeLinecap="round"
        strokeLinejoin="round"
        filter={`url(#${glow})`}
      />
      <path className={terug ? 'flow flow-terug' : 'flow'} d={pad} stroke={kleur} strokeLinejoin="round" />
    </>
  );
}

function Label({
  x,
  y,
  breedte,
  kleur,
  titel,
  waarde,
  waardeKleur = '#fff',
  lijn,
}: {
  x: number;
  y: number;
  breedte: number;
  kleur: string;
  titel: string;
  waarde: string;
  waardeKleur?: string;
  lijn: [number, number, number, number];
}) {
  const midden = x + breedte / 2;
  return (
    <g>
      <line x1={lijn[0]} y1={lijn[1]} x2={lijn[2]} y2={lijn[3]} stroke={kleur} strokeOpacity="0.7" strokeWidth="1" />
      <circle cx={lijn[2]} cy={lijn[3]} r="3" fill={kleur} />
      <rect x={x} y={y} width={breedte} height="40" rx="10" fill="var(--nacht)" fillOpacity="0.9" stroke={kleur} />
      <text x={midden} y={y + 17} textAnchor="middle" fontSize="11" fill={kleur} fontFamily="Inter, sans-serif" fontWeight="500">
        {titel}
      </text>
      <text
        x={midden}
        y={y + 33}
        textAnchor="middle"
        fontSize="16"
        fill={waardeKleur}
        fontFamily="Space Grotesk, sans-serif"
        fontWeight="600"
      >
        {waarde}
      </text>
    </g>
  );
}

function aircoWaarde(airco: AircoNu | undefined): { tekst: string; actief: boolean } {
  if (!airco) return { tekst: 'geen', actief: false };
  if (airco.vermogenW && airco.vermogenW > 0) return { tekst: formatKw(airco.vermogenW), actief: true };
  return { tekst: airco.stand, actief: false };
}

export function beschrijfStromen(stroom: StroomNu, aircos: AircoNu[]): string {
  const delen = [`zon ${formatKw(stroom.zonW).replace(' kW', ' kilowatt')}`];
  for (const a of aircos) {
    if (a.vermogenW && a.vermogenW > 0) delen.push(`${a.naam.toLowerCase()} ${formatKw(a.vermogenW).replace(' kW', '')}`);
  }
  delen.push(`rest van het huis ${formatKw(stroom.huisW).replace(' kW', '')}`);
  if (stroom.terugleveringW > 0) {
    delen.push(`${formatKw(stroom.terugleveringW).replace(' kW', ' kilowatt')} via de grondkabel naar het net`);
  } else if (stroom.afnameW > 0) {
    delen.push(`${formatKw(stroom.afnameW).replace(' kW', ' kilowatt')} via de grondkabel van het net`);
  }
  return `Je huis met stroomstromen: ${delen.join(', ')}`;
}

/**
 * Energie over een hele dag (bijv. gisteren) in plaats van "nu". Dan tonen de labels kWh,
 * gaat de lijn naar het net de kant op van de grootste stroom, en zijn de ramen donker
 * (de lichtstand van toen weten we niet).
 */
export interface DagStromen {
  /** "gisteren" of "vandaag", voor de beschrijving. */
  naam: string;
  zonKwh: number;
  huisKwh: number;
  naarNetKwh: number;
  vanNetKwh: number;
}

export function beschrijfDag(d: DagStromen): string {
  return `Je huis ${d.naam}: zon ${formatKwh(d.zonKwh)} opgewekt, huis ${formatKwh(d.huisKwh)} verbruikt, ${formatKwh(d.naarNetKwh)} naar het net en ${formatKwh(d.vanNetKwh)} van het net`.replace(/kWh/g, 'kilowattuur');
}

interface HuisIllustratieProps {
  stroom: StroomNu;
  /** Gezet = dagweergave in kWh (zie DagStromen); anders "nu" in kW. */
  dag?: DagStromen;
  aircos: AircoNu[];
  /** Telefoon: kleiner beeld zonder labels (de waarden staan in tegels eronder). */
  compact?: boolean;
  /** Ramen en airco-balken; zonder = alles donker en geen balken. Nooit voor gasten. */
  huis?: HuisStand;
}

/** Classes op de <svg> die ramen laten oplichten en airco-balken kleuren (zie styles.css). */
export function huisClasses(huis: HuisStand | undefined): string[] {
  if (!huis) return [];
  const uit = VERDIEPINGEN.filter((v) => huis.licht[v] === true).map((v) => `licht-${v}`);
  if (huis.airco.woonkamer) uit.push(`airco-woonkamer-${huis.airco.woonkamer}`);
  if (huis.airco.slaapkamer) uit.push(`airco-slaapkamer-${huis.airco.slaapkamer}`);
  return uit;
}

export function HuisIllustratie({ stroom, dag, aircos: aircosNu, compact = false, huis: huisNu }: HuisIllustratieProps) {
  // Over een hele dag: geen airco-stand of ramen van nu.
  const aircos = dag ? [] : aircosNu;
  const huis = dag ? undefined : huisNu;
  const w = dag
    ? { zon: dag.zonKwh, huis: dag.huisKwh, terug: dag.naarNetKwh, af: dag.vanNetKwh }
    : { zon: stroom.zonW, huis: stroom.huisW, terug: stroom.terugleveringW, af: stroom.afnameW };
  const waarde = (v: number) => (dag ? formatKwh(v) : formatKw(v));
  const id = useId().replace(/:/g, '');
  const tekening = HUIS_TEKENING.replace(/__ID__/g, `${id}-`);
  const glow = `${id}-glow`;

  const woonkamer = aircos.find((a) => a.kamer === 'woonkamer');
  const slaapkamer = aircos.find((a) => a.kamer === 'slaapkamer');
  const wk = aircoWaarde(woonkamer);
  const sk = aircoWaarde(slaapkamer);
  const zonAan = w.zon > 0;
  // Dag: de lijn gaat de kant op van de grootste stroom over die dag.
  const terug = w.terug > 0 && (!dag || w.terug >= w.af);
  const van = !terug && w.af > 0;
  const netKleur = terug ? GROEN : HUIS;

  const stromen = (
    <>
      {zonAan && <Stroom pad={PAD_ZON} kleur={ZON} glow={glow} />}
      {wk.actief && <Stroom pad={PAD_AIRCO_WOONKAMER} kleur={WARM} glow={glow} />}
      {w.huis > 0 && <Stroom pad={PAD_HUIS} kleur={HUIS} glow={glow} />}
      {terug && <Stroom pad={PAD_NET} kleur={GROEN} glow={glow} />}
      {van && <Stroom pad={PAD_NET} kleur={HUIS} glow={glow} terug />}
      {!slaapkamer ? null : sk.actief ? (
        <Stroom pad={PAD_AIRCO_SLAAPKAMER} kleur={WARM} glow={glow} />
      ) : (
        <path
          d={PAD_AIRCO_SLAAPKAMER}
          fill="none"
          stroke={UIT}
          strokeOpacity="0.8"
          strokeWidth="2"
          strokeDasharray="2 6"
          strokeLinecap="round"
        />
      )}
    </>
  );

  return (
    <svg
      viewBox={compact ? '-285 -170 570 475' : '-340 -172 680 507'}
      width="100%"
      height={compact ? 230 : undefined}
      role="img"
      aria-label={dag ? beschrijfDag(dag) : beschrijfStromen(stroom, aircos)}
      className={['huis', zonAan ? '' : 'huis-zonloos', ...huisClasses(huis)].filter(Boolean).join(' ')}
    >
      <g className="huis-tekening" dangerouslySetInnerHTML={{ __html: tekening }} />
      {stromen}
      <circle cx="-45.7" cy="165.0" r="5" fill="var(--nacht)" stroke={HUIS} strokeWidth="2" />
      <ellipse cx="28.6" cy="256.3" rx="20.2" ry="11.7" fill={netKleur} fillOpacity="0.15" stroke={netKleur} strokeWidth="1.5" filter={`url(#${glow})`} />
      <ellipse cx="28.6" cy="256.3" rx="8.1" ry="4.7" fill={netKleur} />
      {!dag && (terug || van) && (
        <ellipse cx="28.6" cy="256.3" rx="33.7" ry="19.4" className="pulse" fill="none" stroke={netKleur} strokeOpacity="0.6" strokeWidth="1" />
      )}

      {!compact && (
        <>
          <Label x={-335} y={-160} breedte={150} kleur={ZON} titel="Zonnepanelen" waarde={waarde(w.zon)} lijn={[-185, -140, -6, -22]} />
          {slaapkamer && (
            <Label
              x={175}
              y={-20}
              breedte={160}
              kleur={sk.actief ? WARM : UIT}
              titel={slaapkamer.naam}
              waarde={sk.tekst}
              waardeKleur={sk.actief ? '#fff' : UIT}
              lijn={[175, 0, 44, 67]}
            />
          )}
          {woonkamer && (
            <Label
              x={175}
              y={60}
              breedte={160}
              kleur={wk.actief ? WARM : UIT}
              titel={woonkamer.naam}
              waarde={wk.tekst}
              waardeKleur={wk.actief ? '#fff' : UIT}
              lijn={[175, 80, 46, 112]}
            />
          )}
          <Label x={-335} y={225} breedte={145} kleur={HUIS} titel={dag ? 'Verbruik huis' : 'Rest van het huis'} waarde={waarde(w.huis)} lijn={[-190, 245, -46, 165]} />
          <Label
            x={110}
            y={285}
            breedte={175}
            kleur={netKleur}
            titel={dag ? 'Naar · van het net' : van ? 'Van het net · kabel' : 'Naar het net · kabel'}
            waarde={dag ? `${formatKwh(w.terug).replace(' kWh', '')} · ${formatKwh(w.af)}` : formatKw(van ? stroom.afnameW : stroom.terugleveringW)}
            lijn={[110, 300, 29, 256]}
          />
          <line x1="-150" y1="186" x2="-97" y2="136" stroke={P1} strokeOpacity="0.7" />
          <rect x="-205" y="176" width="64" height="20" rx="10" fill="var(--nacht)" fillOpacity="0.9" stroke={P1} />
          <text x="-173" y="190" textAnchor="middle" fontSize="11" fontWeight="600" fill={P1} fontFamily="Inter, sans-serif">
            P1-meter
          </text>
        </>
      )}
    </svg>
  );
}
