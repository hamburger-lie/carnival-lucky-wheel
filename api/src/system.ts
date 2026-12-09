import { DatabaseSync } from 'node:sqlite';
import { resolve } from 'node:path';
const database = new DatabaseSync(
  resolve(process.env.CARNIVAL_META_FILE || '../database/system.sqlite'),
);
database.exec(`
CREATE TABLE IF NOT EXISTS venue_gate(id INTEGER PRIMARY KEY, latitude REAL, longitude REAL, radius INTEGER, link TEXT, code TEXT, day TEXT);
CREATE TABLE IF NOT EXISTS journey_events(id INTEGER PRIMARY KEY AUTOINCREMENT,visitor TEXT NOT NULL,event TEXT NOT NULL,created TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS prize_images(id INTEGER PRIMARY KEY,url TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS prize_details(id INTEGER PRIMARY KEY,description TEXT);
CREATE TABLE IF NOT EXISTS excluded(phone TEXT PRIMARY KEY,reason TEXT);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,user_id INTEGER,role TEXT,expires INTEGER);
CREATE TABLE IF NOT EXISTS staff_passwords(user_id INTEGER PRIMARY KEY, salt TEXT NOT NULL, digest TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS login_attempts(phone TEXT PRIMARY KEY, failures INTEGER NOT NULL, until_ms INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS settings(id INTEGER PRIMARY KEY,data TEXT);
CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY AUTOINCREMENT,actor INTEGER,role TEXT,action TEXT,body TEXT,status INTEGER,created TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS paper(number TEXT PRIMARY KEY,kind TEXT,user_id INTEGER,record_id INTEGER);
CREATE TABLE IF NOT EXISTS followups(draw_id INTEGER PRIMARY KEY,note TEXT,status TEXT);
`);
export const system = {
  query(sql: string, args: any[] = []): any[] {
    return database.prepare(sql).all(...args);
  },
  run(sql: string, args: any[] = []) {
    return database.prepare(sql).run(...args);
  },
  settings() {
    return JSON.parse(
      (database.prepare('SELECT data FROM settings WHERE id=1').get() as any)
        ?.data ||
        '{"start":"2027-03-10","end":"2027-03-12","date":"2027-03-10","simulation":true}',
    );
  },
  saveSettings(value: any) {
    database
      .prepare('INSERT OR REPLACE INTO settings(id,data) VALUES (1,?)')
      .run(JSON.stringify(value));
  },
};
