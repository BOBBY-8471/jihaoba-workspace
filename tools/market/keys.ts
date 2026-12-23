import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { parseEnv } from 'node:util'
import type { KeyResult, KeyStatus } from './types.ts'

export class KeyError extends Error {
  status: number
  constructor(message: string, status = 400) {
    super(message)
    this.status = status
  }
}

const localFile = join(
  process.env.LOCALAPPDATA || join(homedir(), '.local', 'share'),
  'Jihaoba',
  'Developer',
  'deepseek-key.dpapi',
)

// Run only a fixed DPAPI operation. Neither plaintext nor encrypted bytes ever become
// command-line arguments, a script on disk, or part of a returned error message.
function protect(data: Buffer, operation: 'Protect' | 'Unprotect'): Promise<Buffer> {
  const exe = join(
    process.env.SystemRoot || 'C:\\Windows',
    'System32',
    'WindowsPowerShell',
    'v1.0',
    'powershell.exe',
  )
  const script = [
    "$ErrorActionPreference='Stop'",
    'Add-Type -AssemblyName System.Security',
    '$m = New-Object System.IO.MemoryStream',
    '[Console]::OpenStandardInput().CopyTo($m)',
    '$b = [System.Security.Cryptography.ProtectedData]::' +
      operation +
      '($m.ToArray(), $null, [System.Security.Cryptography.DataProtectionScope]::CurrentUser)',
    '[Console]::OpenStandardOutput().Write($b, 0, $b.Length)',
  ].join(';')
  return new Promise((accept, reject) => {
    const child = execFile(
      exe,
      ['-NoProfile', '-NoLogo', '-NonInteractive', '-Command', script],
      { windowsHide: true, encoding: 'buffer', timeout: 9000, maxBuffer: 16384 },
      (err, out) => {
        if (err || !out?.length) reject(new KeyError('Windows 无法处理本机密钥，请检查当前用户权限。', 500))
        else accept(out)
      },
    )
    child.stdin?.on('error', () => {})
    child.stdin?.end(data)
  })
}

function fallback() {
  const env = process.env.JHB_DEEPSEEK_API_KEY?.trim() || process.env.DEEPSEEK_API_KEY?.trim()
  if (env) return { source: 'environment' as const, value: env }
  try {
    const value = parseEnv(readFileSync(resolve('.env.local'), 'utf8')).JHB_DEEPSEEK_API_KEY?.trim()
    if (value) return { source: 'dotenv' as const, value }
  } catch {
    // A dotenv file is optional.
  }
}

function validateKey(raw: unknown) {
  if (typeof raw !== 'string' || !/^sk-[A-Za-z0-9_.-]{12,250}$/.test(raw.trim()))
    throw new KeyError('请粘贴完整的 DeepSeek API Key，以 sk- 开头，不含空格或 Bearer 前缀。')
  return raw.trim()
}

function serviceFailure(status: number) {
  const messages: Record<number, string> = {
    400: 'DeepSeek 未接受测试请求，请检查模型配置。',
    401: '密钥无效或已失效，请核对后重试。',
    402: 'DeepSeek 账户余额不足，请检查账户余额。',
    403: '该密钥没有访问权限，请检查 DeepSeek 账户权限。',
    404: 'DeepSeek 未找到对应模型或接口。',
    422: 'DeepSeek 未接受测试参数，请检查模型配置。',
    429: '请求过于频繁，请稍后再试。',
    503: 'DeepSeek 服务繁忙，请稍后再试。',
  }
  return new KeyError((messages[status] ?? 'DeepSeek 服务暂时不可用。') + '（HTTP ' + status + '）', 502)
}

// No configurable URLs, no redirects, no user prompts or business data in connection tests.
async function probe(key: string, model: string, message: boolean): Promise<Omit<KeyResult, 'status'>> {
  const start = Date.now()
  const signal = AbortSignal.timeout(message ? 25000 : 10000)
  try {
    const response = await fetch(
      message ? 'https://api.deepseek.com/anthropic/v1/messages' : 'https://api.deepseek.com/models',
      {
        signal,
        redirect: 'error',
        ...(message
          ? {
              method: 'POST',
              headers: {
                'x-api-key': key,
                'anthropic-version': '2023-06-01',
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({
                model,
                max_tokens: 16,
                thinking: { type: 'disabled' },
                messages: [{ role: 'user', content: '只回复大写英文字母 OK。' }],
              }),
            }
          : { headers: { Authorization: 'Bearer ' + key } }),
      },
    )
    if (!response.ok) {
      await response.body?.cancel().catch(() => {})
      throw serviceFailure(response.status)
    }
    const data = await response.json()
    const ms = Date.now() - start
    if (
      !message &&
      Array.isArray(data?.data) &&
      data.data.every((row: { id?: unknown }) => typeof row?.id === 'string')
    )
      return { ms, listed: data.data.some((row: { id: string }) => row.id === model) }
    if (message && Array.isArray(data?.content)) {
      const text = data.content.find((p: { type?: unknown }) => p?.type === 'text')?.text
      if (typeof text === 'string' && text.trim()) {
        const input = data.usage?.input_tokens,
          output = data.usage?.output_tokens
        const tokens =
          Number.isSafeInteger(input) && Number.isSafeInteger(output) ? input + output : undefined
        return { ms, replyOK: text.trim() === 'OK', tokens }
      }
    }
    throw new KeyError('DeepSeek 返回的数据不完整，未能确认测试结果。', 502)
  } catch (error) {
    if (error instanceof KeyError) throw error
    if (signal.aborted) throw new KeyError('连接 DeepSeek 超时，请检查网络后重试。', 504)
    throw new KeyError('无法连接 DeepSeek，请检查本机网络及服务状态。', 502)
  }
}

export function createKeyStore(file = localFile, external = fallback) {
  function current() {
    const configured = external()
    if (configured?.source === 'environment') return configured
    if (process.platform === 'win32' && existsSync(file)) return { source: 'windows' as const }
    return configured ?? { source: 'none' as const }
  }
  function status(): KeyStatus {
    const { source } = current()
    return {
      key: source !== 'none',
      keySource: source,
      canStoreKey: process.platform === 'win32' && source !== 'environment',
    }
  }
  async function load() {
    const saved = current()
    if (saved.source !== 'windows') return 'value' in saved ? saved.value : undefined
    try {
      const bytes = await protect(await readFile(file), 'Unprotect')
      try {
        return validateKey(bytes.toString('utf8'))
      } finally {
        bytes.fill(0)
      }
    } catch {
      throw new KeyError('无法读取本机密钥，请使用保存时的 Windows 账户或重新配置密钥。', 500)
    }
  }
  async function write(key: string) {
    const bytes = Buffer.from(key)
    const temp = file + '.' + randomUUID()
    try {
      const encrypted = await protect(bytes, 'Protect')
      await mkdir(dirname(file), { recursive: true })
      await writeFile(temp, encrypted, { flag: 'wx', mode: 0o600 })
      await rename(temp, file)
    } catch {
      await unlink(temp).catch(() => {})
      throw new KeyError('无法加密保存密钥，请检查当前 Windows 用户及本机目录权限。', 500)
    } finally {
      bytes.fill(0)
    }
  }
  let busy = false
  async function manage(input: unknown, model: string): Promise<KeyResult> {
    if (busy) throw new KeyError('已有一个密钥操作正在进行，请稍后再试。', 409)
    if (
      !input ||
      typeof input !== 'object' ||
      Array.isArray(input) ||
      Object.keys(input).some((k) => !['action', 'key', 'confirm'].includes(k))
    )
      throw new KeyError('密钥操作参数不正确。')
    const { action, key, confirm } = input as { action?: unknown; key?: unknown; confirm?: unknown }
    const previous = status()
    busy = true
    try {
      if (action === 'remove' && confirm === true && previous.keySource === 'windows') {
        await unlink(file).catch(() => {
          throw new KeyError('无法移除本机密钥，请检查目录权限。', 500)
        })
        return { status: status() }
      }
      if (action === 'save' || action === 'checkSave') {
        if (!previous.canStoreKey) throw new KeyError('请在服务端维护当前密钥。', 409)
        if (previous.key && (confirm !== true || action !== 'checkSave'))
          throw new KeyError('更换密钥需要先验证新密钥。', 409)
        const next = validateKey(key)
        const result = action === 'checkSave' ? await probe(next, model, false) : {}
        if (status().keySource !== previous.keySource)
          throw new KeyError('密钥来源已变化，请刷新后再操作。', 409)
        await write(next)
        return { status: status(), ...result }
      }
      if (action === 'check' || (action === 'message' && confirm === true)) {
        if (key !== undefined) throw new KeyError('请先保存密钥。')
        const existing = await load()
        if (!existing) throw new KeyError('请先添加 DeepSeek API Key。')
        const result = await probe(existing, model, action === 'message')
        return { status: status(), ...result }
      }
      throw new KeyError('请确认本次密钥操作。')
    } finally {
      busy = false
    }
  }
  return { status, load, manage }
}

export const deepSeekKeys = createKeyStore()
