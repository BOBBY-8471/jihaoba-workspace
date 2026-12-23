import { sources, stepNames } from './catalog.ts'
import type { Agent, Source } from './catalog.ts'
import type { Sector } from '../model.ts'

export const core = ['source', 'clean', 'dedupe', 'relate', 'generate', 'review'] as const
export const additions = ['filter', 'exclude', 'take'] as const
export type NodeKind = (typeof core)[number] | (typeof additions)[number]
export type Node = { id: string; kind: NodeKind; off?: boolean; value?: string; pause?: boolean }
export type Failure = 'none' | 'once' | 'always'
export const dimensions = ['需求明确度', '业务相关度', '问题清晰度', '场景具体性'] as const
export interface Flow {
  custom?: boolean
  version: number
  date?: number
  nodes: Node[]
  limit: number
  budget: number
  timeout: number
  retries: number
  threshold: number
  weights: number[]
}
export interface Profile {
  enabled: boolean
  modelId: string
  prompt: number
  sector: Sector
  sources: Source[]
}
export function defaultProfile(): Profile {
  return { enabled: true, modelId: '', prompt: 0, sector: 'mobile', sources: [...sources] }
}
export const defaultFlow = (): Flow => ({
  version: 1,
  nodes: core.map((kind) => ({ id: kind, kind })),
  limit: 0,
  budget: 4096,
  timeout: 4000,
  retries: 0,
  threshold: 0,
  weights: [35, 30, 20, 15],
})
const labels: Record<(typeof additions)[number], string> = {
  filter: '关键词保留',
  exclude: '关键词排除',
  take: '限制资料数',
}
export function nodeName(n: Node, agent: Agent) {
  const i = core.findIndex((kind) => kind === n.kind)
  return i >= 0 ? stepNames(agent)[i] : labels[n.kind as keyof typeof labels]
}
export const editable = (n: Node) => n.kind !== 'source' && n.kind !== 'generate' && n.kind !== 'review'
export function describe(n: Node, f: Flow, agent: Agent) {
  if (n.off) return '已跳过，沿用上一步的输出'
  switch (n.kind) {
    case 'source':
      return '读取样例与手动输入'
    case 'clean':
      return n.value === 'trim' ? '仅移除首尾空格' : '合并多余空格，去掉空行'
    case 'dedupe':
      return n.value === 'exact' ? '正文完全一致时合并' : '忽略标点、空格和大小写'
    case 'relate':
      return n.value === 'strict' ? '只保留命中业务关键词的资料' : '标注业务关联，保留全部资料'
    case 'generate':
      return (f.limit ? '最多 ' + f.limit + ' 条' : '按 Prompt 和模型决定数量') + ' · ' + f.budget + ' Token'
    case 'review':
      return agent === '市场情报'
        ? '四项加权评分 · ' + (f.threshold ? f.threshold + ' 分起入选' : '不限最低分')
        : '检查内容与引用来源'
    case 'filter':
    case 'exclude':
      return '匹配任一词 · ' + (n.value || '待设置')
    case 'take':
      return '保留前 ' + n.value + ' 条'
  }
}
export function checkFlow(f: Flow) {
  const { nodes, limit, timeout, retries, budget, threshold, weights } = f
  const inRange = (x: number, min: number, max: number) => Number.isInteger(x) && x >= min && x <= max
  if (
    !inRange(nodes.length, 6, 12) ||
    nodes[0].kind !== 'source' ||
    nodes.at(-2)?.kind !== 'generate' ||
    nodes.at(-1)?.kind !== 'review' ||
    !core.every((kind) => nodes.filter((n) => n.kind === kind).length === 1) ||
    new Set(nodes.map((n) => n.id)).size !== nodes.length
  )
    return '请保留资料入口、处理节点、模型生成和最终审核，最多支持 12 个节点。'
  for (const n of nodes) {
    if (n.off && !editable(n)) return '入口、模型和审核节点必须启用。'
    if (n.off) continue
    if (n.kind === 'take' && !inRange(Number(n.value), 1, 20)) return '资料数量应为 1 到 20 的整数。'
    if ((n.kind === 'filter' || n.kind === 'exclude') && !keywords(n.value).length)
      return '请设置筛选关键词。'
  }
  if (!inRange(limit, 0, 12)) return '生成条数应为 0 到 12 的整数。'
  if (!inRange(timeout, 100, 30000) || !inRange(retries, 0, 3))
    return '请检查超时时间（100 至 30000 毫秒）和重试次数（0 至 3 次）。'
  if (!inRange(budget, 64, 32768)) return '输出上限应为 64 到 32768 Token。'
  if (
    !inRange(threshold, 0, 100) ||
    weights.length !== 4 ||
    weights.some((n) => !inRange(n, 0, 100)) ||
    weights.reduce((a, b) => a + b, 0) !== 100
  )
    return '评分门槛需在 0 到 100 分之间，四项权重应为整数，合计 100 分。'
  return ''
}
export function keywords(value = '') {
  return value
    .toLowerCase()
    .split(/[，,、\s]+/)
    .filter(Boolean)
}
export function related(sector: Sector, text: string) {
  return text.match(
    sector === 'mobile'
      ? /手机|号码|尾号|资费|月费|话费|套餐|工作号|热线|归属地|换号/
      : /车牌|号牌|上牌|选号/,
  )?.[0]
}
export const flowUrl = (agent: Agent, node?: string) =>
  '/dev/workflows?agent=' + encodeURIComponent(agent) + (node ? '&node=' + encodeURIComponent(node) : '')
export const promptUrl = (agent: Agent, v?: number) =>
  '/dev/prompts?agent=' + encodeURIComponent(agent) + (v ? '&v=' + v : '')
export const labUrl = (agent: Agent, id?: string) =>
  '/dev/lab?agent=' + encodeURIComponent(agent) + (id ? '&from=' + encodeURIComponent(id) : '')
