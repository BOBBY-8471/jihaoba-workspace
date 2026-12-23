export type Sector = 'mobile' | 'plate'
export const sectors = { mobile: '手机靓号', plate: '车牌靓号' } as const
export const platforms = ['小红书', '抖音', '闲鱼', '视频号', '抖音直播', '朋友圈'] as const
export type Platform = (typeof platforms)[number]
export const types = [
  '图文笔记',
  '口播脚本',
  '商品图文',
  '视频分镜',
  '直播提纲',
  '营销海报',
  '纯文案',
] as const
export type Format = (typeof types)[number]
export const formats: Record<Platform, Format[]> = {
  小红书: ['图文笔记', '营销海报', '口播脚本', '视频分镜'],
  抖音: ['口播脚本', '视频分镜', '营销海报', '图文笔记'],
  闲鱼: ['商品图文', '营销海报', '纯文案', '口播脚本', '视频分镜'],
  视频号: ['视频分镜', '口播脚本', '图文笔记'],
  抖音直播: ['直播提纲'],
  朋友圈: ['营销海报', '图文笔记', '纯文案'],
}
export const imagePlatforms: Platform[] = ['小红书', '闲鱼', '抖音', '视频号', '朋友圈']
export const videoPlatforms: Platform[] = ['抖音', '视频号', '小红书', '闲鱼']
export const postPlatforms = platforms.filter((p) => p !== '抖音直播')
export const videoModes = ['真人实拍', '数字人口播', '全 AI 视频'] as const
export type VideoMode = (typeof videoModes)[number]
export type Kind = 'image' | 'video' | 'live'
export const steps = {
  draft: '草稿',
  producing: '生产中',
  ready: '可领取',
  review: '待核对',
  revise: '返工中',
  approved: '已核对',
  open: '可领取',
  shooting: '待上传成片',
  reviewing: '待核对',
  reworking: '返工中',
  posting: '待发布',
  hosting: '待开播',
  published: '已发布',
} as const
export type MediaState = 'draft' | 'producing' | 'ready' | 'review' | 'revise' | 'approved'
export type TaskState = 'open' | 'shooting' | 'reviewing' | 'reworking' | 'posting' | 'hosting' | 'published'
export interface Clip {
  mode: VideoMode
  caption: string
  file?: string
  filename?: string
  duration?: number
  sample?: string
  raw?: string
  rawName?: string
}
export interface LivePlan {
  start: number
  end: number
  product: string
  questions: string
  room?: string
}
export interface BriefRevision {
  version: number
  at: number
  text: string
  points: string[]
  by: string
  note?: string
}
export interface Brief {
  id: string
  sector: Sector
  topic: string
  purpose: string
  audience: string
  points: string[]
  sourceIds: string[]
  created: number
  from?: string
  ideaId?: string
  readyAt?: number
  routes?: PlatformPlan[]
  origin?: Origin
  author?: string
  text?: string
  version?: number
  revisions?: BriefRevision[]
  request?: string
  manualOnly?: boolean
  revisedAt?: number
  revisedBy?: string
}
export type Stage = MediaState | TaskState
export const sourceKinds = ['企业商品', '客户常问', '历史案例', '外部参考'] as const
export type SourceKind = (typeof sourceKinds)[number]
export interface Source {
  id: string
  sector: Sector
  kind: SourceKind
  name: string
  note: string
  verified: boolean
  offShelf?: boolean
  time: number
  url?: string
  file?: string
  filename?: string
  originTask?: string
}
export interface Cover {
  theme: number
  art: number
  line1: string
  line2: string
  caption: string
  image?: string
}
export interface Entry {
  at: number
  by: string
  what: string
  detail?: string
}
export interface Media {
  id: string
  sector: Sector
  platform: Platform
  format: Format
  title: string
  body: string
  cover: Cover
  slides: string[]
  sourceIds: string[]
  sourceNotes?: string[]
  topic: string
  version: number
  group: string
  batch: string
  status: MediaState
  created: number
  updated: number
  approved?: number
  submitted?: number
  notes?: string
  log: Entry[]
  bot: number
  video?: Clip
  live?: LivePlan
  reused?: string
  original?: string
  scheduledDue?: number
  plannedAccount?: string
  masterVersion?: number
  adaptation?: PlatformPlan
  history?: {
    version: number
    title: string
    body: string
    cover: Cover
    slides: string[]
    video?: Clip
    at: number
    reason: string
  }[]
}
export interface Feedback {
  total: number
  valid: number
  views?: number
  orders?: number
  note: string
  at: number
}
export interface Task {
  id: string
  mid: string
  sector: Sector
  account: string
  accountName: string
  status: TaskState
  created: number
  due: number
  owner?: string
  claimed?: number
  reviewed?: number
  reviewedBy?: string
  started?: number
  published?: number
  proof?: string
  selfReported?: boolean
  receipt?: string
  feedback?: Feedback
  log: Entry[]
  issue?: string
  warned?: number
  protectedAt?: number
}
export const roles = ['发布人员', '合作主播', '销售顾问'] as const
export type Role = (typeof roles)[number]
export interface Member {
  id: string
  name: string
  role: Role
  sectors: Sector[]
  active: boolean
  favorites?: string[]
}
export interface Account {
  id: string
  name: string
  platform: Platform
  sector: Sector
  active: boolean
}
export interface Agent {
  name: string
  job: string
  desc: string
  color: string
  input: string
  output: string
  skills: string[]
  upstream: number[]
}
export const channels = ['抖音', '小红书', '闲鱼', '视频号'] as const
export type Channel = (typeof channels)[number]
export const platformBots: Record<Channel, number> = { 抖音: 14, 小红书: 15, 闲鱼: 16, 视频号: 17 }
export const isChannel = (p: Platform): p is Channel => (channels as readonly string[]).includes(p)
export const platformForBot = (bot: number) => channels.find((p) => platformBots[p] === bot)
export const marketBot = 5,
  strategyBot = 2
export const crewIds = [marketBot, strategyBot, ...channels.map((p) => platformBots[p])]
export const currentBots = [...crewIds, 4, 7, 13]
export const departments = [
  { name: '市场情报部', bots: [marketBot], color: 'blue', purpose: '整理热点、案例和用户需求，筛选并评分' },
  { name: '营销策划部', bots: [strategyBot], color: 'orange', purpose: '确定受众和卖点，形成可复用的母稿' },
  {
    name: '内容生产部',
    bots: channels.map((p) => platformBots[p]),
    color: 'purple',
    purpose: '按平台适配，再制作图文或视频',
  },
]
export const platformProfiles: Record<
  Channel,
  {
    focus: string
    image: string
    video: string
    visual: string
    opening: string
    cta: string
    label: string
    color: string
    theme: number
  }
> = {
  抖音: {
    focus: '场景提问与快速对比',
    image: '问题封面，分屏呈现选择依据',
    video: '以选择题开场，逐镜展示三个判断依据',
    visual: '高对比大字',
    opening: '如果只能先看一个条件，你会选哪一个？',
    cta: '你最看重哪一点？欢迎分享选择理由。',
    label: '快速对比',
    color: 'purple',
    theme: 1,
  },
  小红书: {
    focus: '经验分享与实用清单',
    image: '攻略封面，分点讲解，附核对清单',
    video: '先展示核对清单，再逐条分享经验',
    visual: '清单卡片',
    opening: '把这三件事写下来，挑选时就能逐项核对。',
    cta: '先收藏这份清单，选择时逐项对照。',
    label: '实用清单',
    color: 'pink',
    theme: 2,
  },
  闲鱼: {
    focus: '需求匹配与条件核实',
    image: '优先展示选择条件，注明咨询所需信息',
    video: '先说适用需求，再展示条件与核实方法',
    visual: '信息卡片',
    opening: '选择之前，先确认使用需求和实际条件。',
    cta: '咨询时请说明使用需求，具体条件以核实结果为准。',
    label: '条件说明',
    color: 'orange',
    theme: 3,
  },
  视频号: {
    focus: '使用场景与可信讲解',
    image: '场景封面，按使用情境解释选择建议',
    video: '从实际场景切入，以完整讲解收尾',
    visual: '简洁讲解',
    opening: '从日常使用的角度，聊聊这三个容易忽略的细节。',
    cta: '也可以和正在选择的朋友一起讨论。',
    label: '场景解读',
    color: 'green',
    theme: 5,
  },
}
export type PlatformPlan = {
  platform: Channel
  version: number
  focus: string
  image: string
  video: string
  preparedAt: number
}
export const imageLimit = 10
function agent(
  name: string,
  job: string,
  desc: string,
  color: string,
  input: string,
  output: string,
  skills: string[],
  upstream: number[],
): Agent {
  return { name, job, desc, color, input, output, skills, upstream }
}
// Preserve existing role indices so historical runs keep their original author.
export const agents: Agent[] = [
  agent(
    '营销文案师',
    '提炼内容母稿',
    '汇总选题信息和业务限制，整理核心卖点与平台表达。',
    'blue',
    '选题简报、商品资料',
    '内容母稿、营销文案',
    ['卖点提炼', '标题创作', '话题整理'],
    [2],
  ),
  agent(
    '视觉策划师',
    '规划图文版式',
    '拆解封面和每张配图的结构与视觉重点。',
    'purple',
    '内容母稿、品牌资料',
    '构图与配色方案',
    ['视觉策划', '页面拆分'],
    [0],
  ),
  agent(
    '营销策划师',
    '编写母稿与分发方案',
    '把选题写成完整母稿，评价内容价值、核实依据，并安排平台分发。',
    'orange',
    '入选选题、企业知识',
    '母稿正文、策划评价、目标平台',
    ['选题策划', '受众分析', '卖点提炼', '母稿创作', '渠道选择'],
    [marketBot],
  ),
  agent(
    '视频编导',
    '编排脚本与分镜',
    '准备口播、开场、镜头提示和拍摄顺序，可复用图文资料。',
    'green',
    '内容母稿、图文素材',
    '口播脚本、分镜表',
    ['脚本创作', '分镜设计', '图文转视频'],
    [0, 11],
  ),
  agent(
    '直播运营员',
    '准备直播话术',
    '按场次整理选品、提纲、互动问答与复盘资料。',
    'pink',
    '内容母稿、商品清单',
    '场次资料、互动话术',
    ['直播策划', '互动问答', '主播提词'],
    [0],
  ),
  agent(
    '市场情报员',
    '整理市场线索与评分',
    '整理资料、热点、同类案例和客户常问，汇总选题并评分。',
    'blue',
    '参考资料、客户问题、反馈',
    '热点池、选题池与入选评价',
    ['热点研究', '趋势分类', '案例分析', '需求分析', '选题评分'],
    [],
  ),
  agent(
    '视频制作师',
    '整理视频画面',
    '准备镜头素材和制作清单，区分实拍、数字人与 AI 视频。',
    'orange',
    '脚本、镜头清单',
    '镜头素材、制作清单',
    ['镜头制作', '数字人口播', '素材整理'],
    [3],
  ),
  agent(
    '经营分析师',
    '复盘渠道效果',
    '汇总发布、直播和有效咨询，把高频问题带回选题中心。',
    'purple',
    '发布记录、直播反馈',
    '经营简报、选题建议',
    ['渠道分析', '复盘报告'],
    [13, 4],
  ),
  agent(
    '竞品分析师',
    '分析参考案例',
    '对比授权参考的标题、结构与表达形式。',
    'blue',
    '外部参考、同类案例',
    '案例拆解',
    ['案例分析', '结构提炼'],
    [],
  ),
  agent(
    '用户洞察师',
    '归纳客户问题',
    '梳理已核实的客户咨询与反馈，提取可用需求。',
    'pink',
    '客户常问、发布反馈',
    '需求标签',
    ['问题归类', '需求分析'],
    [],
  ),
  agent(
    'AI 设计师',
    '制作封面与配图',
    '依据视觉方案逐张制作封面、海报和商品插图。',
    'purple',
    '构图方案、商品素材',
    '封面与配图',
    ['封面制作', '商品海报', '图片修改'],
    [1],
  ),
  agent(
    '图文排版师',
    '整理图文分页',
    '编排标题、图片顺序和段落，整理为可预览的完整图文。',
    'blue',
    '标题、配图、正文',
    '图文素材包',
    ['图文排版', '分页校对'],
    [10],
  ),
  agent(
    '视频剪辑师',
    '剪辑视频成片',
    '整理镜头顺序、字幕与封面，完成后交给渠道运营。',
    'purple',
    '镜头素材、音频、字幕',
    '视频成片',
    ['镜头编排', '字幕包装'],
    [6],
  ),
  agent(
    '系统调度',
    '入库、库存检查与提醒',
    '检查可领取库存，按规则提醒发布人员。',
    'green',
    '制作结果、发布记录',
    '成品清单、工作提醒',
    ['渠道适配', '素材入库', '发布提醒'],
    [],
  ),
  ...channels.map((p) =>
    agent(
      p + '运营',
      '适配' + p + '图文和视频',
      platformProfiles[p].focus + '。根据母稿确定平台表达，分别制作图文和视频，核对后交付。',
      platformProfiles[p].color,
      '共享母稿、' + p + '制作要求',
      p + '图文、成片或待拍脚本',
      ['平台适配', '图文排版', '封面制作', '脚本分镜', '视频制作', '入库检查'],
      [strategyBot],
    ),
  ),
]
export const departmentOf = (bot: number) =>
  departments.find((d) => d.bots.includes(bot)) ?? {
    name: bot === 4 ? '直播中心' : bot === 7 ? '运营管理' : bot === 13 ? '任务调度' : '历史岗位',
  }
export const downstream = (bot: number) => crewIds.filter((i) => agents[i].upstream.includes(bot))
export interface AgentSettings {
  tools: string[]
  sources: string[]
  limit: number
  trigger: '跟随工作流' | '手动启动'
}
export type Step = {
  resource?: Resource
  prepare?: boolean
  bot: number
  total: number
  unit: string
  action: string
}
export interface Job {
  id: string
  sector: Sector
  mid: string
  created: number
  updated: number
  sequence: Step[]
  cursor: number
  count: number
  interval: number
  kind: 'create' | 'revision' | 'upload' | 'master'
  schedule?: Slot
  paused?: boolean
  released?: number
  finished?: number
  error?: string
}
export interface Run {
  id: string
  bot: number
  sector: Sector
  action: string
  time: number
  media: string[]
  result?: string
}
export interface DB {
  schema: 2
  platformWorkflow?: true
  plan?: Plan
  briefs: Brief[]
  jobs: Job[]
  settings: Record<string, AgentSettings>
  rev: number
  editRev?: number
  born: number
  media: Media[]
  tasks: Task[]
  sources: Source[]
  members: Member[]
  accounts: Account[]
  runs: Run[]
  paused: string[]
  read: string[]
}
export interface Scope {
  db: DB
  sector: Sector
  person: Member
}
export const inactiveSource = (db: DB, ids: string[]) =>
  db.sources.find((s) => s.offShelf && s.kind === '企业商品' && ids.includes(s.id))
export const isLive = (m: Media) => m.platform === '抖音直播'
export const videoFormat = (f: Format) => f === '口播脚本' || f === '视频分镜'
export const isVideo = (m: Media) => videoFormat(m.format)
export const hasClip = (m: Media) => !!(m.video?.file || m.video?.sample)
export const needsClip = (m: Media) => isVideo(m) && !hasClip(m)
export const kindOf = (m: Media): Kind => (isLive(m) ? 'live' : isVideo(m) ? 'video' : 'image')
export const countSlides = (m: Media) =>
  m.format === '纯文案' ? 0 : ['图文笔记', '商品图文'].includes(m.format) ? 1 + m.slides.length : 1
export const formatName = (m: Media) =>
  isVideo(m) ? (m.video?.sample ? '视频样片' : hasClip(m) ? '视频成片' : m.format) : m.format
export const canTake = (m: Media, p: Member) =>
  p?.active && p.sectors.includes(m.sector) && p.role === (isLive(m) ? '合作主播' : '发布人员')
export const canSee = (m: Media, p: Member) =>
  p.active &&
  p.sectors.includes(m.sector) &&
  (p.role === '合作主播' ? isLive(m) : p.role === '销售顾问' ? kindOf(m) === 'image' : !isLive(m))
export const uid = (): string => globalThis.crypto.randomUUID()
export const pad = (n: number) => String(n).padStart(2, '0')
export function day(t = Date.now(), delta = 0) {
  const d = new Date(t)
  d.setHours(0, 0, 0, 0)
  d.setDate(d.getDate() + delta)
  return +d
}
export function date(t: number, year = false) {
  const d = new Date(t)
  return (year ? d.getFullYear() + '-' : '') + pad(d.getMonth() + 1) + '-' + pad(d.getDate())
}
export function time(t: number) {
  const d = new Date(t)
  return pad(d.getHours()) + ':' + pad(d.getMinutes())
}
export const localInput = (t: number) => date(t, true) + 'T' + time(t)
export const stamp = (t: number) =>
  (day(t) === day()
    ? '今天'
    : day(t) === day(Date.now(), -1)
      ? '昨天'
      : day(t) === day(Date.now(), 1)
        ? '明天'
        : date(t, new Date(t).getFullYear() !== new Date().getFullYear())) +
  ' ' +
  time(t)
export const shortDate = (t: number) => {
  const d = new Date(t)
  return (
    d.getFullYear() +
    '年' +
    (d.getMonth() + 1) +
    '月' +
    d.getDate() +
    '日 星期' +
    '日一二三四五六'[d.getDay()]
  )
}
export const ratio = (a: number, b: number) => (b ? Math.round((100 * a) / b) + '%' : '—')
export const nextDue = (now = Date.now()) => {
  const d = new Date(now)
  d.setHours(18, 0, 0, 0)
  if (+d < now + 3600000) d.setDate(d.getDate() + 1)
  return +d
}
export const botFor = (format: Format) =>
  format === '直播提纲'
    ? 4
    : format === '营销海报'
      ? 1
      : format === '口播脚本' || format === '视频分镜'
        ? 3
        : 0
export function lookup<T extends { id: string }>(arr: T[], id: string) {
  const item = arr.find((v) => v.id === id)
  if (!item) throw Error('此记录已变更，请刷新后重试')
  return item
}
export type Origin = '每日计划' | '库存补充' | '自主创作' | '人工排期' | '退回重做' | '成片上传' | '手动制作'
export type Priority = 1 | 2 | 3
export type Resource = 'copy' | 'image' | 'video'
export type Slot = {
  origin: Origin
  author?: string
  member?: string
  priority: Priority
  start: number
  due: number
  parent?: string
  began?: number
  running?: boolean
  cancelled?: number
  attempts: number
  retry?: number
  cost: number
  history: Entry[]
}
// Keep the captured wording when a source is edited later.
export type Hotspot = {
  id: string
  sector: Sector
  sourceId: string
  kind: SourceKind
  title: string
  original: string
  sourceName: string
  sourceTime: number
  created: number
  verified: boolean
  url?: string
  recovered?: boolean
}
export type Idea = {
  id: string
  sector: Sector
  title: string
  origin: string
  created: number
  refs: string[]
  score?: number
  reasons: string[]
  points?: string[]
  index?: number
  author?: string
  hotIds?: string[]
  collected?: boolean
  manualScore?: boolean
  archived?: boolean
}
export type Policy = {
  enabled: boolean
  top: number
  max: number
  minScore: number
  clock: string
  routines?: Record<string, { clock: string; enabled: boolean }>
  proofRequired?: boolean
  hours: number
  channels: string[]
  mode: VideoMode
  replenish: boolean
  floor: number
  stock: number
  budget: number
  attempts: number
  caps: Record<Resource, number>
  employee: boolean
  maxHeld: number
  holdHours: number
  quota: number
}
export type RecordLog = Entry & {
  sector: Sector
  id: string
  key?: string
  scheduledAt?: number
  briefIds?: string[]
  sourceIds?: string[]
  ideaIds?: string[]
  hotIds?: string[]
  scores?: { id: string; score: number; reasons: string[] }[]
  bot?: number
}
export type Plan = {
  hotspots?: Hotspot[]
  ideas: Idea[]
  rules: Record<Sector, Policy>
  logs: RecordLog[]
  lastCheck: number
}
