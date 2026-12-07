import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

/**
 * Eigen opslag van de app (SQLite via node:sqlite): auditlog, verwachting naast de
 * werkelijke opbrengst, later gebruikers. Eén bestand thuis.db in DATA_DIR; in de
 * container is dat het volume /data. ':memory:' voor tests.
 */
export function openOpslag(dataDir: string): DatabaseSync {
  if (dataDir === ':memory:') return new DatabaseSync(':memory:');
  mkdirSync(dataDir, { recursive: true });
  const db = new DatabaseSync(join(dataDir, 'thuis.db'));
  db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 2000;');
  return db;
}
