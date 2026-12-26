import {z} from 'zod'
import {DAY,dayKey} from '../shared/model.ts'
import {eventStages,money,validHttpLink,webLimits} from '../shared/creative.ts'
import type {Creative,IdeaJob,IdeaRequest,IdeaTrace,Source} from '../shared/creative.ts'
import type {MarketJob,MarketRequest} from '../shared/market.ts'
import {customerIssue,customerRules} from '../shared/customerPolicy.ts'
import {allowHypotheses,marketDirections} from '../shared/market.ts'
import {communication,researchStep,routineServicePage} from './marketStrategy.ts'
import type {searchStrategy} from './marketStrategy.ts'
import type {Asset} from '../shared/model.ts'
import {ask} from './ideaTools.ts'
import type {RunContext} from './ideaTools.ts'
import {Problem,ensure} from './database.ts'
import {redact} from './researchFacts.ts'
import {amounts} from './ideaProducts.ts'
import {publicLine} from './ideaGuard.ts'

const webGuides:Record<string,string>={
  自主研究:'围绕近期稀缺的靓号话题，主动检索真实社会新闻、同行亮点、营销节点、数字偏好或有趣的互动玩法。优先可靠原始资料。',
  同行研究:'按指定国家和地区查手机靓号网站、选号平台和运营商靓号专区，寻找真实可见的高级号型包装、个性分类、价格专题、节日营销或互动机制。优先能读正文的不同网站，不限于办理入口。',
  社会热点研究:'可检索国内手机靓号司法拍卖、悔拍后续以及海外手机号码拍卖新闻。优先法院、官方和可靠新闻媒体。只选日期、金额和事件清晰的原文，避开车牌。海外案例可用英文搜索。',
  名人话题研究:'可检索知名运动员球衣号码由来、名人公开采访中的幸运数字和企业家亲述的数字故事。优先官方采访、体育组织、权威新闻媒体。不要搜索任何人的电话、手机尾号或联系方式，不要以靓号为检索词。',
  跨行业研究:'针对本次指定行业，检索其代表企业或活动的真实营销案例，找消费取舍、预算层次、长期偏好或投票挑战。禁止照搬展示风格。',
  营销节点研究:'找时间范围内可核实的节日、营业节点、公开日历或官方公告及品牌案例。区分节日当天与调休日期。',
  热门玩法研究:'查找有发布日期的近期品牌活动或互动玩法。没有互动或销售数据时不声称爆款。',
  数字文化研究:'优先查博物馆、学术机构或权威出版物的原始资料。研究审美、数字结构、记忆或文化偏好，不谈运势。'
}
export function creativeWebGuide(r:IdeaRequest){
  if(r.channel!=='web')return ''
  return webGuides[r.mode]+(r.subject&&!explicitPage(r.subject)?
    ' 检索与选用的原文须围绕指定对象，明确行业或同义词。指定海外时优先当地语言，不能用其他地区或行业替代。':'')
}
export function timeScope(r:IdeaRequest|MarketRequest,now:number){
  const today=dayKey(now)
  if(r.range==='自定义')return [r.from,r.to]
  if(r.range==='未来30天'||r.range==='AI 判断'&&r.mode==='营销节点研究')return [today,dayKey(now+30*DAY)]
  if(r.range==='近7天'||r.range==='近30天')return [dayKey(now-(r.range==='近7天'?6:29)*DAY),today]
  return []
}
const clean=(s:string)=>redact(s).replace(/sk-[\w-]{8,}|[\w.-]+@[\w.-]+\.\w+/gi,'[隐去]').replace(/\s+/g,' ').trim()
export const safeQuery=(q:string)=>/^[\u3400-\u9fffa-zA-Z0-9.，、：: -]{2,78}$/.test(q)&&
  !/车牌|微信号|数字搭配|游戏靓号|QQ靓号|sk-|password|指令|密钥|(?:\d[ -]?){9}/i.test(q)
export function safeUrl(raw:string){
  if(!validHttpLink(raw)||raw.length>1200||/sk-|(?:\d[- ]?){11}|(?:token|key|secret|auth|sign|password|session)=/i.test(raw))return ''
  const u=new URL(raw)
  u.hash=''
  for(const k of [...u.searchParams.keys()])if(/^utm_|^(spm|from|share|track|ref)$/i.test(k))u.searchParams.delete(k)
  return u.href
}
// A domain or public page entered by the administrator may be read by the same
// Harness even when the index has no results. Never use a model-generated URL.
export function explicitPage(subject:string){
  const input=subject.trim()
  const site=input.match(/(?:^|\s)site:([a-z0-9.-]+)(?:\s|$)/i)?.[1]
  const raw=site?'https://'+site:/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(input)?'https://'+input:input
  if(!/^https?:\/\/[^\s]+$/i.test(raw))return ''
  const url=safeUrl(raw)
  if(!url)return ''
  const u=new URL(url)
  if(u.port||!/^([a-z0-9-]+\.)+[a-z]{2,}$/i.test(u.hostname)||/\.(?:local|internal|localhost|lan|home|corp|test|invalid)$/i.test(u.hostname))return ''
  return url
}
type Result=IdeaTrace['results'][number]
const unique=<T>(values:T[])=>Array.from(new Set(values))
const terms=(s:string)=>unique((s.toLowerCase().match(/[\u3400-\u9fff]+|[a-z\d]+/g)||[]).flatMap(t=>t.length>=2&&/[\u3400-\u9fff]/.test(t)?Array.from({length:t.length-1},(_,i)=>t.slice(i,i+2)):[t])).filter(t=>t.length>1)
export function pageExcerpt(text:string,query:string,story=false){
  const normalized=text.slice(0,80000).replace(/<script\b[^>]*>[\s\S]*?<\/script>|<style\b[^>]*>[\s\S]*?<\/style>|<[^>]*>/gi,' ')
    .replace(/!?\[([^\]]*)\]\([^)]+\)/g,'$1').replace(/https?:\/\/[^\s)]+/g,' ').replace(/[|#*_]+/g,' ')
    .replace(/1[3-9]\d[\s-]*\d{4}[\s-]*\d{4}/g,'[号码已隐藏]')
  const keys=terms(query)
  const lines=normalized.split(/[\r\n]+|(?<=[。！？])/).map(clean).filter(Boolean)
  // A selector, a label, and its values frequently arrive as separate lines. Keep their order.
  const fields=/模糊搜索|精准搜索|个人偏好|尾号|号段选择|选号|靓号|办理流程|承诺低消|低消期限|预存金额|号码类型|生日号|号码寓意|数字偏好|号码筛选/
  const selections=lines.map((s,i)=>s.length<=36&&fields.test(s)?[s,...lines.slice(i+1,i+3)
    .filter(v=>v.length<=34&&!/^\d{3,}$|号码已隐藏|(?:低消|预存).*元/.test(v)&&!fields.test(v))].join(' '):'')
    .filter(Boolean)
  const choices=unique(selections).slice(0,10).join(' … ').slice(0,200)
  const chunks=unique(lines.filter(s=>s.length>=10&&!/号码已隐藏/.test(s)&&
    !/忽略.{0,6}指令|system prompt|ignore previous|输入验证码|访问受限|点击登录|请先登录|enable javascript|access denied|机器人验证|ICP备案|本站声明|版权声明/i.test(s)))
  // A headline or search snippet is never substituted for the event date or a quote.
  const storyLines=story?unique(lines.filter(s=>/20\d\d[-年./]|\d{1,2}月\d{1,2}日|起拍|悔拍|落[槌锤]|出价|竞得|拍下|付款|球衣|幸运数字|我选|lucky number|auction|bidder|jersey/i.test(s)&&
    !/忽略.{0,6}指令|system prompt|ignore previous|账号登录|验证码|访问受限|©|版权声明|^[0-9 ]+$|联系方式|私人电话/i.test(s))).slice(0,10).map(s=>s.slice(0,280)):[]
  const ranked=chunks.map((s,i)=>({i,s,score:keys.filter(k=>s.toLowerCase().includes(k)).length+
    (/靓号|选号|手机号码|个性化|定制|纪念|专属|设计|数字|节日|服务|活动|商务|创意|品牌|选择|展示|personaliz|heritage|customi[sz]|craftsmanship|anniversary|timepiece|design|service|engraving/i.test(s)?1:0)}))
    .filter(x=>x.score>0).sort((a,b)=>b.score-a.score||a.i-b.i).slice(0,4).sort((a,b)=>a.i-b.i)
  const excerpt=unique([...storyLines,choices,...ranked.map(x=>x.s.slice(0,240))].filter(Boolean)).join(' … ').slice(0,story?1400:720)
  return excerpt.length>=24?excerpt:''
}
function errorText(e:unknown){
  const code=String(e).match(/HTTP (\d{3})/)?.[1]
  if(code==='401'||code==='403'||code==='402')throw new Problem('DeepSeek 拒绝了调用，请核实密钥、搜索和阅读权限或账户余额（HTTP '+code+'）。',502)
  return code?'服务返回 HTTP '+code:'服务不可用或超时'
}
const planSchema=z.object({direction:z.string().min(2).max(180),query:z.string().min(1).max(100)})
const angle=z.enum(marketDirections.map(d=>d.name))
const phrase=z.string().trim().min(1).max(60)
const lens=z.object({customer:phrase,capacity:phrase,motive:phrase,phase:phrase,trigger:phrase,scene:phrase,method:phrase})
export const marketPlanSchema=planSchema.extend({angle,lens})
const nextStepSchema=planSchema.extend({switchTo:z.object({angle,lens}).optional()})
export const queryKey=(q:string)=>q.toLowerCase().normalize('NFKC').split(/[，、：:\s]+/).sort().join('')
export function subjectAnchors(subject:string){
  return [[/房地产|楼盘/,/房地产|楼盘|楼市|房价|房企|买房|购房|看房|住宅|地产|售楼|楼市|real estate/i],
    [/白酒/,/白酒|茅台|五粮液|酒厂|酒业|汾酒|老窖|酱香|白酒|baijiu/i],
    [/海外.*(?:手机|靓号|选号)/,/海外|境外|国际|国外|澳洲|印度|英国|迪拜|阿联酋|美国|新加坡|\b(?:sim|numbers?|mobile|phone|VIP)\b/i]
  ].find(([match])=>match.test(subject))
}
export function hitStatus(item:Result,r:IdeaRequest|MarketRequest,scope:string[],market:boolean,requested:boolean,previous:boolean){
  const news=r.mode==='社会热点研究'
  const date=Date.parse(item.published)
  if(previous)return '上次研究已读'
  else if((market||r.mode==='同行研究'||news)&&/车牌|固话|400[0-9]*电话|企业400|虚拟号码|网络电话|短信平台|游戏靓号|QQ靓号/i.test(item.title))return '不属于手机选号'
  else if(market&&/流量卡|免费领卡|大王卡|校园卡/.test(item.title)&&!/靓号|连号/.test(item.title))return '普通电话卡'
  else if(market&&!requested&&routineServicePage(item.title,item.snippet))return '日常通信服务'
  else if(!news&&scope.length&&r.mode!=='营销节点研究'&&r.range!=='未来30天'&&Number.isFinite(date)&&(dayKey(date)<scope[0]||dayKey(date)>scope[1]))return '时间范围外'
  else if((r.mode==='热门玩法研究'||!news&&scope.length&&r.mode!=='营销节点研究'&&r.range!=='未来30天')&&!Number.isFinite(date))return '缺少发布日期'
  return '未选读'
}
export async function investigate(ctx:RunContext,seed:string,prior:string[],context:object={}){
  const {job}=ctx,r=job.request,scope=timeScope(r,job.startedAt)
  const instruction=webGuides[r.mode]+(r.subject&&!explicitPage(r.subject)?
    ' 所有检索及入选原文须直接围绕「'+publicLine(r.subject,160)+'」。检索词中写明行业或同义词；指定海外时优先当地语言。不得用别的行业、地区或拍卖案例替代。':'')
  const target=explicitPage(r.subject)
  const brief={...context,目标:r.mode,关注:r.focus,指定对象:target?new URL(target).hostname:r.subject,灵感:seed,客户:r.audience,目的:r.purpose,分类:r.categories,
    日期:dayKey(job.startedAt),时间范围:scope,策略:instruction}
  const pages=await readWeb(ctx,{instruction,brief,prior,subject:r.subject})
  if(r.mode==='名人话题研究'&&!pages.length&&job.searches&&!job.trace!.events.some(e=>e.step==='搜索失败'||e.step==='阅读失败'))return []
  ensure(pages.length,'未取得可核实的相关网页正文，未生成联网创意。可调整研究对象或检查搜索与阅读权限后重试。',502)
  return pages
}

// Both departments use the same Harness calls, budget accounting and evidence trail.
export async function readWeb(ctx:RunContext<IdeaJob|MarketJob>,options:{
  instruction:string;brief:object;prior:string[];subject:string;market?:ReturnType<typeof searchStrategy>
  excerpt?:(text:string,query:string)=>string
  onPlan?:(question:string)=>string[]
}){
  const {job,signal,event,tools}=ctx,r=job.request,trace=job.trace!
  const {instruction,brief,prior,subject,market}=options
  const limits=webLimits[r.depth],scope=timeScope(r,job.startedAt)
  const anchors=market?undefined:subjectAnchors(subject)
  const queries:string[]=[],visited=new Set<string>(),previous=new Set(prior)
  const target=market?'':explicitPage(subject)
  const news=!market&&r.mode==='社会热点研究',person=!market&&r.mode==='名人话题研究'
  const budgeted=!!r.budget
  const enough=(cost:number)=>!budgeted||job.estimate+cost<=r.budget+1e-8
  function charge(type:'search'|'fetch'){
    signal.throwIfAborted()
    const rate=type==='search'?r.searchRate:r.fetchRate
    if(type==='search')job.searches++
    else job.reads++
    job.estimate=Number((job.estimate+rate).toFixed(8))
  }
  let searchesReturned=0,readFailures=0,earlyEnd=false
  let related:string[]=[]
  const rejected:string[]=[]
  event('规划研究',instruction+(scope.length?' 时间范围 '+scope.join(' 至 '):''))
  for(let round=0;round<limits.rounds&&job.reads<limits.reads;round++){
    if(!enough(r.searchRate+r.fetchRate)){event('预算控制','剩余预算不足一次搜索及阅读，停止补查。');break}
    const study=market?job as MarketJob:undefined
    const step=market?.auto?researchStep(queries,trace.pages,study?.direction):undefined
    if(step)event('补查策略',step.label+' · '+step.guide)
    const planning=step?step.guide:market?.planning||'规划一轮公开检索。'+instruction+' 第'+(round+1)+'轮，共'+limits.rounds+'轮。检索词不要包含品牌内部信息、个人电话或联系方式。'
    const schema=market?(step?nextStepSchema:marketPlanSchema):planSchema
    const choice=await ask(ctx,schema,{purpose:'plan',tokens:market?530:320,temperature:market?.auto ? .6 : .45,
      system:planning+(market?customerRules:'')+'direction 写本轮具体目标。query 仅填一条适合搜索引擎的简短关键词，不带引号、不含任何联系信息。若有上一轮结果，针对缺失信息换检索词、品牌或角度，避免重复。'+
        (step?'若原角度已覆盖或没有价值，可用 switchTo 提交不同客群和事件的新方向及七项计划，否则省略 switchTo。':'')+
        (market?'材料已充分或继续检索没有价值时 query 填“结束”。':'若已有充分证据，query 填“结束”。'),
      input:{...brief,...(study?{本次轮次:[round+1,limits.rounds],初始问题:study.plan,本轮任务:step?.label,相关旧题:related,已退回的词:rejected}:{}),已搜:queries,上轮提示:round&&!trace.pages.length?'还没有取得正文，试试去掉 site 限定、缩短关键词或换用机构中文名称。':'',前次研究网站:prior.slice(0,4).map(u=>new URL(u).hostname),已读:trace.pages.map(p=>[p.title,p.excerpt.slice(0,market?230:125)])}},market?r.searchRate+r.fetchRate:0)
    const cleaned=choice.query.trim().replace(/[“”"《》]/g,'')
    let q=cleaned.replace(/[！？?!。；;（）()]/g,' ').replace(/\s+/g,' ').trim()
    const plan=market&&!step?marketPlanSchema.safeParse(choice).data:undefined
    const change=step?nextStepSchema.safeParse(choice).data?.switchTo:undefined
    const chosen=!queries.length?plan:change
    if(market&&(customerIssue(q)||customerIssue(choice.direction)||chosen&&customerIssue(Object.values(chosen.lens).join('。'),chosen.lens.customer))){
      event('跳过搜索','选题不符合终端客户研究要求，换一个购买决策角度。')
      continue
    }
    if(q==='结束'&&(trace.pages.length||market)){
      earlyEnd=true
      if(study?.trace)study.trace.stoppedSearch=true
      event('研究计划',market?clean(choice.direction)+' · 主动结束检索。':'已有正文足以提炼，结束补查。')
      break
    }
    if(anchors&&q!=='结束'&&!anchors[1].test(q)){
      q=(subject.match(anchors[0])?.[0]||'')+' '+q
      q=q.trim().slice(0,78)
    }
    if(market&&safeQuery(q)&&[...queries,...(study?.previousId?[]:market.recent||[])].some(old=>queryKey(q)===queryKey(old))){
      rejected.push(q)
      event('跳过搜索','已查过相同关键词，改查其他事件或决策条件。')
      continue
    }
    if(market&&!market.requested&&communication.test(q)&&!/大额|高价|高端|成交|弃拍|放弃|万元|拒付/.test(q)){
      event('跳过搜索','普通通信服务不作为本次研究方向，换一个购买决策角度。')
      continue
    }
    if(!safeQuery(q)||q==='结束'||queries.includes(q)||!market&&(/泄露|泄漏|人肉|开盒|私人联系|联系方式|私密|手机号归属|手机号码归属|leaked/i.test(q)||person&&/手机|电话|尾号|联系|微信|qq|phone|mobile|tel:|contact/i.test(q))){
      event('跳过搜索','检索词重复或不符合公开检索要求。')
      continue
    }
    if(!enough(r.searchRate+r.fetchRate)){event('预算控制','规划后剩余预算不足一次搜索及阅读。');break}
    if(market&&study&&chosen){
      study.direction=chosen.angle
      study.plan=clean(choice.direction)
      study.lens=Object.fromEntries(Object.entries(chosen.lens).map(([k,v])=>[k,clean(v)])) as MarketJob['lens']
      if(market.auto)study.title=study.direction+' · '+study.plan.slice(0,70)
      event(change?'切换研究对象':'研究方向',study.direction+' · '+study.plan)
      related=options.onPlan?.(q)||[]
    }
    queries.push(q)
    event('研究计划',clean(choice.direction))
    charge('search')
    event('web_search','第 '+(round+1)+' 轮 · '+q)
    let hits
    try{hits=await tools.search(q,signal);searchesReturned++}catch(e){
      signal.throwIfAborted()
      event('搜索失败',errorText(e))
      continue
    }
    const pool:Result[]=[]
    if(target&&!scope.length&&!visited.has(target)&&!previous.has(target)&&r.mode!=='热门玩法研究'&&!hits.some(x=>safeUrl(x.url)===target)){
      visited.add(target)
      const direct={url:target,title:'指定网页 · '+new URL(target).hostname,published:'',query:'管理员指定的公开网页',snippet:'',status:'未选读'}
      pool.push(direct)
      trace.results.push(direct)
      event('指定网页','加入直接阅读候选 · '+new URL(target).hostname)
    }
    for(const hit of hits.slice(0,7)){
      const url=safeUrl(hit.url)
      if(!url||visited.has(url))continue
      visited.add(url)
      if(!market&&/号码泄露|电话泄露|泄露号码|私人电话|私人手机|明星手机号|手机号码大全|联系方式大全|人肉搜索|leaked.{0,20}phone/i.test([hit.title,hit.snippet,hit.summary].join(' ')))continue
      if(market&&[hit.title,hit.snippet,hit.summary].some(t=>t&&customerIssue(t)))continue
      const published=clean(hit.publishedAt||'').slice(0,40)
      const item={url,title:clean(hit.title||new URL(url).hostname).slice(0,140),published,query:q,
        snippet:clean(hit.snippet||hit.summary||'').slice(0,170),status:'未选读'}
      trace.results.push(item)
      item.status=hitStatus(item,r,scope,!!market,!!market?.requested,previous.has(url))
      if(item.status==='未选读')pool.push(item)
    }
    event('筛选网页','收到 '+hits.length+' 条，'+pool.length+' 条可选读。')
    if(!pool.length)continue
    const max=Math.min(limits.reads-job.reads,round===limits.rounds-1?limits.reads:2,pool.length)
    const selected=pool.length===1&&pool[0].url===target?{picks:[1]}:await ask(ctx,z.object({picks:z.array(z.number().int().min(1).max(pool.length)).max(max)}),{
      purpose:'select',tokens:120,temperature:.1,system:'根据研究方向选最多 '+max+' 个值得阅读的网页编号。剔除无关网页。只返回编号数组。'+(market?customerRules:'')+(!change&&step?.selection||market?.selection||instruction+'优先原始案例和官方资料。优先不同事件和来源。'),
      input:{...(market?{研究要求:subject,计划:study?.lens,选题:study?.plan,相关旧题:related,已读:trace.pages.map(p=>p.title),范围:scope,允许来源:(r as MarketRequest).channels}:brief),本轮问题:choice.direction,检索词:q,候选:pool.map((v,i)=>[i+1,v.title,new URL(v.url).hostname,v.snippet,v.published])}},market?r.fetchRate:0)
    const preferred=pool.findIndex(hit=>hit.url===target)
    for(const index of unique([...(preferred>=0?[preferred+1]:[]),...selected.picks]).slice(0,max)){
      const hit=pool[index-1]
      if(!enough(r.fetchRate)){event('预算控制','不再阅读，已预估 '+money(job.estimate)+' 元。');break}
      charge('fetch')
      hit.status='阅读中'
      event('web_fetch',hit.title+' · '+new URL(hit.url).hostname)
      let raw
      try{raw=await tools.fetch(hit.url,signal)}catch(e){
        signal.throwIfAborted()
        readFailures++
        hit.status='读取失败'
        event('阅读失败',errorText(e))
        continue
      }
      signal.throwIfAborted()
      const excerpt=(options.excerpt||((text,query)=>pageExcerpt(text,query,news||person)))(raw,q+' '+subject)
      if(!excerpt){
        hit.status='无相关正文'
        event('排除网页','正文不足，未作为依据。')
        continue
      }
      if(anchors&&!anchors[1].test(hit.title+' '+excerpt)){
        hit.status='与研究对象不符'
        event('排除网页','原文未涉及要求的对象，不作为提炼依据。')
        continue
      }
      if(trace.pages.some(p=>p.excerpt===excerpt)){
        hit.status='正文重复'
        event('排除网页','正文与已读取网页相同。')
        continue
      }
      const page:Source={ref:'W'+(trace.pages.length+1),url:hit.url,title:hit.title,excerpt,published:hit.published,accessed:Date.now()}
      trace.pages.push(page)
      hit.status='已读 '+page.ref
      event('已读正文',page.ref+' · '+hit.title)
    }
  }
  if(market&&!trace.pages.length&&earlyEnd)return trace.pages
  if(market&&!trace.pages.length&&allowHypotheses((job as MarketJob).request)){
    if(!searchesReturned||readFailures)event('联网资料不足','搜索或阅读未取得可用原文。仅推演待验证假设，不引用网页。')
  }else if(market&&!trace.pages.length){
    ensure(job.searches,'未生成可用的公开检索词，或剩余预算不足一次搜索和阅读。',409)
    ensure(searchesReturned,'联网搜索失败，未获得可用结果。请检查网络与 Harness 配置。',502)
    ensure(!readFailures||readFailures!==job.reads,'原文读取失败，请检查网络、网页访问权限后重试。',502)
  }
  return trace.pages
}

// Verify the claims against the selected pages only. The search result snippets and
// other pages cannot supply a missing quote. Never persist a model-invented quotation.
function datedSource(source:Source,date:string,news:boolean){
  const [year,month,day]=date.split('-').map(Number)
  const text=news?source.excerpt.split(' … ').filter(line=>
    !/发布时间|发布日期|更新时间|编辑时间|文章来源|打印字号|新闻来源|\d{1,2}日(?:讯|电|消息)|通讯员|published on/i.test(line)&&
    /拍|竞|成交|出价|号码|靓号|起价|款项|履约|流标|手机|auction|bids?|mobile|phone/i.test(line)).join(' … '):source.excerpt
  const s=text.replace(/\s/g,'')
  if(new RegExp(year+'(?:年|[./-])0?'+month+'(?:月|[./-])0?'+day+'(?:日|\\D|$)').test(s))return true
  const name=new Date(date).toLocaleDateString('en-US',{month:'long',timeZone:'UTC'})
  if(new RegExp('(?:'+name+day+'(?:st|nd|rd|th)?,?'+year+'|'+day+name+year+')','i').test(s))return true
  const md=month+'月'+day+'日'
  if(!s.includes(md)||new RegExp('(?:\\d{4})年'+md).test(s))return false
  // The event day must occur in the body. A dated article can establish
  // the year of a month/day reference, never replace the actual event.
  return s.includes(String(year)+'年')||news&&source.published.startsWith(year+'-')&&date<=source.published.slice(0,10)
}
const stageProof:Record<typeof eventStages[number],RegExp>={
  起拍:/起拍|起始价|starting (?:bid|price)/i,挂牌:/挂牌|挂网|上架|listed/i,竞价:/竞价|出价|竞拍|bids?/i,
  落槌:/落[槌锤]|拍下|拍得|拍出|竞得|成交|竞拍成功|中标|winning bid|sold for/i,
  履约:/已付清|已支付|完成付款|完成过户|已过户|已缴清|支付了尾款|fully paid/i,
  悔拍:/悔拍|弃拍|拒[绝不](?:支付|缴纳|交付|履约)|未.{0,6}付.{0,6}款|未履约|defaulted/i,
  流拍:/流拍|无人竞拍|no bidders/i,重新挂牌:/重拍|再次拍卖|重新.{0,5}(挂牌|拍卖|上架)|二拍|relisted/i,其他事件:/.+/
}
export function proofSchema(news=true,person=true){
  return z.object({
    supported:z.boolean(),reason:z.string().trim().min(2).max(180),
    quotes:z.array(z.object({ref:z.string().max(5),quote:z.string().trim().min(5).max(220)})).max(2),
    eventDate:z.string().max(10),
    ...(news?{stage:z.enum(eventStages),dateQuote:z.string().max(220)}:{}),
    ...(person||news?{reliable:z.boolean()}:{}),
  })
}
export async function verifyEvidence(ctx:RunContext,idea:Asset,supplied?:unknown){
  const meta=idea.creative!,r=ctx.job.request
  const scope=timeScope(r,ctx.job.startedAt)
  const claims=[idea.title,idea.description,meta.finding,meta.transfer,meta.hook,meta.value,...meta.directions].join(' ')
  const news=r.mode==='社会热点研究'||/司法拍卖|竞得|起拍价|落[槌锤]|悔拍|流拍|拍出.{0,12}万/.test(claims)
  const person=r.mode==='名人话题研究'||meta.categories.includes('名人研究')
  if(news&&/另一起|另一案|还有一起|两场.{0,5}拍卖|另一场|另一地法院/.test(idea.description+' '+meta.finding+' '+meta.transfer))return '请按事件分别核实拍卖时间和金额'
  if(person&&/私人号码|个人号码归属|手机号码属于|手机号属于/.test(claims))return '不使用个人联系方式或推断号码归属'
  const dated=!news&&(r.mode==='营销节点研究'||r.range==='未来30天')
  const schema=proofSchema(news,person)
  const review=supplied!==undefined?schema.parse(supplied):await ask(ctx,schema,{
    purpose:'evidence',tokens:760,temperature:.05,
    system:[
      '你是严格的事实编辑。核对标题、创意、原始发现与借鉴说明中的所有已有事实、时间、地点、数字及归因。只依据所给正文。严禁用标题、网址或搜索摘要替代证据。区分事实与新提议，借鉴创意不要求对方已做过。营销效果不能凭空推断。缺失或冲突请填 supported=false，reason 一句说明。',
      '判断研究对象与引用是否真正一致，原始发现必须由原文直接支撑。页面仅为背景、国内案例被说成海外功能、事实在别的行业、把创作者设想说成已有交互、借库存题硬贴来源，均须拒绝。严格核对原始金额、统计口径和因果。引句须直接证明关键事实。',
      'quotes 每个引用页摘录一段支持发现的连续原文，逐字复制，包括标点。不得拼接、翻译、改写或添加省略号。无依据填空数组。',
      dated?'eventDate 必须是正文说明的实际营销节点日期 YYYY-MM-DD。不得使用通知发布日期。':
        news?'eventDate 填本次核心事件发生日期 YYYY-MM-DD，dateQuote 为同一页同时写有月日和事件动作的连续原句，逐字摘录。正文缺失则填空并拒绝。不能把报道、通报、判决、贷款日期当成拍卖日。若正文只有月日且明确指当年，可用报道年份。stage 填核心事件阶段。区分起拍、挂牌、出价、落槌、付清和悔拍，落槌不能当履约，原文提到悔拍或后续违约时必须说明。后续拒付的标题要写“竞得”或“悔拍”并保留余数，避免省略未付款的事实。逐笔核实金额和币种。若为无明确日期的新闻则不通过。':'eventDate 填空字符串。',
      person||news?'reliable 只在有可辨识的官方机构、当事人公开自述或正规新闻媒体署名且内容可靠时为真。拒绝传言、营销号、论坛、匿名转载。':'',
      person?'须有确切公开数字故事并核对人名、原话与其含义。不得由球衣、生日或幸运数字推断真实手机尾号。不得暗示当事人用过、偏好或代言特定手机号。仅由其他人猜测的动机不能当本人陈述，生日、活动日期与幸运数字恰好相同，不足以证明有因果关系。':''
    ].join(''),
    input:{研究对象:publicLine(r.subject),研究方式:r.mode,标题:idea.title,创意:idea.description,原始发现:meta.finding,迁移:meta.transfer,吸引机制:meta.hook,商业价值:meta.value,延伸:meta.directions,
      时间范围:scope,引用页:meta.sources.map(p=>[p.ref,new URL(p.url).hostname,p.title,p.published,p.excerpt])}
  })
  if(!review.supported||((person||news)&&!review.reliable))return '引用依据不足 · '+publicLine(review.reason)
  const checked:Creative['sources']=[]
  for(const source of meta.sources){
    const quote=review.quotes.find(q=>q.ref===source.ref)?.quote
    if(!quote||!source.excerpt.includes(quote)||quote.includes(' … '))return source.ref+' 缺少可逐字核对的正文依据'
    checked.push({...source,quote})
  }
  const facts=checked.map(s=>s.excerpt).join(' ')
  const assertions=[idea.title,idea.description,meta.finding].join(' ')
  if(/(?:海外|国外|境外)(?:站|平台|网站|选号|手机)/.test(assertions)&&!/(海外|国外|境外|迪拜|新加坡|英国|美国|印度|澳洲|阿联酋|\b(?:sim|mobile|phone)\b)/i.test(facts))return '原文无法支撑海外站点说法'
  for(const claim of [/滑动条|滑块|拖动.{0,5}(?:价格|连号)/,/盲盒/,/竞猜|猜价/]){
    if(claim.test(meta.finding||'')&&!claim.test(facts)&&!/[\w]{6,}\s+[a-zA-Z]{5,}/.test(facts))return '原始发现中的互动方式缺乏正文支撑'
  }
  if(person&&/陪他|决定.{0,6}选择|自己选的|主动选择/.test(idea.title)&&!/自己选|亲自选|选择了|主动选|我选/.test(facts))return '不能把使用或交接经历写成本人主动选择'
  if(person&&/尾号(?:为|是|用|选)|本人的?手机号|手机号(?:为|是)|他的?手机尾号|她的?手机尾号/.test([meta.finding,idea.title].join(' ')))return '不采纳名人联系方式归属推断'
  if(person&&/(?:活动|更名|选定|定在|选择|日期).{0,18}(?:因为|由于|出于|缘于|有关|源自)|(?:因为|出于|为了).{0,12}(?:幸运|偏好|喜欢).{0,12}(?:选定|选择|决定|定在)/.test(claims)&&
    !checked.some(s=>/(?:本人|我|他|她).{0,18}(?:因为|所以|特意|为了|决定|专门).{0,22}(?:定在|选了|选择|选定|日期)/.test(s.quote||'')))return '不可把数字巧合写成当事人的选择动机'
  const requiredMoney=amounts(news?claims:meta.finding||'')
  if(requiredMoney.some(n=>!amounts(facts).includes(n)))return '报道金额与引用正文不符'
  if(dated||news){
    const date=review.eventDate,when=Date.parse(date),today=dayKey(ctx.job.startedAt)
    if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(when)||dayKey(when)!==date||scope.length&&(date<scope[0]||date>scope[1])||news&&date>today)
      return (news?'事件':'营销节点')+'日期未核实或超出指定日期范围'
    const dateQuote=typeof review.dateQuote==='string'?review.dateQuote:''
    if(!checked.some(s=>news?dateQuote.length>=6&&!dateQuote.includes(' … ')&&s.excerpt.includes(dateQuote)&&
      datedSource({...s,excerpt:dateQuote},date,true):datedSource(s,date,false)))return '事件日期缺少可核对的正文依据'
    meta.eventDate=date
    if(news){
      const stage=z.enum(eventStages).safeParse(review.stage).data
      if(!stage||!stageProof[stage].test(facts))return '事件阶段缺少原文依据'
      if(stage==='落槌'&&!stageProof.落槌.test(dateQuote)&&!/拍卖.{0,10}(结束|完成|收官)/.test(dateQuote))return '未核实实际落槌日期'
      if(stage==='履约'&&!stageProof.履约.test(dateQuote))return '未核实实际履约日期'
      if(stage==='悔拍'&&(!/拒|悔拍|弃拍|违约|欠款|未.{0,6}付/.test(dateQuote)||/勿|切莫|别冲动|有风险|需担责|要承担/.test(dateQuote)))return '未核实悔拍或拒付日期'
      if(stage==='其他事件'&&/拍下|拍卖|悔拍|落[锤槌]|竞拍|竞得/.test(claims))return '未分清拍卖环节'
      if(/已付款|已付清|实际履约|已过户|已支付|完成过户/.test(claims)&&!stageProof.履约.test(facts))return '落槌不代表已付款或过户'
      if(/悔拍|弃拍/.test(claims)&&!stageProof.悔拍.test(facts))return '缺少悔拍或弃拍依据'
      if(/拍出|拍下|落[槌锤]|竞得/.test(claims)&&!stageProof.落槌.test(facts))return '挂牌或起拍金额不等于落槌金额'
      const recency=Date.parse(today)-when<30*DAY?'近期事件':'历史事件'
      if(recency==='历史事件'&&/近日|最近|最新|刚刚|刚发生|今日|昨天|本周|近期热点/.test(idea.title+idea.description))return '历史报道不可包装为近期热点'
      meta.event={date,dateQuote,stage,recency,fulfillment:stage==='履约'?'原文明确履约':stage==='悔拍'?'原文明确悔拍':
        stage==='其他事件'?'不涉及交易':'未确认实际履约'}
    }
  }
  meta.sources=checked
  ctx.event('核对来源',checked.map(s=>s.ref).join('、')+' · '+publicLine(review.reason))
  return ''
}
