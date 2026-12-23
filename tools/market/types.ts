export const sources = {
  web: { name: '全网搜索', note: 'Web Search / Fetch' },
  douyin: { name: '抖音', note: '公开视频、互动与评论' },
  xiaohongshu: { name: '小红书', note: '公开笔记、互动与评论' },
} as const
export type Source = keyof typeof sources
export type Platform = Exclude<Source, 'web'>
// Older SQLite snapshots retain their original source IDs and can still be replayed.
export const sourceNames = {
  web: sources.web.name,
  douyin: sources.douyin.name,
  xiaohongshu: sources.xiaohongshu.name,
  cctv: '央视网',
  cns: '中国新闻网',
  hot: '百度热搜',
  rules: '公开办事资料',
}
export type SavedSource = keyof typeof sourceNames
export const platformIds: Platform[] = ['douyin', 'xiaohongshu']
export const taskTools = (task: Task, reuse = false) =>
  reuse
    ? []
    : task.sources.flatMap((s) =>
        s === 'web'
          ? ['web_search', 'web_fetch']
          : s === 'douyin' || s === 'xiaohongshu'
            ? [s + '_search', s + '_detail']
            : [],
      )
export type Task = {
  query: string
  direction?: keyof typeof directions
  sources: SavedSource[]
  days: number
  limit: number
  analysis: 'collect' | 'deepseek'
  focus: string
}
export const directions = {
  mixed: '综合获客',
  business: '门店与商务',
  compare: '号型与预算',
  personal: '生日与纪念',
  peers: '同行卖点',
} as const

export const initialTask: Task = {
  query: '手机靓号',
  direction: 'mixed',
  sources: ['web', ...platformIds],
  days: 7,
  limit: 3,
  analysis: 'deepseek',
  focus: '找出谁在挑号、用途和预算、偏爱的号型，以及销售可以接着问的问题。',
}
export const rootPath = '/__jhb_market/'
export const marketPage = '/dev/debug/market'
export const historyLimit = 30
export const timeLimit = 180000
export const labels = {
  running: '运行中',
  done: '已完成',
  partial: '部分完成',
  failed: '失败',
  stopped: '已停止',
} as const
export type Event = {
  title: string
  detail: string
  state: 'running' | 'done' | 'warning' | 'error' | 'stopped'
  at: number
  ms?: number
  shot?: number
  url?: string
}
export type Hit = {
  source: SavedSource
  title: string
  url: string
  preview: string
  published?: string
  outcome?: string
  metrics?: Metrics
  selection?: 'picked' | 'reserve' | 'excluded'
  signals?: string[]
}
export type Metrics = Partial<Record<'点赞' | '评论' | '收藏' | '分享', string>>
export type Evidence = {
  id: string
  source: SavedSource
  title: string
  publisher: string
  url: string
  published?: string
  captured: number
  excerpt: string
  topic: string
  shot?: number
  kind?: '网页正文' | '视频文案' | '笔记正文' | '公开评论'
}
export type Hotspot = {
  id: string
  title: string
  source: SavedSource
  url: string
  refs: string[]
  published?: string
  captured: number
  relation?: string
  previous?: string
  signals?: string[]
  metrics?: Metrics
}
export type Idea = {
  title: string
  hotIds?: string[]
  audience?: string
  inquiry?: string
  reason?: string
  value?: number
  valueReasons?: string[]
  angle: string
  caution: string
  topic: string
  refs: string[]
  score: number
  reasons: string[]
  recent: boolean
}
export type ManualWork = {
  source: Platform
  url: string
  title: string
  body: string
  query: string
  published?: string
}
export type Report = {
  id: string
  agentVersion?: string
  start: number
  end?: number
  asOf: number
  manual?: boolean
  state: 'running' | 'done' | 'partial' | 'failed' | 'stopped'
  task: Task
  from?: string
  events: Event[]
  hits: Hit[]
  evidence: Evidence[]
  hotspots?: Hotspot[]
  queries?: string[]
  ideas: Idea[]
  held: string[]
  collected?: boolean
  incomplete?: boolean
  error?: string
  model?: {
    name: string
    request: string
    response?: string
    session?: string
    input?: number
    output?: number
    reason?: string
    ms?: number
    version: string
    skills: string[]
    events: { at: number; kind: string; detail: string }[]
  }
}
export type Summary = Pick<Report, 'id' | 'state' | 'start' | 'task' | 'end'> & {
  count: number
  hotCount?: number
  manual?: boolean
}
export type KeyStatus = {
  key: boolean
  keySource: 'environment' | 'windows' | 'dotenv' | 'none'
  canStoreKey: boolean
}
export type KeyAction = 'check' | 'save' | 'checkSave' | 'remove' | 'message'
export type KeyResult = {
  status: KeyStatus
  ms?: number
  listed?: boolean
  replyOK?: boolean
  tokens?: number
}
export type RuntimeInfo = KeyStatus & {
  installed: boolean
  model: string
  version: string
  node: string
  agentVersion: string
  skills: { id: string; title: string; text: string }[]
  role: string
  tools: string[]
  knowledge: string
}
export type Index = { history: Summary[]; runtime: RuntimeInfo }
