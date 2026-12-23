import { useState } from 'react'
import { Boxes, Check, Image, Info, MessagesSquare, PenLine, Plus, Trash2, Video } from 'lucide-react'
import { isRunnable, kinds, styles, validateModel } from './catalog.ts'
import type { Model } from './catalog.ts'
import { useDev } from './state.tsx'
import { Dialog, Heading, Select } from './ui.tsx'
import { RuntimeCard } from './MarketRuntime.tsx'

const fresh = (): Model => ({
  id: crypto.randomUUID(),
  name: '',
  code: '',
  enabled: true,
  kind: '语言模型',
  style: '均衡',
  inputRate: 0,
  outputRate: 0,
})
const icons = [MessagesSquare, Image, Video]
type Kind = Model['kind']
function ModelEditor({ value, close }: { value: Model; close: () => void }) {
  const { data, update, message } = useDev()
  const edited = data.models.some((m) => m.id === value.id)
  const [draft, set] = useState(value)
  const [issue, show] = useState('')
  const [confirm, ask] = useState(false)
  const patch = (p: Partial<Model>) => {
    show('')
    set({ ...draft, ...p })
  }
  const { name, code, kind, enabled, style } = draft
  const text = kind === '语言模型'
  function save() {
    const m = { ...draft, code: code.trim(), name: name.trim(), inputRate: text ? draft.inputRate : 0 }
    const error = validateModel(m, data.models)
    if (error) {
      show(error)
      return
    }
    const models = edited ? data.models.map((old) => (old.id === m.id ? m : old)) : [...data.models, m]
    update({
      models,
      defaultId: !isRunnable(m) && m.id === data.defaultId ? models.find(isRunnable)!.id : data.defaultId,
    })
    close()
    message(edited ? '已更新模拟模型' : '已添加模拟模型')
  }
  function remove() {
    const models = data.models.filter((m) => m.id !== value.id)
    if (!models.some(isRunnable)) {
      show('请至少保留一个启用的语言模型用于调试。')
      return
    }
    update({ models, defaultId: data.defaultId === value.id ? models.find(isRunnable)!.id : data.defaultId })
    close()
    message('已删除配置，历史执行记录保留。')
  }
  function rate(field: 'inputRate' | 'outputRate', label: string) {
    return (
      <label className="dv-field">
        {label}
        <input
          type="number"
          min={0}
          max={100000}
          step="0.000001"
          required
          value={Number.isNaN(draft[field]) ? '' : draft[field]}
          onChange={(e) => patch({ [field]: e.target.valueAsNumber })}
        />
      </label>
    )
  }
  return (
    <Dialog title={confirm ? '删除模型配置' : edited ? '编辑模型' : '添加模型'} close={close}>
      {confirm ? (
        <>
          <div className="dv-form-body">
            <p>确定删除「{value.name}」的本地配置吗？历史执行快照仍会保留。</p>
            {value.id === data.defaultId && (
              <p className="dv-muted">删除后将自动选择其他可用的语言模型作为默认模型。</p>
            )}
            {issue && (
              <p role="alert" className="dv-alert">
                {issue}
              </p>
            )}
          </div>
          <footer>
            <button
              className="dv-btn"
              onClick={() => {
                ask(false)
                show('')
              }}
            >
              取消
            </button>
            <button className="dv-btn dv-stop" onClick={remove}>
              确认删除
            </button>
          </footer>
        </>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            save()
          }}
        >
          <div className="dv-form-body">
            <label className="dv-field">
              模型类型
              <Select
                aria-label="模型类型"
                value={kind}
                onChange={(e) => patch({ kind: e.target.value as Kind, inputRate: 0, outputRate: 0 })}
              >
                {kinds.map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </Select>
            </label>
            <div className="dv-form-pair">
              <label className="dv-field">
                模型名称
                <input
                  required
                  maxLength={32}
                  value={name}
                  placeholder="例如，策划测试模型"
                  onChange={(e) => patch({ name: e.target.value })}
                />
              </label>
              <label className="dv-field">
                模型 ID
                <input
                  required
                  maxLength={64}
                  value={code}
                  placeholder="例如，local-planner"
                  onChange={(e) => patch({ code: e.target.value })}
                />
              </label>
            </div>
            {text && (
              <label className="dv-field">
                模拟策略
                <Select
                  aria-label="模拟策略"
                  value={style}
                  onChange={(e) => patch({ style: e.target.value as Model['style'] })}
                >
                  {styles.map((s, i) => (
                    <option key={s} value={s}>
                      {s} · {['兼顾关联和覆盖', '缩短正文，减少选题', '扩展内容和延伸问题'][i]}
                    </option>
                  ))}
                </Select>
              </label>
            )}
            {text ? (
              <div className="dv-form-pair">
                {rate('inputRate', '输入单价（元 / 百万 Token）')}
                {rate('outputRate', '输出单价（元 / 百万 Token）')}
              </div>
            ) : (
              rate('outputRate', '每次生成单价（元）')
            )}
            <label className="dv-check">
              <input
                type="checkbox"
                checked={enabled}
                onChange={(e) => patch({ enabled: e.target.checked })}
              />
              启用此配置
            </label>
            <div className="dv-note">
              {text
                ? '单价只参与本地费用估算。模型 ID 仅用作标识，不要填写 API 密钥。'
                : '仅保存模型信息和预估单价。当前调试台只生成文字，不会调用生图或视频服务。'}
            </div>
            {issue && (
              <p className="dv-alert" role="alert">
                {issue}
              </p>
            )}
          </div>
          <footer>
            {edited && (
              <button
                type="button"
                className="dv-text dv-danger"
                onClick={() => {
                  show('')
                  ask(true)
                }}
              >
                <Trash2 />
                删除
              </button>
            )}
            <button className="dv-btn" type="button" onClick={close}>
              取消
            </button>
            <button className="dv-btn dv-primary" type="submit">
              <Check />
              保存配置
            </button>
          </footer>
        </form>
      )}
    </Dialog>
  )
}
export default function Models() {
  const { data, update, message } = useDev()
  const [kind, select] = useState<Kind | '全部'>('全部')
  const [draft, edit] = useState<Model>()
  const models = data.models.filter((m) => kind === '全部' || m.kind === kind)
  function toggle(model: Model) {
    const next = { ...model, enabled: !model.enabled }
    const error = validateModel(next, data.models)
    if (error) {
      message(error)
      return
    }
    const models = data.models.map((m) => (m.id === model.id ? next : m))
    const reset = model.id === data.defaultId && !next.enabled
    update({ models, defaultId: reset ? models.find(isRunnable)!.id : data.defaultId })
    message(
      reset
        ? '已停用，默认模型已切换为 ' + models.find(isRunnable)!.name
        : next.enabled
          ? '已启用配置'
          : '已停用配置',
    )
  }
  return (
    <>
      <Heading title="模型配置">
        <button
          className="dv-btn dv-primary"
          onClick={() => edit({ ...fresh(), kind: kind === '全部' ? '语言模型' : kind })}
        >
          <Plus />
          添加模型
        </button>
      </Heading>
      <RuntimeCard />
      <div className="dv-note dv-info">
        <Info />
        <span>
          下方列表用于本地模拟，单价为可编辑的估算参数。仅语言模型可用于 Agent
          调试，生图和视频模型暂时只保存配置。
        </span>
      </div>
      <section className="dv-panel dv-models">
        <div className="dv-tabs">
          {(['全部', ...kinds] as const).map((k) => (
            <button key={k} aria-pressed={kind === k} onClick={() => select(k)}>
              {k}
              <span>
                {k === '全部' ? data.models.length : data.models.filter((m) => m.kind === k).length}
              </span>
            </button>
          ))}
        </div>
        <div className="dv-model-row dv-th">
          <span>模型名称 / ID</span>
          <span>类型</span>
          <span>预估单价</span>
          <span>启用</span>
          <span>操作</span>
        </div>
        {models.map((m) => {
          const Icon = icons[kinds.indexOf(m.kind)]
          return (
            <div key={m.id} className="dv-model-row">
              <div className="dv-line">
                <span className={'dv-model-icon dv-mi' + kinds.indexOf(m.kind)}>
                  <Icon />
                </span>
                <div className="dv-model-name">
                  <strong>
                    {m.name}
                    {m.id === data.defaultId && <span>默认</span>}
                  </strong>
                  <small>{m.code}</small>
                </div>
              </div>
              <div className="dv-kind">
                {m.kind}
                {m.kind === '语言模型' && <small>{m.style}模式</small>}
              </div>
              <div className="dv-rate">
                {m.kind === '语言模型' ? (
                  <>
                    输入 ¥{m.inputRate} · 输出 ¥{m.outputRate}
                    <small>每百万 Token</small>
                  </>
                ) : (
                  '¥' + m.outputRate + ' / 次'
                )}
              </div>
              <button
                type="button"
                aria-checked={m.enabled}
                aria-label={'启用 ' + m.name}
                role="switch"
                className="dv-switch"
                onClick={() => toggle(m)}
              >
                <i />
              </button>
              <div className="dv-actions">
                {isRunnable(m) && m.id !== data.defaultId && (
                  <button
                    className="dv-text"
                    onClick={() => {
                      update({ defaultId: m.id })
                      message('已将 ' + m.name + ' 设为默认模型')
                    }}
                  >
                    设为默认
                  </button>
                )}
                <button className="dv-link" onClick={() => edit(m)} aria-label={'编辑 ' + m.name}>
                  <PenLine />
                  编辑
                </button>
              </div>
            </div>
          )
        })}
        {!models.length && (
          <div className="dv-empty">
            <Boxes />
            <strong>还没有{kind}配置</strong>
          </div>
        )}
      </section>
      {draft && <ModelEditor value={draft} close={() => edit(undefined)} />}
    </>
  )
}
