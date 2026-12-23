// The loopback service and portable build run the same pure scheduler. The SQLite
// snapshot and all uploaded blobs are committed atomically with a revision check.
import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { seed, upgrade } from '../src/seed.ts'
import { verifySnapshot, references, MAX_BACKUP_SIZE } from '../src/backup.ts'
import { heartbeat, needsHeartbeat } from '../src/planner.ts'
const home = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '.local')
export function workspace(origin, file = process.env.JHB_DB || path.join(home, 'scheduler.sqlite')) {
  mkdirSync(path.dirname(file), { recursive: true })
  const sql = new DatabaseSync(file)
  sql.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=3000;
     CREATE TABLE IF NOT EXISTS workspace(id INTEGER PRIMARY KEY,rev INTEGER NOT NULL,data TEXT NOT NULL);
     CREATE TABLE IF NOT EXISTS files(id TEXT PRIMARY KEY,mime TEXT NOT NULL,data BLOB NOT NULL)`)
  const read = sql.prepare('SELECT data FROM workspace WHERE id=1')
  const head = sql.prepare('SELECT rev FROM workspace WHERE id=1')
  const put = sql.prepare('INSERT OR REPLACE INTO workspace(id,rev,data) VALUES(1,?,?)')
  const putFile = sql.prepare('INSERT INTO files(id,mime,data) VALUES(?,?,?)')
  const getFile = sql.prepare('SELECT mime,data FROM files WHERE id=?')
  const hasFile = sql.prepare('SELECT 1 FROM files WHERE id=?')
  let cache, packed
  function readCurrent() {
    const rev = head.get()?.rev || 0
    if (cache && cache.rev === rev) return cache
    const data = read.get()?.data
    cache = data ? upgrade(JSON.parse(data)) : seed()
    packed = undefined
    if (!data) put.run(cache.rev, JSON.stringify(cache))
    return cache
  }
  function write(data, rev, files = [], wipe = false) {
    sql.exec('BEGIN IMMEDIATE')
    try {
      if ((head.get()?.rev || 0) !== rev) {
        sql.exec('ROLLBACK')
        cache = undefined
        return false
      }
      data.rev = rev + 1
      if (wipe) sql.exec('DELETE FROM files')
      for (const [id, mime, bytes] of files) putFile.run(id, mime, bytes)
      for (const id of references(data)) if (!hasFile.get(id)) throw Error('缺少附件')
      put.run(data.rev, JSON.stringify(data))
      sql.exec('COMMIT')
      cache = data
      packed = undefined
      return true
    } catch (e) {
      sql.exec('ROLLBACK')
      cache = undefined
      throw e
    }
  }
  readCurrent()
  function run() {
    try {
      const data = readCurrent(),
        now = Date.now(),
        rev = data.rev
      if (needsHeartbeat(data, now) && heartbeat(data, now)) write(data, rev)
    } catch (e) {
      cache = undefined
      console.error('调度未完成', e.message)
    }
  }
  run()
  const clock = setInterval(run, 1000)
  const close = () => {
    clearInterval(clock)
    sql.close()
  }
  async function api(req, res, pathname) {
    const reject = (code, message) => {
      res.writeHead(code, { 'Content-Type': 'text/plain; charset=utf-8' }).end(message)
    }
    if (
      req.headers.host !== new URL(origin).host ||
      (req.headers.origin && req.headers.origin !== origin) ||
      req.headers['x-jhb-local'] !== 'workspace'
    )
      return reject(403, '仅支持本机工作台')
    if (req.method === 'GET' && pathname === '/api/workspace') {
      const data = readCurrent()
      res.setHeader('ETag', '"' + data.rev + '"')
      if (req.headers['if-none-match'] === '"' + data.rev + '"') return res.writeHead(304).end()
      packed ??= gzipSync(JSON.stringify(data), { level: 2 })
      res
        .writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Encoding': 'gzip' })
        .end(packed)
      return
    }
    if (req.method === 'GET' && /^\/api\/files\/[a-f0-9-]{36}$/i.test(pathname)) {
      const f = getFile.get(pathname.split('/').at(-1))
      if (!f) return reject(404, '附件不存在')
      res.writeHead(200, { 'Content-Type': f.mime, 'Content-Disposition': 'attachment' }).end(f.data)
      return
    }
    if (req.method !== 'POST' || pathname !== '/api/workspace') return reject(404, '未知操作')
    const length = Number(req.headers['content-length'])
    if (!Number.isFinite(length) || length > MAX_BACKUP_SIZE + 16 * 1024 ** 2)
      return reject(413, '提交数据过大')
    const rev = Number(req.headers['x-jhb-rev'])
    if (rev !== readCurrent().rev) return reject(409, '已有新记录')
    try {
      const body = await new Response(req, {
        headers: { 'Content-Type': req.headers['content-type'] },
      }).formData()
      const data = JSON.parse(await body.get('workspace').text())
      data.editRev = (readCurrent().editRev ?? 0) + 1
      verifySnapshot(data)
      const files = [],
        wanted = new Set(references(data))
      for (const [id, f] of body.entries()) {
        if (id === 'workspace') continue
        if (
          !/^[a-f0-9-]{36}$/i.test(id) ||
          (!wanted.has(id) &&
            (!['image/webp', 'image/png', 'image/jpeg'].includes(f.type) ||
              f.size > 8 * 1024 ** 2 ||
              req.headers['x-jhb-replace'] === 'yes')) ||
          f.size > 80 * 1024 ** 2 ||
          !f.arrayBuffer
        )
          throw Error('附件无效')
        const mime = /^[a-z0-9.+-]+\/[a-z0-9.+-]+$/i.test(f.type) ? f.type : 'application/octet-stream'
        files.push([id, mime, new Uint8Array(await f.arrayBuffer())])
      }
      if (!write(data, rev, files, req.headers['x-jhb-replace'] === 'yes')) return reject(409, '已有新记录')
      res
        .writeHead(200, { 'Content-Type': 'application/json' })
        .end(JSON.stringify({ rev: data.rev, editRev: data.editRev }))
    } catch (e) {
      console.warn('保存失败', e.message)
      return reject(400, '工作区校验或写入失败，已保留原数据')
    }
  }
  return { api, close }
}
