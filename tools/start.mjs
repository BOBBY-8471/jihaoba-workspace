import http from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { readFileSync, writeFileSync, unlinkSync, watchFile, unwatchFile } from 'node:fs'
import { setTimeout as wait } from 'node:timers/promises'
import { randomUUID } from 'node:crypto'

const here = path.dirname(fileURLToPath(import.meta.url))
const dist = path.resolve(here, '../dist')
const host = '127.0.0.1'
const port = Number(process.env.JHB_PORT || 5188)
const origin = 'http://' + host + ':' + port
// A stop request is scoped to this database, port and particular startup.
// No shutdown route is exposed to browsers. A stale request cannot stop a later run.
const database = path.resolve(process.env.JHB_DB || path.resolve(here, '../.local/scheduler.sqlite'))
const marker = database + '.' + port + '.run'
const request = marker + '.stop'
function markerText(file) {
  try {
    return readFileSync(file, 'utf8')
  } catch (e) {
    if (e.code === 'ENOENT') return ''
    throw e
  }
}
if (process.argv.includes('--stop')) {
  const id = markerText(marker)
  if (!id) {
    console.log('此目录下的调度服务未运行。')
    process.exit(0)
  }
  writeFileSync(request, id)
  for (let i = 0; i < 70; i++) {
    await wait(100)
    if (markerText(marker) !== id) {
      console.log('本机调度服务已停止，工作区数据已保留。')
      process.exit(0)
    }
  }
  console.error('未收到停止确认。请检查本目录的服务窗口，或稍后重试。')
  process.exit(1)
}
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.txt': 'text/plain; charset=utf-8',
}
await stat(path.join(dist, 'index.html'))
const { workspace } = await import('./local.mjs')
let local
const server = http.createServer(async (req, res) => {
  try {
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Jihaoba', 'local')
    res.setHeader('X-Jihaoba-Version', '2.0.0')
    if (req.headers.host !== host + ':' + port) {
      res.writeHead(403).end()
      return
    }
    if (req.url.startsWith('/api/')) return await local.api(req, res, new URL(req.url, origin).pathname)
    if (!['GET', 'HEAD'].includes(req.method)) {
      res.writeHead(405).end()
      return
    }
    const pathname = decodeURIComponent(new URL(req.url, origin).pathname)
    if (pathname === '/' || pathname === '/index.html' || /^\/(work|admin|dev)(\/[^.]*)?$/.test(pathname)) {
      res.setHeader('Content-Type', mime['.html'])
      res.end(
        (await readFile(path.join(dist, 'index.html'), 'utf8')).replace(
          '<head>',
          '<head><meta name="jhb-mode" content="scheduler">',
        ),
      )
      return
    }
    const abs = path.resolve(dist, '.' + pathname)
    if (!abs.startsWith(dist + path.sep) || !mime[path.extname(abs)] || !(await stat(abs)).isFile()) {
      res.writeHead(404).end()
      return
    }
    res.setHeader('Content-Type', mime[path.extname(abs)])
    if (pathname.startsWith('/assets/')) res.setHeader('Cache-Control', 'public,max-age=31536000,immutable')
    res.end(await readFile(abs))
  } catch {
    res.writeHead(404).end()
  }
})
function open() {
  if (!process.argv.includes('--open')) return
  if (process.platform === 'win32')
    spawn('explorer.exe', [origin], { windowsHide: true, stdio: 'ignore', detached: true }).unref()
  else
    spawn(process.platform === 'darwin' ? 'open' : 'xdg-open', [origin], {
      stdio: 'ignore',
      detached: true,
    }).unref()
}
server.on('error', async (error) => {
  if (error.code === 'EADDRINUSE') {
    try {
      const r = await fetch(origin, { signal: AbortSignal.timeout(1200) })
      if (r.headers.get('X-Jihaoba') === 'local') {
        if (r.headers.get('X-Jihaoba-Version') !== '2.0.0') {
          console.log(
            '已有早期版本正在运行。请先关闭原版服务窗口，重新启动后才能使用全部新版功能。已有数据将保留。',
          )
          process.exitCode = 1
          return
        }
        open()
        return
      }
    } catch {}
  }
  console.error('启动失败，请检查端口 ' + port + ' 或使用离线版。', error.message)
  process.exitCode = 1
})
server.listen(port, host, () => {
  local = workspace(origin, database)
  const id = randomUUID()
  writeFileSync(marker, id)
  function shutdown() {
    if (server.listening) server.close()
  }
  watchFile(request, { interval: 500, persistent: false }, () => {
    if (markerText(request) === id) shutdown()
  })
  process.once('SIGINT', shutdown)
  process.once('SIGTERM', shutdown)
  server.on('close', () => {
    unwatchFile(request)
    local.close()
    for (const file of [request, marker]) {
      if (markerText(file) === id) unlinkSync(file)
    }
    console.log('本机调度服务已停止。')
  })
  console.log(
    '吉号吧工作台已就绪　' +
      origin +
      '\n本机调度服务已启动。关闭网页后仍会处理任务，请保留此窗口。按 Ctrl+C 或双击停止脚本结束调度。',
  )
  open()
})
