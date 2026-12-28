/* A small stand-in for Cloudflare D1, on Node's own SQLite. Used by the tests and by nothing else. */
import {DatabaseSync} from 'node:sqlite';
export function fakeD1() {
  const db = new DatabaseSync(':memory:');
  const st = (sql, args = []) => ({bind: (...a) => st(sql, a.map(x => x instanceof ArrayBuffer ? new Uint8Array(x) : x)), run: async () => go(sql, args), go: () => go(sql, args)});
  const go = (sql, args) => ({results: db.prepare(sql).all(...args)});
  return {prepare: sql => st(sql), batch: async l => { db.exec('BEGIN'); try { const r = l.map(s => s.go()); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } }};
}
