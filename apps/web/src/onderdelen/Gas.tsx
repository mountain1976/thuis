import { useState } from 'react';
import { PERIODE_INFO, TARIEVEN, type EnergiePeriode, type Gas, type GasPeriode } from '@thuis/shared';
import { formatEuro, formatKlok } from '../format';
import type { Laadstatus } from '../usePeriodiek';

/**
 * Gasverbruik (alleen beheerders), voor de periode die bovenaan Energie gekozen is (vandaag,
 * gisteren, deze week, deze maand of dit jaar): totaal in m³ en euro, staafjes per uur/dag/week/maand,
 * de hoogste uren van vandaag en een voorzichtige schatting van lange douches, altijd als
 * schatting gelabeld met uitleg. Neutrale kleur: gas is niet alleen verwarmen.
 */

type Weergave = 'uur' | 'dag' | 'week' | 'maand';
const WEERGAVEN: { id: Weergave; naam: string }[] = [
  { id: 'uur', naam: 'Vandaag' },
  { id: 'dag', naam: 'Dag' },
  { id: 'week', naam: 'Week' },
  { id: 'maand', naam: 'Maand' },
];

const m3 = (n: number | null, d = 2) =>
  n === null ? '—' : `${n.toLocaleString('nl-NL', { minimumFractionDigits: d, maximumFractionDigits: d })} m³`;

const KORT: Record<EnergiePeriode, string> = {
  vandaag: 'Vandaag',
  gisteren: 'Gisteren',
  week: 'Deze wk',
  maand: 'Deze mnd',
  jaar: 'Dit jaar',
};

export function GasKaart({ status, periode = 'vandaag' }: { status: Laadstatus<Gas>; periode?: EnergiePeriode }) {
  const [weergave, setWeergave] = useState<Weergave>('uur');
  const ruw = 'data' in status ? status.data : undefined;
  // Gegevens van de vorige keuze tonen we niet: eerst de juiste dag ophalen.
  const data = ruw && (ruw.periode ?? 'vandaag') === periode ? ruw : undefined;
  const d = PERIODE_INFO[periode];
  if (!data) {
    return (
      <section className="kaart" aria-labelledby="gas-kop">
        <h2 id="gas-kop" className="h2-klein">
          Gas
        </h2>
        <p className="zacht" role={status.kind === 'fout' ? 'alert' : undefined}>
          {status.kind === 'fout' && !ruw ? `Gas ophalen mislukt: ${status.message}` : 'Gas ophalen…'}
        </p>
      </section>
    );
  }
  const staven: { label: string; m3: number | null }[] =
    weergave === 'uur'
      ? (data.perPeriode ?? data.perUur.map((u) => ({ label: String(u.uur), m3: u.m3 })))
      : (weergave === 'dag' ? data.perDag : weergave === 'week' ? data.perWeek : data.perMaand).map((p: GasPeriode) => ({
          label: p.label,
          m3: p.m3,
        }));

  return (
    <section className="kaart gas-kaart" aria-labelledby="gas-kop">
      <div className="kaart-kop">
        <h2 id="gas-kop" className="h2-klein">
          Gas
        </h2>
        <span className="heel-klein zacht">
          {TARIEVEN.gasPerM3.toLocaleString('nl-NL', { minimumFractionDigits: 2, maximumFractionDigits: 5 })} €/m³
          {data.bron === 'voorbeeld' && ' · voorbeeldwaarden'}
        </span>
      </div>
      {data.sensor === null && data.bron === 'live' ? (
        <p className="zacht">Geen gasmeter gevonden in Home Assistant.</p>
      ) : (
        <>
          <div className="cijfers-2">
            <div>
              <div className="klein zacht">Gas {d.klein}</div>
              <div className="cijfer">{m3(data.vandaag.m3)}</div>
            </div>
            <div>
              <div className="klein zacht">Kosten {d.klein}</div>
              <div className="cijfer">{formatEuro(data.vandaag.euro)}</div>
            </div>
          </div>

          <div className="periode" role="group" aria-label="Gas per">
            {WEERGAVEN.map((w) => (
              <button
                key={w.id}
                type="button"
                className="seg"
                aria-pressed={weergave === w.id}
                aria-label={w.id === 'uur' ? d.titel : w.naam}
                onClick={() => setWeergave(w.id)}
              >
                {w.id === 'uur' ? (
                  <>
                    <span className="seg-lang">{d.titel}</span>
                    <span className="seg-kort" aria-hidden="true">
                      {KORT[periode]}
                    </span>
                  </>
                ) : (
                  w.naam
                )}
              </button>
            ))}
          </div>
          <GasStaven staven={staven} weergave={weergave} dag={d.klein} stap={d.stap} />

          {data.pieken.length > 0 && (
            <p className="klein">
              <span className="zacht">Hoogste uren {d.klein}: </span>
              {data.pieken.map((p) => `${String(p.uur).padStart(2, '0')}:00 ${m3(p.m3)}`).join(' · ')}
            </p>
          )}

          <div className="douche">
            <h3 className="h3-klein">Lange douche? (schatting)</h3>
            {data.douches === null ? null : data.douches.length === 0 ? (
              <p className="klein">{d.titel} geen lange douche herkend.</p>
            ) : (
              <ul className="klein">
                {data.douches.map((d) => (
                  <li key={d.van}>
                    Waarschijnlijk tapwater van {formatKlok(d.van)} tot {formatKlok(d.tot)} ({d.minuten} min): ±{m3(d.m3)} ·{' '}
                    {formatEuro(d.euro)}
                  </li>
                ))}
              </ul>
            )}
            <p className="heel-klein zacht">{data.doucheUitleg}</p>
          </div>
          <p className="heel-klein zacht">
            Gasmeter:{' '}
            {data.meter.frequentie === 'per-paar-minuten'
              ? `nieuwe stand ongeveer elke ${data.meter.mediaanMinuten} min`
              : data.meter.frequentie === 'per-uur'
                ? `nieuwe stand ongeveer elke ${data.meter.mediaanMinuten} min (per uur)`
                : 'hoe vaak hij bijwerkt is nog onbekend'}
          </p>
        </>
      )}
    </section>
  );
}

function GasStaven({
  staven,
  weergave,
  dag,
  stap,
}: {
  staven: { label: string; m3: number | null }[];
  weergave: Weergave;
  dag: string;
  stap: string;
}) {
  const max = Math.max(0.01, ...staven.map((s) => s.m3 ?? 0));
  const hoogste = staven.reduce<{ label: string; m3: number | null } | null>(
    (a, b) => ((b.m3 ?? 0) > (a?.m3 ?? 0) ? b : a),
    null,
  );
  const label =
    staven.length === 0
      ? 'Nog geen gegevens'
      : `Gas per ${weergave === 'uur' ? `${stap} ${dag}` : weergave}: hoogste ${hoogste?.label ?? ''} met ${m3(hoogste?.m3 ?? 0)}`;
  const toonLabel = (i: number) => staven.length <= 14 || i % Math.ceil(staven.length / 12) === 0;
  return (
    <div className="staven gas-staven" role="img" aria-label={label} style={{ height: 120 }}>
      {staven.map((s, i) => (
        <div key={`${s.label}-${i}`} className="staaf-kolom">
          <div className="staaf staaf-gas" style={{ height: s.m3 === null ? 0 : `${Math.round((s.m3 / max) * 90) + 2}px` }} />
          <span className="heel-klein zacht">{toonLabel(i) ? s.label : ''}</span>
        </div>
      ))}
    </div>
  );
}
