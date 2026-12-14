import {
  DOUCHE,
  HUIS_ONBEKEND,
  gasEuro,
  type DoucheSchatting,
  type Gas,
  LUCHT_STANDAARD,
  REGELAAR_STANDAARD,
  aircoBalk,
  bespaardEuro,
  type Energie,
  type EnergiePeriode,
  type HuisStand,
  type CvKetel,
  type Kamer,
  type KamerLucht,
  type LuchtUur,
  type KamerId,
  type Klimaat,
  type KlimaatKaart,
  type LogRegel,
  type Overzicht,
  type StroomNu,
  type Verdieping,
  type Verlichting,
  type Weer,
} from '@thuis/shared';
import type { GegevensBron } from '../bron.js';
import type { RegelaarMeting } from '../regelaar/regelaar.js';
import { energiePerUur, energiePerUurpunt, getal, reeks, urenVoorGrafiek, vandaagUitUren, watt, zelf, type UurEnergie } from './berekening.js';
import type {
  HaEnergieBronnen,
  HaHistorieStand,
  HaLezer,
  HaPeriode,
  HaRegisters,
  HaState,
  HaStatistiekPunt,
  HaVerwachtingDag,
  HaZonVerwachting,
} from './client.js';
import { verwachtingVandaag, verwachtKomendeUren, verwachtTotaal, type ZonOpslag } from './verwachting.js';
import { verdiepingVan, type HuisConfig } from '../huis.js';
import { apparatenPerGebied } from './ruimtes.js';
import { meterFrequentie, periodeStarts, periodes, schatDouches } from './gas.js';
import { cvKetel, verwarmTijden, zoekAtag, type AtagEntiteiten } from './atag.js';
import { paneelNamen, zoekEntiteiten, type Entiteiten } from './entiteiten.js';
import { beginJaar, deelVan, langePeriode, middernacht, nlDelen, puntStart } from './tijd.js';
import { weerToestand } from './weer.js';

/** Over hoeveel komende uren de regelaar de verwachting meeweegt (in zijn log). */
export const REGELAAR_STANDAARD_VERWACHTING_UREN = 2;

/** Hoe lang opgehaalde gegevens hergebruikt worden (ms). */
const CACHE = { states: 2_000, vandaag: 60_000, kamers: 5 * 60_000, maanden: 60 * 60_000, verwachting: 30 * 60_000 };

const datumNl = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Amsterdam', year: 'numeric', month: '2-digit', day: '2-digit' });

class Cache<T> {
  private waarde: T | undefined;
  private tot = 0;
  private bezig: Promise<T> | null = null;
  constructor(private readonly ms: number) {}
  async haal(nu: number, laad: () => Promise<T>): Promise<T> {
    if (this.waarde !== undefined && nu < this.tot) return this.waarde;
    if (!this.bezig) {
      this.bezig = laad().then(
        (w) => {
          this.waarde = w;
          this.tot = nu + this.ms;
          this.bezig = null;
          return w;
        },
        (err: unknown) => {
          this.bezig = null;
          throw err;
        },
      );
    }
    return this.bezig;
  }
}

export interface HuisLamp {
  lamp: string;
  gebied: string | null;
  aan: boolean;
}

/** Wat /api/koppeling over de huisillustratie toont. */
export interface HuisKoppeling {
  verdiepingen: Record<Verdieping, HuisLamp[]>;
  /** Lampen zonder gebied, of in een gebied dat niet in huis.json staat. */
  zonderVerdieping: HuisLamp[];
  aircos: HuisConfig['aircos'];
  fout: string | null;
}

export interface VerwachtingKoppeling {
  /** Verwachting per uur via energy/solar_forecast (Forecast.Solar gekoppeld aan het energiedashboard). */
  perUur: boolean;
  urenVandaag: number;
  totaalKwh: number | null;
  /** Sensor van Forecast.Solar voor het totaal van vandaag (terugval). */
  totaalSensor: string | null;
  fout: string | null;
}

export interface HaBronOpties {
  lezer: HaLezer;
  overschrijvingen?: Partial<Entiteiten>;
  /** Gebieden per verdieping en airco per kamer (huis.json). */
  huis?: HuisConfig;
  /** Of bedienen kan (aan) of met de noodstop is uitgezet (uit). Standaard uit. */
  bedienen?: 'aan' | 'uit';
  log?: { warn: (obj: object, msg: string) => void };
  /** Bewaart verwachting naast werkelijke opbrengst (SQLite); zonder: niet bewaren. */
  zonOpslag?: ZonOpslag;
}

/** Live gegevens uit Home Assistant, alleen lezen. */
export class HaBron implements GegevensBron {
  private readonly states = new Cache<HaState[]>(CACHE.states);
  private readonly vandaag = new Cache<{ dag: string; stats: Record<string, HaStatistiekPunt[]> }>(CACHE.vandaag);
  /** Gisteren verandert niet meer; 10 minuten is ruim genoeg (late statistieken van HA). */
  private readonly gisteren = new Cache<{ dag: string; stats: Record<string, HaStatistiekPunt[]> }>(10 * 60_000);
  /** Week, maand en jaar: uurstatistieken vanaf het begin van de periode, 10 minuten bewaard. */
  private readonly lang = {
    week: new Cache<{ start: number; stats: Record<string, HaStatistiekPunt[]> }>(10 * 60_000),
    maand: new Cache<{ start: number; stats: Record<string, HaStatistiekPunt[]> }>(10 * 60_000),
    jaar: new Cache<{ start: number; stats: Record<string, HaStatistiekPunt[]> }>(10 * 60_000),
  };
  private readonly gasPeriode = {
    week: new Cache<{ start: number; stats: Record<string, HaStatistiekPunt[]> }>(10 * 60_000),
    maand: new Cache<{ start: number; stats: Record<string, HaStatistiekPunt[]> }>(10 * 60_000),
    jaar: new Cache<{ start: number; stats: Record<string, HaStatistiekPunt[]> }>(10 * 60_000),
  };
  private readonly kamers = new Cache<Record<string, HaStatistiekPunt[]>>(CACHE.kamers);
  private readonly maanden = new Cache<Record<string, HaStatistiekPunt[]>>(CACHE.maanden);
  private readonly verwachting = new Cache<HaVerwachtingDag[]>(CACHE.verwachting);
  private readonly prefs = new Cache<HaEnergieBronnen>(CACHE.maanden);
  private readonly registers = new Cache<HaRegisters>(CACHE.kamers);
  private readonly lucht = new Cache<Record<string, HaStatistiekPunt[]>>(CACHE.kamers);
  private readonly cvHistorie = new Cache<HaHistorieStand[]>(CACHE.vandaag);
  private readonly gasUren = new Cache<Record<string, HaStatistiekPunt[]>>(CACHE.vandaag);
  private readonly gasLang = new Cache<{ dag?: HaStatistiekPunt[]; week?: HaStatistiekPunt[]; maand?: HaStatistiekPunt[] }>(CACHE.kamers);
  private readonly gasHistorie = new Cache<HaHistorieStand[]>(CACHE.vandaag);
  /** Gas van gisteren: verandert niet meer, dus 10 minuten bewaren (sleutel = de dag). */
  private readonly gasGisteren = new Cache<{ dag: string; uren: Record<string, HaStatistiekPunt[]>; hist: HaHistorieStand[] | null; cv: HaHistorieStand[] | null }>(10 * 60_000);
  private readonly zonCache = new Cache<HaZonVerwachting | null>(CACHE.verwachting);
  private zonFout: string | null = null;
  private laatstBewaard = 0;

  constructor(private readonly opties: HaBronOpties) {}

  /**
   * Zonneverwachting per uur (Forecast.Solar via het energiedashboard). null als die er niet
   * is; een fout wordt één keer gelogd en geeft ook null (nooit 0).
   */
  async zonVerwachting(nu: Date): Promise<HaZonVerwachting | null> {
    const lezer = this.opties.lezer;
    if (!lezer.zonVerwachting) return null;
    try {
      const v = await this.zonCache.haal(nu.getTime(), () => lezer.zonVerwachting!());
      this.zonFout = null;
      return v;
    } catch (err) {
      const fout = (err as Error).message;
      if (fout !== this.zonFout) this.opties.log?.warn({ err: fout }, 'Zonneverwachting ophalen mislukt');
      this.zonFout = fout;
      return null;
    }
  }

  /** Voor /api/koppeling: of er een verwachting per uur is en waar het totaal vandaan komt. */
  async verwachtingKoppeling(nu: Date): Promise<VerwachtingKoppeling> {
    const states = await this.haalStates(nu.getTime());
    const e = this.kaart(states);
    const v = await this.verwachtVandaag(nu, e, this.zoeker(states));
    return {
      perUur: v.perUur !== null,
      urenVandaag: v.perUur?.size ?? 0,
      totaalKwh: v.totaalKwh,
      totaalSensor: e.zonVerwachtVandaag ?? null,
      fout: this.zonFout,
    };
  }

  /** Verwachting per uur en totaal voor vandaag; totaal uit de sensor als er geen uren zijn. */
  private async verwachtVandaag(nu: Date, e: Entiteiten, s: (id?: string) => HaState | undefined) {
    const perUur = verwachtingVandaag(await this.zonVerwachting(nu), nu);
    const totaal = verwachtTotaal(perUur) ?? getal(s(e.zonVerwachtVandaag));
    return { perUur, totaalKwh: totaal === null ? null : Math.round(totaal * 10) / 10 };
  }

  /** Verwachting en werkelijke opbrengst per uur bewaren (hooguit eens per 5 minuten). */
  private bewaarZon(nu: Date, verwacht: Map<number, number> | null, uren: Map<number, UurEnergie>): void {
    const opslag = this.opties.zonOpslag;
    if (!opslag || nu.getTime() - this.laatstBewaard < 5 * 60_000) return;
    this.laatstBewaard = nu.getTime();
    try {
      opslag.bewaar(nu, verwacht, new Map([...uren].map(([uur, u]) => [uur, Math.round(u.opwek * 100) / 100])));
    } catch (err) {
      this.opties.log?.warn({ err: (err as Error).message }, 'Zonneverwachting bewaren mislukt');
    }
  }

  /**
   * Welke statistieken voor zon, afname en teruglevering tellen. Liefst dezelfde als het
   * Energie-dashboard van HA (energy/get_prefs); anders de gevonden entiteiten.
   */
  async energieBronnen(nu: Date = new Date()): Promise<HaEnergieBronnen & { herkomst: 'energie-dashboard' | 'herkend' }> {
    const e = this.kaart(await this.haalStates(nu.getTime()));
    const herkend = {
      zon: e.zonEnergie ? [e.zonEnergie] : [],
      afname: e.netAfnameEnergie,
      terug: e.netTerugEnergie,
    };
    const o = this.opties.overschrijvingen ?? {};
    const lezer = this.opties.lezer;
    if (lezer.energieBronnen) {
      try {
        const p = await this.prefs.haal(nu.getTime(), () => lezer.energieBronnen!());
        if (p.zon.length + p.afname.length + p.terug.length > 0) {
          // Een overschrijving in HA_ENTITEITEN gaat altijd voor.
          return {
            zon: o.zonEnergie ? [o.zonEnergie] : p.zon.length ? p.zon : herkend.zon,
            afname: o.netAfnameEnergie ?? (p.afname.length ? p.afname : herkend.afname),
            terug: o.netTerugEnergie ?? (p.terug.length ? p.terug : herkend.terug),
            herkomst: 'energie-dashboard',
          };
        }
      } catch (err) {
        this.opties.log?.warn({ err: (err as Error).message }, 'Energie-instellingen van HA ophalen mislukt');
      }
    }
    return { ...herkend, herkomst: 'herkend' };
  }

  /** Lampen per verdieping (via de HA-gebieden) en de airco's uit huis.json. */
  async huisKoppeling(nu: Date = new Date()): Promise<HuisKoppeling> {
    const config = this.opties.huis;
    const states = await this.haalStates(nu.getTime());
    const leeg: HuisKoppeling = {
      verdiepingen: { beneden: [], boven: [], zolder: [] },
      zonderVerdieping: [],
      aircos: config?.aircos ?? { woonkamer: null, slaapkamer: null },
      fout: null,
    };
    if (!config) return { ...leeg, fout: 'geen huisconfiguratie' };
    const lezer = this.opties.lezer;
    if (!lezer.registers) return { ...leeg, fout: 'gebieden niet beschikbaar' };
    let reg: HaRegisters;
    try {
      reg = await this.registers.haal(nu.getTime(), () => lezer.registers!());
    } catch (err) {
      return { ...leeg, fout: `gebieden ophalen mislukt: ${(err as Error).message}` };
    }
    const gebieden = new Map(reg.gebieden.map((g) => [g.area_id, g]));
    const apparaten = new Map(reg.apparaten.map((a) => [a.id, a]));
    const entiteiten = new Map(reg.entiteiten.map((e) => [e.entity_id, e]));
    const uit = leeg;
    for (const st of states) {
      if (!st.entity_id.startsWith('light.')) continue;
      const regel = entiteiten.get(st.entity_id);
      const gebiedId = regel?.area_id ?? (regel?.device_id ? apparaten.get(regel.device_id)?.area_id : null) ?? null;
      const gebied = gebiedId ? gebieden.get(gebiedId) : undefined;
      const verdieping = gebied ? verdiepingVan(config, { id: gebied.area_id, naam: gebied.name }) : null;
      const lamp = { lamp: st.entity_id, gebied: gebied?.name ?? null, aan: st.state === 'on' };
      if (verdieping) uit.verdiepingen[verdieping].push(lamp);
      else uit.zonderVerdieping.push(lamp);
    }
    return uit;
  }

  /** Ruimtes met hun apparaten (lampen, stekkers, schakelaars), alleen lezen. */
  async verlichting(nu: Date): Promise<Verlichting> {
    const lezer = this.opties.lezer;
    if (!lezer.registers) throw new Error('de gebieden van Home Assistant zijn niet beschikbaar');
    const [states, reg] = await Promise.all([
      this.haalStates(nu.getTime()),
      this.registers.haal(nu.getTime(), () => lezer.registers!()),
    ]);
    return {
      bron: 'live',
      tijd: nu.toISOString(),
      bedienen: this.opties.bedienen ?? 'uit',
      ruimtes: apparatenPerGebied(states, reg, this.opties.huis),
    };
  }

  /** Stand voor de huisillustratie: licht per verdieping en de airco-balken. Alleen lezen. */
  async huisStand(nu: Date): Promise<HuisStand> {
    const s = this.zoeker(await this.haalStates(nu.getTime()));
    const k = await this.huisKoppeling(nu);
    const licht = (v: Verdieping) => (k.verdiepingen[v].length === 0 ? null : k.verdiepingen[v].some((l) => l.aan));
    const balk = (id: string | null) => {
      const st = id ? s(id) : undefined;
      return aircoBalk(st?.state, st?.attributes);
    };
    return {
      licht: { beneden: licht('beneden'), boven: licht('boven'), zolder: licht('zolder') },
      airco: { woonkamer: balk(k.aircos.woonkamer), slaapkamer: balk(k.aircos.slaapkamer) },
    };
  }

  /** De gebruikte entiteiten (voor /api/koppeling). */
  async entiteiten(): Promise<Entiteiten> {
    return this.kaart(await this.haalStates(Date.now()));
  }

  /** Gevonden entiteiten en of er een update van Home Assistant klaarstaat (voor Beheer). */
  async status(): Promise<{ entiteiten: Entiteiten; updateKlaar: boolean }> {
    const states = await this.haalStates(Date.now());
    const update = states.find((st) => st.entity_id === 'update.home_assistant_core_update');
    return { entiteiten: this.kaart(states), updateKlaar: update?.state === 'on' };
  }

  async overzicht(nu: Date): Promise<Overzicht> {
    const t = nu.getTime();
    const states = await this.haalStates(t);
    const e = this.kaart(states);
    const s = this.zoeker(states);
    const [uren, weer, kamers, verwacht] = await Promise.all([
      this.urenVandaag(nu),
      this.weer(nu, e, s),
      this.kamerLijst(nu, e, s),
      this.verwachtVandaag(nu, e, s),
    ]);
    const vandaag = vandaagUitUren(uren);
    const huidigUur = nlDelen(nu).uur;
    this.bewaarZon(nu, verwacht.perUur, uren);

    return {
      bron: 'live',
      tijd: nu.toISOString(),
      weer,
      kamers,
      stroom: this.stroom(e, s),
      vandaag: {
        opgewektKwh: vandaag.opgewektKwh,
        zelfverbruikProcent: vandaag.zelfverbruikProcent,
        bespaardEuro: Math.round(bespaardEuro(vandaag.zelfVerbruiktKwh) * 100) / 100,
        verwachtKwh: verwacht.totaalKwh,
      },
      klimaat: this.klimaatKaarten(kamers, e, s),
      zonPerUur: urenVoorGrafiek(uren, huidigUur, verwacht.perUur).map((u) => ({
        uur: u.uur,
        opgewektKwh: u.opgewektKwh,
        verwachtKwh: u.verwachtKwh,
      })),
      panelen: e.panelen.map((id, i, lijst) => ({ naam: paneelNamen(lijst.length)[i]!, vermogenW: watt(s(id)) })),
      logboek: [],
      zonnesturing: { status: 'schaduw', tekst: 'Zonnesturing in schaduwmodus' },
    };
  }

  async energie(nu: Date, periode: EnergiePeriode = 'vandaag'): Promise<Energie> {
    if (periode === 'gisteren') return this.energieGisteren(nu);
    if (periode === 'week' || periode === 'maand' || periode === 'jaar') return this.energieLang(nu, periode);
    const t = nu.getTime();
    const states = await this.haalStates(t);
    const e = this.kaart(states);
    const s = this.zoeker(states);
    const [uren, maanden, panelenVandaag, huis, verwacht] = await Promise.all([
      this.urenVandaag(nu),
      this.maandOpbrengst(nu),
      this.panelenVandaag(e, s),
      this.huisStand(nu).catch((err: unknown) => {
        this.opties.log?.warn({ err: (err as Error).message }, 'Stand van het huis ophalen mislukt');
        return HUIS_ONBEKEND;
      }),
      this.verwachtVandaag(nu, e, s),
    ]);
    this.bewaarZon(nu, verwacht.perUur, uren);
    const vandaag = vandaagUitUren(uren);
    const zelfTotaal = Math.max(0, vandaag.opgewektKwh - vandaag.teruggeleverdKwh);

    return {
      bron: 'live',
      tijd: nu.toISOString(),
      periode: 'vandaag',
      dag: datumNl.format(nu),
      stap: 'uur',
      heeftGegevens: uren.size > 0,
      stroom: this.stroom(e, s),
      aircos: [],
      gasM3PerUur: null,
      zonnesturing: null,
      vandaag,
      verwachtTotaalKwh: verwacht.totaalKwh,
      perUur: urenVoorGrafiek(uren, nlDelen(nu).uur, verwacht.perUur),
      zonBestemming: {
        aircoWoonkamerKwh: null,
        aircoSlaapkamerKwh: null,
        huisKwh: Math.round(zelfTotaal * 100) / 100,
        netKwh: vandaag.teruggeleverdKwh,
      },
      perMaand: maanden,
      panelenVandaag,
      huis,
    };
  }

  /**
   * Gisteren: de vorige kalenderdag (00:00–24:00 NL) per uur en de totalen daarvan. "Stroom
   * nu", de huisillustratie en de opbrengst per maand blijven live. Geen verwachting en geen
   * panelen (daar is geen historie van).
   */
  private async energieGisteren(nu: Date): Promise<Energie> {
    const eind = middernacht(nu);
    // Midden in de vorige dag terugrekenen: werkt ook op dagen van 23 of 25 uur (zomertijd).
    const start = middernacht(new Date(eind.getTime() - 12 * 3_600_000));
    const dag = datumNl.format(start);
    const states = await this.haalStates(nu.getTime());
    const e = this.kaart(states);
    const s = this.zoeker(states);
    const b = await this.energieBronnen(nu);
    const laad = async () => ({
      dag,
      stats: await this.opties.lezer.statistieken({ start, eind, ids: [...b.zon, ...b.afname, ...b.terug], periode: 'hour', soorten: ['change'] }),
    });
    let cache = await this.gisteren.haal(nu.getTime(), laad);
    if (cache.dag !== dag) cache = await laad();
    const uren = energiePerUur(cache.stats, b);
    const [maanden, huis] = await Promise.all([
      this.maandOpbrengst(nu),
      this.huisStand(nu).catch(() => HUIS_ONBEKEND),
    ]);
    const totaal = vandaagUitUren(uren);
    const zelfTotaal = Math.max(0, totaal.opgewektKwh - totaal.teruggeleverdKwh);
    return {
      bron: 'live',
      tijd: nu.toISOString(),
      periode: 'gisteren',
      dag,
      stap: 'uur',
      heeftGegevens: uren.size > 0,
      stroom: this.stroom(e, s),
      aircos: [],
      gasM3PerUur: null,
      zonnesturing: null,
      vandaag: totaal,
      verwachtTotaalKwh: null,
      perUur: urenVoorGrafiek(uren, 23, null),
      zonBestemming: { aircoWoonkamerKwh: null, aircoSlaapkamerKwh: null, huisKwh: Math.round(zelfTotaal * 100) / 100, netKwh: totaal.teruggeleverdKwh },
      perMaand: maanden,
      panelenVandaag: [],
      huis,
    };
  }

  /**
   * Week, maand of jaar tot nu: totalen en per dag (week, maand) of per maand (jaar), uit de
   * uurstatistieken (zodat "bespaard" per Eneco-tijdvak klopt). "Stroom nu" en de opbrengst
   * per maand blijven live. Geen verwachting en geen panelen.
   */
  private async energieLang(nu: Date, periode: 'week' | 'maand' | 'jaar'): Promise<Energie> {
    const { start, delen } = langePeriode(nu, periode);
    const states = await this.haalStates(nu.getTime());
    const e = this.kaart(states);
    const s = this.zoeker(states);
    const b = await this.energieBronnen(nu);
    const laad = async () => ({
      start: start.getTime(),
      stats: await this.opties.lezer.statistieken({ start, eind: nu, ids: [...b.zon, ...b.afname, ...b.terug], periode: 'hour', soorten: ['change'] }),
    });
    let cache = await this.lang[periode].haal(nu.getTime(), laad);
    if (cache.start !== start.getTime()) cache = await laad();
    const punten = energiePerUurpunt(cache.stats, b);
    const perDeel = delen.map(() => ({ opwek: 0, verbruik: 0 }));
    const metUur: [number, UurEnergie][] = [];
    for (const [t, u] of punten) {
      const moment = new Date(t);
      metUur.push([nlDelen(moment).uur, u]);
      const i = deelVan(delen, moment);
      if (i < 0) continue;
      perDeel[i]!.opwek += u.opwek;
      perDeel[i]!.verbruik += zelf(u) + u.afname;
    }
    const [maanden, huis] = await Promise.all([this.maandOpbrengst(nu), this.huisStand(nu).catch(() => HUIS_ONBEKEND)]);
    const totaal = vandaagUitUren(metUur);
    const zelfTotaal = Math.max(0, totaal.opgewektKwh - totaal.teruggeleverdKwh);
    const rond2 = (n: number) => Math.round(n * 100) / 100;
    return {
      bron: 'live',
      tijd: nu.toISOString(),
      periode,
      dag: datumNl.format(start),
      stap: periode === 'jaar' ? 'maand' : 'dag',
      heeftGegevens: punten.size > 0,
      stroom: this.stroom(e, s),
      aircos: [],
      gasM3PerUur: null,
      zonnesturing: null,
      vandaag: totaal,
      verwachtTotaalKwh: null,
      // Delen die nog moeten komen: null (geen staaf), niet 0.
      perUur: delen.map((d, i) => {
        const komt = d.start.getTime() > nu.getTime();
        return { uur: i, label: d.label, opgewektKwh: komt ? null : rond2(perDeel[i]!.opwek), verbruiktKwh: komt ? null : rond2(perDeel[i]!.verbruik), verwachtKwh: null };
      }),
      zonBestemming: { aircoWoonkamerKwh: null, aircoSlaapkamerKwh: null, huisKwh: rond2(zelfTotaal), netKwh: totaal.teruggeleverdKwh },
      perMaand: maanden,
      panelenVandaag: [],
      huis,
    };
  }

  /** Metingen voor de regelaar van de zonnesturing. */
  async meting(nu: Date): Promise<RegelaarMeting> {
    const states = await this.haalStates(nu.getTime());
    const e = this.kaart(states);
    const s = this.zoeker(states);
    if (!e.netTerugVermogen && !e.netAfnameVermogen) throw new Error('geen P1-meter gevonden in Home Assistant');
    const stroom = this.stroom(e, s);
    const w = s(e.weer);
    const buiten = getal(s(e.buitenTemperatuur)) ?? (typeof w?.attributes.temperature === 'number' ? w.attributes.temperature : null);
    return {
      nettoW: stroom.terugleveringW - stroom.afnameW,
      verwachtKomendeUrenKwh: verwachtKomendeUren(await this.zonVerwachting(nu), nu, REGELAAR_STANDAARD_VERWACHTING_UREN),
      buitenC: buiten,
      kamerC: { woonkamer: getal(s(e.woonkamerTemperatuur)), slaapkamer: getal(s(e.slaapkamerTemperatuur)) },
    };
  }

  async logboek(): Promise<LogRegel[]> {
    return [];
  }

  async klimaat(nu: Date): Promise<Klimaat> {
    const states = await this.haalStates(nu.getTime());
    const e = this.kaart(states);
    const s = this.zoeker(states);
    const kamer = (id: KamerId, naam: string) => ({
      kamer: id,
      naam,
      nuC: getal(s(e[`${id}Temperatuur`])),
      vochtigheidProcent: getal(s(e[`${id}Vocht`])),
    });
    const [weer, lucht, cv] = await Promise.all([
      this.weer(nu, e, s),
      this.luchtKamers(nu, e, s),
      this.cv(nu, s).catch((err: unknown) => {
        this.opties.log?.warn({ err: (err as Error).message }, 'Cv-ketel uitlezen mislukt');
        return null;
      }),
    ]);
    return {
      bron: 'live',
      tijd: nu.toISOString(),
      aircos: [],
      kamers: [kamer('woonkamer', 'Woonkamer'), kamer('slaapkamer', 'Slaapkamer')],
      regels: REGELAAR_STANDAARD,
      schaduwmodus: true,
      lucht: {
        buiten: { buitenC: weer.buitenC, omschrijving: weer.omschrijving, icoon: weer.icoon },
        kamers: lucht,
        grenzen: this.opties.huis?.lucht ?? LUCHT_STANDAARD,
      },
      cv,
    };
  }

  /** Gasverbruik: vandaag per uur, per dag/week/maand, de meterfrequentie en de douche-schatting. */
  async gas(nu: Date, periode: EnergiePeriode = 'vandaag'): Promise<Gas> {
    const states = await this.haalStates(nu.getTime());
    const e = this.kaart(states);
    const id = e.gas;
    const gisteren = periode === 'gisteren';
    const lang = periode === 'week' || periode === 'maand' || periode === 'jaar' ? langePeriode(nu, periode) : null;
    // De getoonde dag: vandaag tot nu, of gisteren 00:00–24:00 (NL, ook bij 23/25 uur).
    const dagEind = gisteren ? middernacht(nu) : nu;
    const dagStart = gisteren ? middernacht(new Date(dagEind.getTime() - 12 * 3_600_000)) : middernacht(nu);
    const huidigUur = gisteren ? 23 : nlDelen(nu).uur;
    const leeg: Gas = {
      bron: 'live',
      tijd: nu.toISOString(),
      periode,
      dag: datumNl.format(lang ? lang.start : dagStart),
      sensor: id ?? null,
      vandaag: { m3: null, euro: null },
      perUur: lang ? [] : Array.from({ length: huidigUur + 1 }, (_, uur) => ({ uur, m3: null })),
      ...(lang ? { perPeriode: lang.delen.map((d) => ({ label: d.label, m3: null })) } : {}),
      perDag: [],
      perWeek: [],
      perMaand: [],
      pieken: [],
      meter: { frequentie: 'onbekend', mediaanMinuten: null, standen24u: 0 },
      douches: null,
      doucheUitleg: 'Geen gasmeter gevonden in Home Assistant.',
    };
    if (!id) return leeg;
    const lezer = this.opties.lezer;
    const starts = periodeStarts(nu);
    const stat = (start: Date, periode: HaPeriode) => lezer.statistieken({ start, eind: nu, ids: [id], periode, soorten: ['change'] });
    const historie = (entity: string, van: Date, tot: Date) => lezer.historie!(entity, van, tot);
    const [vandaagUren, verloop, vandaagHist, atag] = await Promise.all([
      gisteren || lang ? Promise.resolve(null) : this.gasUren.haal(nu.getTime(), () => stat(middernacht(nu), 'hour')),
      this.gasLang.haal(nu.getTime(), async () => {
        const [dag, week, maand] = await Promise.all([stat(starts.dag, 'day'), stat(starts.week, 'week'), stat(starts.maand, 'month')]);
        return { dag: dag[id], week: week[id], maand: maand[id] };
      }),
      gisteren || !lezer.historie
        ? Promise.resolve(null)
        : this.gasHistorie.haal(nu.getTime(), () => historie(id, new Date(nu.getTime() - 24 * 3_600_000), nu)).catch((err: unknown) => {
            this.opties.log?.warn({ err: (err as Error).message }, 'Geschiedenis van de gasmeter ophalen mislukt');
            return null;
          }),
      this.atag(nu).catch(() => null),
    ]);

    if (lang) {
      // Week en maand per dag, jaar per maand; delen die nog moeten komen: null.
      const soort: HaPeriode = periode === 'jaar' ? 'month' : 'day';
      const laad = async () => ({ start: lang.start.getTime(), stats: await stat(lang.start, soort) });
      let c = await this.gasPeriode[periode as 'week' | 'maand' | 'jaar'].haal(nu.getTime(), laad);
      if (c.start !== lang.start.getTime()) c = await laad();
      const som = lang.delen.map(() => 0);
      for (const p of c.stats[id] ?? []) {
        if (typeof p.change !== 'number') continue;
        // +12 uur: het begin van een dag/maand in UTC kan nog op de vorige dag vallen.
        const i = deelVan(lang.delen, new Date(puntStart(p.start).getTime() + 12 * 3_600_000));
        if (i >= 0) som[i]! += Math.max(0, p.change);
      }
      const perPeriode = lang.delen.map((d, i) => ({ label: d.label, m3: d.start.getTime() > nu.getTime() ? null : Math.round(som[i]! * 100) / 100 }));
      const totaal = Math.round(som.reduce((a, b) => a + b, 0) * 100) / 100;
      return {
        ...leeg,
        vandaag: { m3: totaal, euro: gasEuro(totaal) },
        perPeriode,
        perDag: periodes(verloop.dag, 'dag'),
        perWeek: periodes(verloop.week, 'week'),
        perMaand: periodes(verloop.maand, 'maand'),
        meter: vandaagHist ? meterFrequentie(vandaagHist) : leeg.meter,
        doucheUitleg: 'De douche-schatting is er per dag: kies Vandaag of Gisteren.',
      };
    }

    // Gisteren: uren, gasgeschiedenis en cv-geschiedenis van die hele dag, samen bewaard.
    const dag = datumNl.format(dagStart);
    const laadGisteren = async () => {
      const [uren, hist, cv] = await Promise.all([
        lezer.statistieken({ start: dagStart, eind: dagEind, ids: [id], periode: 'hour', soorten: ['change'] }),
        lezer.historie ? historie(id, dagStart, dagEind).catch(() => null) : Promise.resolve(null),
        lezer.historie && atag ? historie(atag.climate, dagStart, dagEind).catch(() => null) : Promise.resolve(null),
      ]);
      return { dag, uren, hist, cv };
    };
    let g = gisteren ? await this.gasGisteren.haal(nu.getTime(), laadGisteren) : null;
    if (g && g.dag !== dag) g = await laadGisteren();
    const uren = g ? g.uren : vandaagUren!;
    const gasHist = g ? g.hist : vandaagHist;

    const perUurMap = new Map<number, number>();
    for (const p of uren[id] ?? []) {
      if (typeof p.change === 'number') perUurMap.set(nlDelen(puntStart(p.start)).uur, Math.max(0, p.change));
    }
    const perUur = leeg.perUur.map((u) => ({ uur: u.uur, m3: Math.round((perUurMap.get(u.uur) ?? 0) * 100) / 100 }));
    const totaal = Math.round(perUur.reduce((s, u) => s + (u.m3 ?? 0), 0) * 100) / 100;
    const meter = gasHist ? meterFrequentie(gasHist) : leeg.meter;

    let douches: DoucheSchatting[] | null = null;
    let doucheUitleg: string;
    if (meter.frequentie === 'per-uur') {
      doucheUitleg = `De gasmeter geeft ongeveer elk ${meter.mediaanMinuten} minuten een nieuwe stand. Dat is te grof om een douche te herkennen; daarom alleen de gaspieken per uur.`;
    } else if (meter.frequentie === 'onbekend') {
      doucheUitleg = 'Nog niet genoeg standen van de gasmeter om te zien hoe vaak hij bijwerkt; daarom (nog) geen douche-schatting.';
    } else if (!atag || !lezer.historie || (g && !g.cv)) {
      doucheUitleg = 'Zonder de gegevens van de cv-thermostaat is verwarmen niet te onderscheiden van tapwater; daarom geen douche-schatting.';
    } else {
      try {
        const cvHist = g ? g.cv! : await this.cvHistorie.haal(nu.getTime(), () => historie(atag.climate, dagStart, nu));
        douches = schatDouches(gasHist ?? [], cvHist, dagStart, dagEind);
        doucheUitleg = `Schatting: een gaspiek van minstens ${DOUCHE.minMinuten} minuten boven ${DOUCHE.minM3PerUur.toLocaleString('nl-NL')} m³/u terwijl de cv de kamer niet verwarmt. Dat is meestal warm tapwater, zoals een lange douche, maar het kan ook iets anders zijn.`;
      } catch (err) {
        this.opties.log?.warn({ err: (err as Error).message }, 'Geschiedenis van de cv ophalen mislukt (gas)');
        doucheUitleg = 'De gegevens van de cv-thermostaat zijn nu niet te lezen; daarom geen douche-schatting.';
      }
    }

    return {
      ...leeg,
      vandaag: { m3: totaal, euro: gasEuro(totaal) },
      perUur,
      perDag: periodes(verloop.dag, 'dag'),
      perWeek: periodes(verloop.week, 'week'),
      perMaand: periodes(verloop.maand, 'maand'),
      pieken: perUur.filter((u) => (u.m3 ?? 0) > 0).sort((a, b) => (b.m3 ?? 0) - (a.m3 ?? 0)).slice(0, 3),
      meter,
      douches,
      doucheUitleg,
    };
  }

  /** Welke Atag-entiteiten er zijn (thermostaat, tapwater, waterdruk …), voor Klimaat en /api/koppeling. */
  async atag(nu: Date): Promise<AtagEntiteiten | null> {
    const states = await this.haalStates(nu.getTime());
    const e = this.kaart(states);
    const lezer = this.opties.lezer;
    let reg: HaRegisters | null = null;
    if (lezer.registers) {
      try {
        reg = await this.registers.haal(nu.getTime(), () => lezer.registers!());
      } catch (err) {
        this.opties.log?.warn({ err: (err as Error).message }, 'Registers ophalen mislukt (Atag)');
      }
    }
    return zoekAtag(states, e.cv, reg);
  }

  /** Cv-ketel (Atag ONE) met de verwarm-tijden van vandaag uit de HA-geschiedenis. */
  private async cv(nu: Date, s: (id?: string) => HaState | undefined): Promise<CvKetel | null> {
    const a = await this.atag(nu);
    if (!a) return null;
    let tijden: ReturnType<typeof verwarmTijden> | null = null;
    const lezer = this.opties.lezer;
    if (lezer.historie) {
      try {
        const start = middernacht(nu);
        const h = await this.cvHistorie.haal(nu.getTime(), () => lezer.historie!(a.climate, start, nu));
        tijden = verwarmTijden(h, start, nu);
      } catch (err) {
        this.opties.log?.warn({ err: (err as Error).message }, 'Geschiedenis van de cv ophalen mislukt');
      }
    }
    return cvKetel(a, s, tijden, this.opties.bedienen ?? 'uit');
  }

  /** Temperatuur, CO2 en vocht per kamer nu, plus 24 uur gemiddelden per uur (HA-statistieken). */
  private async luchtKamers(nu: Date, e: Entiteiten, s: (id?: string) => HaState | undefined): Promise<KamerLucht[]> {
    const kamers = [
      { id: 'woonkamer' as const, naam: 'Woonkamer' },
      { id: 'slaapkamer' as const, naam: 'Slaapkamer' },
    ].map((k) => ({ ...k, temp: e[`${k.id}Temperatuur`], co2: e[`${k.id}Co2`], vocht: e[`${k.id}Vocht`] }));
    const ids = kamers.flatMap((k) => [k.temp, k.co2, k.vocht]).filter((x): x is string => Boolean(x));
    let stats: Record<string, HaStatistiekPunt[]> = {};
    if (ids.length) {
      try {
        stats = await this.lucht.haal(nu.getTime(), () =>
          this.opties.lezer.statistieken({ start: new Date(nu.getTime() - 24 * 3_600_000), ids, periode: 'hour', soorten: ['mean'] }),
        );
      } catch (err) {
        this.opties.log?.warn({ err: (err as Error).message }, 'Verloop van de binnenlucht ophalen mislukt');
      }
    }
    const rond = (n: number | null, d = 0) => (n === null ? null : Math.round(n * 10 ** d) / 10 ** d);
    return kamers
      .map((k) => {
        const uren = new Map<number, LuchtUur>();
        const vul = (id: string | undefined, veld: 'temperatuurC' | 'co2Ppm' | 'vochtigheidProcent', d: number) => {
          for (const p of (id && stats[id]) || []) {
            if (typeof p.mean !== 'number') continue;
            const t = puntStart(p.start).getTime();
            const u = uren.get(t) ?? { tijd: new Date(t).toISOString(), temperatuurC: null, co2Ppm: null, vochtigheidProcent: null };
            u[veld] = rond(p.mean, d);
            uren.set(t, u);
          }
        };
        vul(k.temp, 'temperatuurC', 1);
        vul(k.co2, 'co2Ppm', 0);
        vul(k.vocht, 'vochtigheidProcent', 0);
        return {
          kamer: k.id,
          naam: k.naam,
          temperatuurC: rond(getal(s(k.temp)), 1),
          co2Ppm: rond(getal(s(k.co2))),
          vochtigheidProcent: rond(getal(s(k.vocht))),
          historie: [...uren.entries()].sort(([a], [b]) => a - b).map(([, u]) => u),
        };
      })
      .filter((k) => k.temperatuurC !== null || k.co2Ppm !== null || k.vochtigheidProcent !== null || k.historie.length > 0);
  }


  // ------------------------------------------------------------------ intern

  private haalStates(t: number): Promise<HaState[]> {
    return this.states.haal(t, () => this.opties.lezer.states());
  }

  private kaart(states: HaState[]): Entiteiten {
    const gevonden = zoekEntiteiten(states);
    const o = this.opties.overschrijvingen ?? {};
    const samen = { ...gevonden, ...o };
    // Andere panelen opgegeven: zoek hun energie-sensoren opnieuw.
    if (o.panelen && !o.panelenEnergie) {
      const ids = new Set(states.map((s) => s.entity_id));
      samen.panelenEnergie = o.panelen
        .map((p) => [`${p}_energy_production_today`, `${p}_energy_today`].find((k) => ids.has(k)))
        .filter((k): k is string => Boolean(k));
    }
    return samen;
  }

  private zoeker(states: HaState[]): (id: string | undefined) => HaState | undefined {
    const index = new Map(states.map((s) => [s.entity_id, s]));
    return (id) => (id ? index.get(id) : undefined);
  }

  private stroom(e: Entiteiten, s: (id?: string) => HaState | undefined): StroomNu {
    const zonW = Math.max(0, watt(s(e.zonVermogen)) ?? 0);
    const afnameW = Math.max(0, watt(s(e.netAfnameVermogen)) ?? 0);
    const terugleveringW = Math.max(0, watt(s(e.netTerugVermogen)) ?? 0);
    return {
      zonW: Math.round(zonW),
      huisW: Math.round(Math.max(0, zonW + afnameW - terugleveringW)),
      aircoW: null,
      terugleveringW: Math.round(terugleveringW),
      afnameW: Math.round(afnameW),
    };
  }

  /** Energie per uur van vandaag (00:00 Europe/Amsterdam tot nu), uit de uurstatistieken. */
  private async urenVandaag(nu: Date): Promise<Map<number, UurEnergie>> {
    const dag = datumNl.format(nu);
    const b = await this.energieBronnen(nu);
    const ids = [...b.zon, ...b.afname, ...b.terug];
    const laad = async () => ({
      dag,
      stats: await this.opties.lezer.statistieken({
        start: middernacht(nu),
        eind: nu,
        ids,
        periode: 'hour',
        soorten: ['change'],
      }),
    });
    let cache = await this.vandaag.haal(nu.getTime(), laad);
    // Na middernacht niet de cijfers van gisteren tonen.
    if (cache.dag !== dag) cache = await laad();
    return energiePerUur(cache.stats, b);
  }

  private async weer(nu: Date, e: Entiteiten, s: (id?: string) => HaState | undefined): Promise<Weer> {
    const w = s(e.weer);
    const toestand = weerToestand(w?.state);
    let dagen: HaVerwachtingDag[] = [];
    if (e.weer) {
      try {
        dagen = await this.verwachting.haal(nu.getTime(), () => this.opties.lezer.weersverwachting(e.weer!));
      } catch (err) {
        this.opties.log?.warn({ err: (err as Error).message }, 'Weersverwachting ophalen mislukt');
      }
    }
    const vandaag = datumNl.format(nu);
    const metDatum = dagen.map((d) => ({ ...d, datum: datumNl.format(new Date(d.datetime)) }));
    const vandaagDag = metDatum.find((d) => d.datum === vandaag);
    const buiten = getal(s(e.buitenTemperatuur)) ?? (typeof w?.attributes.temperature === 'number' ? w.attributes.temperature : null);
    return {
      buitenC: buiten === null ? null : Math.round(buiten * 10) / 10,
      omschrijving: toestand.tekst,
      icoon: toestand.icoon,
      maxC: vandaagDag?.temperature ?? null,
      minC: vandaagDag?.templow ?? null,
      neerslagMm: vandaagDag?.precipitation ?? null,
      verwachting: metDatum
        .filter((d) => d.datum > vandaag)
        .slice(0, 3)
        .map((d) => ({ datum: d.datum, maxC: d.temperature ?? null, minC: d.templow ?? null })),
    };
  }

  private async kamerLijst(nu: Date, e: Entiteiten, s: (id?: string) => HaState | undefined): Promise<Kamer[]> {
    const temps = [e.woonkamerTemperatuur, e.slaapkamerTemperatuur].filter((x): x is string => Boolean(x));
    let verloop: Record<string, HaStatistiekPunt[]> = {};
    try {
      verloop = await this.kamers.haal(nu.getTime(), () =>
        this.opties.lezer.statistieken({
          start: new Date(nu.getTime() - 23 * 3_600_000),
          ids: temps,
          periode: 'hour',
          soorten: ['mean'],
        }),
      );
    } catch (err) {
      this.opties.log?.warn({ err: (err as Error).message }, 'Temperatuurverloop ophalen mislukt');
    }
    const maak = (id: KamerId, naam: string): Kamer => {
      const temp = e[`${id}Temperatuur`];
      const nuC = getal(s(temp));
      return {
        id,
        naam,
        temperatuurC: nuC === null ? null : Math.round(nuC * 10) / 10,
        vochtigheidProcent: getal(s(e[`${id}Vocht`])),
        co2Ppm: getal(s(e[`${id}Co2`])),
        modus: 'uit',
        stand: 'geen airco',
        verloop24u: temp ? reeks(verloop[temp], nuC) : [],
      };
    };
    return [maak('woonkamer', 'Woonkamer'), maak('slaapkamer', 'Slaapkamer')].filter(
      (k) => k.temperatuurC !== null || k.verloop24u.length > 0,
    );
  }

  private klimaatKaarten(kamers: Kamer[], e: Entiteiten, s: (id?: string) => HaState | undefined): KlimaatKaart[] {
    const kaarten: KlimaatKaart[] = kamers.map((k) => ({
      id: k.id,
      titel: k.naam,
      status: 'Geen airco',
      modus: 'uit',
      temperatuurC: k.temperatuurC,
      doelC: null,
      uitleg: 'Nog geen airco. De zonnesturing rekent in schaduwmodus mee en logt wat hij zou doen.',
      kort: 'Geen airco · schaduwmodus',
      aanwezig: false,
    }));
    const cv = s(e.cv);
    if (cv) {
      const actie = String(cv.attributes.hvac_action ?? '');
      const verwarmt = actie === 'heating';
      const huidig = typeof cv.attributes.current_temperature === 'number' ? cv.attributes.current_temperature : null;
      const doel = typeof cv.attributes.temperature === 'number' ? cv.attributes.temperature : null;
      kaarten.push({
        id: 'cv',
        titel: 'Cv · Atag ONE',
        status: verwarmt ? 'Ketel aan' : 'Ketel uit',
        modus: verwarmt ? 'verwarmen' : 'uit',
        temperatuurC: huidig,
        doelC: doel,
        uitleg: 'Stand uit Home Assistant · de app verandert niets aan de thermostaat',
        kort: doel === null ? (verwarmt ? 'Ketel aan' : 'Ketel uit') : `Doel ${doel}°`,
        aanwezig: true,
      });
    }
    return kaarten;
  }

  private async maandOpbrengst(nu: Date): Promise<Energie['perMaand']> {
    const jaar = nlDelen(nu).jaar;
    const leeg = { jaar, maanden: Array.from({ length: 12 }, (_, i) => ({ maand: i + 1, kwh: null })) };
    const zon = (await this.energieBronnen(nu)).zon;
    if (zon.length === 0) return leeg;
    let stats: Record<string, HaStatistiekPunt[]>;
    try {
      stats = await this.maanden.haal(nu.getTime(), () =>
        this.opties.lezer.statistieken({ start: beginJaar(nu), ids: zon, periode: 'month', soorten: ['change'] }),
      );
    } catch (err) {
      this.opties.log?.warn({ err: (err as Error).message }, 'Opbrengst per maand ophalen mislukt');
      return leeg;
    }
    const perMaand = new Map<number, number>();
    for (const p of zon.flatMap((id) => stats[id] ?? [])) {
      if (p.change == null) continue;
      // Het begin van de maand in UTC kan op de laatste dag van de vorige maand vallen: tel 12 uur op.
      const d = nlDelen(new Date(puntStart(p.start).getTime() + 12 * 3_600_000));
      if (d.jaar === jaar) perMaand.set(d.maand, (perMaand.get(d.maand) ?? 0) + p.change);
    }
    return { jaar, maanden: leeg.maanden.map((m) => {
        const kwh = perMaand.get(m.maand);
        return { maand: m.maand, kwh: kwh === undefined ? null : Math.round(kwh) };
      }),
    };
  }

  private async panelenVandaag(e: Entiteiten, s: (id?: string) => HaState | undefined): Promise<Energie['panelenVandaag']> {
    const namen = paneelNamen(e.panelen.length);
    return e.panelen.map((paneel, i) => {
      const energie = e.panelenEnergie.find((id) => id.startsWith(paneel));
      const state = s(energie);
      let kwh = getal(state);
      if (kwh !== null && state?.attributes.unit_of_measurement === 'Wh') kwh /= 1000;
      return { naam: namen[i]!, kwh: kwh === null ? null : Math.round(kwh * 100) / 100 };
    });
  }
}
