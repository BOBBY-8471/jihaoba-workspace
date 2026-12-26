import { spawn } from 'node:child_process'
import { closeSync, existsSync, openSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'

const root = fileURLToPath(new URL('../', import.meta.url))
process.chdir(root)
const port = process.env.JHB_HARNESS_PORT || '4183'
const health = 'http://127.0.0.1:'+port+'/api/health'

async function ready() {
  const response = await fetch(health, {
    redirect: 'manual',
    signal: AbortSignal.timeout(1000)
  }).catch(() => null)
  if (!response) return false
  const status = await response.json().catch(() => null)
  if (response.ok && status?.app === 'jihaoba-workbench' && status.harness === 'codex-cli' && status.ok) return true
  throw new Error('本机端口 '+port+' 正被其他服务使用，请释放该端口后重试。')
}

async function launch() {
  if (Number(process.versions.node.split('.')[0]) < 24) throw new Error('请安装 Node.js 24 或更高版本。')
  if (await ready()) return
  if (!existsSync('dist/index.html') || !existsSync('node_modules/express')) {
    throw new Error('缺少运行文件。请在工作台目录依次执行 npm ci 和 npm run build。')
  }
  const log = openSync('workbench-harness.log', 'a')
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.ts'], {
    cwd: root, detached: true, windowsHide: true, stdio: ['ignore', log, log],
    env: { ...process.env, JHB_HARNESS_PORT: port }
  })
  closeSync(log)
  let failure
  child.once('error', err => { failure = err })
  child.unref()
  for (let attempt = 0; attempt < 60; attempt++) {
    await delay(250)
    if (await ready()) return
    if (failure) throw failure
    if (child.exitCode !== null) break
  }
  throw new Error('工作台启动失败，请查看工作台目录中的 workbench-harness.log。')
}

launch().catch(err => {
  console.error(err.message)
  process.exitCode = 1
})
