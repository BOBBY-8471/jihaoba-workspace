import {z} from 'zod'
import {creativeOf,originOf,strategies,webModes} from '../shared/creative.ts'
import type {IdeaJob,IdeaRequest,Strategy,SupplyPolicy,SupplyRound} from '../shared/creative.ts'
import {confirmed,effective,ideaLibrary,ideaParents,ideaRelations,requestParents} from '../shared/ideaLibrary.ts'
import {DAY,dayKey} from '../shared/model.ts'
import type {Asset} from '../shared/model.ts'
import {ensure} from './database.ts'
import type {Store} from './database.ts'
import {publicLine,publicRisk,excludedConcept} from './ideaGuard.ts'
import {ask} from './ideaTools.ts'
import type {RunContext} from './ideaTools.ts'
import {requestSchema} from './ideaService.ts'

function summaries(db:Store,day?:string){
  const sql="SELECT json_remove(payload,'$.trace','$.revision') j FROM objects WHERE collection='ideaJobs' "+
    (day?"AND json_extract(payload,'$.supply.day')=? ":"AND (json_extract(payload,'$.request.mode') IN ('创意延伸','创意融合') OR json_extract(payload,'$.supply') IS NOT NULL) ")+
    'ORDER BY rowid DESC'+(day?'':' LIMIT 100')
  return db.db.prepare(sql).all(...day?[day]:[]).map(v=>JSON.parse(String(v.j)) as IdeaJob)
}

// Manual supply and scheduled supply draw from the same daily ledger, including
// interrupted dispatches. Never round a remaining limit up before a new round.
export function dailyAllowance(db:Store,day:string,limit:number,policy:SupplyPolicy){
  const jobs=summaries(db,day)
  const spent=jobs.reduce((n,j)=>n+j.estimate,0)
  const remaining=Math.max(0,Math.floor((limit-spent+1e-10)*10000)/10000)
  const reason=jobs.some(j=>!j.endedAt)?'今日已有持续供给任务正在处理':
    jobs.length>=policy.maxRounds?'已达到每日轮次上限':remaining<.0001?'已达到每日费用上限':''
  return {remaining,round:jobs.length+1,reason}
}
export function startSupply(db:Store,job:IdeaJob,policy:SupplyPolicy,revision?:string){
  const day=dayKey(job.createdAt),template=job.request,limit=template.budget
  const {round,remaining,reason}=dailyAllowance(db,day,limit,policy)
  ensure(!reason,reason,409)
  job.supply={day,round,policy,limit,template,revision}
  job.request={...template,budget:remaining}
  job.review=true
}
const lineup=(db:Store,now:number)=>ideaLibrary(db.all('assets'),db.all('works'),now)
type Library=ReturnType<typeof lineup>

export function rankSeeds(lib:Library,previous:IdeaJob[],now:number){
  const {all}=lib,{children,roots}=ideaRelations(all)
  const recent=new Map<string,number>(),exposed=new Map<string,number>()
  for(const j of previous){
    for(const id of requestParents(j.request))exposed.set(id,Math.max(j.createdAt,exposed.get(id)||0))
  }
  for(const a of all.filter(a=>a.state!=='out').slice(0,30)){
    if(!a.creative||!ideaParents(a.creative).length)continue
    for(const id of roots(a.id))recent.set(id,(recent.get(id)||0)+1)
  }
  const scored=all.flatMap(a=>{
    const c=creativeOf(a)
    const human=confirmed(a)
    if(a.state==='out'||c.extendable===false||c.editedAt||!lib.current(a)||excludedConcept(a.title+a.description)||
      !human&&!(c.grade==='优先推荐'&&(effective(a)||!c.audit)&&c.jobId))return []
    const derived=children.get(a.id)||[]
    const last=Math.max(exposed.get(a.id)||0,...derived.map(d=>d.createdAt))
    const density=roots(a.id).reduce((n,id)=>n+(recent.get(id)||0),0)
    const kept=derived.filter(confirmed).length,rejected=derived.filter(d=>d.state==='out').length
    const score=(c.featured?42:human?30:0)+(c.score||70)*.25+
      Math.min(6,c.directions.length*2)+Math.min(8,kept*2)-Math.min(15,rejected*3)-
      (last?Math.max(0,7-(now-last)/DAY)*6:0)-Math.min(25,derived.length*3)-Math.min(30,density*4)-
      Math.min(12,((lib.uses.get(a.id)||[]).length+Number(!!c.usedAt))*2)
    return [{a,score,human,derived:derived.length,last,density,kept,rejected}]
  }).sort((a,b)=>b.score-a.score)
  // Keep a path for eligible AI-only seeds if the approved pool is small.
  return scored.slice(0,16)
}
const extension:Strategy='优秀创意延伸',fusion:Strategy='创意交叉融合'
export function choices(policy:SupplyPolicy,history:IdeaJob[],poolSize:number,explored:boolean){
  let options=policy.strategies.filter(k=>k===extension?poolSize>0:k===fusion?poolSize>1:true)
  const discovery=options.filter(k=>k==='自主创新'||k==='外部灵感研究')
  if(policy.explore&&!explored&&discovery.length){
    // A failed attempt to read supporting pages must not force more of the same.
    if(discovery.includes('自主创新')&&history.some(j=>j.request.channel==='web'))return ['自主创新'] as Strategy[]
    return discovery
  }
  const last=history[0]?.supply
  if(options.length>1&&last?.strategy&&!last.effective?.length)options=options.filter(k=>k!==last.strategy)
  // Give eligible parents a turn after open exploration. If both are
  // possible the planner decides which ones are complementary.
  const reuse=options.filter(k=>k===extension||k===fusion)
  if(explored&&reuse.length&&!history.some(j=>j.supply?.strategy===extension||j.supply?.strategy===fusion))return reuse
  if(options.length>1&&history.some(j=>j.request.channel==='web'&&!j.supply?.effective?.length)){
    options=options.filter(k=>k!=='外部灵感研究')
  }
  return options
}

// AI chooses a strategy and complementary references. The server owns limits,
// eligibility, scheduling, day boundaries, and any inventory reservations.
export function prepareRound(db:Store,ctx:RunContext){
  const {job,event}=ctx,r=job.request,s=job.supply,now=Date.now()
  const lib=lineup(db,now),recent=summaries(db).filter(j=>j.id!==job.id)
  const today=recent.filter(j=>j.supply?.day===lib.day)
  const explored=today.some(j=>j.status==='done'&&['自主创新','外部灵感研究'].includes(j.supply!.strategy||''))
  const pool=rankSeeds(lib,recent,now)
  let options:Strategy[]=s?choices(s.policy,today,pool.length,explored):[r.mode==='创意融合'?fusion:extension]
  if(!s)ensure(pool.length>=(r.mode==='创意融合'?2:1),'可延伸的母题不足，请先采纳或重点推荐合适的创意。',409)
  if(s){
    const missing=Math.max(0,s.policy.goal-lib.added.length)
    if(!missing){
      options=options.filter(k=>k==='自主创新'||k==='外部灵感研究')
      if(!s.policy.explore||explored||!options.length){s.stop='今日有效新增已达标';return false}
    }
    if(!options.length){s.stop='启用的策略缺少可用母题';return false}
    event('检查供给','目标 '+s.policy.goal+' 条 · 今日有效新增 '+lib.added.length+' 条 · 可用储备 '+lib.reserve.length+' 条')
  }
  const staff=db.need('agents','idea-planner')
  const skill=db.all('skills').find(a=>a.category==='创意策划'&&a.title==='创意研究规划'&&a.enabled&&staff.skills.includes(a.id))
  ensure(staff.enabled&&skill,'请启用创意研究岗位及「创意研究规划」技能',409)
  const needs=options.some(x=>x===fusion||x===extension)
  const recentIds=new Set(recent.slice(0,3).flatMap(j=>requestParents(j.request)))
  const rotated=pool.filter(({a})=>!recentIds.has(a.id))
  const seeds=needs?(rotated.length>=4?rotated:pool):[]
  const only=options.length===1?options[0]:undefined
  const minimum=only===fusion?2:only===extension?1:options.every(k=>k===extension||k===fusion)?1:0
  const maximum=needs?only===extension?1:Math.min(4,seeds.length):0
  const schema=z.object({
    strategy:z.enum(options as [Strategy,...Strategy[]]),
    picks:z.array(z.number().int().min(1).max(Math.max(seeds.length,1))).min(minimum).max(maximum),
    web:z.enum(webModes),focus:z.string().trim().min(3).max(160),reason:z.string().trim().min(3).max(160)
  }).superRefine(({strategy,picks},ctx)=>{
    const size=new Set(picks).size
    if(size!==picks.length||(strategy===fusion?size<2:strategy===extension?size!==1:size!==0)){
      ctx.addIssue({code:'custom',path:['picks'],message:'融合需 2 至 4 个不同母题，延伸 1 个，其他为 0 个'})
    }
  })
  const task={purpose:'supply' as const,tokens:380,temperature:.6,
    system:'你是美号网手机靓号创意研究员。'+publicLine(skill.details,280)+
      '只面向购号自用、企业选号或礼赠的中高端终端买家。优先新玩法。不同角度和审美评选不能全部变成二选一。不要用统一标题或把全部想法绑在一个年份上。避免仅围绕当前季节和节日、同一个网站、上次检索失败的话题和相同家族。'+
      '严格在可用策略中选择。延伸选一个编号；融合优先选两条不同且互补的母题，只有不可分割时才用第三或第四条。避免近亲重复；其他 picks 为空。不可选被退回方向。'+
      'web 只在联网时使用，其他填自主研究。focus 写具体研究切口，不写成品或示例，不出现编号、链接、隐私或事实断言。reason 用一句话解释取舍。',
    instruction:only===fusion?'本次只进行创意交叉融合。必须在 picks 数组中填写至少两个不同的候选编号，绝不能留空。':
      only===extension?'本次只进行优秀创意延伸。必须在 picks 数组中填写一个候选编号。':
      '根据策略填写 picks。创意交叉融合必须填写 2 至 4 个不同编号，优秀创意延伸只写 1 个。其他策略用空数组。',
    input:{允许策略:options,日期:lib.day,要求:publicLine(r.focus),客群:publicLine(r.audience)||'中高端靓号终端买家',
      今日:s&&{目标:s.policy.goal,有效:lib.added.length,可用储备:lib.reserve.length,储备目标:s.policy.goal*s.policy.reserveDays,轮次:s.round},
      近期研究:recent.filter(x=>x.supply).slice(0,7).map(j=>[j.supply!.strategy,j.request.mode,publicLine(j.request.focus,60),j.supply!.effective?.length||0]),
      最近选题:lib.all.slice(0,12).map(a=>publicLine(a.creative?.brief?.action||a.title,40)),
      候选母题:seeds.map(({a,human,derived,density,kept,rejected,last},i)=>({编号:i+1,标题:publicLine(a.title,65),
        玩法:publicLine(a.creative?.brief?.action||a.creative?.hook||a.description,60),来源:human?'人工认可':'系统推荐',
        衍生:derived,近期同族:density,采纳:kept,停用:rejected,最近:last?dayKey(last):'未延伸',
        评价:publicLine(a.creative?.feedback[0]?.text||'',50)}))}}
  const apply=(answer:z.output<typeof schema>)=>{
    ensure(db.find('agents',staff.id)?.updatedAt===staff.updatedAt&&db.find('skills',skill.id)?.updatedAt===skill.updatedAt,'规划技能已变更，请重新运行',409)
    const chosen=answer.strategy
    const indexes=Array.from(new Set(answer.picks)).filter(i=>seeds[i-1])
    const n=chosen===fusion?Math.max(2,indexes.length):chosen===extension?1:0
    const parents=indexes.slice(0,n).map(i=>seeds[i-1].a.id)
    ensure(n===parents.length,'规划未选择足够的独立母题，本次不生成',409)
    const focus=publicLine(answer.focus)
    ensure(!publicRisk(focus+' '+answer.reason),'研究规划含不适合的方向，请更换切口',409)
    const web=chosen==='外部灵感研究'
    const batch=r.count||5,short=s&&lib.reserve.length<s.policy.goal*s.policy.reserveDays
    const count=s?(short?batch:Math.min(batch,Math.max(1,s.policy.goal-lib.added.length||batch))):r.count
    if(s&&web&&r.budget-job.estimate<r.searchRate+r.fetchRate){
      s.stop='剩余预算不足以继续联网研究'
      return false
    }
    const request=requestSchema.parse({...r,autoSeed:false,count,
      channel:web?'web':'think',mode:web?answer.web:chosen===fusion?'创意融合':chosen===extension?'创意延伸':'自由构思',
      seedId:parents[0]||'',partnerIds:parents.slice(1),focus:[r.focus,focus].filter(Boolean).join('。').slice(0,800)})
    job.request=request
    job.origin=originOf(request)
    if(s){s.strategy=chosen;s.plan=publicLine(answer.reason)}
    event('确定研究策略',chosen+' · '+publicLine(answer.reason)+(parents.length?' · 母题 '+parents.map(id=>publicLine(lib.all.find(a=>a.id===id)!.title,50)).join(' / '):''))
    return true
  }
  return {task,schema,apply}
}
export async function planRound(db:Store,ctx:RunContext){
  const plan=prepareRound(db,ctx)
  if(!plan)return false
  await ctx.tools.ready()
  return plan.apply(await ask(ctx,plan.schema,plan.task))

}

export function settleSupply(db:Store,job:IdeaJob,recoverable:boolean){
  const s=job.supply!
  const now=Date.now(),lib=lineup(db,now),{policy}=s
  if(s.day!==lib.day){s.stop='已跨日，停止补充';return false}
  const ids=new Set(job.resultIds)
  s.effective=lib.added.filter(a=>ids.has(a.id)).map(a=>a.id)
  s.today=lib.added.length
  s.ready=lib.ready.length
  s.consumed=lib.usedToday.length
  s.gap=Math.max(0,policy.goal-lib.supplied)
  if(!s.stop){
    const allowance=dailyAllowance(db,s.day,s.limit,policy)
    if(job.status==='failed'&&!recoverable)s.stop=job.error
    else if(s.today>=policy.goal)s.stop='今日有效新增已达标'
    else if(!policy.refill)s.stop='未开启自动补充'
    else if(allowance.reason)s.stop=allowance.reason
    else if(job.status==='failed'&&summaries(db,s.day).slice(0,2).filter(j=>j.status==='failed').length>=2)s.stop='连续两轮研究失败'
  }
  if(!s.stop)return true
  s.drawn=[]
  if(policy.draw&&s.gap){
    const candidates=lib.backup.filter(a=>!excludedConcept(a.title+a.description)).sort((a,b)=>
      (a.creative?.expiresOn||'9999').localeCompare(b.creative?.expiresOn||'9999')||
      Number(!!b.creative?.featured)-Number(!!a.creative?.featured)||(b.creative?.score||0)-(a.creative?.score||0))
    const titles=new Set([...lib.ready,...lib.usedToday].map(a=>a.title))
    for(const a of candidates){
      if(!s.gap)break
      if(titles.has(a.title))continue
      titles.add(a.title)
      db.put('assets',{...a,creative:{...creativeOf(a),drawnAt:now},updatedAt:Math.max(a.updatedAt+1,now)})
      db.log(job.creator,'调用创意储备',a.id,a.title,'仅调取，未登记为已使用')
      s.drawn.push(a.id)
      s.gap--
    }
  }
  return false
}
