import type { DatabaseSync } from 'node:sqlite';

/** Eén regel in het auditlog: wie, wanneer, welk apparaat, oude en nieuwe stand. */
export interface AuditRegel {
  tijd: string;
  wie: string;
  apparaat: string;
  actie: string;
  oud: string;
  nieuw: string;
  gelukt: boolean;
  melding: string | null;
}

/** Auditlog van alle schrijfacties, in SQLite (blijft bewaard bij een nieuwe deploy). */
export class Auditlog {
  constructor(private readonly db: DatabaseSync) {
    db.exec(`CREATE TABLE IF NOT EXISTS audit (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tijd TEXT NOT NULL,
      wie TEXT NOT NULL,
      apparaat TEXT NOT NULL,
      actie TEXT NOT NULL,
      oud TEXT NOT NULL,
      nieuw TEXT NOT NULL,
      gelukt INTEGER NOT NULL,
      melding TEXT
    )`);
  }

  schrijf(r: AuditRegel): void {
    this.db
      .prepare('INSERT INTO audit (tijd, wie, apparaat, actie, oud, nieuw, gelukt, melding) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(r.tijd, r.wie, r.apparaat, r.actie, r.oud, r.nieuw, r.gelukt ? 1 : 0, r.melding);
  }

  /** Nieuwste eerst. */
  lijst(aantal = 200): AuditRegel[] {
    const rijen = this.db
      .prepare('SELECT tijd, wie, apparaat, actie, oud, nieuw, gelukt, melding FROM audit ORDER BY id DESC LIMIT ?')
      .all(aantal) as unknown as (Omit<AuditRegel, 'gelukt'> & { gelukt: number })[];
    return rijen.map((r) => ({ ...r, gelukt: r.gelukt === 1 }));
  }
}
