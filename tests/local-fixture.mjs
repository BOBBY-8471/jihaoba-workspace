import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { createServer } from 'node:net'
import { spawn } from 'node:child_process'
import { setTimeout as wait } from 'node:timers/promises'
export const headers = { 'X-Jhb-Local': 'workspace' }
export async function fixture(cwd = process.cwd()) {
  const dir = await mkdtemp(join(tmpdir(), 'jihaoba-test-'))
  const file = join(dir, 'test.sqlite')
  let srv,
    base,
    log = ''
  async function start() {
    const probe = createServer()
    probe.listen(0, '127.0.0.1')
    await once(probe, 'listening')
    const port = probe.address().port
    probe.close()
    await once(probe, 'close')
    base = 'http://127.0.0.1:' + port + '/'
    srv = spawn(process.execPath, ['--experimental-strip-types', 'tools/start.mjs'], {
      cwd,
      windowsHide: true,
      env: { ...process.env, JHB_DB: file, JHB_PORT: String(port) },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    for (const stream of [srv.stdout, srv.stderr]) stream.on('data', (s) => (log += s.toString()))
    for (let i = 0; i < 100; i++) {
      if (srv.exitCode !== null) break
      try {
        const res = await fetch(base)
        if (res.ok && (await res.text()).includes('name="jhb-mode"')) return base
      } catch {}
      await wait(80)
    }
    throw Error('本机测试服务未启动 ' + log)
  }
  async function stop() {
    if (srv && srv.exitCode === null && srv.signalCode === null) {
      const exit = once(srv, 'exit')
      srv.kill()
      await exit
    }
  }
  async function close() {
    await stop()
    if (dir.startsWith(join(tmpdir(), 'jihaoba-test-')))
      await rm(dir, { recursive: true, force: true, maxRetries: 4, retryDelay: 200 })
  }
  async function read() {
    const r = await fetch(base + 'api/workspace', { headers })
    if (!r.ok) throw Error('读取工作区失败 ' + r.status)
    return r.json()
  }
  async function send(data, attachments = [], rev = data.rev, replace = false) {
    const body = new FormData()
    body.append('workspace', new Blob([JSON.stringify(data)], { type: 'application/json' }), 'workspace.json')
    for (const [key, f] of attachments) body.append(key, f, key)
    return fetch(base + 'api/workspace', {
      method: 'POST',
      headers: { ...headers, 'X-Jhb-Rev': String(rev), 'X-Jhb-Replace': replace ? 'yes' : 'no' },
      body,
    })
  }
  async function change(recipe) {
    for (let i = 0; i < 10; i++) {
      const d = await read()
      const result = recipe(d)
      const r = await send(d)
      if (r.status === 409) continue
      if (!r.ok) throw Error('不能准备测试数据 ' + r.status + ' ' + (await r.text()) + ' ' + log)
      return result
    }
    throw Error('版本冲突')
  }
  try {
    await start()
  } catch (e) {
    await close()
    throw e
  }
  return {
    get base() {
      return base
    },
    get log() {
      return log
    },
    file,
    start,
    stop,
    close,
    read,
    send,
    change,
  }
}
