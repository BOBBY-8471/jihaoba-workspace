import {newRun,runLimits} from '../shared/harness.ts'
import type {Runtime} from './harness/runtime.ts'
import {runMarketAgent} from './harness/market.ts'
import {activeJob} from '../shared/creative.ts'
import {marketLimits,marketMode,marketScope,marketScore,marketTitle} from '../shared/market.ts'
import type {MarketJob,MarketRequest} from '../shared/market.ts'
import {dayKey,isAdmin} from '../shared/model.ts'
import {Problem,ensure,uid} from './database.ts'
import type {Store,Session} from './database.ts'
import type {ideaRunner} from './ideaRunner.ts'
import {marketAdmin,marketSubmission} from './marketService.ts'
import {prepareMarket,researchMarket} from './marketResearch.ts'
import {stageMarketPoint} from './marketReview.ts'
import {plain} from './marketEvidence.ts'
import {claimMarketDay,notifyMarketDay,pauseMarketSchedule,saveMarketSchedule} from './marketSchedule.ts'

type Harness=Pick<ReturnType<typeof ideaRunner>,'hasWeb'|'resolveTools'>
type Active={controller:AbortController;job:MarketJob}
function log(job:MarketJob,step:string,detail:string){
  job.step=step
  job.updatedAt=Math.max(Date.now(),job.updatedAt+1)
  job.pages=job.trace!.pages.length
  job.trace!.events.push({step,detail,at:Date.now()})
}
function finish(db:Store,job:MarketJob,status:'failed'|'done'|'cancelled',detail:string){
  job.status=status;job.endedAt=Date.now();job.error=status==='failed'?detail:''
  log(job,status==='done'?'研究完成':status==='cancelled'?'任务已停止':'研究失败',detail)
  notifyMarketDay(db,job,detail)
  db.put('marketJobs',job)
  db.log(job.creator,'市场研究 · '+job.step,job.id,job.title,detail)
}
export function marketRunner(databases:Store[],harness:Harness,runtime?:Runtime){
  const running=new Map<Store,Active>()
  let closed=false
  for(const db of databases){
    if(!db.initialized)continue
    const plan=db.find('marketSchedules','daily')
    if(runtime&&plan?.enabled&&!plan.limits.execution)db.write(()=>pauseMarketSchedule(db,plan,'请重新确认 Codex CLI 模型和费用。',Date.now()))
    const interrupted=db.db.prepare("SELECT payload FROM objects WHERE collection='marketJobs' AND json_extract(payload,'$.status') IN ('queued','running')").all()
    for(const row of interrupted)db.write(()=>finish(db,JSON.parse(String(row.payload)),'failed','上次运行中断，未自动重试。'))
  }
  const checkWeb=(db:Store,r:Pick<MarketRequest,'execution'|'budget'|'searchRate'|'fetchRate'>)=>{
    if(runtime){runtime.approve(db,r,true);return}
    ensure(harness.hasWeb(db),'请先连接 DeepSeek 联网服务。已启用正式空间时请在正式空间研究。',409)
  }
  async function execute(db:Store,{job,controller}:Active){
    const timer=runtime?.timeout(job.request.depth)??AbortSignal.timeout(runLimits[job.request.depth].minutes*60000)
    const signal=AbortSignal.any([controller.signal,timer])
    const check=()=>{
      signal.throwIfAborted()
      const member=db.member(job.creator)
      ensure(member.enabled&&isAdmin(member),'发起人已无研究权限。',403)
      ensure(db.need('marketJobs',job.id).status==='running','研究已结束。',409)
      if(job.scheduledDay){
        const plan=db.find('marketSchedules','daily')
        ensure(plan?.enabled&&plan.paidAt&&plan.creator===job.creator&&plan.lastJob===job.id,'每日研究已暂停或授权已变更。',409)
      }
      checkWeb(db,job.request)
    }
    const event=(step:string,detail:string)=>{
      signal.throwIfAborted()
      db.write(()=>{
        check()
        log(job,step,detail)
        db.put('marketJobs',job)
      })
    }
    try{
      check()
      const tools=harness.resolveTools(db,job.request)
      const context={job,tools,event,signal}
      const result=runtime?await runMarketAgent(db,context,runtime,check):await researchMarket(db,context)
      signal.throwIfAborted()
      db.write(()=>{
        check()
        if('verify' in result&&typeof result.verify==='function')result.verify()
        const current=prepareMarket(db,job.request)
        ensure(current.version===result.version,'企业知识、库存、分类或岗位配置已变化，请按最新资料重新研究。',409)
        const trace=job.trace!,points=current.points
        const touched=new Set<string>()
        const changed=points.filter(p=>result.revisions.get(p.id)!==p.updatedAt)
        for(const item of result.candidates){
          const {point}=item
          const staged=stageMarketPoint(points,item,changed)
          if(staged.reason!==undefined){
            item.entry.discarded=staged.reason
            if(staged.duplicate){item.entry.kind='重复跳过';job.duplicates=(job.duplicates||0)+1}
            trace.skipped.push({title:staged.blocked?'已拦截':point.title,reason:staged.reason})
            continue
          }
          const {existing,saved,added}=staged,{refs}=item
          const entry=trace.saved.find(row=>row.id===saved.id)
          // A new hypothesis may gain evidence before this same transaction
          // finishes. Its final source count must agree with the saved card.
          if(entry?.hypothesis&&!entry.merged&&added>0){
            saved.origin='AI 联网研究'
            entry.hypothesis=false
            job.hypotheses=Math.max(0,(job.hypotheses||0)-1)
          }
          db.put('marketPoints',saved)
          if(entry){
            entry.refs=[...new Set([...entry.refs,...refs])]
            entry.added+=added;entry.discovery=saved.discovery;entry.confidence=saved.confidence;entry.score=marketScore(saved.ratings)?.score??null
            continue
          }
          if(existing)job.merged++
          else{
            job.created++
            if(point.review?.kind==='新增细分场景')job.scenarios=(job.scenarios||0)+1
            else job.core=(job.core||0)+1
          }
          const hypothesis=point.origin==='AI 假设'
          if(hypothesis)job.hypotheses=(job.hypotheses||0)+1
          touched.add(saved.id)
          const title=saved.origin==='人工录入'?saved.title:marketTitle(saved.title)
          trace.saved.push({id:saved.id,title,review:point.review,need:point.need,question:point.decisionQuestion,decision:point.decision,discovery:saved.discovery,hypothesis,reason:point.fit,merged:!!existing,added,refs,confidence:saved.confidence,score:marketScore(saved.ratings)?.score??null})
          db.log(job.creator,existing?'补充需求证据':hypothesis?'提出需求假设':'研究发现需求',saved.id,title,point.need)
        }
        job.pending=points.filter(p=>touched.has(p.id)&&p.confidence==='待验证').length
        log(job,'分类与去重','候选 '+job.found+' 条，过滤 '+trace.skipped.length+' 条。')
        finish(db,job,'done','新增核心 '+job.core+' 条，新增细分 '+job.scenarios+' 条，深化 '+job.merged+' 条，重复跳过 '+job.duplicates+' 条。待验证 '+job.pending+' 条。')
      })
    }catch(e){
      if(controller.signal.aborted)return
      const message=signal.aborted?'运行超时，已停止研究。':e instanceof Problem?e.message:'研究未完成，请检查模型、联网服务和任务记录。'
      db.write(()=>{
        const current=db.find('marketJobs',job.id)
        if(current&&activeJob(current)){
          current.estimate=job.estimate;current.modelCost=job.modelCost
          finish(db,current,'failed',message)
        }
      })
    }finally{
      if(running.get(db)?.job.id===job.id)running.delete(db)
    }
  }
  function makeJob(db:Store,creator:string,request:MarketRequest,now:number,previousId='',scheduledDay?:string){
    prepareMarket(db,request)
    if(previousId)db.need('marketJobs',previousId)
    const seed=request.seedId?db.need('marketPoints',request.seedId):undefined
    const title=plain(seed?'深入研究 · '+seed.title:request.focus||marketScope(request)||request.mode,100)
    const connection=runtime?.approve(db,request,true)
    const j:MarketJob={id:uid(),title,version:2,limit:marketLimits[request.depth],core:0,scenarios:0,duplicates:0,hypotheses:0,creator,createdAt:now,updatedAt:now,startedAt:runtime?0:now,endedAt:0,previousId,scheduledDay,request,
      status:runtime?'queued':'running',step:runtime?'排队中':'开始研究',error:'',model:connection?.model||harness.resolveTools(db,request).model,
      run:connection?newRun(connection.profile):undefined,inputTokens:0,outputTokens:0,
      searches:0,reads:0,pages:0,estimate:0,modelCost:0,found:0,created:0,merged:0,pending:0,
      trace:{events:[{step:runtime?'排队中':'开始研究',detail:(scheduledDay?'每日定时研究 · ':'')+request.mode+' · '+request.depth,at:now}],results:[],pages:[],skipped:[],saved:[]}}
    db.put('marketJobs',j)
    db.log(j.creator,scheduledDay?'每日定时研究':'发起市场研究',j.id,title,request.mode)
    return j
  }
  function launch(db:Store,job:MarketJob){
    const entry={controller:new AbortController(),job}
    running.set(db,entry)
    setImmediate(()=>{
      if(entry.controller.signal.aborted)return
      const launch=async()=>{
        const release=await runtime?.acquire(db,entry.controller.signal)
        try{
          if(entry.controller.signal.aborted)return
          if(runtime)db.write(()=>{
            job.startedAt=Date.now()
            job.status='running'
            log(job,'开始研究',job.model)
            db.put('marketJobs',job)
          })
          await execute(db,entry)
        }finally{release?.()}
      }
      void launch().catch(()=>{if(!entry.controller.signal.aborted)console.error('无法保存市场研究状态，请检查本机数据库。')})
    })
    return {id:job.id}
  }
  function start(db:Store,s:Session,data:unknown){
    marketAdmin(s)
    const {request,previousId}=marketSubmission.parse(data)
    request.mode=marketMode(request)
    checkWeb(db,request)
    ensure(!running.has(db),'本空间已有市场研究正在运行，请查看研究记录。',409)
    return launch(db,db.write(()=>makeJob(db,s.member.id,request,Date.now(),previousId)))
  }
  function interrupt(db:Store,reason:string){
    const entry=running.get(db)
    if(!entry)return
    entry.controller.abort()
    running.delete(db)
    db.write(()=>{
      const current=db.need('marketJobs',entry.job.id)
      if(activeJob(current))finish(db,current,'cancelled',reason)
    })
  }
  function cancel(db:Store,s:Session,id:string){
    marketAdmin(s)
    ensure(running.get(db)?.job.id===id,'该任务已结束。',409)
    interrupt(db,'手动停止。已保留本轮检索记录，未写入需求。')
  }
  function configureDaily(db:Store,s:Session,data:unknown,now=Date.now()){
    const enabled=saveMarketSchedule(db,s,data,checkWeb,now)
    if(!enabled&&running.get(db)?.job.scheduledDay)interrupt(db,'每日研究已暂停，已发出的请求可能计费。')
    return {enabled}
  }
  function tick(now=Date.now()){
    if(closed)return
    for(const db of databases){
      if(!db.initialized||running.has(db))continue
      const job=claimMarketDay(db,now,checkWeb,(creator,request)=>makeJob(db,creator,request,now,'',dayKey(now)))
      if(job)launch(db,job)
    }
  }
  function poll(){
    try{tick()}catch{console.error('读取每日市场研究计划失败，请检查本机数据库。')}
  }
  const timer=setInterval(poll,10000)
  timer.unref()
  const startup=setImmediate(poll)
  function disconnect(db:Store){
    interrupt(db,'已断开联网服务。')
    if(!db.find('marketSchedules','daily')?.enabled)return
    db.write(()=>{
      const plan=db.find('marketSchedules','daily')
      if(plan?.enabled)pauseMarketSchedule(db,plan,'已断开联网服务，请确认连接和预算后重新启用。',Date.now())
    })
  }
  function close(){
    closed=true
    clearInterval(timer)
    clearImmediate(startup)
    for(const db of databases)interrupt(db,'服务已停止，未自动重试。')
  }
  return {start,cancel,configureDaily,tick,disconnect,close}
}
