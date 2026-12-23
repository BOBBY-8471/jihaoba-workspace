import { directions } from './types.ts'
import type { Task, Evidence } from './types.ts'

// The same brief is used for the preview, the model and the server's tool budget.
const terms = {
  business: ['做生意 怎么选 客户好记 尾号', '做生意 好记'],
  compare: ['豹子号 顺子号 预算 怎么选', '选号 预算'],
  personal: ['生日号 纪念日 情侣号 怎么选', '生日号'],
  peers: ['选号平台 靓号推荐 尾号 选号技巧', '靓号推荐'],
} as const
const specific =
  /过户|低消|保底消费|最低消费|合约|预存|携号转网|解绑|二次放号|诈骗|交易安全|拍卖|继承|转让|退网|注销|维权|违约金/
export function searchPlan(task: Pick<Task, 'query' | 'direction'>) {
  const query = task.query.trim()
  const base = /手机|靓号|号卡/.test(query) ? query : ('手机靓号 ' + query).trim()
  const direction = task.direction ?? 'mixed'
  if (specific.test(query)) return { label: '指定问题', queries: [base], platform: base, explicit: true }
  const axes = direction === 'mixed' ? (['business', 'compare', 'peers'] as const) : [direction]
  const combine = (extra: string) => [...new Set((base + ' ' + extra).split(/\s+/))].join(' ')
  return {
    label: directions[direction],
    queries: [...new Set(axes.map((a) => combine(terms[a][0])))],
    platform: combine(direction === 'mixed' ? '选号' : terms[direction][1]),
    explicit: false,
  }
}

export const business =
  /商务|工作号|企业用号|企业主|业务员|做销售|对外销售|做业务|销售人员|销售职业|销售电话|业务电话|销售热线|企业热线|生意用号|企业形象|生意|开店|商家|店主|门店|招牌|门头|名片|业务号|销售用|商用|店铺|接单|客户.{0,5}(?:记|听|拨|联系)|顾客.{0,5}(?:记|听|拨|联系)|热线/
export const memory =
  /好记|好读|易记|易读|方便记|记忆|记住|试拨|拨号盘|口头报|听错|试按|好念|好背|顺口|读法|复述|好报|分组|辨识度|容易记|朗朗上口|上口|读起来|记得住/
export const pattern =
  /豹子|顺子|顺号|连号|[三四五六七八九]连|对称号?|镜子号|回文|梯子号|重叠号|双尾|尾数|尾号|号型|号码组合|数字组合|重复数字|AABB|ABAB|ABBA|ABCD|AAA|AAAB/i
export const personalUse = /生日号?|纪念日|纪念号|情侣号?|亲子号|结婚纪念|周年|礼物|送礼|专属日期/
export const budget =
  /价格|售价|值不值|多少钱|估价|定价|贵不贵|预算|选购|值钱|价位|价差|费用|采购成本|用号成本|溢价|月租|性价比|划算|报价|花费|花多少钱|价钱|总成本|便宜|月费|同价|花销/
export const location = /归属地|本地号|异地号|号段|区号|常用城市|本地号码/
export const display =
  /选号平台|选号网|靓号网|号码网|靓号推荐|号码推荐|热门号型|靓号专区|靓号精选|靓号分类|精选靓号|靓号商城|在线选号|挑号|选号攻略|选号技巧|选号指南|选号参考|选号方案/
const choice =
  /挑选|怎么选|如何选|哪种|哪个好|选什么|选哪|怎么挑|怎么挑选|选购|适合|对比|比较|区别|值得买|想买|求推荐|求购|想选|想办|想换|选号|换号|买号|买靓号|买手机靓号|有意购买|购号|选择.{0,6}(?:号码|靓号)/
export const offTopic =
  /起诉|诉请|诉讼|法院|判决|判例|驳回|获刑|裁判|拘留|纠纷|法律规定|法律效力|以案说法|法治报|侵犯权益|消费者权益|维权|投诉|违约金|退网|过户遭|过户受|被迫|被要求|无法取消|强制|违规绑定|靓号协议|降档|二次(?:放号|放码|号码)|二次上岗|号码再利用|前任?机主|注销|解绑|盗刷|诈骗|被骗|倒卖|拍卖|法拍|涉案|机主去世|号码继承|遗产|长期使用靓号|过户手机号|信用卡|催收/
export const superstition =
  /风水|数字能量|转运|磁场|命理|开运|生辰八字|测吉凶|旺财|招财|改运|算命|周易|八字选号|大吉大利|吉凶查询/
export const mobileContext =
  /手机号码?|手机[“”"]?靓号|靓号|优选号码|二次号|号码焕新|二次号码|二次放号|手机卡|通信费|携号转网|号卡|尾号|连号|豹子号|顺子号|生日号|情侣号|选号|选号码|工作号|商务号|号段|号码组合|AABB|ABAB|ABBA|ABCD/i
export const outside =
  /车牌|车管所|机动车号牌|车号牌|号牌选号|(?:游戏|直播|QQ|宽带|固话|座机)(?:靓号|号码|账号)|400电话|网络电话|虚拟号码/i
export const inquiryPattern =
  /求推荐|求购|想买|想选|我想换|帮忙选|帮我选|选哪个|大家.{0,5}会选|哪一个好|正在纠结|大家觉得|请教各位/
export const salesSignals = [
  ['询问选号', inquiryPattern],
  ['商务场景', business],
  ['号码记忆', memory],
  ['号型偏好', pattern],
  ['预算比较', budget],
  ['生日纪念', personalUse],
  ['地域号段', location],
  ['同行展示', display],
  ['选号比较', choice],
] as const

export function signalsFor(text: string) {
  return salesSignals.filter(([, match]) => match.test(text)).map(([name]) => name)
}
export function salesExclusion(title: string, preview: string, task: Task) {
  if (outside.test(title)) return '非手机靓号'
  if (searchPlan(task).explicit) return
  const specificTitle = sellerMaterial(title)
  if (offTopic.test(title) || (offTopic.test(preview) && !specificTitle)) return '售后、纠纷或社会新闻'
  if (superstition.test(title) || (superstition.test(preview) && !specificTitle)) return '运势或迷信宣传'
  if (!specificTitle && !sellerMaterial(preview)) return '缺少具体选号需求或卖点'
}

export function salesIntent(text: string) {
  return (
    business.test(text) ||
    memory.test(text) ||
    pattern.test(text) ||
    personalUse.test(text) ||
    budget.test(text) ||
    location.test(text) ||
    display.test(text) ||
    inquiryPattern.test(text) ||
    /如何选|怎么选|选什么|怎么挑|选哪|挑选|换号|买靓号/.test(text)
  )
}
// A heading, table label or introductory promise cannot support a decision on its own.
export function leadOnly(text: string) {
  const value = text.trim()
  return (
    /[：:]$|记住这句|记住这点|记住以下|(?:整理|分享|总结|带来).{0,26}(?:方法|攻略|技巧|指南|干货|建议|经验).{0,14}$|(?:一看就会|一篇看懂|往下看|教你怎么选)[。！]?$/.test(
      value,
    ) ||
    (value.length < 38 &&
      /^(?:第?[一二三四五六七八九十\d]+[、.．）) ]|[（(][一二三四五六七八九十\d]+[)）])/.test(value) &&
      !/[。！；，]/.test(value))
  )
}
export function sellerMaterial(text: string) {
  if (offTopic.test(text) || superstition.test(text) || !salesIntent(text)) return false
  // A number mentioned in a transfer or service dispute is not a preference.
  if (/过户|机主|低消|最低消费|保底消费|协议|转让|签约|预存|转网/.test(text))
    return /选号|挑选|怎么选|如何选|预算|性价比|对比|比较|选购|想买/.test(text) || memory.test(text)
  return true
}
export function sellerEvidence(text: string) {
  return !leadOnly(text) && sellerMaterial(text)
}

export function usableOriginal(task: Task, evidence: Evidence) {
  return evidence.kind !== '公开评论' && (searchPlan(task).explicit || sellerEvidence(evidence.excerpt))
}
export function directionMatch(text: string, task: Task) {
  switch (task.direction) {
    case 'business':
      return business.test(text) || memory.test(text)
    case 'compare':
      return pattern.test(text) || budget.test(text)
    case 'personal':
      return personalUse.test(text)
    case 'peers':
      return display.test(text)
    default:
      return salesIntent(text)
  }
}
export function salesWeight(text: string, task: Task) {
  const strong = task.direction && task.direction !== 'mixed' && directionMatch(text, task)
  return (
    Number(strong) * 15 +
    Number(choice.test(text)) * 5 +
    Number(/口头|名片|门店|门头|接单|店招|试拨|拨号盘|对外销售|复述|听错|按起来|读起来/.test(text)) * 6 +
    Number(inquiryPattern.test(text)) * 14 +
    Number(business.test(text) && memory.test(text)) * 6 +
    Number(pattern.test(text) && budget.test(text)) * 5 +
    Number(personalUse.test(text)) * 3 +
    Math.min(5, signalsFor(text).length) * 2
  )
}
