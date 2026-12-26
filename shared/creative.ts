import type {Asset,Base} from './model.ts'
import {budgetBands} from './market.ts'
export {defaultKnowledge as ideaKnowledge} from './enterprise.ts'

export const ideaCategories=['认知反差','消费冲突','社会话题','情感冲突','选择站队','互动竞猜','预算挑战','消费升级','数字美学','数字文化','社会热点','名人研究','系列栏目','节日营销','商业节点','商务身份','高端礼赠','情感纪念','品质生活','稀缺数字','价值认知','跨界联想','视觉艺术','故事营销','热点借势','审美投票','趣味测试','游戏挑战']
export const audiences=['企业主及创业者','高管及商务人士','高净值个人消费者','靓号升级客户','个性化及纪念型客户'] as const
export const purposes=['品牌传播','精准获客','日常销售','娱乐互动','流量曝光','需求激发','价值教育','信任建立','咨询转化','老客升级'] as const
export const grades=['优先推荐','推荐保留','建议优化','不建议采用'] as const
export const dependencies=['无需商品','可选商品','必须关联','待匹配商品'] as const
export const origins=['人工灵感','AI 自主构思','AI 联网研究','AI 完善','AI 延伸','AI 融合','AI 改写'] as const
export const webModes=['自主研究','同行研究','社会热点研究','名人话题研究','跨行业研究','营销节点研究','热门玩法研究','数字文化研究'] as const
export const thinkModes=['自由构思','指定方向','创意延伸','创意融合','营销节点','商品特征','完善灵感','营销改写'] as const
export const depths=['快速','标准','深度'] as const
export const timeRanges=['AI 判断','近7天','近30天','未来30天','自定义'] as const
export const productModes=['AI 判断','无需商品','结合商品库'] as const
export const noveltyLevels=['稳妥','均衡','大胆'] as const
export const audienceFocus:Record<string,string>={
  企业主及创业者:'开业与事业里程碑、个人审美、商务第一印象、消费分歧与预算取舍。避免用号价证明实力。',
  高管及商务人士:'社交印象、风格表达、商务礼赠与私人偏好。允许对同一串数字有相反解读。',
  高净值个人消费者:'长期使用与收藏兴趣、低调和醒目之间的选择、精品的独特性和跨品类消费偏好。',
  靓号升级客户:'已有号码的情感沉淀和新品的吸引力，换一种排列或增加预算的理由不限于更多连号。',
  个性化及纪念型客户:'数字里的家庭记忆、礼物惊喜、独特含义或隐藏规律。避免索取完整生日和电话。'
}
export const ideaLimit=20
export const scoreWeights={业务关联:20,客户吸引力:20,趣味传播:20,商业价值:20,新颖程度:10,品牌调性:5,延伸空间:5} as const
export type IdeaScores=Record<keyof typeof scoreWeights,number>
export const foundations=['自主构思','假设预算','虚构情景','商品标价','公开资料'] as const
export const eventStages=['起拍','挂牌','竞价','落槌','履约','悔拍','流拍','重新挂牌','其他事件'] as const
export type IdeaEvent={date:string;dateQuote?:string;stage:typeof eventStages[number];recency:'近期事件'|'历史事件';fulfillment:string}
export type Origin=typeof origins[number]
export type Grade=typeof grades[number]
export type Dependency=typeof dependencies[number]
export type Purpose=typeof purposes[number]
export type IdeaRequest={
  // provider marks the legacy web service. The approved CLI connection is frozen in execution.
  execution?:import('./harness.ts').Execution
  provider:'local'|'deepseek'
  channel:'think'|'web'; mode:typeof webModes[number]|typeof thinkModes[number]
  partnerIds?:string[];autoSeed?:boolean;part?:typeof rewriteParts[number]
  seedId:string; audience:string; purpose:Purpose|''; categories:string[]; focus:string; subject:string
  novelty:typeof noveltyLevels[number]; product:typeof productModes[number]; count:number
  depth:typeof depths[number]; range:typeof timeRanges[number]; from:string; to:string
  budget:number; searchRate:number; fetchRate:number
}
export const blankRequest=(channel:IdeaRequest['channel']='think'):IdeaRequest=>({
  channel,provider:'deepseek',mode:channel==='think'?'自由构思':'自主研究',seedId:'',audience:'',purpose:'',categories:[],focus:'',subject:'',
  novelty:'均衡',product:'AI 判断',count:0,depth:'标准',range:'AI 判断',from:'',to:'',budget:0,searchRate:.005,fetchRate:.005
})
export const webLimits={快速:{rounds:1,reads:2},标准:{rounds:2,reads:4},深度:{rounds:3,reads:6}}
export type Source={ref:string;title:string;url:string;published:string;excerpt:string;accessed:number;quote?:string}
export const rewriteParts=['标题与正文','仅标题','仅正文'] as const
export const strategies=['自主创新','外部灵感研究','优秀创意延伸','创意交叉融合'] as const
export type Strategy=typeof strategies[number]
export type SupplyPolicy={
  goal:number;maxRounds:number;reserveDays:number;strategies:Strategy[]
  refill:boolean;explore:boolean;draw:boolean
}
export const defaultSupply=():SupplyPolicy=>({goal:5,maxRounds:8,reserveDays:7,strategies:[...strategies],refill:true,explore:true,draw:true})
export type SupplyRound={
  day:string;round:number;policy:SupplyPolicy;limit:number;template:IdeaRequest;revision?:string
  strategy?:Strategy;plan?:string;effective?:string[];today?:number;ready?:number;consumed?:number
  drawn?:string[];gap?:number;stop?:string;next?:string
}
export const valueWeights={吸引力:30,新颖度:25,业务相关:20,客群适配:15,制作可行:10} as const
export const copyWeights={标题吸引力:30,标题清晰度:25,正文可读性:20,内容具体:15,题文一致:10} as const
export const ideaKinds=['全新','有效延伸','创意融合','普通变体','表达修订'] as const
export type IdeaAudit={
  value:number;copy:number;valueScores:Record<keyof typeof valueWeights,number>
  copyScores:Record<keyof typeof copyWeights,number>;kind:typeof ideaKinds[number]
  expression:string
}
export type IdeaBrief={
  concept:string;plan:string;assumption:string;match:string;difference:string
  contributions:string[];action:string
}
export type CopyVersion={title:string;description:string;at:number;jobId:string;audit?:IdeaAudit}
export type RevisionDraft={
  sourceId:string;sourceVersion:number;title:string;description:string;brief:IdeaBrief
  audit:IdeaAudit;grade:Grade;reason:string;appliedAt?:number
}
export type IdeaAnalysis={
  mechanism?:string;foundation?:typeof foundations[number];scores?:IdeaScores;score?:number
  finding?:string;event?:IdeaEvent;priceBands?:string[]
  audience:string; purpose:Purpose|''; motivation:string; scene:string; hook:string; value:string; concern:string
  directions:string[]; dependency:Dependency; products:{id:string;version:number;features?:string}[]
  grade:Grade|''; reason:string; transfer:string; sources:Source[]; suggestion:string
}
export const emptyAnalysis=():IdeaAnalysis=>({
  audience:'',purpose:'',motivation:'',scene:'',hook:'',value:'',concern:'',directions:[],dependency:'无需商品',products:[],
  grade:'',reason:'',transfer:'',sources:[],suggestion:''
})
export type Creative=IdeaAnalysis & {
  categories:string[]; origin:Origin; link:string; note:string; jobId:string; parentId:string
  parents?:string[];brief?:IdeaBrief;audit?:IdeaAudit;versions?:CopyVersion[]
  adoptedAt?:number;featured?:boolean;extendable?:boolean;usedAt?:number;drawnAt?:number
  expiresOn?:string;needsDate?:boolean;editedAt?:number
  eventDate?:string
  feedback:{text:string;at:number;actor:string}[]
}
export function creativeOf(a:Asset):Creative{
  if(a.creative)return a.creative
  const legacy:Record<string,string>={'用户投票':'审美投票','趣味营销':'趣味测试','情感营销':'情感纪念','数字挑战':'游戏挑战','节日创意':'节日营销','视觉创意':'视觉艺术'}
  return {...emptyAnalysis(),categories:[legacy[a.category]||a.category],origin:'人工灵感',link:'',note:'',jobId:'',parentId:'',feedback:[],
    directions:a.topic?[a.topic]:[]}
}
export const ideaStatus=(a:Asset)=>a.state==='out'?'已停用':a.state==='paused'?'待确认':a.creative?.adoptedAt?'已采纳':'已收录'
export function currentIdeaProducts(idea:Asset,lookup:(id:string)=>Asset|undefined){
  const meta=idea.creative
  if(meta?.dependency==='待匹配商品')return false
  if(meta?.dependency!=='必须关联')return true
  return meta.products.length>0&&meta.products.every(({id,version})=>{
    const item=lookup(id)
    return item?.kind==='product'&&item.state==='active'&&item.updatedAt===version
  })
}
// Only current listing prices qualify. Never use the budget or auction amount in the text.
export const ideaPriceOptions:[string,string][]=[['','不限商品标价'],['core','5 万元及以上'],['linked','全部已标价商品'],
  ...budgetBands.map((label,i):[string,string]=>[String(i),label])]
const priceThresholds=[1,3,5,10,30,100].map(n=>n*1_000_000)
const priceIndex=(fen:number)=>priceThresholds.filter(n=>fen>=n).length
export function ideaBand(fen:number){
  return fen>0?budgetBands[priceIndex(fen)]:'标价待核'
}
export function matchesIdeaPrice(idea:Asset,choice:string,lookup:(id:string)=>Asset|undefined){
  if(!choice)return true
  if(!currentIdeaProducts(idea,lookup))return false
  return !!idea.creative?.products.some(({id,version})=>{
    const p=lookup(id)
    if(p?.kind!=='product'||p.state!=='active'||p.updatedAt!==version||!p.price)return false
    return choice==='linked'||(choice==='core'?p.price>=5_000_000:String(priceIndex(p.price))===choice)
  })
}
export const analysisLabels={motivation:'客户心理',scene:'触发场景',hook:'吸引机制',value:'商业价值',concern:'潜在顾虑'} as const
export type IdeaConfig=Base & {custom:string[]}
export type IdeaSchedule=Base & {
  title:string; enabled:boolean; weekdays:number[]; time:string; request:IdeaRequest; review:boolean
  supply?:SupplyPolicy;revision?:string
  nextAt:number; lastAt:number; lastJob:string
}
export const jobLabels={queued:'排队中',running:'研究中',done:'已完成',failed:'失败',cancelled:'已终止'}
export type JobStatus=keyof typeof jobLabels
export const activeJob=(j:{status:JobStatus})=>j.status==='running'||j.status==='queued'
export type IdeaTrace={
  candidates?:{title:string;description:string;hook:string;value:string;grade:Grade|'';score?:number;reason:string;refs:string[];result:string;brief?:IdeaBrief;audit?:IdeaAudit;id?:string}[]
  pending?:string[]
  products?:{ref:string;info:string}[]
  events:{at:number;step:string;detail:string}[]
  results:{url:string;title:string;snippet:string;published:string;query:string;status:string}[]
  pages:Source[]
  skipped:{title:string;reason:string}[]
  saved:{id:string;title:string;reason:string}[]
}
export type IdeaJob=Base & {
  run?:import('./harness.ts').RunInfo
  request:IdeaRequest; origin:Origin; status:JobStatus; step:string; startedAt:number; endedAt:number; error:string
  supply?:SupplyRound;revision?:RevisionDraft;chosen?:string[];auto?:boolean
  scheduleId:string; scheduleRevision?:string;review:boolean; previousId:string; resultIds:string[]; model:string
  inputTokens:number; outputTokens:number; searches:number; reads:number; estimate:number; modelCost:number
  trace?:IdeaTrace
}
export function originOf(r:IdeaRequest):Origin{
  if(r.mode==='创意融合')return 'AI 融合'
  if(r.mode==='营销改写')return 'AI 改写'
  return r.channel==='web'?'AI 联网研究':r.mode==='创意延伸'?'AI 延伸':r.mode==='完善灵感'?'AI 完善':'AI 自主构思'
}
export function categoriesFor(custom:string[]=[]){return [...new Set([...ideaCategories,...custom])]}
export function money(n:number){return Number(n.toFixed(4)).toString()}
export function validHttpLink(value:string){
  try{
    const u=new URL(value)
    return ['https:','http:'].includes(u.protocol)&&!u.username&&!u.password&&u.hostname.includes('.')&&!/^(localhost|127\.|0\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(u.hostname)&&!u.hostname.endsWith('.local')
  }catch{return false}
}
export function researchLink(value:string){
  if(!validHttpLink(value))return ''
  const url=new URL(value)
  const page=url.origin+url.pathname
  return page.length>240||/(?:\d[- ]?){11}|sk-|token|secret|password/i.test(page)?url.hostname:page
}
