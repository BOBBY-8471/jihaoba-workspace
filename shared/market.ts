import type {Base} from './model.ts'
import type {IdeaTrace,JobStatus,IdeaRequest} from './creative.ts'
import {customerRules} from './customerPolicy.ts'
import type {PolicyIssue} from './customerPolicy.ts'

export type TopicGroup={name:string;topics:string[]}
export const marketDirections=[
  {name:'圈层与社会认同',priority:'S',weight:15,topics:['同行参照','商会与圈层认同','合作伙伴影响','接触更高层级客户','群体认同与自我表达']},
  {name:'商务身份与个人形象',priority:'S',weight:15,topics:['商务名片','初次见面印象','个人品牌辨识度','职业身份匹配','低调表达']},
  {name:'事业发展与消费升级',priority:'S',weight:15,topics:['创业成立公司','企业扩张与融资','升职与成为合伙人','签下大单','成就纪念与自我奖励','行业身份变化']},
  {name:'商业价值与实际回报',priority:'S',weight:15,topics:['不买的理由','商务联络价值','记忆与口头转述','微信时代的号码价值','长期持有的意义','其他投入的取舍']},
  {name:'高端号码进阶与升级',priority:'S',weight:15,topics:['首次升级商务号','4A升级5A','5A升级6A','6A升级7A或8A','升级老号段','整体排列与数字偏好','归属地变化','换号或增加第二个号','再次购买']},
  {name:'稀缺性与高端消费',priority:'A',weight:8,topics:['稀有排列与替代性','公开成交案例','收藏偏好','顶级号码审美','等待与错过','价格差异认知']},
  {name:'数字偏好与情感价值',priority:'A',weight:5,topics:['数字偏爱','低调审美','个人纪念','企业周年','家庭礼赠','商务礼赠']},
  {name:'重大选购决策',priority:'A',weight:5,topics:['号段与连号等级','本地与异地','同级报价比较','大额预算取舍','单号与多号','报价合理性']},
  {name:'高价值交易安全与信任',priority:'S',weight:7,topics:['大额付款与过户顺序','卖家转让资格','历史权属问题','平台与个人交易','实名登记确认','履约保障']}
] as const
export const marketTaxonomy:TopicGroup[]=marketDirections.map(({name,topics})=>({name,topics:[...topics]}))
export const previousCategories:Record<string,number>={
  商务与身份:1,企业经营:2,预算与价格:7,号码选购:7,号码升级:4,交易安全:8,使用与服务:7,情感与特殊偏好:6,新兴市场需求:3
}
export function updatedCategory(category:string,text=''){
  if(!Object.hasOwn(previousCategories,category))return category
  const i=/圈层|商会|同行参照|社会认同/.test(text)?0:/升级|进阶|再买|再次购买/.test(text)?4:
    /稀缺|稀有|收藏/.test(text)?5:/付款|支付|交易安全|卖家|过户/.test(text)?8:
    /事业|扩张|公司成立|企业成立|融资|创业/.test(text)?2:/回报|商业价值|值得|微信|有没有用|意义/.test(text)?3:previousCategories[category]
  return marketDirections[i].name
}
export const marketReferences=['高端腕表','豪华汽车消费','高端白酒','企业家消费行为','商会及商务社交','高净值人群消费研究','消费心理学','个人品牌','企业经营案例']
export const discoveryPaths=['直接发现','潜在推理'] as const
export type DiscoveryPath=typeof discoveryPaths[number]
export const marketBusiness=[
  '日常成交中，2 万元左右的订单相对较多，主要通过同行资源代卖。合作方式只用于评估供货能力，营销面向终端买家。',
  '5 万元及以上是企业重点自营方向，单笔利润潜力较高。',
  '数十万至数百万元的顶级号码成交较少、资金占用高，单笔成交价值大，具有战略意义。'
].join('')
export const decisionCheck='结合具体终端买家和场景，什么会促使他购买或升级，什么又会让他犹豫或放弃？'
export const customerChecks=[
  ['创业者、中小企业主','什么情况下愿意花一两万元换一个好号码？'],
  ['成熟企业经营者','为什么愿意投入数万元提升商务形象？'],
  ['高端企业客户','为什么愿意花几十万元购买一个号码？'],
  ['已有靓号客户','什么因素促使其追加预算升级号码？'],
  ['顶级靓号爱好者','什么因素使其愿意高价购买或等待特定号码？'],
  ['礼赠及纪念客户','什么特殊事件会产生礼赠或纪念购号需求？']
] as const
// A business peer at a dinner is not necessarily a distributor. Use the buyer's role and goal, never the listing price.
const [startup,operator,enterprise,upgrade,collector,gift]=customerChecks
function customerGroup(text:string){
  if(/礼赠|送礼|赠送|纪念|周年|生日礼物|送给/.test(text))return gift
  if(/已(?:经)?(?:拥有|持有|有).{0,10}(?:靓号|连号|[4-8]A)|存量客户|升级号码|号码升级|追加预算|复购|再次购买|(?:[4-8]A|[四五六七八]连).{0,10}(?:升|换)/i.test(text))return upgrade
  if(/爱好者|收藏家|收藏者|发烧友|顶级靓号|顶级号码/.test(text))return collector
  if(/创业者|创业初期|初创|刚创业|中小企业|小微企业|个体户|小店主|新公司/.test(text))return startup
  if(/高端企业|高净值|大企业|集团客户|大型企业|高端商务/.test(text))return enterprise
  if(/成熟企业|成熟的企业|企业经营者|生意人|企业主|企业老板|企业家|公司负责人/.test(text))return operator
}
type CheckTarget={audience?:string;focus?:string;title?:string;stage?:string;category?:string;categories?:string[];band?:string;min?:number|null;max?:number|null}
export function marketCheck(target:CheckTarget){
  const audience=customerGroup(target.audience?.trim()||'')
  const context=[target.title,target.focus].filter(Boolean).join(' ')
  const purpose=customerGroup(context)
  const isUpgrade=target.stage==='升级'||target.category===marketDirections[4].name||
    target.categories?.length===1&&target.categories[0]===marketDirections[4].name
  let group=audience||purpose
  if(audience!==gift&&audience!==collector&&audience!==upgrade){
    if(purpose===gift||purpose===collector||purpose===upgrade)group=purpose
    else if(isUpgrade)group=upgrade
  }
  if(!group)return {customer:'',question:decisionCheck}
  const [customer,example]=group
  // A provided budget takes precedence over the illustrative amounts in the first three questions.
  const amounts=[target.audience,context].filter(Boolean).join(' ')
  const hasBudget=target.min!=null||target.max!=null||!!target.band||
    /[\d一二三四五六七八九十百两几数]+(?:\.\d+)?\s*(?:[万千](?!人(?!民币)|家|名|户)|元)|\d+(?:\.\d+)?\s*w\b|预算\s*[约为在是：:]?\s*\d{4,}/i.test(amounts)
  if(hasBudget){
    if(group===startup)return {customer,question:'在给定预算内，什么情况下愿意换一个好号码？'}
    if(group===operator)return {customer,question:'在给定预算内，为什么愿意为商务形象换号？'}
    if(group===enterprise)return {customer,question:'在给定预算内，什么价值会促使企业客户购买这个号码？'}
  }
  return {customer,question:example}
}
export function requestCheck(request?:MarketRequest,seed?:MarketPoint){
  if(!request?.seedId||!seed)return marketCheck(request||{})
  return marketCheck({...request,audience:request.audience||seed.audience,stage:seed.stage,category:seed.category,band:seed.band})
}
export const marketModes=['AI 自主探索','指定方向研究','自定义研究'] as const
export const customerTypes=[...customerChecks.map(([name])=>name),'企业经营者','创业者','中小企业主','商贸从业者','工程行业客户','高端商务人士','企业机构','高端礼赠客户','靓号爱好者','个人品牌从业者']
export const budgetBands=['1 万元以下','1–3 万元','3–5 万元','5–10 万元','10–30 万元','30–100 万元','100 万元以上'] as const
export const phoneLevels=['4A','5A','6A','7A','8A','个性号码'] as const
// An upper bound on the entire batch, including evidence for existing cards.
export const marketLimits={快速:2,标准:4,深度:6} as const
export const findings=['新增核心需求','新增细分场景','深化已有需求','重复跳过'] as const
export type Finding=typeof findings[number]
export const relations=['直接支持','部分支持','跨行业类比','无关'] as const
export type Relation=typeof relations[number]
export type MarketReview={
  kind:Finding;novelty:number;usability:number;reason:string;relatedId?:string
}
export type ResearchLens={
  customer:string;capacity:string;motive:string;phase:string;trigger:string;scene:string;method:string
}
export type ReviewEntry=MarketReview & {
  code:string;title:string;matches:string[];target?:string;discarded?:string
  evidence:{ref:string;relation:Relation;reason:string}[]
}
// Titles are read outside the library too. Do not change source passages or manual notes.
export function marketTitle(raw:string){
  const title=raw.trim()
  if(!title||/手机(?:靓号|号|连号|尾号|[4-8四五六七八](?:A|连)号)/i.test(title))return title
  const graded=title.replace(/(?<![a-z0-9])([4-8])\s*A(?![a-z0-9])(?:\s*的?(?:靓号|号码|号(?!段|型|商|源)))?(?![^。！？]*[4-8]\s*A)/i,
    (_,level:string)=>level+'A手机号')
  if(graded!==title)return graded
  if(/靓号/.test(title))return title.replace('靓号','手机靓号')
  if(/号码/.test(title))return title.replace(/(?:电话)?号码/,'手机号码')
  if(/[买换选挑收找]号(?!段|型|商|源)/.test(title))return title.replace(/([买换选挑收找])号(?!段|型|商|源)/,'$1手机号')
  return '手机靓号 · '+title
}
export const marketCarriers=['移动','联通','电信','广电'] as const
export const purchaseStages=['认知','比较','询价','交易','使用','升级'] as const
export const webSources=['公开问答','行业网站','消费研究','人物访谈','学术研究','运营商官网','监管部门官网','新闻媒体','司法拍卖','消费者投诉','论坛讨论','其他公开网页'] as const
export const marketTime=['不限','近7天','近30天','自定义'] as const
export const evidenceTypes=['直接需求','间接需求','事件驱动需求','潜在需求'] as const
export const trustLevels=['高','中','低','待验证'] as const
export const valueGrades=['S','A','B','C','D'] as const
export const previousFactors=[
  ['业务相关性',25],['购买意向',20],['消费能力匹配',15],['资源匹配',15],['证据强度',15],['需求持续性',10]
] as const
export const factors=[
  ['核心客户匹配度',20,'目标客户是否明确，潜在客户规模和可触达范围如何？'],
  ['激发购买意愿的潜力',20,'什么会促使终端客户从无意购买转为询价、升级或主动选号？'],
  ['购买决策与成交可能性',20,'有明确用途、预算和时机吗？解决哪些顾虑能提高实际成交可能性？'],
  ['企业商品关联度',15,'分别看自营库存消化价值和同行资源承接能力。按适用的供货方式判断，不要求两者兼备。'],
  ['潜在商业价值',15,'结合单笔利润潜力、资金占用与战略价值判断。不能用标价代替利润。'],
  ['需求持续性',10,'看日常成交频次、再次购买或持续等待的需求。低频需求也可能有长期价值。']
] as const
export const scoringPrinciple='按客群和成交场景评分。不能因价格较低而扣分，也不能因标价极高而加分。商业价值与证据可信度分开判断。'
export type EvidenceType=typeof evidenceTypes[number]
export type Confidence=typeof trustLevels[number]
export type Rating={points:number;reason:string}
export function marketScore(ratings:Rating[],legacy=false){
  const weights=legacy?previousFactors:factors
  if(ratings.length!==factors.length)return null
  const score=Math.round(ratings.reduce((n,v,i)=>n+v.points*weights[i][1],0)/100)
  const grade=valueGrades[score>=90?0:score>=80?1:score>=70?2:score>=60?3:4]
  return {score,grade}
}
export type MarketSource={
  title:string;url:string;quote:string;published:string;accessed:number;channel:string;type:EvidenceType
  jobId:string;reason:string;fromResearch?:boolean;crossIndustry?:boolean;relation?:Relation
}
export function sourceCount(p:MarketPoint){
  return new Set(p.sources.map((s,i)=>s.url||'manual-'+i)).size
}
export function publication(value:string){
  return /^\d{4}-\d{2}-\d{2}T/.test(value)?value.slice(0,10):value
}
export type MarketFields={
  title:string;category:string;topic:string;audience:string;voice:string;decision:string;scene:string;need:string;pain:string;cause:string;fit:string;next:string
  stage:typeof purchaseStages[number]|'';band:typeof budgetBands[number]|'';levels:string[];carriers:string[];region:string
  ratings:Rating[]
}
export const emptyMarketFields=(category:string):MarketFields=>({
  title:'',category,topic:'',audience:'',voice:'',decision:'',scene:'',need:'',pain:'',cause:'',fit:'',next:'',stage:'',band:'',levels:[],carriers:[],region:'',ratings:[]
})
export interface MarketPoint extends Base,MarketFields{
  review?:MarketReview
  origin:'AI 联网研究'|'AI 假设'|'人工录入'|'演示示例'
  discovery:DiscoveryPath
  scoring?:'分客群'
  decisionQuestion?:string
  previousRatings?:Rating[];previousAdjusted?:boolean;archived?:'历史服务问题'|'旧版示例'|PolicyIssue
  ignored:boolean;starredBy:string[];sources:MarketSource[];type:EvidenceType;confidence:Confidence
  jobIds:string[];adjusted:boolean;aliases:string[]
}
// Keep the business grade independent. Unreviewed legacy cards retain their business score.
export function marketRecommendation(p:MarketPoint){
  const value=marketScore(p.ratings)?.score
  if(value===undefined)return -1
  return p.review?(value*6+p.review.novelty*2+p.review.usability*2)/10:value
}
export function marketSearchText(p:MarketPoint){
  return [p.title,p.origin,p.voice,p.decision,p.discovery,p.need,p.pain,p.topic,p.category,p.cause,p.fit,p.next,p.region,p.audience,p.scene,p.stage,p.band,p.type,
    ...p.aliases,...p.levels,...p.carriers,...p.sources.flatMap(src=>[src.title,src.quote])].join(' ')
}
export type MarketSettings=Pick<IdeaRequest,'execution'|'provider'|'depth'|'budget'|'searchRate'|'fetchRate'>&{webEnabled:boolean}
export const marketDefaults:MarketSettings={provider:'deepseek',depth:'标准',budget:1,searchRate:.005,fetchRate:.005,webEnabled:true}
export interface MarketConfig extends Base{
  groups:TopicGroup[];settings:MarketSettings
}
export type DailyLimits=Omit<MarketSettings,'webEnabled'>
export interface MarketSchedule extends Base{
  id:'daily';enabled:boolean;time:string;limits:DailyLimits;paidAt:number
  lastAt:number;lastJob:string;pausedReason:string
}
export type FollowUpQuestion={id:string;title:string;question:string}
export type MarketRequest=Omit<MarketSettings,'webEnabled'>&{
  mode:typeof marketModes[number];categories:string[];audience:string;region:string;levels:string[];carriers:string[]
  min:number|null;max:number|null;range:typeof marketTime[number];from:string;to:string;channels:string[]
  focus:string;seedId:string;includeHypotheses?:boolean
}
export const blankMarketRequest=(settings=marketDefaults):MarketRequest=>{
  const {webEnabled,...rest}=settings
  return {...rest,provider:'deepseek',mode:'AI 自主探索',categories:[],audience:'',region:'',levels:[],carriers:[],min:null,max:null,
    range:'不限',from:'',to:'',channels:[],focus:'',seedId:'',includeHypotheses:true}
}
export function originalOnly(r:MarketRequest){
  return /(?:仅|只)(?:查找|寻找|需要|限|找|要|看|查|收录|接受|研究|用|提取|保留|基于|根据|使用|采信|引用)[^，。？！；\n]{0,12}(?:原文|真实|实证|证据|访谈|原话|成交记录|咨询记录)|(?:禁止|不要|不允许|不接受|无需|不做|不含|不用|拒绝)[^，。？！；\n]{0,8}(?:假设|推理|推测|推演|编造|猜测)/.test(r.focus)
}
export function allowHypotheses(r:MarketRequest){
  return !!r.includeHypotheses&&!originalOnly(r)
}
export type MarketTrace=Pick<IdeaTrace,'events'|'results'|'pages'|'skipped'>&{
  context?:MarketContext;crossIndustryRefs?:string[]
  recalled?:{id:string;title:string}[];reviews?:ReviewEntry[];stoppedSearch?:boolean
  followUp?:FollowUpQuestion;withdrawn?:number
  saved:{id:string;title:string;need?:string;decision?:string;question?:string;discovery?:DiscoveryPath;hypothesis?:boolean;reason:string;merged:boolean;added:number;confidence:Confidence;score:number|null;refs:string[];review?:MarketReview}[]
}
export type MarketContext={
  enterprise:string;customers:string;principles:string;inventory:string;instructions:string;skills:string[];coverage:string[];recent:string[]
  business?:string;check?:ReturnType<typeof marketCheck>;customerCoverage?:string[]
  recentSearches?:string[];priorities?:{name:string;weight:number;runs:number}[]
  recentPlans?:string[];distribution?:string[];opportunities?:string[]
}
export interface MarketJob extends Base{
  run?:import('./harness.ts').RunInfo
  title:string;request:MarketRequest;previousId:string;status:JobStatus;step:string;startedAt:number;endedAt:number;error:string
  scheduledDay?:string
  direction?:string;plan?:string;version?:number;restricted?:boolean
  lens?:ResearchLens;limit?:number;core?:number;scenarios?:number;duplicates?:number
  leadGoal?:number;hypotheses?:number;shortfall?:string
  model:string;inputTokens:number;outputTokens:number;searches:number;reads:number;pages:number;estimate:number;modelCost:number
  found:number;created:number;merged:number;pending:number;trace?:MarketTrace
}
export const previousMarketPrompt='研究中国大陆中高端手机靓号的真实购买场景。先查明谁在什么情况下遇到了什么选择或障碍，再说明原因、依据和企业承接条件。区分客户原话、商家供给、事件与推测，缺少依据时如实标为待验证。'
export const marketPrompt=[
  '你是美号网的市场需求研究员，研究中国大陆中高端手机靓号终端买家的消费心理。区分实际成交结构与企业战略，兼顾日常成交、重点自营和低频高价值需求。',
  '研究购买欲望从哪里来，什么变化会让一个原本满意的人考虑换号或加价，什么异议会让他迟迟不买。研究真实场景，也主动寻找否定靓号价值的意见。避免预设企业老板必然在意身份。',
  '从客户表达和成交案例直接发现需求，或参考跨行业消费研究提出可验证的靓号假设。区分事实和推理，模拟独白不能当作客户原话。',
  customerRules,decisionCheck,scoringPrinciple
].join('\n')
export const marketSkillNames=['全网市场研究','客户需求分析','市场情报核验']
export function marketScope(r:MarketRequest){
  return [r.audience,r.region,...r.levels,...r.carriers,r.min!==null||r.max!==null?(r.min??0)+' 元至 '+(r.max===null?'不限':r.max+' 元'):'',
    ...r.categories,...r.channels,r.range==='自定义'?r.from+' 至 '+r.to:r.range==='不限'?'':r.range].filter(Boolean).join(' · ')
}
export function marketMode(r:MarketRequest):MarketRequest['mode']{
  if(r.mode!=='AI 自主探索')return r.mode
  if(r.seedId||r.focus.trim())return '自定义研究'
  return marketScope(r)?'指定方向研究':r.mode
}
