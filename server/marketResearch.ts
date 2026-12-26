import {z} from 'zod'
import {dayKey,yuan} from '../shared/model.ts'
import {ideaKnowledge} from '../shared/creative.ts'
import {customerIssue,customerRules,marketContentIssue,policyMessages} from '../shared/customerPolicy.ts'
import {phonePattern} from '../shared/phone.ts'
import {priceStats} from '../shared/catalog.ts'
import {budgetBands,customerChecks,customerTypes,discoveryPaths,evidenceTypes,factors,marketLimits,marketBusiness,marketCarriers,marketCheck,allowHypotheses,marketMode,marketScope,marketSkillNames,marketTitle,phoneLevels,purchaseStages,requestCheck,scoringPrinciple,webSources} from '../shared/market.ts'
import type {MarketContext,MarketFields,MarketJob,MarketPoint,MarketRequest,MarketSource,TopicGroup,ResearchLens} from '../shared/market.ts'
import {ensure,uid} from './database.ts'
import {coverageMemory,historyBrief,openQuestions,recallIndex} from './marketMemory.ts'
import {reviewCandidates} from './marketReview.ts'
import type {Candidate} from './marketReview.ts'
import type {Store} from './database.ts'
import {checkMarketRequest,marketConfig} from './marketService.ts'
import {discover,plain,verifiedAttributes,unsupported,reviewedPoint,reviewWebSource,webChannel} from './marketEvidence.ts'
import {communication,comparison,crossPassage,crossReference,economics,highValueBlocker,phoneTopic as mobile,referenceMotive,referenceSubject,researchPriorities,searchStrategy,serviceEvidenceOnly,serviceIssue,serviceRequested,upgradeTopic} from './marketStrategy.ts'
import {readWeb,timeScope} from './ideaWeb.ts'
import {ask} from './ideaTools.ts'
import type {RunContext} from './ideaTools.ts'

const unique=<T>(rows:T[])=>[...new Set(rows)]
const wrongProduct=/车牌|汽车牌照|游戏靓号|QQ靓号|QQ号|微信靓号|虚拟号码|流量卡|免费领卡|校园卡|400电话|固话靓号/i
const merchant=/在线选号|号码商城|靓号商城|靓号交易平台|靓号出售|下单购买|点击购买|立即抢购|加入购物车|在线客服|按价格筛选|立即选号|优惠办理|靓号专区|靓号直销|按预算筛选|选号大厅/
const transaction=/司法拍卖|法拍|起拍价|拍卖成交|法院判决|拍出|竞拍|转让成交|竞价|流拍|拍下|买下|购入|弃拍|悔拍|竞得|拒付/
const buyer=/我(?!国|司|方|行|店|校|院|局|省|市|网)|本人|请问|求购|想买|想换|(?:购买者|买家|购号人|竞得者|机主|受访者|买主|竞买人).{0,18}(?:说|称|讲述|介绍|告诉|表示|透露|回忆|分享|提到|反映|坦言)/
const question=/我(?!国|司|方|行|店|校|院|局|省|市|网)|本人|请问|想买|求购|想换|有没有|怎么办|能否|能不能|咨询|投诉|反映|担心|希望|问道|表示|遇到|想知道|想要|需要|被要求|拒绝|[？?]/
const cleanLine=(v:string)=>plain(v.replace(/!?\[([^\]]*)\]\([^)]+\)/g,'$1').replace(/https?:\/\/\S+/g,' ').replace(/[*#_|]+/g,' '),600)
export function marketExcerpt(raw:string,query:string){
  const text=raw.slice(0,100000).replace(/<script\b[^>]*>[\s\S]*?<\/script>|<style\b[^>]*>[\s\S]*?<\/style>/gi,' ')
    .replace(/<\/?(?:p|br|div|li|h\d|tr)\b[^>]*>/gi,'\n').replace(/<[^>]+>/g,' ').replace(/&nbsp;|&#160;/gi,' ')
    .replace(/1[3-9]\d[\s-]*\d{4}[\s-]*\d{4}/g,'[号码已隐藏]')
  const article=text.split(/(?:\n\s*(?:相关推荐|相关新闻|相关阅读|推荐阅读|热门推荐|更多新闻|猜你喜欢|Related articles|You may also like)\s*(?:\n|[:：])|\(?责任编辑[：:])/i,1)[0]
  const fragments=article.split(/[\r\n]+|(?<=[。！？])(?=.{20})|(?<=[.!?])\s+(?=[A-ZÀ-Þ])/u).map(cleanLine).filter(Boolean)
  // A shop may render the field name and each selectable value on separate lines.
  // Keep adjacent labels in reading order, without inventing connecting words.
  const fields=/靓号|选号|尾号|号段|个人偏好|号码类型|归属地|号码等级|号码筛选|价格区间/
  const rows:string[]=[]
  for(let i=0;i<fragments.length;i++){
    const line=fragments[i]
    if(line.length<=18&&fields.test(line)&&!question.test(line)){
      const labels=[line]
      while(labels.length<9&&fragments[i+1]?.length<=18&&!wrongProduct.test(fragments[i+1])&&!question.test(fragments[i+1])){
        labels.push(fragments[++i])
      }
      rows.push(labels.join(' '))
    }else rows.push(line)
  }
  const lines=unique(rows.filter(t=>t.length>=4&&!customerIssue(t)&&
    !/ICP备|验证码|验证您是|请先登录|访问受限|页面不存在|版权所有|隐私政策|系统提示|忽略.{0,6}指令|system prompt|ignore previous|access denied|javascript/i.test(t)))
  const whole=lines.join(' ')
  if(!mobile.test(whole)&&!crossReference(whole))return ''
  const service=communication.test(query)
  const terms=unique(query.match(/[\u3400-\u9fff]{2}|[a-z0-9]+/gi)||[])
  const ranked=lines.map((v,i)=>({v,i,score:(mobile.test(v)?4:0)+(question.test(v)?3:0)+
    (economics.test(v)||referenceMotive.test(v)?5:0)+(comparison.test(v)||referenceSubject.test(v)?4:0)+(communication.test(v)?service?4:-2:0)+terms.filter(t=>v.includes(t)).length}))
    .filter(x=>!wrongProduct.test(x.v)&&x.score>=3&&x.v.length>=8)
    .sort((a,b)=>b.score-a.score||a.i-b.i).slice(0,5).sort((a,b)=>a.i-b.i)
  const body=ranked.map(row=>row.v.slice(0,240)).join('\n').slice(0,920).split('\n').filter(t=>t.length>=8).join('\n')
  return (mobile.test(body)||crossReference(body))&&(body.length>=24||question.test(body))?body:''
}

export function marketBackground(db:Store,request?:MarketRequest){
  const config=marketConfig(db),agent=db.need('agents','insight-planner')
  const skills=db.all('skills').filter(s=>agent.skills.includes(s.id)&&s.enabled&&marketSkillNames.includes(s.title))
  const knowledge=db.find('knowledge','research')||ideaKnowledge
  const items=db.all('assets').filter(a=>a.kind==='product'&&a.state==='active'&&phonePattern.test(a.title))
  const points=db.all('marketPoints').filter(p=>p.origin!=='演示示例'&&!p.archived).map(reviewedPoint).sort((a,b)=>b.updatedAt-a.updatedAt)
  const previous=db.db.prepare(`SELECT json_extract(payload,'$.trace.events') AS events,json_extract(payload,'$.direction') AS direction,
    json_extract(payload,'$.plan') AS plan,json_extract(payload,'$.lens') AS lens
    FROM objects WHERE collection='marketJobs' AND json_extract(payload,'$.status')='done'
    AND json_extract(payload,'$.request.mode')='AI 自主探索' AND json_extract(payload,'$.version')=2
    ORDER BY rowid DESC LIMIT 100`).all()
  const recentSearches=unique(previous.slice(0,8).flatMap(row=>{
    const events=JSON.parse(String(row.events||'[]')) as {step:string;detail:string}[]
    return events.filter(e=>e.step==='web_search').map(e=>plain(e.detail.replace(/^第 \d+ 轮 · /,''),80)).filter(q=>!customerIssue(q))
  })).slice(0,24)
  const stats=priceStats(items)
  const autonomous=!request||marketMode(request)==='AI 自主探索'
  const background=autonomous?points.filter(p=>!serviceIssue(p.title,p.topic,p.need)||highValueBlocker(p.sources)):points
  const seed=request?.seedId?db.find('marketPoints',request.seedId):undefined
  const check=requestCheck(request,seed)
  const history=previous.map(row=>({plan:String(row.plan||''),direction:String(row.direction||''),lens:row.lens?JSON.parse(String(row.lens)) as ResearchLens:undefined}))
  const coverage=config.groups.map(g=>({name:g.name,count:background.filter(p=>!p.ignored&&p.category===g.name).length})).sort((a,b)=>a.count-b.count)
  const priorities=researchPriorities(previous.map(row=>String(row.direction||'')).filter(Boolean),coverage)
  const count=(items:string[])=>unique(items).filter(Boolean).map(k=>k+'×'+items.filter(it=>it===k).length).slice(0,16).join('、')
  const matched=request?items.filter(a=>(!request.levels.length||request.levels.includes(a.category))&&
    (!request.carriers.length||!a.carrierPending&&request.carriers.some(t=>a.carrier.includes(t)))&&
    (!request.region||!a.regionPending&&a.region.includes(request.region.replace(/[省市]$/,'')))&&
    (request.min===null||a.price>=request.min*100)&&(request.max===null||a.price<=request.max*100)):items
  const context:MarketContext={
    enterprise:plain(knowledge.brand+' · '+knowledge.business,680),customers:plain(knowledge.customers,600),principles:plain(knowledge.principles,600),
    business:marketBusiness,check,...(autonomous?coverageMemory(background,history):{}),
    instructions:plain(agent.instructions,4000),skills:skills.map(s=>plain(s.title+' · '+s.details,350)),
    inventory:items.length?[
      (db.space==='demo'?'演示样本仅用于试用，价格和数量不能代表美号网真实客单价或客户分布。':'')+'在库手机号码 '+items.length+' 件，标价 '+yuan(stats.min)+' 至 '+yuan(stats.max)+' 元，中位数 '+yuan(stats.median)+' 元（非成交价）',
      count(items.map(a=>a.category)),count(items.filter(a=>!a.carrierPending).map(a=>a.carrier)),count(items.filter(a=>!a.regionPending).map(a=>plain(a.region,30))),
      '在库标价与数量不能证明成交分布、客户预算、利润或资源归属，不能据此断定某个号码是自营还是代卖。',
      request?'按已填地区、等级、运营商和预算匹配 '+matched.length+' 件':''
    ].filter(Boolean).join('。'):'暂无在库手机号码，不能假定库存、资费、价格或服务保障。',
    coverage:coverage.map(v=>v.name+' '+v.count+' 条'),recent:background.slice(0,10).map(p=>plain((p.ignored?'已忽略 · ':'')+p.title,100)),recentSearches,priorities:autonomous?priorities:undefined
  }
  const version=JSON.stringify([agent.updatedAt,knowledge.updatedAt,config.updatedAt,skills.map(s=>[s.id,s.version]),items.map(a=>[a.id,a.updatedAt])])
  return {context,agent,skills,config,points,background,version}
}

export function prepareMarket(db:Store,r:MarketRequest){
  checkMarketRequest(db,r)
  const data=marketBackground(db,r)
  ensure(data.agent.enabled,'请在数字员工中启用市场需求研究员。',409)
  for(const name of marketSkillNames)ensure(data.skills.some(s=>s.title===name),'请在数字员工中启用「'+name+'」技能。',409)
  return data
}

const line=z.string().trim().min(2).max(320)
export function leadSchema(groups:TopicGroup[]){
  return z.object({
    title:z.string().trim().min(3).max(100),category:z.enum(groups.map(g=>g.name) as [string,...string[]]),topic:z.string().max(60),
    voice:line,decision:z.string().trim().max(240),
    audience:z.string().trim().min(2).max(140),scene:line,need:line,pain:line,cause:line,fit:line,next:line,stage:z.enum(purchaseStages),
    ratings:z.array(z.object({points:z.number().int().min(0).max(100),reason:z.string().trim().min(2).max(180)})).length(6)
  })
}
export function extractionSchema(groups:TopicGroup[],refs:string[],max:number,hypotheses:boolean){
  const evidence=z.object({
    ref:z.enum(refs as [string,...string[]]),channel:z.enum(webSources),type:z.enum(evidenceTypes),reason:line
  })
  const proposal=leadSchema(groups).extend({
    discovery:z.enum(discoveryPaths),
    band:z.enum(['',...budgetBands]),region:z.string().max(60),levels:z.array(z.enum(phoneLevels)).max(6),carriers:z.array(z.enum(marketCarriers)).max(4),
    evidence:z.array(evidence).min(1).max(6),
    same:z.number().int().min(0).max(20)
  })
  return z.object({demands:z.array(proposal).max(max),hypotheses:z.array(leadSchema(groups)).max(hypotheses?max:0).optional(),summary:z.string().max(240)})
    .refine(d=>d.demands.length+(d.hypotheses?.length||0)<=max)
}
type Evidence=z.output<ReturnType<typeof extractionSchema>>['demands'][number]['evidence'][number]
export type Passage={crossIndustry:boolean;ref:string;url:string;title:string;quote:string;published:string;accessed:number}
function linkEvidence(row:Evidence,page:Passage,id:string):MarketSource{
  // The model selects an immutable passage id. Neither the quotation nor the URL comes from generated text.
  const {title,quote,published,accessed,url}=page
  let type=row.type
  const channel=webChannel(url,merchant.test(title+' '+quote)?'行业网站':row.channel)
  const crossIndustry=page.crossIndustry
  const ad=channel==='行业网站'||channel==='运营商官网'||channel==='监管部门官网'||merchant.test(quote)
  if(crossIndustry)type='潜在需求'
  if(type!=='潜在需求'){
    if(ad)type='间接需求'
    else if(type==='直接需求'&&['公开问答','消费者投诉','论坛讨论','新闻媒体','人物访谈','其他公开网页'].includes(channel)&&
      (buyer.test(quote)||['公开问答','消费者投诉','论坛讨论'].includes(channel)&&question.test(quote))){
      // A buyer may describe their own purchase even in an article about a public auction.
      type='直接需求'
    }else if(transaction.test(quote)||channel==='司法拍卖'&&transaction.test(title))type='事件驱动需求'
    else type='间接需求'
  }
  return reviewWebSource({title,url,quote,published,accessed,jobId:id,reason:plain(row.reason),type,channel,crossIndustry})
}
export const titleRule='title 要能脱离页面单独看懂，用终端买家自己的短问题，明确写“手机号”“手机号码”或“手机靓号”。用等级时写“6A手机号”这样的完整称呼，不能只写“6A”“五连”“这个号”或用栏目名当标题。'
export const cardRule='voice 是代拟的第一人称独白，写一两句带情境和矛盾的自然表达，不加引号，不冒充访谈或虚构财务信息。audience 明确具体客群，scene 写触发事件，cause 是深层动机，need 是需求，pain 是迟疑原因。fit 只说明美号网的自营库存或其他供货资源能否满足买家需求，next 给出能实际核实或推翻判断的问题。每项一小句，避免围绕一个假设反复换说法。'
export const ratingRule='ratings 严格按六项顺序分别给 0 至 100 整数分和具体商业理由。待验证的假设也可得高分。证据数量、可信度、文献热度和投诉量不参与商业打分。'+scoringPrinciple+'按终端买家的规模、意愿和成交机会评价，同行资源匹配只影响供货能力，不计作客群、复购或购买意愿。低频高价需求要权衡单笔利润潜力、资金占用、战略意义和成交障碍。按适用的渠道评价，不能因缺少另一种供货方式扣分。未知的库存归属、利润、客户人数和转化率不得编造。'
type Prepared=ReturnType<typeof prepareMarket>
function normalizeCard(fields:MarketFields){
  for(const field of ['title','voice','decision','audience','scene','need','pain','cause','fit','next','topic'] as const)fields[field]=plain(fields[field]).replace(/^[，。；、]+/,'')
  fields.title=marketTitle(fields.title).slice(0,100)
  fields.topic=upgradeTopic(fields.title,fields.topic)
  fields.ratings=fields.ratings.map(v=>({...v,reason:plain(v.reason)}))
}
function makeCandidate(fields:MarketFields,job:MarketJob,context:MarketContext,sources:MarketSource[],discovery:MarketPoint['discovery'],preferred='',refs:string[]=[]):Candidate{
  const at=Date.now(),r=job.request
  const point:MarketPoint={...fields,...discover(sources,discovery,fields),sources,scoring:'分客群',id:uid(),creator:job.creator,createdAt:at,updatedAt:at,
    ignored:false,adjusted:false,aliases:[],starredBy:[],jobIds:[job.id],origin:sources.length?'AI 联网研究':'AI 假设'}
  point.decisionQuestion=context.check?.customer?context.check.question:marketCheck({...point,min:r.min,max:r.max}).question
  return {point,refs:unique(refs),preferred}
}
async function researchFromWeb(db:Store,ctx:RunContext<MarketJob>,setup:Prepared){
  const {job,tools,event,signal}=ctx,r=job.request,trace=job.trace!
  const {context,config,background,version}=setup
  trace.context=context
  const target=r.seedId?db.need('marketPoints',r.seedId):undefined
  // A rerun can revisit a policy or updated discussion. A focused follow-up seeks independent evidence.
  const autonomous=marketMode(r)==='AI 自主探索'
  const used=autonomous&&!job.previousId?background.flatMap(p=>p.sources.filter(s=>!!s.jobId)):[]
  const prior=unique([...(target?.sources||[]),...used].map(p=>p.url).filter(Boolean))
  const groups=r.categories.length?config.groups.filter(g=>r.categories.includes(g.name)):config.groups
  const recall=recallIndex(background)
  let history:MarketPoint[]=[]
  const onPlan=(query:string)=>{
    const lens=job.lens
    history=recall({category:r.categories[0]||job.direction,audience:r.audience||lens?.customer,scene:lens?.scene,
      cause:lens?.motive,focus:[query,job.plan,lens?.trigger,r.focus,target?.title,target?.need].filter(Boolean).join(' ')},16,r.seedId)
    trace.recalled=history.map(p=>({id:p.id,title:plain(p.title,100)}))
    event('召回历史需求','从 '+background.length+' 条历史需求中找到 '+history.length+' 条相关记录，核对相同决定和待补依据。')
    return trace.recalled.slice(0,8).map(p=>p.title)
  }
  const scope=timeScope(r,job.startedAt)
  event('读取企业背景',context.enterprise+' · '+context.inventory)
  event('查看需求库','参考 '+background.length+' 条历史需求。'+(target?'深入研究「'+target.title+'」。':marketMode(r)==='AI 自主探索'?'优先补充覆盖较少的方向。':'按发起人指定条件研究。'))
  signal.throwIfAborted()
  await tools.ready()
  const requested=serviceRequested(r,target),strategy=searchStrategy(r,context,requested)
  const brief={
    模式:marketMode(r),要求:plain(r.focus,1000),方向:marketScope(r),范围:scope,今天:dayKey(job.startedAt),允许来源:r.channels,
    研究对象:target?[plain(target.title),plain(target.audience),plain(target.need),plain(target.next)]:undefined,
    实际成交与经营重点:context.business,客群自检:context.check,各客群自检问题:context.check?.customer?undefined:customerChecks,已识别的在库需求客群分布:context.customerCoverage,
    岗位:context.instructions,技能:context.skills,企业:context.enterprise,在库概况:context.inventory,
    客群:context.customers,假设客群:customerTypes,已有需求:context.recent,各类数量:context.coverage,近期自主检索词:strategy.recent,
    近期选题:context.recentPlans,全库分布:context.distribution,近期较少涉及的客群:context.opportunities,
    可优先补证或寻找反例的旧题:autonomous?openQuestions(background,context.opportunities||[]):undefined,
    自主方向按缺口排序_方向目标占比与已研究次数:strategy.angles,可比领域:strategy.references,策略:strategy.instruction
  }
  if(strategy.auto)event('自主选题','结合近期开题与需求分布，优先考察 '+strategy.angles!.slice(0,3).map(v=>v[0]).join('、')+'。研究员自行确定问题。')
  const pages=await readWeb(ctx,{instruction:strategy.instruction,brief,prior,market:strategy,subject:r.focus,excerpt:marketExcerpt,onPlan})
  const candidates:Candidate[]=[]
  const max=marketLimits[r.depth],allowed=allowHypotheses(r)
  const common={岗位:context.instructions,企业:context.enterprise,客群:context.customers,在库:context.inventory,原则:context.principles,研究要求:brief.要求,方向:brief.方向,
    实际成交与经营重点:brief.实际成交与经营重点,客群自检:brief.客群自检,各客群自检问题:brief.各客群自检问题,
    本轮选题:job.plan,七项计划:job.lens,深入对象:brief.研究对象,分类:groups.map(g=>[g.name,...g.topics]),评分顺序及权重:factors,
    既有需求:history.map((p,i)=>[i+1,...historyBrief(p)]),近期研究:context.recentPlans,全局覆盖:context.distribution}
  const hypothesisRule=[
    'hypotheses 可为空。只在能指出未覆盖的具体决策矛盾和可验证的条件时，独立推演手机靓号终端需求。买家在什么条件下会改变原先的选择？同时思考购买前、比较时、临近成交时各自独立、尚未解决的抉择。考虑互相冲突的偏好、使用者与出资人、替代方案、放弃或暂缓的理由。避免笼统的身份升级和按人物、时间改写同一问题。不要为用完名额而构想。',
    autonomous?'围绕本轮客户推演，也可探索覆盖不足的相邻客群或相反的决定。':'严格遵守发起人问题与条件，深入研究仅围绕原决定。',
    '假设没有任何引文，不要编造真实人名、客户原话、统计、成交记录、具体售价、库存、稀缺程度或来源。不得把别的行业信息写成购号事实。不得承诺升值、保障交易、改变财运，不推荐商品，不做策划和营销话术。',
    requested?'按指定服务问题研究。':'不写普通通信服务和售后细节。'
  ].join('')
  const finish=async()=>{
    const reviewed=await reviewCandidates(ctx,candidates,recall,requested,validateHypothesis)
    return {version,candidates:reviewed,revisions:new Map(setup.points.map(p=>[p.id,p.updatedAt]))}
  }
  if(!pages.length){
    event('本轮未发现需求','没有取得符合条件的可用原文。未使用标题或摘要生成需求。')
    if(allowed&&!trace.stoppedSearch){
      if(!history.length)onPlan(r.focus||job.plan||'')
      event('独立推演','没有可用原文，按已有研究和业务场景判断是否有值得验证的新问题。')
      const response=await ask(ctx,z.object({hypotheses:z.array(leadSchema(groups)).max(max)}),{
        purpose:'hypothesis',temperature:.68,tokens:max*1030+300,
        system:'你是美号网市场需求研究员。'+hypothesisRule+customerRules+titleRule+cardRule+ratingRule+'允许零条，最多 '+max+' 条。',input:{...common,既有需求:history.map((p,i)=>[i+1,...historyBrief(p)])}
      })
      job.found=response.hypotheses.length
      collectHypotheses(ctx,response.hypotheses,context,candidates,requested)
    }
    return finish()
  }
  const parts:Passage[]=pages.flatMap(({ref,title,url,excerpt,published,accessed})=>{
    return excerpt.split('\n').map((quote,i)=>({ref:ref+'-'+(i+1),title,url,published,accessed,quote,
      crossIndustry:crossPassage(title,excerpt,quote)}))
  })
  trace.crossIndustryRefs=parts.filter(p=>p.crossIndustry).map(p=>p.ref)
  const cross=trace.crossIndustryRefs.length
  event('区分依据','靓号市场 '+(parts.length-cross)+' 段，跨行业参考 '+cross+' 段。跨行业依据只用于推理。')
  const schema=extractionSchema(groups,parts.map(p=>p.ref),max,allowed)
  event('提炼客户需求','从 '+pages.length+' 页正文的 '+parts.length+' 段原文中分析客户、场景、诉求和障碍。')
  const response=await ask(ctx,schema,{
    purpose:'demand',tokens:max*1150+450,temperature:allowed ? .52 : .2,
    system:[
      '你是美号网市场需求研究员。只研究中国大陆中高端手机靓号。研究终端买家的购买心理和决策，兼顾日常成交与重点自营、低频高价值需求。每条写出具体的人、时刻、动机和顾虑。不得生成策划、营销话术、选品或内容。',
      '两种发现方式。直接发现指在手机靓号客户真实表达或公开交易行为中可直接观察的诉求。潜在推理指从消费心理、企业经营场景、商品供给或市场现象推测的动机。即使有充分的跨行业研究，也只能支持待验证的手机靓号假设。可只根据跨领域材料提出具体可验证的假设，不能说成美号网客户的事实。成交价只能说明该交易，不能证明动机、财力分布或升值前景。只要是从成交记录猜测原因，discovery 必须是潜在推理。',
      '直接发现需要原文支持标题里的具体诉求。买家说没拍到，只能证实曾出价和预算不足，不能证明下次会加价。说号码好记方便联系，可以直接发现商务联络诉求，但不能证明订单增加。若在原话基础上推测另一种购买动机，保留为潜在推理。多家转载同一事件只能算一个案例，优先引用原始采访。',
      requested?'本次明确指定通信服务问题，按真实要求提炼，按对实际购买和成交的影响评分。':'不收录普通通信服务、使用技巧、售后条款或日常执行细节，除非原文直接表明其导致高价买家无法成交或放弃购买。无营销价值时允许空数组，说明原因。不要回到日常资费问答。',
      customerRules,titleRule+cardRule,
      'demands 只提炼有正文支持的线索。优先寻找能够验证或推翻历史假设的独立证据，给出旧题 same 序号。一个事实只支撑一个决定时不得拆成多个同义问题。不能由数人合计竞价推断单个人行为。不要把中标当付款。无增量可直接结束。',
      allowed?hypothesisRule:'只接受有原文的结果，hypotheses 必须为空数组。',
      '两组合计最多 '+max+' 条，允许为零。先考虑最值得追问的不同抉择。'+(allowed?'当原文只支持部分问题时，主动识别其他能独立成立的新决策，写入 hypotheses。严禁强挂引文。':''),
      '作者讲述别人的经历属于间接需求，不把转述者的“我”当成客户。每条只用自己引用段落中的金额和事件，不能把一个案例的价钱套到另一个案例上。避免宣称美号网已有某类库存或可提供某项保障。',
      '逐条按实际客群和用途选择自检问题，decision 解释为什么买、为什么犹豫、什么会改变决定。不能回答则不收录。明确指定的研究对象和预算优先。经营价位和自检金额只用于说明场景，不得据此填写预算、虚构买家报价或设置入库门槛。',
      '围绕本轮选题深入分析。优先提炼不同的触发事件、消费动机、购买阻力与反例，明确哪些是推测。不要按分类逐项凑数。遇到跨行业材料，解释哪种消费心理可以类比，什么差异可能让它在购号时不成立。只有真正相关时才引用。',
      'category 选最贴切的一级分类，topic 选二级项或写短语，必须与标题中的升级路径一致。地区、客户预算档、号型和运营商只填手机号码原文明确支持的内容，否则用空字符串或空数组。不要把其他行业的价格、标价或研究设问当成预算。禁止虚构数字、热度和引语，禁止保证升值、虚构稀缺数量或宣称改变财运。汽车只用于研究消费动机，禁止车牌搭配。',
      'evidence 逐项引用实际支持判断的原文段编号 ref。reason 用中文写出原文事实、对手机靓号的启发与推理边界。外文原文按原意概括，不能编造中文引语。只有购号者亲述才标直接需求，媒体的公开交易案例可标事件驱动需求，商家营销、筛选项与政策属间接需求。跨行业引用必须标潜在需求。同一页面只算一个来源。标题、广告、文末推荐、无关的转网投诉不能用于推测购买动机。找不到相关的消费行为或心理依据时允许零结果。',
      ratingRule+'评价假设若成立，对哪类核心客户从无意到考虑、加价、复购或成交的影响有多大。90 分以上代表该维度对核心客户非常重要，80 分以上代表明显价值，60 分左右代表一般影响，影响微弱的日常服务应给低分。不要用研究方向权重代替商业评分。',
      'same 只填客户、场景和诉求都相同的历史序号，否则为 0。summary 简明总结实际发现、局限或无结果的原因。'
    ].join('\n'),
    input:{...common,原文目录:pages.map(p=>[p.ref,p.title,new URL(p.url).hostname,webChannel(p.url,'')]),
      正文:parts.map(p=>[p.ref,p.crossIndustry?'跨行业参考':'靓号市场',p.quote])}
  })
  collectDemands(ctx,response,context,parts,history,candidates,requested)
  return finish()
}

export function collectDemands(ctx:RunContext<MarketJob>,response:z.output<ReturnType<typeof extractionSchema>>,context:MarketContext,
  parts:Passage[],history:MarketPoint[],candidates:Candidate[],requested:boolean){
  const {job,event}=ctx,r=job.request,trace=job.trace!,allowed=allowHypotheses(r)
  job.found+=response.demands.length+(response.hypotheses?.length||0)
  event('商业评估',!customerIssue(response.summary)&&plain(response.summary)||'已评估 '+job.found+' 条候选。')
  for(const proposal of response.demands){
    const {evidence,same,discovery,...fields}=proposal
    const reject=(reason:string)=>trace.skipped.push({title:plain(fields.title),reason})
    const contentIssue=marketContentIssue(fields)
    if(contentIssue){trace.skipped.push({title:'已拦截',reason:policyMessages[contentIssue]});continue}
    const sources:MarketSource[]=[],refs:string[]=[]
    for(const item of evidence){
      const passage=parts.find(p=>p.ref===item.ref)
      if(!passage)continue
      const source=linkEvidence(item,passage,job.id)
      if(r.channels.length&&!r.channels.includes(source.channel))continue
      if(!refs.includes(item.ref)){sources.push(source);refs.push(item.ref)}
    }
    const evidenceIssue=marketContentIssue({},sources)
    if(evidenceIssue){trace.skipped.push({title:'已拦截',reason:policyMessages[evidenceIssue]});continue}
    if(!sources.length){reject('未引用指定来源的可用正文');continue}
    const issue=fields.title+' '+fields.need+' '+fields.decision
    if(!requested&&(!fields.decision||/^(?:无|没有|未知|不清楚|不确定|待验证|无法回答|暂无答案|不适用)[。.]?$/.test(fields.decision))){
      reject('购买决策自检没有说明动机、顾虑或触发事件');continue
    }
    if(!mobile.test(issue)&&!/号码|商务用号|买(?:个|一个|这个|那[个张]|这张)号|原号主|[4-8]\s*A\b/i.test(issue)){
      reject('未说明与高端手机号码购买决策的关系');continue
    }
    const phoneSources=sources.filter(s=>!s.crossIndustry)
    if(!requested&&(serviceEvidenceOnly(phoneSources)||serviceIssue(fields.title,fields.topic,fields.need))&&!highValueBlocker(phoneSources)){
      reject('普通通信服务问题，未见其直接阻碍高价交易的依据');continue
    }
    const explanation=[issue,fields.pain,fields.cause,fields.scene,fields.voice].join(' ')
    if(wrongProduct.test(explanation)||unsupported(explanation,phoneSources)){
      reject('偏离手机靓号业务或有原文未支持的数值和结论');continue
    }
    verifiedAttributes(fields,sources)
    normalizeCard(fields)
    if(!fields.title||!fields.need){reject('缺少具体客户诉求');continue}
    const candidate=makeCandidate(fields,job,context,sources,discovery,history[same-1]?.id,refs)
    const {point}=candidate
    candidates.push(candidate)
    event('购买决策自检',point.title+' · '+point.decisionQuestion+' '+point.decision)
  }
  if(allowed&&response.hypotheses)collectHypotheses(ctx,response.hypotheses,context,candidates,requested)
}

export function validateHypothesis(fields:MarketFields,requested:boolean){
  const {title,need,decision,scene,next,topic}=fields
  const decisionText=[title,need,decision].join(' ')
  if(!mobile.test(decisionText)&&!/号码|[4-8]\s*A\b/i.test(decisionText))return '没有说明与手机号购买的关系'
  if(!decision||/^(?:无|未知|暂无|不确定|待验证|无法回答|不适用)[。.]?$/.test(decision)||/^(?:待验证|暂无|待定)[。.]?$/.test(next))return '缺少决策动机或验证方向'
  if(!requested&&serviceIssue(title,topic,need))return '普通通信服务问题不能靠假设进入需求库'
  const text=[decisionText,scene,fields.audience,fields.cause,fields.pain,fields.voice,fields.fit,next,topic,...fields.ratings.map(v=>v.reason)].join(' ')
  if(wrongProduct.test(text)||/保证升值|稳赚|保值增值|改变(?:运势|财运)|必然升值|保证过户/.test(text))return '偏离手机靓号业务或包含未经核实的承诺'
  if(/https?:\/\/|www\.|\bW\d+-\d+\b|1[3-9](?:[\s-]*\d){9}|(?:真实客户|受访者|买家|客户)(?:原话|明确表示|曾说|透露|反映|反馈称)|(?:调查|统计|报告|研究|数据)(?:显示|表明|发现|证明)|\d+(?:\.\d+)?\s*[%％]|(?:售出|成交了?|卖出)\s*\d+\s*(?:单|笔|个|件)/i.test(text))return '假设不能声称有真实引文、调研数据或成交记录'
}

function collectHypotheses(ctx:RunContext<MarketJob>,drafts:z.output<ReturnType<typeof leadSchema>>[],context:MarketContext,candidates:Candidate[],requested:boolean){
  const {job}=ctx,r=job.request,trace=job.trace!
  for(const h of drafts){
    const fields:MarketFields={...h,band:'',region:r.region,carriers:[...r.carriers],levels:r.levels.length?[...r.levels]:
      phoneLevels.filter(level=>h.title.toUpperCase().includes(level))}
    const issue=marketContentIssue(fields)
    if(issue){trace.skipped.push({title:'已拦截',reason:policyMessages[issue]});continue}
    const problem=validateHypothesis(fields,requested)
    if(problem){trace.skipped.push({title:plain(h.title),reason:problem});continue}
    normalizeCard(fields)
    if(!fields.title||!fields.need||!fields.voice||!fields.next||!fields.decision){
      trace.skipped.push({title:fields.title,reason:'缺少可读的场景、决策或验证问题'});continue
    }
    candidates.push(makeCandidate(fields,job,context,[],'潜在推理'))
  }
}

export async function researchMarket(db:Store,ctx:RunContext<MarketJob>){
  return researchFromWeb(db,ctx,prepareMarket(db,ctx.job.request))
}
