import {
  CO2_LABEL,
  VOCHT_LABEL,
  co2Niveau,
  co2Positie,
  ventilerenZin,
  vochtNiveau,
  vochtPositie,
  type Binnenklimaat,
  type Co2Niveau,
  type KamerLucht,
  type LuchtGrenzen,
  type LuchtUur,
  type VochtNiveau,
} from '@thuis/shared';
import { formatGraden } from '../format';
import { Weericoon } from './Iconen';

/**
 * Binnenlucht per kamer in de stijl van het CO2-scherm van Netatmo, maar in de lichte
 * huisstijl: temperatuur groot bovenaan, daaronder CO2 en luchtvochtigheid met een balk,
 * een label en een grafiek van 24 uur met kleurzones. Kleur is nooit het enige signaal:
 * er staat altijd een label en een vorm bij. Geen meting = "geen meting", nooit 0.
 */

const ppm = new Intl.NumberFormat('nl-NL');

/** Vorm naast het label, zodat het niveau ook zonder kleur te zien is. */
const CO2_VORM: Record<Co2Niveau, string> = { uitstekend: '●', 'let-op': '▲', ventileren: '■' };
const VOCHT_VORM: Record<VochtNiveau, string> = { droog: '▼', goed: '●', vochtig: '▲' };

export function Binnenlucht({ lucht }: { lucht: Binnenklimaat }) {
  const g = lucht.grenzen;
  const ventileren = lucht.kamers.filter((k) => k.co2Ppm !== null && co2Niveau(k.co2Ppm, g) === 'ventileren');
  return (
    <section className="stapel-klein" aria-labelledby="binnenlucht">
      <div className="kaart buiten-kaart">
        <Weericoon icoon={lucht.buiten.icoon} maat={32} />
        <div>
          <div className="klein zacht">Buiten</div>
          <div className="buiten-regel">
            <span className="cijfer">{lucht.buiten.buitenC === null ? 'geen meting' : formatGraden(lucht.buiten.buitenC)}</span>
            <span className="zacht"> · {lucht.buiten.omschrijving}</span>
          </div>
        </div>
      </div>

      {ventileren.map((k) => (
        <p key={k.kamer} className="ventileren-melding" role="status">
          <span aria-hidden="true">■ </span>
          {ventilerenZin(k.naam, k.co2Ppm!)}
        </p>
      ))}

      <h2 id="binnenlucht">Binnenlucht</h2>
      {lucht.kamers.length === 0 ? (
        <div className="kaart">
          <p className="zacht">Geen metingen van Netatmo gevonden in Home Assistant.</p>
        </div>
      ) : (
        <div className="raster-2">
          {lucht.kamers.map((k) => (
            <KamerLuchtKaart key={k.kamer} kamer={k} g={g} />
          ))}
        </div>
      )}
    </section>
  );
}

function KamerLuchtKaart({ kamer, g }: { kamer: KamerLucht; g: LuchtGrenzen }) {
  const kopId = `lucht-${kamer.kamer}`;
  return (
    <section className="kaart lucht-kaart" aria-labelledby={kopId}>
      <div className="kaart-kop">
        <h3 id={kopId} className="h2-klein">
          {kamer.naam}
        </h3>
      </div>
      <div className="lucht-temp">{kamer.temperatuurC === null ? <span className="zacht klein">Temperatuur: geen meting</span> : formatGraden(kamer.temperatuurC)}</div>

      <Co2 waarde={kamer.co2Ppm} g={g} />
      <Vocht waarde={kamer.vochtigheidProcent} g={g} />

      <Grafiek24u
        titel="CO2 afgelopen 24 uur"
        uren={kamer.historie}
        veld="co2Ppm"
        min={g.co2.schaalMin}
        max={g.co2.schaalMax}
        eenheid=" ppm"
        zones={[
          { van: g.co2.schaalMin, tot: g.co2.uitstekendTot, klasse: 'zone-goed' },
          { van: g.co2.uitstekendTot, tot: g.co2.letOpTot, klasse: 'zone-let-op' },
          { van: g.co2.letOpTot, tot: g.co2.schaalMax, klasse: 'zone-ventileren' },
        ]}
      />
      <Grafiek24u
        titel="Luchtvochtigheid afgelopen 24 uur"
        uren={kamer.historie}
        veld="vochtigheidProcent"
        min={0}
        max={100}
        eenheid="%"
        zones={[{ van: g.vocht.comfortMin, tot: g.vocht.comfortMax, klasse: 'zone-comfort' }]}
      />
    </section>
  );
}

function Co2({ waarde, g }: { waarde: number | null; g: LuchtGrenzen }) {
  if (waarde === null) {
    return (
      <div className="lucht-blok">
        <div className="klein zacht">CO2</div>
        <div className="zacht">geen meting</div>
      </div>
    );
  }
  const niveau = co2Niveau(waarde, g);
  const span = g.co2.schaalMax - g.co2.schaalMin;
  const p = (w: number) => `${((w - g.co2.schaalMin) / span) * 100}%`;
  return (
    <div className="lucht-blok">
      <div className="lucht-kop">
        <span className="klein zacht">CO2</span>
        <span className={`lucht-label co2-${niveau}`}>
          <span aria-hidden="true">{CO2_VORM[niveau]} </span>
          {CO2_LABEL[niveau]}
        </span>
      </div>
      <div className="lucht-getal">
        {ppm.format(waarde)} <span className="klein zacht">ppm</span>
      </div>
      <div
        className="lucht-balk co2-balk"
        role="meter"
        aria-label="CO2"
        aria-valuemin={g.co2.schaalMin}
        aria-valuemax={g.co2.schaalMax}
        aria-valuenow={Math.min(g.co2.schaalMax, Math.max(g.co2.schaalMin, waarde))}
        aria-valuetext={`${ppm.format(waarde)} ppm, ${CO2_LABEL[niveau]}`}
        style={{
          background: `linear-gradient(to right, var(--lucht-goed) 0%, var(--lucht-goed) ${p(g.co2.uitstekendTot * 0.8 + g.co2.schaalMin * 0.2)}, var(--lucht-matig) ${p(g.co2.uitstekendTot)}, var(--lucht-let-op) ${p(g.co2.letOpTot)}, var(--lucht-slecht) 100%)`,
        }}
      >
        <span className="lucht-marker" data-testid="co2-marker" style={{ left: `${co2Positie(waarde, g)}%` }} />
      </div>
      <div className="lucht-schaal heel-klein zacht" aria-hidden="true">
        <span style={{ left: '0%' }}>{g.co2.schaalMin}</span>
        <span style={{ left: p(g.co2.uitstekendTot) }}>{g.co2.uitstekendTot}</span>
        <span style={{ left: p(g.co2.letOpTot) }}>{g.co2.letOpTot}</span>
        <span style={{ left: '100%' }}>{g.co2.schaalMax}</span>
      </div>
    </div>
  );
}

function Vocht({ waarde, g }: { waarde: number | null; g: LuchtGrenzen }) {
  if (waarde === null) {
    return (
      <div className="lucht-blok">
        <div className="klein zacht">Luchtvochtigheid</div>
        <div className="zacht">geen meting</div>
      </div>
    );
  }
  const niveau = vochtNiveau(waarde, g);
  return (
    <div className="lucht-blok">
      <div className="lucht-kop">
        <span className="klein zacht">Luchtvochtigheid</span>
        <span className={`lucht-label vocht-${niveau}`}>
          <span aria-hidden="true">{VOCHT_VORM[niveau]} </span>
          {VOCHT_LABEL[niveau]}
        </span>
      </div>
      <div className="lucht-getal">
        {waarde}
        <span className="klein zacht">%</span>
      </div>
      <div
        className="lucht-balk vocht-balk"
        role="meter"
        aria-label="Luchtvochtigheid"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={vochtPositie(waarde)}
        aria-valuetext={`${waarde}%, ${VOCHT_LABEL[niveau]} (comfort ${g.vocht.comfortMin}–${g.vocht.comfortMax}%)`}
      >
        <span className="comfort-band" style={{ left: `${g.vocht.comfortMin}%`, width: `${g.vocht.comfortMax - g.vocht.comfortMin}%` }} />
        <span className="lucht-marker" style={{ left: `${vochtPositie(waarde)}%` }} />
      </div>
      <div className="lucht-schaal heel-klein zacht" aria-hidden="true">
        <span style={{ left: '0%' }}>0</span>
        <span style={{ left: `${g.vocht.comfortMin}%` }}>{g.vocht.comfortMin}</span>
        <span style={{ left: `${g.vocht.comfortMax}%` }}>{g.vocht.comfortMax}</span>
        <span style={{ left: '100%' }}>100</span>
      </div>
    </div>
  );
}

/** Lijngrafiek van 24 uur met kleurzones als achtergrondbanden. */
function Grafiek24u({
  titel,
  uren,
  veld,
  min,
  max,
  eenheid,
  zones,
}: {
  titel: string;
  uren: LuchtUur[];
  veld: 'co2Ppm' | 'vochtigheidProcent';
  min: number;
  max: number;
  eenheid: string;
  zones: { van: number; tot: number; klasse: string }[];
}) {
  const B = 300;
  const H = 80;
  const punten = uren.map((u, i) => ({ i, w: u[veld] })).filter((p): p is { i: number; w: number } => p.w !== null);
  const y = (w: number) => H - ((Math.min(max, Math.max(min, w)) - min) / (max - min)) * H;
  const x = (i: number) => (uren.length <= 1 ? B : (i / (uren.length - 1)) * B);
  const waarden = punten.map((p) => p.w);
  const label =
    punten.length === 0
      ? `${titel}: geen meting`
      : `${titel}: laagste ${ppm.format(Math.min(...waarden))}${eenheid}, hoogste ${ppm.format(Math.max(...waarden))}${eenheid}, laatste ${ppm.format(waarden.at(-1)!)}${eenheid}`;
  return (
    <figure className="lucht-grafiek">
      <figcaption className="heel-klein zacht">{titel}</figcaption>
      <svg viewBox={`0 0 ${B} ${H}`} preserveAspectRatio="none" role="img" aria-label={label}>
        {zones.map((z) => (
          <rect key={z.klasse} className={z.klasse} x={0} width={B} y={y(z.tot)} height={y(z.van) - y(z.tot)} />
        ))}
        {punten.length > 1 && (
          <polyline className="lucht-lijn" points={punten.map((p) => `${x(p.i)},${y(p.w)}`).join(' ')} vectorEffect="non-scaling-stroke" />
        )}
      </svg>
      {punten.length === 0 && <p className="heel-klein zacht">geen meting</p>}
    </figure>
  );
}
