import { REGELAAR_STANDAARD, type KamerId, type LogRegel, type Regelaarinstellingen } from '@thuis/shared';
import { nlDelen } from '../ha/tijd.js';
import { BEGINTOESTAND, beschrijf, beslis, seizoen, type Toestand, type Venster } from './beslis.js';

/**
 * De regelaar van de zonnesturing in SCHADUWMODUS: elke minuut meten, beslissen en loggen
 * wat hij zou doen. Hij stuurt niets aan; er bestaat in deze app geen code die apparaten
 * bedient. Omdat de airco's in schaduwmodus niet echt draaien, telt hij voor een
 * "virtueel" draaiende airco een geschat verbruik af van het overschot.
 */

export interface RegelaarMeting {
  /** Teruglevering min afname (W). */
  nettoW: number;
  buitenC: number | null;
  kamerC: Record<KamerId, number | null>;
  /** Verwachte zonne-opwek in de komende uren (kWh, Forecast.Solar); null = geen verwachting. */
  verwachtKomendeUrenKwh?: number | null;
}

export interface RegelaarOpties {
  meet: (nu: Date) => Promise<RegelaarMeting>;
  regels?: Regelaarinstellingen;
  log?: { info: (obj: object, msg: string) => void; warn: (obj: object, msg: string) => void };
  /** Geschat verbruik van een draaiende airco (W), alleen voor de schaduwberekening. */
  geschatAircoW?: number;
  /** Maximaal aantal regels in het logboek (in het geheugen, tot de SQLite-auditlog er is). */
  maxLog?: number;
}

const KAMERS: KamerId[] = ['woonkamer', 'slaapkamer'];

export class SchaduwRegelaar {
  private toestand: Toestand = BEGINTOESTAND;
  private metingen: { t: number; nettoW: number }[] = [];
  private readonly logboekRegels: LogRegel[] = [];
  private laatsteFout: string | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private readonly regels: Regelaarinstellingen;

  constructor(private readonly opties: RegelaarOpties) {
    this.regels = opties.regels ?? REGELAAR_STANDAARD;
  }

  start(intervalMs = 60_000): void {
    if (this.timer) return;
    this.schrijf(new Date(), 'Zonnesturing gestart in schaduwmodus: rekent en logt, bedient niets');
    void this.stap(new Date());
    this.timer = setInterval(() => void this.stap(new Date()), intervalMs);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** Eén ronde: meten, beslissen, loggen. Publiek voor tests. */
  async stap(nu: Date): Promise<void> {
    let m: RegelaarMeting;
    try {
      m = await this.opties.meet(nu);
    } catch (err) {
      const fout = (err as Error).message;
      if (fout !== this.laatsteFout) {
        this.opties.log?.warn({ err: fout }, 'Zonnesturing (schaduw): meten mislukt');
        this.schrijf(nu, `Zonnesturing kan niet meten: ${fout}`);
      }
      this.laatsteFout = fout;
      return;
    }
    if (this.laatsteFout) this.schrijf(nu, 'Zonnesturing meet weer');
    this.laatsteFout = null;

    // Virtueel draaiende airco's verbruiken in werkelijkheid niets: trek een schatting af.
    const virtueel = KAMERS.filter((k) => this.toestand.airco[k].aan).length * (this.opties.geschatAircoW ?? 900);
    const t = nu.getTime();
    this.metingen.push({ t, nettoW: m.nettoW - virtueel });
    const vanaf = t - this.regels.gemiddeldOverMinuten * 60_000;
    this.metingen = this.metingen.filter((x) => x.t > vanaf);

    const uitkomst = beslis(
      this.toestand,
      { moment: nu, uur: nlDelen(nu).uur, nettoW: m.nettoW - virtueel, buitenC: m.buitenC, kamerC: m.kamerC, verwachtKomendKwh: m.verwachtKomendeUrenKwh ?? null },
      this.venster(t),
      this.regels,
    );
    this.toestand = uitkomst.toestand;
    // Na starten of stoppen verandert het verbruik: opnieuw 10 minuten meten voor de volgende beslissing.
    if (uitkomst.acties.some((a) => a.soort === 'start' || a.soort === 'stop')) this.metingen = [];
    for (const actie of uitkomst.acties) {
      const tekst = beschrijf(actie);
      this.opties.log?.info({ actie }, `Zonnesturing (schaduw): ${tekst}`);
      this.schrijf(nu, tekst);
    }
  }

  /** Nieuwste eerst. */
  logboek(): LogRegel[] {
    return [...this.logboekRegels];
  }

  /** Korte stand van zaken voor de schermen. */
  samenvatting(): { overweging: string | null; aan: Record<KamerId, boolean> } {
    const aan = { woonkamer: this.toestand.airco.woonkamer.aan, slaapkamer: this.toestand.airco.slaapkamer.aan };
    const v = this.venster(Date.now());
    let overweging: string | null = null;
    if (!v.vol) overweging = 'verzamelt metingen (10 min)';
    else if (!aan.woonkamer)
      overweging = `woonkamer start bij > ${this.regels.ruimtes.woonkamer.startOverschotW} W overschot (nu ${Math.round(v.gemiddeldNettoW)} W)`;
    else if (!aan.slaapkamer)
      overweging = `slaapkamer start bij > ${this.regels.ruimtes.slaapkamer.startOverschotW} W restruimte (nu ${Math.round(v.gemiddeldNettoW)} W)`;
    return { overweging, aan };
  }

  /** Seizoen bij een buitentemperatuur (voor de uitleg). */
  seizoen(buitenC: number | null): string {
    return seizoen(buitenC, this.regels);
  }

  private venster(t: number): Venster {
    const binnen = this.metingen.filter((x) => x.t > t - this.regels.gemiddeldOverMinuten * 60_000);
    if (binnen.length === 0) return { gemiddeldNettoW: 0, vol: false };
    const gem = binnen.reduce((s, x) => s + x.nettoW, 0) / binnen.length;
    // Vol als de oudste meting minstens (venster − 1,5 min) oud is.
    const vol = t - binnen[0]!.t >= (this.regels.gemiddeldOverMinuten - 1.5) * 60_000;
    return { gemiddeldNettoW: gem, vol };
  }

  private schrijf(nu: Date, tekst: string): void {
    this.logboekRegels.unshift({ tijd: nu.toISOString(), tekst });
    this.logboekRegels.length = Math.min(this.logboekRegels.length, this.opties.maxLog ?? 500);
  }
}
