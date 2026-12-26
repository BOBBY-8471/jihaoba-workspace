import {z} from 'zod'
import {executionSchema} from './harness/config.ts'
import {dayKey,isAdmin} from '../shared/model.ts'
import type {Base} from '../shared/model.ts'
import {activeJob,depths,validHttpLink} from '../shared/creative.ts'
import {budgetBands,evidenceTypes,marketCarriers,marketDefaults,marketModes,marketTaxonomy,marketTime,marketTitle,phoneLevels,purchaseStages,webSources} from '../shared/market.ts'
import type {MarketConfig,MarketJob,MarketPoint,MarketRequest,MarketSource} from '../shared/market.ts'
import {blockedPoint,customerIssue,marketContentIssue,marketRequestIssue,policyMessages,resellerAudience} from '../shared/customerPolicy.ts'
import {ensure,uid} from './database.ts'
import type {Store,Session} from './database.ts'
import {id,required,str,unique} from './validation.ts'
import {combineSources,discover,joinPoint,plain,reviewedPoint,webChannel} from './marketEvidence.ts'
import {crossReference} from './marketStrategy.ts'

const money=z.number().positive().max(10000).multipleOf(.0001)
export const settingSchema=z.object({
  execution:executionSchema.optional(),
  provider:z.literal('deepseek',{error:'旧任务的联网服务不兼容，请重新选择执行设置。网页服务仅支持 DeepSeek。'}),depth:z.enum(depths),budget:money,searchRate:money,fetchRate:money
})
const phone=z.object({region:str(60),levels:unique(z.enum(phoneLevels)),carriers:unique(z.enum(marketCarriers))})
const price=z.number().nonnegative().max(1000000000).nullable()
const dateKey=(s:string)=>/^\d{4}-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s))&&dayKey(Date.parse(s))===s
export const marketSubmission=z.object({
  paid:z.literal(true,{error:'请确认本次联网调用可能产生的费用'}),previousId:id.optional(),
  request:settingSchema.extend({...phone.shape,mode:z.enum(marketModes),categories:unique(required(32)),audience:str(100),
    min:price,max:price,range:z.enum(marketTime),from:str(10),to:str(10),channels:unique(z.enum(webSources)),
    focus:str(1000),seedId:str(64),includeHypotheses:z.boolean().optional()})
})
export function marketAdmin(s:Session){
  ensure(s.view==='admin'&&isAdmin(s.member),'请在管理端使用市场研究。',403)
}
export function visibleMarketPoint(p:MarketPoint,user:string,full:boolean):MarketPoint{
  p=reviewedPoint(p)
  const sources=p.sources.filter(v=>full||v.url&&v.channel!=='企业真实咨询'&&v.channel!=='经营观察').map(v=>{
    const source=v.jobId&&v.url?{...v,channel:webChannel(v.url,v.channel)}:v
    return full?source:{...source,fromResearch:!!v.jobId,jobId:''}
  })
  const title=p.origin!=='人工录入'&&!p.archived?marketTitle(p.title):p.title
  return {...p,title,starredBy:p.starredBy.filter(id=>id===user),jobIds:full?p.jobIds:[],sources}
}
// Preserve the original job and its cost counters. Never fall back to displaying
// an old title or quote after the corresponding card has been withdrawn.
export function marketExclusions(points:MarketPoint[]){
  const removed=points.filter(blockedPoint)
  const ids=new Set(removed.map(p=>p.id))
  const titles=new Set(removed.flatMap(p=>[p.title,...p.aliases]).flatMap(t=>[t,marketTitle(t)]).filter(Boolean))
  return {ids,titles}
}
export function visibleMarketJob(job:MarketJob,blocked:ReturnType<typeof marketExclusions>){
  const r=job.request
  if(blocked.ids.has(r.seedId)||marketRequestIssue(r)||customerIssue(job.title)||customerIssue(job.plan||'')){
    job.restricted=true
    job.title='历史研究 · 已拦截'
    job.plan=''
    job.request={...r,focus:'',audience:'',categories:[],region:'',seedId:''}
  }
  if(job.run?.summary&&(job.restricted||customerIssue(job.run.summary)||[...blocked.titles].some(x=>job.run!.summary!.includes(x)))){
    job.run={...job.run,summary:'历史结论已拦截'}
  }
  if(job.lens&&(job.restricted||customerIssue(Object.values(job.lens).join('。'),job.lens.customer)))delete job.lens
  const t=job.trace
  if(!t)return job
  const titles=new Set(blocked.titles)
  const saved=t.saved.filter(row=>{
    if(!blocked.ids.has(row.id)&&!titles.has(row.title)&&![row.title,row.need,row.decision,row.question,row.reason].some(s=>s&&customerIssue(s)))return true
    titles.add(row.title)
    return false
  })
  const withdrawn=t.saved.length-saved.length
  if(withdrawn){t.withdrawn=withdrawn;t.saved=saved}
  const hidden='已拦截的历史内容'
  const safe=(text:string)=>customerIssue(text)||titles.has(text.split(' · ')[0])?hidden:text
  const eligible=(text:string)=>safe(text)!==hidden
  if(t.recalled)t.recalled=t.recalled.filter(v=>!blocked.ids.has(v.id)&&eligible(v.title))
  if(t.reviews)t.reviews=t.reviews.filter(v=>eligible(v.title)&&(!v.target||eligible(v.target))&&
    (!v.relatedId||!blocked.ids.has(v.relatedId))&&eligible(v.reason)&&eligible(v.discarded||'')&&v.evidence.every(e=>eligible(e.reason)))
    .map(v=>({...v,matches:v.matches.filter(eligible)}))
  t.events=t.events.map(e=>({...e,detail:safe(e.detail)}))
  t.skipped=t.skipped.map(row=>titles.has(row.title)||customerIssue(row.title+'。'+row.reason)?{title:'已拦截',reason:'不符合终端客户研究要求'}:row)
  t.results=t.results.filter(row=>!customerIssue([row.title,row.snippet,row.query].join('。')))
  // Keep passage numbers stable for other, unrelated citations on the same page.
  t.pages=t.pages.filter(p=>!customerIssue(p.title)).map(p=>({...p,excerpt:p.excerpt.split('\n').map(safe).join('\n')}))
  if(t.followUp&&(blocked.ids.has(t.followUp.id)||customerIssue(t.followUp.title+'。'+t.followUp.question)))delete t.followUp
  const c=t.context
  if(c){
    if(c.recentPlans)c.recentPlans=c.recentPlans.filter(eligible)
    if(c.distribution)c.distribution=c.distribution.filter(eligible)
    c.recent=c.recent.filter(s=>!titles.has(s.replace(/^已忽略 · /,''))&&!customerIssue(s))
    if(c.recentSearches)c.recentSearches=c.recentSearches.filter(s=>!customerIssue(s))
    if(c.customerCoverage)c.customerCoverage=c.customerCoverage.filter(s=>!resellerAudience(s))
    if(c.check&&(resellerAudience(c.check.customer)||c.check.question.includes('升级或合作')))delete c.check
    if(resellerAudience(c.customers))c.customers='历史客群定义已调整，仅面向终端买家。'
    if(c.instructions.includes('消费心理和渠道需求'))c.instructions='历史岗位要求已更新。'
    c.skills=c.skills.filter(s=>!s.includes('靓号买家经历、同行合作'))
  }
  return job
}
function requireEligible(point:MarketPoint){
  ensure(!blockedPoint(point),'此线索已拦截，请选择其他终端购号问题。',409)
}
export function marketConfig(db:Store):MarketConfig{
  const saved=db.find('marketConfig','defaults')
  if(saved)return {...saved,settings:{...saved.settings,provider:'deepseek'}}
  return {id:'defaults',creator:'system',createdAt:0,updatedAt:0,
    groups:structuredClone(marketTaxonomy),settings:{...marketDefaults}}
}
export function checkMarketRequest(db:Store,r:MarketRequest){
  const config=marketConfig(db)
  ensure(config.settings.webEnabled,'请先在数字员工中启用联网研究。',409)
  ensure(r.categories.every(name=>config.groups.some(g=>g.name===name)),'分类已发生变化，请重新选择。',409)
  ensure(r.mode!=='自定义研究'||r.focus,'请填写研究问题。')
  ensure(r.min===null||r.max===null||r.min<=r.max,'客户预算下限不能高于上限。')
  ensure(r.range!=='自定义'||dateKey(r.from)&&dateKey(r.to)&&r.from<=r.to,'请填写有效的信息起止日期。')
  ensure(r.budget>=r.searchRate+r.fetchRate-1e-8,'单次费用上限至少需要覆盖一次搜索和一次阅读。')
  ensure(!/(?:1[3-9](?:[\s-]*\d){9}|sk-[\w-]{8,}|[\w.-]+@[\w.-]+\.\w+)/i.test([r.region,r.audience,r.focus].join(' ')),'请勿在研究要求中输入完整电话号码、邮箱或密钥。')
  const issue=marketRequestIssue(r)
  if(issue)ensure(false,policyMessages[issue])
  if(r.seedId){
    const seed=db.find('marketPoints',r.seedId)
    ensure(seed,'要深入研究的需求已被合并或移除。',409)
    requireEligible(seed)
  }
}
const ref=z.object({id,updatedAt:z.number()})
const fieldsSchema=phone.extend({
  title:required(100),category:required(32),topic:str(60),audience:str(140),scene:str(500),need:str(800),
  voice:str(500).default(''),decision:str(500).default(''),
  pain:str(500),cause:str(500),fit:str(500),next:str(500),stage:z.union([z.literal(''),z.enum(purchaseStages)]),
  band:z.union([z.literal(''),z.enum(budgetBands)]),
  ratings:z.array(z.object({points:z.number().int().min(0).max(100),reason:str(240)})).refine(a=>a.length===0||a.length===6,'请填写六项评分')
})
const sourceSchema=z.object({
  title:str(140),quote:str(1000),url:str(1200).refine(v=>!v||validHttpLink(v),'请使用公开网页的完整网址'),
  channel:z.enum([...webSources,'企业真实咨询','经营观察']),type:z.enum(evidenceTypes),crossIndustry:z.boolean().optional()
})
const form=ref.partial().extend({fields:fieldsSchema,source:sourceSchema.optional()})
export const marketActions=new Set(['marketSave','marketFavorite','marketIgnore','marketDelete','marketMerge','marketSettings','marketCategory'])
export function marketAction(db:Store,s:Session,action:string,data:unknown,now:number){
  const user=s.member.id,admin=s.view==='admin'&&isAdmin(s.member)
  const base=(old?:Base):Base=>({id:old?.id||uid(),creator:old?.creator||user,createdAt:old?.createdAt||now,updatedAt:Math.max((old?.updatedAt||0)+1,now)})
  const fresh=(a:Base,at?:number)=>ensure(a.updatedAt===at,'内容已更新，请重新打开。',409)
  const config=marketConfig(db)
  if(action==='marketFavorite'){
    const {id,wanted}=z.object({id:ref.shape.id,wanted:z.boolean()}).parse(data)
    const point=db.need('marketPoints',id)
    requireEligible(point)
    point.starredBy=point.starredBy.filter(t=>t!==user)
    if(wanted)point.starredBy.push(user)
    db.put('marketPoints',point)
    return {id}
  }
  if(action==='marketSave'){
    const {id,updatedAt,fields,source}=form.parse(data)
    const old=id?db.need('marketPoints',id):undefined
    if(old){
      requireEligible(old)
      fresh(old,updatedAt)
      ensure(admin||old.creator===user&&old.origin==='人工录入','只能编辑本人录入的需求。',403)
    }
    const issue=marketContentIssue(fields,source?[source]:[])
    if(issue)ensure(false,policyMessages[issue])
    ensure(config.groups.some(g=>g.name===fields.category),'需求分类已变更，请重新选择。',409)
    let sources=old?reviewedPoint(old).sources:[],path=old?.discovery
    if(source&&(source.title||source.quote||source.url)){
      const src:MarketSource={...source,title:source.title||(source.url?new URL(source.url).hostname:source.channel),
        quote:plain(source.quote,1000),accessed:now,published:'',reason:'人工补充',jobId:''}
      if(crossReference(src.quote))src.crossIndustry=true
      if(!src.quote||src.crossIndustry)src.type='潜在需求'
      if(['行业网站','运营商官网','监管部门官网'].includes(src.channel)&&src.type==='直接需求')src.type='间接需求'
      sources=combineSources(sources,[src])
      if(sources.length>(old?.sources.length||0)&&['直接需求','事件驱动需求'].includes(src.type))path='直接发现'
    }
    const changedRatings=JSON.stringify(old?.ratings)!==JSON.stringify(fields.ratings)
    const adjusted=!!fields.ratings.length&&(!!old?.adjusted||changedRatings)
    const point:MarketPoint={...old,...base(old),...fields,sources,...discover(sources,path,fields),origin:old?.origin||'人工录入',ignored:old?.ignored||false,
      scoring:changedRatings&&fields.ratings.length?'分客群':old?.scoring,
      starredBy:old?.starredBy||[],jobIds:old?.jobIds||[],adjusted,aliases:old?.aliases||[]}
    if(old&&(['title','audience','stage','category','band','decision'] as const).some(k=>fields[k]!==old[k]))delete point.decisionQuestion
    db.put('marketPoints',point)
    db.log(user,old?'编辑需求':'新增需求',point.id,point.title)
    return {id:point.id}
  }
  marketAdmin(s)
  if(action==='marketSettings'){
    const {updatedAt,settings,agentAt,instructions,enabled}=z.object({updatedAt:z.number(),settings:settingSchema.extend({webEnabled:z.boolean()}),
      agentAt:z.number(),instructions:required(4000),enabled:z.boolean()}).parse(data)
    const agent=db.need('agents','insight-planner')
    fresh(config,updatedAt);fresh(agent,agentAt)
    ensure(settings.budget>=settings.searchRate+settings.fetchRate-1e-8,'单次上限应覆盖一次搜索和一次阅读。')
    db.put('marketConfig',{...config,...base(config),settings})
    if(instructions!==agent.instructions||enabled!==agent.enabled)db.put('agents',{...agent,...base(agent),instructions,enabled})
    db.log(user,'更新研究设置',agent.id,agent.title)
    return {id:agent.id}
  }
  if(action==='marketCategory'){
    const {updatedAt,from,to,mode}=z.object({updatedAt:z.number(),from:str(32),to:required(32),mode:z.enum(['新增','改名','合并'])}).parse(data)
    const issue=customerIssue(to,to)
    if(issue)ensure(false,policyMessages[issue])
    fresh(config,updatedAt)
    const current=config.groups.find(g=>g.name===from),target=config.groups.find(g=>g.name===to)
    ensure(mode==='合并'?target:!target,mode==='合并'?'请选择目标分类。':'分类名称已存在。')
    if(mode==='新增'){
      ensure(config.groups.length<50,'最多 50 个分类。')
      config.groups.push({name:to,topics:[]})
    }else{
      ensure(current&&from!==to,'请选择要更改的分类。')
      if(mode==='改名')current.name=to
      else{
        target!.topics=[...new Set([...target!.topics,...current.topics])]
        config.groups=config.groups.filter(g=>g!==current)
      }
      for(const point of db.all('marketPoints').filter(p=>p.category===from)){
        db.put('marketPoints',{...point,...base(point),category:to})
      }
    }
    db.put('marketConfig',{...config,...base(config)})
    db.log(user,mode+'需求分类',config.id,to,from)
    return {}
  }
  const {id:pointId,updatedAt}=ref.parse(data)
  const p=db.need('marketPoints',pointId)
  requireEligible(p)
  fresh(p,updatedAt)
  if(action==='marketIgnore'){
    const {ignored}=z.object({ignored:z.boolean()}).parse(data)
    db.put('marketPoints',{...p,...base(p),ignored})
    db.log(user,ignored?'忽略需求':'恢复需求',p.id,p.title)
    return {id:p.id}
  }
  ensure(!db.all('marketJobs').some(j=>activeJob(j)&&j.request.seedId===p.id),'该需求正在研究中，请先结束任务。',409)
  if(action==='marketMerge'){
    const {target}=z.object({target:ref}).parse(data)
    const keep=db.need('marketPoints',target.id)
    fresh(keep,target.updatedAt)
    ensure(p.id!==keep.id,'请选择另一条需求。')
    ensure(!p.archived&&!keep.archived,'历史条目仅供单独回看，不能合并到核心需求。')
    ensure((p.origin==='演示示例')===(keep.origin==='演示示例'),'演示示例仅可与其他示例合并。')
    db.put('marketPoints',joinPoint(keep,p,now,true))
    db.remove('marketPoints',p.id)
    db.log(user,'合并需求',keep.id,keep.title,'并入「'+p.title+'」')
    return {id:keep.id}
  }
  ensure(action==='marketDelete','未知的需求操作。')
  db.remove('marketPoints',p.id)
  db.log(user,'删除需求',p.id,p.title)
  return {}
}
