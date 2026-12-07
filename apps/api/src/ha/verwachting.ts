import type { DatabaseSync } from 'node:sqlite';
import type { HaZonVerwachting } from './client.js';
import { nlDelen } from './tijd.js';

/**
 * Zonneverwachting (Forecast.Solar) per uur, in Nederlandse tijd. Alleen lezen.
 * Zonder Forecast.Solar is er geen verwachting: dan null, nooit 0.
 */

const rond = (n: number) => Math.round(n * 100) / 100;

function zelfdeDag(a: Date, b: Date): boolean {
  const x = nlDelen(a);
  const y = nlDelen(b);
  return x.jaar === y.jaar && x.maand === y.maand && x.dag === y.dag;
}

/** Verwachte opwek per uur (0–23) van vandaag in kWh. */
export function verwachtingVandaag(v: HaZonVerwachting | null, nu: Date): Map<number, number> | null {
  if (!v) return null;
  const uit = new Map<number, number>();
  for (const [tijd, wh] of Object.entries(v)) {
    const moment = new Date(tijd);
    if (Number.isNaN(moment.getTime()) || !zelfdeDag(moment, nu)) continue;
    const uur = nlDelen(moment).uur;
    uit.set(uur, rond((uit.get(uur) ?? 0) + wh / 1000));
  }
  return uit.size ? uit : null;
}

/** Totaal verwacht voor vandaag (kWh). */
export function verwachtTotaal(perUur: Map<number, number> | null): number | null {
  if (!perUur) return null;
  return rond([...perUur.values()].reduce((s, k) => s + k, 0));
}

/** Verwachte opwek in de komende `uren` uren, vanaf het begin van het huidige uur (kWh). */
export function verwachtKomendeUren(v: HaZonVerwachting | null, nu: Date, uren = 2): number | null {
  if (!v) return null;
  const begin = Math.floor(nu.getTime() / 3_600_000) * 3_600_000;
  const eind = begin + uren * 3_600_000;
  let wh = 0;
  let gevonden = false;
  for (const [tijd, w] of Object.entries(v)) {
    const t = Date.parse(tijd);
    if (t >= begin && t < eind) {
      wh += w;
      gevonden = true;
    }
  }
  return gevonden ? rond(wh / 1000) : null;
}

export interface ZonUurRegel {
  datum: string;
  uur: number;
  verwachtKwh: number | null;
  werkelijkKwh: number | null;
}

/**
 * Bewaart per uur de verwachting naast de werkelijke opbrengst (SQLite). De verwachting
 * van een uur ligt vast zodra dat uur begonnen is; daarna wordt alleen de werkelijke
 * opbrengst bijgewerkt. Zo kun je later zien hoe goed de verwachting klopte.
 */
export class ZonOpslag {
  constructor(private readonly db: DatabaseSync) {
    db.exec(`CREATE TABLE IF NOT EXISTS zon_uur (
      datum TEXT NOT NULL,
      uur INTEGER NOT NULL,
      verwacht_kwh REAL,
      werkelijk_kwh REAL,
      PRIMARY KEY (datum, uur)
    )`);
  }

  bewaar(nu: Date, verwacht: Map<number, number> | null, werkelijk: Map<number, number>): void {
    const d = nlDelen(nu);
    const datum = `${d.jaar}-${String(d.maand).padStart(2, '0')}-${String(d.dag).padStart(2, '0')}`;
    const toekomst = this.db.prepare(
      `INSERT INTO zon_uur (datum, uur, verwacht_kwh) VALUES (?, ?, ?)
       ON CONFLICT (datum, uur) DO UPDATE SET verwacht_kwh = excluded.verwacht_kwh`,
    );
    const verleden = this.db.prepare(
      `INSERT INTO zon_uur (datum, uur, verwacht_kwh) VALUES (?, ?, ?)
       ON CONFLICT (datum, uur) DO UPDATE SET verwacht_kwh = COALESCE(zon_uur.verwacht_kwh, excluded.verwacht_kwh)`,
    );
    const echt = this.db.prepare(
      `INSERT INTO zon_uur (datum, uur, werkelijk_kwh) VALUES (?, ?, ?)
       ON CONFLICT (datum, uur) DO UPDATE SET werkelijk_kwh = excluded.werkelijk_kwh`,
    );
    for (const [uur, kwh] of verwacht ?? []) (uur > d.uur ? toekomst : verleden).run(datum, uur, kwh);
    for (const [uur, kwh] of werkelijk) if (uur <= d.uur) echt.run(datum, uur, kwh);
  }

  dag(datum: string): ZonUurRegel[] {
    const rijen = this.db
      .prepare('SELECT datum, uur, verwacht_kwh, werkelijk_kwh FROM zon_uur WHERE datum = ? ORDER BY uur')
      .all(datum) as { datum: string; uur: number; verwacht_kwh: number | null; werkelijk_kwh: number | null }[];
    return rijen.map((r) => ({ datum: r.datum, uur: r.uur, verwachtKwh: r.verwacht_kwh, werkelijkKwh: r.werkelijk_kwh }));
  }
}
