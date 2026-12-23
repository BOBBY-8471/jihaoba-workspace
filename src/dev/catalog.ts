import { channels } from '../model.ts'
import type { Sector, Channel } from '../model.ts'

export const agents = ['市场情报', '营销策划', ...channels] as const
export type Agent = (typeof agents)[number]
export const sources = ['客户常问', '行业热点', '同行案例'] as const
export type Source = (typeof sources)[number]
export const kinds = ['语言模型', '生图模型', '视频模型'] as const
export const styles = ['均衡', '精简', '深入'] as const

export interface Model {
  id: string
  name: string
  code: string
  kind: (typeof kinds)[number]
  style: (typeof styles)[number]
  enabled: boolean
  inputRate: number
  outputRate: number
}
export interface Prompt {
  experimental?: boolean
  date?: number
  note?: string
  version: number
  text: string
}
export const promptName = (p: Prompt) => 'v' + p.version + (p.experimental ? ' 草稿' : '')
export interface Parameters {
  agent: Agent
  sector: Sector
  sources: Source[]
  material: string
  model: Model
  prompt: Prompt
  flow?: import('./workflow.ts').Flow
  fault?: import('./workflow.ts').Failure
  originId?: string
  inputTitle?: string
}

// Prices and behaviors are editable simulation inputs, not provider quotes.
export const presets: Model[] = [
  {
    id: 'deepseek',
    name: 'DeepSeek V3',
    code: 'deepseek-v3',
    kind: '语言模型',
    style: '均衡',
    enabled: true,
    inputRate: 2,
    outputRate: 8,
  },
  {
    id: 'qwen',
    name: 'Qwen Plus',
    code: 'qwen-plus',
    kind: '语言模型',
    style: '深入',
    enabled: true,
    inputRate: 4,
    outputRate: 12,
  },
  {
    id: 'doubao',
    name: 'Doubao Pro',
    code: 'doubao-pro',
    kind: '语言模型',
    style: '精简',
    enabled: true,
    inputRate: 1,
    outputRate: 4,
  },
  {
    id: 'image',
    name: '图像样例',
    code: 'local-image',
    kind: '生图模型',
    style: '均衡',
    enabled: false,
    inputRate: 0,
    outputRate: 0.2,
  },
  {
    id: 'video',
    name: '视频样例',
    code: 'local-video',
    kind: '视频模型',
    style: '均衡',
    enabled: false,
    inputRate: 0,
    outputRate: 1,
  },
]

export const isRunnable = (model: Model) => model.enabled && model.kind === '语言模型'
export const isAgent = (s: string | null): s is Agent => agents.some((a) => a === s)
export function validateModel(model: Model, models: Model[]) {
  if (!model.name.trim() || !model.code.trim()) return '请填写模型名称和模型 ID。'
  if (/sk-[A-Za-z0-9_.-]{12,}/i.test(model.name + ' ' + model.code))
    return '模拟模型不能保存密钥。请使用页面顶部的 DeepSeek 密钥设置。'
  if (model.name.trim().length > 32 || !/^[A-Za-z0-9][A-Za-z0-9._/-]{0,63}$/.test(model.code.trim()))
    return '名称最多 32 个字，模型 ID 请使用字母、数字、点、斜线、短横线或下划线，以字母或数字开头。'
  const others = models.filter((x) => x.id !== model.id)
  if (
    others.some(
      (x) =>
        x.name.toLowerCase() === model.name.trim().toLowerCase() ||
        x.code.toLowerCase() === model.code.trim().toLowerCase(),
    )
  )
    return '模型名称或模型 ID 已存在，请换一个。'
  if ([model.inputRate, model.outputRate].some((rate) => !Number.isFinite(rate) || rate < 0 || rate > 100000))
    return '请填写 0 到 100000 之间的单价。'
  if (!isRunnable(model) && !others.some(isRunnable)) return '请至少保留一个启用的语言模型用于调试。'
  return ''
}

export const agentTasks: Record<Agent, string> = {
  市场情报: '从原始资料中提炼选题，标注来源，给出评分和逐项依据。',
  营销策划: '把入选题材写成一份可继续编辑的母稿，给出开场、正文和核对项。',
  抖音: '写一份短视频口播脚本，用场景提问开场，说明镜头和结尾。',
  小红书: '把资料整理为可收藏的图文笔记，包含封面、配图建议和正文。',
  闲鱼: '为咨询者整理一份图文说明，列出适用需求、限制和沟通要点。',
  视频号: '从日常使用场景出发写一段讲解，给出口播和分镜建议。',
}
export const defaultPrompt = (agent: Agent): Prompt => ({
  version: 1,
  text:
    '你是{{业务线}}的' +
    agent +
    '助手。' +
    agentTasks[agent] +
    '\n只使用给定资料，不虚构价格、效果、库存或办理承诺。\n\n参考资料\n{{资料}}',
})
export const outputLabel = (agent: Agent) =>
  agent === '市场情报'
    ? '选题'
    : agent === '营销策划'
      ? '母稿'
      : agent === '视频号' || agent === '抖音'
        ? '视频脚本'
        : '图文草稿'
export function stepNames(agent: Agent) {
  if (agent === '市场情报')
    return ['获取原始数据', '数据清洗', '热点去重', '业务关联分析', '生成选题', '选题评分']
  return [
    '读取输入资料',
    '数据清洗',
    '合并重复资料',
    agent === '营销策划' ? '提炼策划角度' : '分析平台受众',
    '生成' + outputLabel(agent),
    '核对内容',
  ]
}

export interface Material {
  source: Source | '手动输入'
  text: string
  angle: string
  check: string
}
const casesFor: Record<Sector, Record<Source, [string, string, string][]>> = {
  mobile: {
    客户常问: [
      [
        '为什么做生意的人喜欢尾号 8888？',
        '客户只听一遍，能复述完整的工作号码吗',
        '请两位同事听完号码后试着复述，再核对整串数字。',
      ],
      [
        '选工作号码时，尾号 6666 和 8888 哪个更好记？',
        '重复数字和分组读法，哪一种更容易记住',
        '用相同语速读两组号码，记录容易听错的部分。',
      ],
      [
        '预存话费和每月最低消费需要重复计算吗？',
        '挑靓号前，先算清预存和月费',
        '对照书面合约，分清预存抵扣、套餐月费与最低消费。',
      ],
    ],
    行业热点: [
      [
        '异地工作时，手机号码归属地怎么选？',
        '频繁出差，归属地会影响哪些业务',
        '向运营商确认异地补卡、销户和套餐办理范围。',
      ],
      [
        '换工作号码之前要解除哪些绑定？',
        '换号前最容易遗漏的账号绑定',
        '逐一核对银行、社交平台和常用工作账号的换绑状态。',
      ],
      ['预存话费和每月最低消费需要重复计算吗？', '预存话费的抵扣规则', '核对抵扣期限和到期处理方式。'],
    ],
    同行案例: [
      [
        '门店把热线写到招牌上，如何减少顾客拨错？',
        '门店热线怎么分组才好读',
        '把号码按不同节奏读给同事听，核对记录。',
      ],
      [
        '客服和个人共用一个手机号码，有哪些不便？',
        '什么时候应该把工作号码独立出来',
        '列出交接、隐私和非工作时段来电三种情形。',
      ],
    ],
  },
  plate: {
    客户常问: [
      [
        '选车牌时，连号和对称号哪个更好记？',
        '车牌偏好怎么在连号和对称号之间取舍',
        '列出两种偏好的原因，实际可选范围以当地官方渠道为准。',
      ],
      [
        '想把纪念日放进车牌，备选怎么排？',
        '从纪念日整理一份车牌偏好清单',
        '保留多种排列组合，避免把某一组合当作一定能选到的号码。',
      ],
      [
        '线上选车牌要事先准备哪些材料？',
        '线上选号前先核对哪些信息',
        '核对车辆资料、办理地点和当地官方平台提示。',
      ],
    ],
    行业热点: [
      [
        '新能源车主如何整理自己的号牌偏好？',
        '新能源车牌的字母和数字怎么搭配更好记',
        '先核对当地公布的号牌规则，再排列偏好。',
      ],
      [
        '异地上牌前，应该从哪里核对选号条件？',
        '异地办理前，哪些条件要向当地确认',
        '以当地交管部门发布的信息为准，提前确认办理资格。',
      ],
      ['线上选车牌要事先准备哪些材料？', '选号前的资料准备', '按当地官方要求核对资料清单。'],
    ],
    同行案例: [
      [
        '家庭用车有多位驾驶人，如何统一车牌偏好？',
        '一家人如何选出都好记的车牌组合',
        '每人列出三种偏好，找出共同点并准备备选。',
      ],
      [
        '只看中一个号牌组合，现场没有该怎么选？',
        '想要的组合不可选时如何保留备选',
        '把数字、节奏和字母分别排序，按现场可选范围调整。',
      ],
    ],
  },
}

export function inputRows(p: Parameters): Material[] {
  const manual: Material[] = p.material
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((text) => ({
      text,
      source: '手动输入',
      angle:
        (p.inputTitle && text.startsWith(p.inputTitle) ? p.inputTitle : text.slice(0, 60)).replace(
          /[。？！!?]+$/,
          '',
        ) || '核对选号需求',
      check:
        p.sector === 'mobile'
          ? '核对实际使用场景，并向运营商确认资费和合约条件。'
          : '整理可接受的组合，办理条件及可选范围以当地官方渠道为准。',
    }))
  return [
    ...manual,
    ...p.sources.flatMap((source) =>
      casesFor[p.sector][source].map(([text, angle, check]) => ({ source, text, angle, check })),
    ),
  ]
}

export const isPlatform = (agent: Agent): agent is Channel => agent !== '市场情报' && agent !== '营销策划'
