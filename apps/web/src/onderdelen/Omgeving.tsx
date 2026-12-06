import type { Kamer, KlimaatModus, Weer } from '@thuis/shared';
import { formatDagKort, formatDagLang, formatGraden, formatKlok, formatWeekdag } from '../format';
import { Weericoon } from './Iconen';
import { Sparkline } from './Sparkline';

/** Kleur van een temperatuurlijn: oranje = verwarmen, blauw = koelen, anders neutraal. */
export function modusKleur(modus: KlimaatModus): string {
  if (modus === 'verwarmen') return 'var(--warm)';
  if (modus === 'koelen') return 'var(--koel)';
  return 'var(--zacht)';
}

function weerRegel(weer: Weer, metNeerslag: boolean): string {
  const delen = [weer.omschrijving, `${formatGraden(weer.maxC, 0)} / ${formatGraden(weer.minC, 0)}`];
  if (metNeerslag && weer.neerslagMm !== null) delen.push(`${weer.neerslagMm.toLocaleString('nl-NL')} mm`);
  return delen.join(' · ');
}

function kamerRegel(kamer: Kamer): string {
  const delen: string[] = [];
  if (kamer.vochtigheidProcent !== null) delen.push(`${kamer.vochtigheidProcent}%`);
  if (kamer.co2Ppm !== null) delen.push(`CO₂ ${kamer.co2Ppm} ppm`);
  delen.push(kamer.stand);
  return delen.join(' · ');
}

/** Zijbalk van de website: klok, weer en binnentemperatuur (Main.dc.html). */
export function ZijbalkOmgeving({ nu, weer, kamers }: { nu: Date; weer?: Weer; kamers?: Kamer[] }) {
  return (
    <section aria-label="Klok, weer en binnentemperatuur" className="omgeving">
      <div>
        <div className="klok">{formatKlok(nu)}</div>
        <div className="omgeving-datum zacht">{formatDagLang(nu)}</div>
      </div>
      {weer && (
        <>
          <div className="weer">
            <Weericoon icoon={weer.icoon} />
            <div>
              <div className="weer-temp">
                {formatGraden(weer.buitenC, 0)} <span className="zacht">buiten</span>
              </div>
              <div className="klein zacht">{weerRegel(weer, true)}</div>
            </div>
          </div>
          {weer.verwachting.length > 0 && (
            <div className="verwachting">
              {weer.verwachting.map((d) => (
                <div key={d.datum}>
                  <div className="vet">{formatWeekdag(d.datum)}</div>
                  {formatGraden(d.maxC, 0)} / {formatGraden(d.minC, 0)}
                </div>
              ))}
            </div>
          )}
        </>
      )}
      {kamers?.map((kamer) => (
        <div key={kamer.id}>
          <div className="kamer-kop">
            <span className="vet">{kamer.naam}</span>
            <span className="kamer-temp">{formatGraden(kamer.temperatuurC)}</span>
          </div>
          <div className="klein zacht">{kamerRegel(kamer)}</div>
          <Sparkline naam={kamer.naam} waarden={kamer.verloop24u} kleur={modusKleur(kamer.modus)} />
        </div>
      ))}
      {kamers && <div className="heel-klein zacht">Netatmo · 24 uur · elke 10 min</div>}
    </section>
  );
}

/** Bovenste kaart op de telefoon: klok, weer en de twee kamers (App-Overzicht.dc.html). */
export function TelefoonOmgeving({ nu, weer, kamers }: { nu: Date; weer: Weer; kamers: Kamer[] }) {
  return (
    <div className="kaart-telefoon omgeving-telefoon">
      <div className="omgeving-rij">
        <div>
          <div className="klok klok-klein">{formatKlok(nu)}</div>
          <div className="klein zacht">{formatDagKort(nu)}</div>
        </div>
        <div className="weer-kort">
          <Weericoon icoon={weer.icoon} maat={32} />
          <div>
            <div className="weer-temp">
              {formatGraden(weer.buitenC, 0)} <span className="zacht">buiten</span>
            </div>
            <div className="heel-klein zacht">{weerRegel(weer, false)}</div>
          </div>
        </div>
      </div>
      <div className="kamers-kort">
        {kamers.map((kamer) => (
          <div key={kamer.id}>
            <div className="kamer-kop">
              <span className="klein zacht">{kamer.naam}</span>
              <span className="kamer-temp-klein">{formatGraden(kamer.temperatuurC)}</span>
            </div>
            <Sparkline naam={kamer.naam} waarden={kamer.verloop24u} kleur={modusKleur(kamer.modus)} hoogte={30} dikte={2.5} />
          </div>
        ))}
      </div>
    </div>
  );
}
