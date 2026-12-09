import { system } from './system.js';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export function localDatabase() {
  const file = resolve(
    process.env.CARNIVAL_DB_FILE || '../database/local.sqlite',
  );
  const database = new DatabaseSync(file);
  database.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON');
  if (
    !database.prepare("SELECT 1 FROM sqlite_master WHERE name='users'").get()
  ) {
    database.exec('BEGIN');
    try {
      database.exec(
        readFileSync(
          new URL('../../database/local.sql', import.meta.url),
          'utf8',
        ),
      );
      database.exec('COMMIT');
    } catch (error) {
      database.exec('ROLLBACK');
      throw error;
    }
  }
  database.exec(`CREATE TABLE IF NOT EXISTS prize_rates (prize_id INTEGER PRIMARY KEY, basis_points INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS daily_releases (day TEXT PRIMARY KEY, release_minute INTEGER NOT NULL, prize_id INTEGER);
  `);
  if(!database.prepare('PRAGMA table_info(daily_releases)').all().some((c:any)=>c.name==='release_end'))
    database.exec('ALTER TABLE daily_releases ADD COLUMN release_end INTEGER NOT NULL DEFAULT 1020');
  function query(sql: string, args: any[] = []): any {
    const config = system.settings();
    if (config.simulation) {
      sql = sql.replace(
        /CURDATE\(\)/g,
        "'" + config.date.replace(/[^0-9-]/g, '') + "'",
      );
      sql = sql.replace(
        /CURRENT_TIMESTAMP/g,
        "'" + config.date.replace(/[^0-9-]/g, '') + " 12:00:00'",
      );
      sql = sql.replace(
        /NOW\(\)/g,
        "'" + config.date.replace(/[^0-9-]/g, '') + " 12:00:00'",
      );
    }
    const statement = database.prepare(
      sql
        .replace(/ FOR UPDATE/g, '')
        .replace(/INSERT IGNORE/g, 'INSERT OR IGNORE')
        .replace(/UPDATE IGNORE/g, 'UPDATE OR IGNORE')
        .replace(/CURDATE\(\)/g, "date('now','+8 hours')")
        .replace(/NOW\(\)/g, 'CURRENT_TIMESTAMP'),
    );
    if (statement.columns().length) return [statement.all(...args)];
    const result = statement.run(...args);
    return [
      {
        insertId: Number(result.lastInsertRowid),
        affectedRows: Number(result.changes),
      },
    ];
  }
  let queue = Promise.resolve();
  async function getConnection() {
    let release!: () => void;
    const previous = queue;
    queue = new Promise<void>((resolve) => {
      release = resolve;
    });
    await previous;
    return {
      query,
      release,
      beginTransaction: () => database.exec('BEGIN IMMEDIATE'),
      commit: () => database.exec('COMMIT'),
      rollback: () => database.exec('ROLLBACK'),
    };
  }
  return {
    getConnection,
    async query(sql: string, args: any[] = []) {
      const c = await getConnection();
      try {
        return query(sql, args);
      } finally {
        c.release();
      }
    },
  };
}
