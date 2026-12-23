import { test } from 'node:test'
import assert from 'node:assert/strict'
import { setTimeout as wait } from 'node:timers/promises'
import { fixture, headers } from './local-fixture.mjs'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { readFile, writeFile } from 'node:fs/promises'
import { verifySnapshot } from '../src/backup.ts'
import { uid } from '../src/model.ts'
import { addIdea, planContent, hours } from '../src/planner.ts'
import { isActive, controlJob } from '../src/production.ts'
test('本机服务在无网页时执行，重启保留排期、附件和版本冲突保护', { timeout: 35000 }, async (t) => {
  const srv = await fixture()
  t.after(() => srv.close())
  const key = await srv.change((d) => {
    for (const r of Object.values(d.plan.rules)) r.enabled = false
    for (const j of d.jobs) if (isActive(j) && !j.paused) controlJob(d, j.id, 'pause')
    const idea = addIdea(d, 'mobile', '本机独立定时执行检验')
    const order = planContent(d, 'mobile', {
      ideaId: idea.id,
      start: Date.now() + 1000,
      due: Date.now() + hours,
      channels: [],
    })
    return order.master.id
  })
  // The browser is never opened and no API calls are made while the timer runs.
  await wait(3500)
  const during = await srv.read()
  assert.ok(during.jobs.find((j) => j.id === key).schedule.began)
  await srv.stop()
  await srv.start()
  await wait(5500)
  const d = await srv.read()
  assert.ok(d.jobs.find((j) => j.id === key).finished)
  verifySnapshot(d)
  const file = uid(),
    bytes = new Blob(['内部样例'], { type: 'text/plain' })
  d.sources[0].file = file
  d.sources[0].filename = '资料.txt'
  const response = await srv.send(d, [[file, bytes]])
  assert.equal(response.status, 200, srv.log)
  const rev = (await response.json()).rev
  assert.equal((await srv.send(d)).status, 409)
  const change = await srv.read()
  assert.equal(change.rev, rev)
  assert.equal(
    (await fetch(srv.base + 'api/workspace', { headers: { ...headers, 'If-None-Match': '"' + rev + '"' } }))
      .status,
    304,
  )
  change.sources[0].file = uid()
  assert.equal((await srv.send(change)).status, 400)
  assert.equal((await srv.read()).rev, rev)
  change.plan.rules.plate.caps.image = -1
  assert.equal((await srv.send(change)).status, 400)
  await srv.stop()
  await srv.start()
  const restored = await srv.read()
  assert.equal(restored.sources[0].file, file)
  assert.equal(await (await fetch(srv.base + 'api/files/' + file, { headers })).text(), '内部样例')
  assert.equal((await fetch(srv.base + 'api/workspace')).status, 403)
  verifySnapshot(restored)
})

test('停止脚本只结束目标工作区的本次启动，关闭后排期仍可读取', { timeout: 25000 }, async (t) => {
  const srv = await fixture()
  t.after(() => srv.close())
  const port = new URL(srv.base).port
  const marker = srv.file + '.' + port + '.run'
  const cli = (file) =>
    promisify(execFile)(process.execPath, ['tools/start.mjs', '--stop'], {
      env: { ...process.env, JHB_PORT: port, JHB_DB: file },
      windowsHide: true,
      timeout: 9200,
    })
  const id = await readFile(marker, 'utf8')
  await cli(srv.file + '.other')
  await writeFile(marker + '.stop', id + '-old')
  await wait(750)
  assert.equal(await readFile(marker, 'utf8'), id)
  const before = await srv.read()
  await cli(srv.file)
  await assert.rejects(readFile(marker), { code: 'ENOENT' })
  await assert.rejects(fetch(srv.base))
  await cli(srv.file)
  await srv.stop()
  await srv.start()
  const after = await srv.read()
  verifySnapshot(after)
  assert.ok(after.rev >= before.rev)
  assert.ok(before.jobs.length > 0 && before.jobs.every((j) => after.jobs.some((x) => x.id === j.id)))
})
