import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import session from 'express-session'

const derive = promisify(scrypt)
const hash = (password, salt) => derive(password, salt, 64, { N: 32768, maxmem: 64 * 1024 * 1024 })

export function openAuthStorage(path, ttl) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
  const db = new DatabaseSync(path)
  db.exec(`
    PRAGMA busy_timeout = 5000;
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS accounts (
      id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL, password TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions (
      sid TEXT PRIMARY KEY, data TEXT NOT NULL, expires INTEGER NOT NULL, revoked INTEGER NOT NULL DEFAULT 0
    );
  `)
  db.prepare('INSERT OR IGNORE INTO settings VALUES (?, ?)').run('session-secret', randomBytes(48).toString('hex'))
  const getUser = id => db.prepare('SELECT id, email, name FROM accounts WHERE id = ?').get(id)
  const prune = () => db.prepare('DELETE FROM sessions WHERE expires < ?').run(Date.now() - ttl)
  prune()
  const timer = setInterval(prune, 60 * 60 * 1000).unref()

  class SqliteStore extends session.Store {
    execute(work, callback = () => {}) {
      let result
      try { result = work() } catch (error) { return callback(error) }
      callback(null, result)
    }
    get(sid, callback) {
      this.execute(() => {
        const row = db.prepare('SELECT data FROM sessions WHERE sid = ? AND expires > ? AND revoked = 0').get(sid, Date.now())
        return row ? JSON.parse(row.data) : null
      }, callback)
    }
    set(sid, data, callback) {
      this.execute(() => db.prepare(`
        INSERT INTO sessions (sid, data, expires) VALUES (?, ?, ?)
        ON CONFLICT(sid) DO UPDATE SET data = excluded.data, expires = excluded.expires
        WHERE sessions.revoked = 0
      `).run(sid, JSON.stringify(data), new Date(data.cookie.expires).getTime()), callback)
    }
    touch(sid, data, callback) {
      this.execute(() => db.prepare('UPDATE sessions SET expires = ? WHERE sid = ? AND revoked = 0')
        .run(new Date(data.cookie.expires).getTime(), sid), callback)
    }
    destroy(sid, callback) {
      this.execute(() => db.prepare(`
        INSERT INTO sessions (sid, data, expires, revoked) VALUES (?, '{}', ?, 1)
        ON CONFLICT(sid) DO UPDATE SET data = '{}', expires = excluded.expires, revoked = 1
      `).run(sid, Date.now()), callback)
    }
  }
  return {
    store: new SqliteStore(),
    secret: db.prepare('SELECT value FROM settings WHERE key = ?').get('session-secret').value,
    getUser,
    async register({ email, name, password }) {
      const salt = randomBytes(16).toString('hex')
      const key = await hash(password, salt)
      return db.prepare(`
        INSERT INTO accounts (id, email, name, password) VALUES (?, ?, ?, ?)
        ON CONFLICT(email) DO NOTHING RETURNING id, email, name
      `).get(randomUUID(), email, name, salt + ':' + key.toString('hex'))
    },
    async verify(email, password) {
      const row = db.prepare('SELECT * FROM accounts WHERE email = ?').get(email)
      const [salt, digest] = (row?.password ?? 'unregistered:' + '0'.repeat(128)).split(':')
      const key = await hash(password, salt)
      return timingSafeEqual(key, Buffer.from(digest, 'hex')) && row ? getUser(row.id) : false
    },
    close() {
      clearInterval(timer)
      db.close()
    }
  }
}
