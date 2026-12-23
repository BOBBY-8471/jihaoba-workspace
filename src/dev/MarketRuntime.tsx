import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  ArrowUpRight,
  ChevronRight,
  Cpu,
  Terminal,
  CircleCheck,
  KeyRound,
  LoaderCircle,
  ShieldCheck,
  PlugZap,
  Send,
} from 'lucide-react'
import { rootPath, marketPage } from '../../tools/market/types.ts'
import type { KeyAction, KeyResult, KeyStatus, RuntimeInfo } from '../../tools/market/types.ts'
import { Dialog } from './ui.tsx'

const offline = '本机采集服务未连接。请用「启动开发者后台.cmd」打开预览。'
export async function request(path: string, body?: unknown, signal?: AbortSignal) {
  if (location.protocol === 'file:') throw Error(offline)
  const res = await fetch(rootPath + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'X-Jhb-Market': 'dev', ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal,
    cache: 'no-store',
    redirect: 'error',
  }).catch(() => {
    throw Error(offline)
  })
  if (!res.ok) throw Error((await res.json().catch(() => ({}))).error || offline)
  return res
}
export async function api<T>(path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const res = await request(path, body, signal)
  if (!res.headers.get('Content-Type')?.includes('application/json')) throw Error(offline)
  return res.json()
}
export function MarketLink({ primary = false }: { primary?: boolean }) {
  return (
    <Link className={'dv-btn' + (primary ? ' dv-primary' : '')} to={marketPage}>
      <Terminal />
      市场情报实跑
    </Link>
  )
}
const sourceLabels = {
  windows: '当前 Windows 用户 · 已加密',
  environment: '服务进程环境变量',
  dotenv: '项目 .env.local',
  none: '未添加密钥',
}
function successText(action: KeyAction, result: KeyResult, model: string) {
  if (action === 'remove') return '已移除本机密钥。' + (result.status.key ? '已恢复使用服务端配置。' : '')
  if (action === 'save') return '密钥已加密保存，尚未测试连接。'
  if (action === 'message')
    return (
      (result.replyOK ? '模型已回复 OK' : '已收到模型回复，内容与预期的 OK 不同') +
      (result.tokens === undefined ? '' : ' · ' + result.tokens + ' Token') +
      ' · ' +
      result.ms +
      ' ms'
    )
  return (
    (action === 'checkSave' ? '密钥已加密保存。' : '') +
    '认证通过，' +
    (result.listed ? '模型列表包含 ' + model : '模型列表中未找到 ' + model) +
    ' · ' +
    result.ms +
    ' ms'
  )
}

type SetupProps = {
  runtime?: RuntimeInfo
  close: () => void
  changed: (next: KeyStatus) => void
  showMarket?: boolean
}
export function RuntimeSetup({ runtime, close, changed, showMarket }: SetupProps) {
  const input = useRef<HTMLInputElement>(null)
  const [mode, setMode] = useState<'main' | 'change' | 'message' | 'remove'>('main')
  const [hasInput, setInput] = useState(false)
  const [busy, setBusy] = useState<KeyAction>()
  const [notice, setNotice] = useState<{ text: string; kind: 'success' | 'error' | 'warning' }>()
  const entering = runtime?.canStoreKey && (!runtime.key || mode === 'change')
  function switchTo(next: typeof mode) {
    setNotice(undefined)
    setMode(next)
    setInput(false)
    if (input.current) input.current.value = ''
  }
  async function run(action: KeyAction) {
    if (!runtime || busy) return
    const saving = action === 'save' || action === 'checkSave'
    if (saving && !input.current?.value.trim()) return
    setBusy(action)
    setNotice(undefined)
    try {
      const result = await api<KeyResult>('key', {
        action,
        key: saving ? input.current?.value.trim() : undefined,
        confirm: mode === 'remove' || mode === 'message' || mode === 'change',
      })
      switchTo('main')
      changed(result.status)
      setNotice({
        text: successText(action, result, runtime.model),
        kind: result.listed === false || result.replyOK === false ? 'warning' : 'success',
      })
    } catch (e) {
      if (mode === 'message') setMode('main')
      setNotice({
        text: (e as Error).message + (saving ? (runtime.key ? ' 原密钥未更换。' : ' 密钥未保存。') : ''),
        kind: 'error',
      })
    } finally {
      setBusy(undefined)
    }
  }
  const dismiss = () => {
    if (busy) return
    if (input.current) input.current.value = ''
    close()
  }
  return (
    <Dialog title="DeepSeek 密钥与连接测试" close={dismiss} wide>
      <div className="dv-form-body mi-setup">
        {!runtime ? (
          <p>{offline}</p>
        ) : (
          <>
            <div className="mi-key-head">
              <span className="mi-icon">
                <KeyRound />
              </span>
              <div>
                <h3>市场情报专员 · {runtime.model}</h3>
                <span>{sourceLabels[runtime.keySource]}</span>
              </div>
              {runtime.key && mode === 'main' && runtime.canStoreKey && (
                <button className="dv-link" disabled={!!busy} onClick={() => switchTo('change')}>
                  更换密钥
                </button>
              )}
            </div>
            {entering ? (
              <form
                className="mi-key-entry"
                autoComplete="off"
                onSubmit={(e) => {
                  e.preventDefault()
                  void run('checkSave')
                }}
              >
                <div className="dv-field">
                  <div className="dv-between">
                    <label htmlFor="mi-deepseek-key">DeepSeek API Key</label>
                    <a
                      className="dv-link"
                      href="https://platform.deepseek.com/api_keys"
                      target="_blank"
                      rel="noreferrer"
                    >
                      获取密钥 <ArrowUpRight />
                    </a>
                  </div>
                  <input
                    id="mi-deepseek-key"
                    autoFocus
                    type="password"
                    autoComplete="new-password"
                    ref={input}
                    disabled={!!busy}
                    required
                    maxLength={256}
                    spellCheck={false}
                    autoCapitalize="none"
                    placeholder="粘贴 sk- 开头的密钥"
                    aria-describedby="mi-key-hint"
                    onChange={(e) => {
                      setInput(!!e.target.value.trim())
                      setNotice(undefined)
                    }}
                  />
                </div>
                <p className="mi-key-hint" id="mi-key-hint">
                  <ShieldCheck />
                  仅在本机加密保存，不写入浏览器存储或调试记录。
                </p>
                <p>
                  测试时只向 DeepSeek 请求模型列表，不生成内容。
                  {runtime.key ? '验证通过后才会替换当前配置。' : '保存后即可试发消息或运行 Agent。'}
                </p>
                <div className="dv-actions">
                  {runtime.key ? (
                    <button
                      className="dv-btn"
                      type="button"
                      disabled={!!busy}
                      onClick={() => switchTo('main')}
                    >
                      取消
                    </button>
                  ) : (
                    <button
                      className="dv-btn"
                      type="button"
                      disabled={!!busy || !hasInput}
                      onClick={() => run('save')}
                    >
                      仅保存
                    </button>
                  )}
                  <button className="dv-btn dv-primary" type="submit" disabled={!!busy || !hasInput}>
                    {busy ? <LoaderCircle className="dv-spin" /> : <PlugZap />}
                    {busy
                      ? busy === 'save'
                        ? '保存中…'
                        : '测试中…'
                      : runtime.key
                        ? '测试并替换'
                        : '测试并保存'}
                  </button>
                </div>
              </form>
            ) : mode === 'message' || mode === 'remove' ? (
              <div className="mi-key-entry">
                <p className="dv-note">
                  {mode === 'remove'
                    ? '确认移除保存在当前 Windows 用户下的密钥？此操作不会注销 DeepSeek 平台上的密钥，也不会修改环境变量或 .env.local。'
                    : '将向 ' +
                      runtime.model +
                      ' 发送一次“只回复大写英文字母 OK。”，最多输出 16 Token，可能产生少量模型费用。不会搜索网页或发送业务数据。'}
                </p>
                <div className="dv-actions">
                  <button className="dv-btn" disabled={!!busy} onClick={() => switchTo('main')}>
                    取消
                  </button>
                  <button
                    className={'dv-btn ' + (mode === 'remove' ? 'dv-stop' : 'dv-primary')}
                    disabled={!!busy}
                    onClick={() => run(mode)}
                  >
                    {busy && <LoaderCircle className="dv-spin" />}
                    {busy ? '处理中…' : mode === 'remove' ? '确认移除' : '确认发送一次'}
                  </button>
                </div>
              </div>
            ) : runtime.key ? (
              <div className="mi-key-entry">
                <p>测试连接只校验密钥和模型列表。试发消息会实际调用模型，可能产生少量费用。</p>
                <div className="dv-actions">
                  {runtime.keySource === 'windows' && (
                    <button
                      className="dv-text dv-danger"
                      disabled={!!busy}
                      onClick={() => switchTo('remove')}
                    >
                      移除密钥
                    </button>
                  )}
                  <button className="dv-btn" disabled={!!busy} onClick={() => switchTo('message')}>
                    <Send />
                    试发消息
                  </button>
                  <button className="dv-btn dv-primary" disabled={!!busy} onClick={() => run('check')}>
                    {busy ? <LoaderCircle className="dv-spin" /> : <PlugZap />}
                    {busy ? '测试中…' : '测试连接'}
                  </button>
                </div>
              </div>
            ) : null}
            {notice && (
              <p
                className="mi-key-result"
                data-kind={notice.kind}
                role={notice.kind === 'error' ? 'alert' : 'status'}
              >
                {notice.text}
              </p>
            )}
            {!runtime.canStoreKey && (
              <p>
                {runtime.keySource === 'environment'
                  ? '当前使用服务进程的环境变量。更换时请修改对应的环境变量并重启本机预览。'
                  : '当前系统不支持 Windows 加密存储，请在服务端设置 JHB_DEEPSEEK_API_KEY。'}
              </p>
            )}
            {!runtime.installed && (
              <p>
                在项目根目录执行 <code>npm run market:setup</code> 安装独立运行环境，然后刷新。
              </p>
            )}
            <details className="mi-key-details">
              <summary>运行环境与采集工具</summary>
              <div className="mi-system">
                <span>执行引擎</span>
                <b>DeepSeek Harness {runtime.version}</b>
                <span>运行环境</span>
                <b>{runtime.installed ? 'Node ' + runtime.node + ' · 已安装' : '待安装'}</b>
                <span>全网检索</span>
                <b>web_search · web_fetch</b>
                <span>抖音</span>
                <b>douyin_search · douyin_detail</b>
                <span>小红书</span>
                <b>xiaohongshu_search · xiaohongshu_detail</b>
                <span>运行上限</span>
                <b>单轮搜索 · 每渠道最多 5 篇 · 180 秒</b>
              </div>
              <p>连接测试不包含全网检索和平台采集。运行 Agent 时模型、Search 和 Fetch 均可能产生费用。</p>
            </details>
          </>
        )}
      </div>
      <footer>
        <button className="dv-btn" disabled={!!busy} onClick={dismiss}>
          关闭配置
        </button>
        {showMarket && !busy && runtime?.key && runtime.installed && mode === 'main' && (
          <Link className="dv-btn dv-primary" to={marketPage}>
            进入实跑 <ChevronRight />
          </Link>
        )}
      </footer>
    </Dialog>
  )
}
export function RuntimeCard() {
  const [runtime, setRuntime] = useState<RuntimeInfo>()
  const [loading, setLoading] = useState(true)
  const [params, setParams] = useSearchParams()
  const open = params.has('deepseek')
  function show(value: boolean) {
    const next = new URLSearchParams(params)
    if (value) next.set('deepseek', '1')
    else next.delete('deepseek')
    setParams(next, { replace: true })
  }
  useEffect(() => {
    const controller = new AbortController()
    const refresh = () =>
      api<RuntimeInfo>('runtime', undefined, controller.signal)
        .then(setRuntime)
        .catch(() => {
          if (!controller.signal.aborted) setRuntime(undefined)
        })
        .finally(() => setLoading(false))
    void refresh()
    window.addEventListener('focus', refresh)
    return () => {
      controller.abort()
      window.removeEventListener('focus', refresh)
    }
  }, [])
  return (
    <section className="mi-runtime dv-panel">
      <div className="dv-line">
        <span className="mi-icon">
          <Cpu />
        </span>
        <div>
          <h2>
            DeepSeek Harness <small>市场情报实跑</small>
          </h2>
          <p>
            {runtime
              ? runtime.model + ' · Web Search / Fetch · Playwright'
              : loading
                ? '读取运行环境…'
                : '本机服务未连接'}
          </p>
        </div>
      </div>
      <div className="dv-actions">
        <button
          className={'dv-btn' + (runtime && !runtime.key ? ' dv-primary' : '')}
          disabled={loading}
          onClick={() => show(true)}
        >
          {runtime?.key ? <CircleCheck className="dv-good" /> : <KeyRound />}
          {runtime ? (runtime.key ? '管理密钥与测试' : '添加 API Key') : '运行配置'}
        </button>
        <Link className={'dv-btn' + (runtime?.key ? ' dv-primary' : '')} to={marketPage}>
          进入实跑
          <ChevronRight />
        </Link>
      </div>
      {open && !loading && (
        <RuntimeSetup
          runtime={runtime}
          close={() => show(false)}
          showMarket
          changed={(status) => setRuntime((prev) => prev && { ...prev, ...status })}
        />
      )}
    </section>
  )
}
