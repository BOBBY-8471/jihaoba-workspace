import {deepSeekProfile,newRun,runLimits} from '../shared/harness.ts'
import type {Runtime} from './harness/runtime.ts'
import {runIdeaAgent} from './harness/ideas.ts'
import type {IdeaResult} from './harness/ideas.ts'
import {z} from 'zod'
import {activeJob,originOf} from '../shared/creative.ts'
import type {IdeaJob,IdeaRequest,IdeaSchedule} from '../shared/creative.ts'
import {dayKey,isAdmin} from '../shared/model.ts'
import {Store,Problem,ensure,uid} from './database.ts'
import type {Session} from './database.ts'
import {dailyAllowance,planRound,settleSupply,startSupply} from './ideaSupply.ts'
import {ideaAdmin,nextRun,requestSchema,supplySchema,checkSupply} from './ideaService.ts'
import {exactDuplicate,prepareIdea,researchIdeas} from './ideaResearch.ts'
import {ideaTools,cloudTools} from './ideaTools.ts'
import type {IdeaTools} from './ideaTools.ts'
import {createKeyStore} from './ideaWebKeys.ts'
import {setupHint} from './deepSeek.ts'

const submission=z.object({request:requestSchema,supply:supplySchema.optional(),paid:z.boolean().optional(),previousId:z.string().max(64).optional()})
function makeJob(request:IdeaRequest,creator:string,now:number,tools:IdeaTools,schedule?:IdeaSchedule,previousId=''):IdeaJob{
  return {id:uid(),creator,request,createdAt:now,updatedAt:now,startedAt:0,endedAt:0,
    status:'queued',step:'排队中',origin:originOf(request),scheduleId:schedule?.id||'',scheduleRevision:schedule?.revision,review:schedule?.review??true,previousId,
    error:'',resultIds:[],model:tools.model,inputTokens:0,outputTokens:0,searches:0,reads:0,estimate:0,modelCost:0,
    trace:{events:[{step:'提交研究',detail:schedule?'定时计划 · '+schedule.title:'手动运行',at:now}],results:[],pages:[],skipped:[],saved:[]}}
}
function update(job:IdeaJob,step:string,detail:string){
  job.step=step
  job.updatedAt=Math.max(job.updatedAt+1,Date.now())
  job.trace!.events.push({at:Date.now(),step,detail})
}
function end(db:Store,job:IdeaJob,status:'done'|'failed'|'cancelled',message:string){
  job.status=status
  job.endedAt=Date.now()
  job.error=status==='done'?'':message
  update(job,status==='done'?'研究完成':status==='failed'?'研究失败':'任务已终止',message)
  db.put('ideaJobs',job)
  db.log(job.creator,job.step,job.id,job.request.mode,message)
}
const activeSql="SELECT payload FROM objects WHERE collection='ideaJobs' AND json_extract(payload,'$.status') IN ('queued','running') ORDER BY rowid"
function active(db:Store){
  return (db.db.prepare(activeSql).all() as {payload:string}[]).map(row=>JSON.parse(row.payload) as IdeaJob)
}
function canRun(db:Store,job:IdeaJob){
  const owner=db.member(job.creator)
  ensure(owner.enabled&&isAdmin(owner),'任务发起人已失去管理权限。',403)
  if(job.supply)ensure(job.supply.day===dayKey(Date.now()),'已跨日，停止上一日供给。',409)
  if(job.scheduleId){
    const plan=db.find('ideaSchedules',job.scheduleId)
    ensure(plan?.enabled&&plan.creator===job.creator,'定时计划已停用或删除。',409)
    if(job.scheduleRevision)ensure(plan.revision===job.scheduleRevision,'定时计划已变更，原任务停止。',409)
    if(job.supply)ensure(plan.revision===job.supply.revision&&plan.supply,'供给计划已变更，停止旧任务。',409)
  }
}
export function ideaRunner(databases:Store[],tools:IdeaTools=ideaTools,temporaryOnly=false,keyFactory=()=>createKeyStore(temporaryOnly?null:undefined),runtime?:Runtime){
  const running=new Map<Store,{controller:AbortController;job:IdeaJob}>()
  const keys=new Map(databases.map(db=>[db,runtime?.keysFor(db)??keyFactory()]))
  if(runtime)for(const db of databases){
    for(const job of active(db))db.write(()=>end(db,job,'failed','上次服务中断，未自动重试。'))
  }
  const keysFor=(db:Store)=>keys.get(db)!
  const resolveTools=(db:Store,_request:Pick<IdeaRequest,'provider'>)=>tools!==ideaTools?tools:cloudTools(keysFor(db))
  let closed=false
  function hasWeb(db:Store){
    return tools!==ideaTools||keys.get(db)!.status().key&&!(db.space==='demo'&&databases.some(d=>d.space==='company'&&d.initialized))
  }
  function verifyWeb(db:Store,request:IdeaRequest){
    if(runtime){runtime.approve(db,request,request.channel==='web');return}
    ensure(request.provider==='deepseek','旧模型任务已停止。请重新确认 DeepSeek 调用费用。',409)
    ensure(hasWeb(db),keysFor(db).status().error||setupHint+' 已启用正式空间时请在正式空间运行。',409)
  }
  function setConnection(db:Store,job:IdeaJob){
    if(!runtime)return
    const p=runtime.approve(db,job.request,job.request.channel==='web'||job.supply?.policy.strategies.includes('外部灵感研究'))
    job.model=p.model
    job.run=newRun(p.profile)
  }
  function interruptWhere(db:Store,match:(job:IdeaJob)=>boolean,reason:string){
    for(const job of active(db).filter(match)){
      db.write(()=>{
        if(job.supply)job.supply.stop=reason
        end(db,job,'cancelled',reason)
      })
      const current=running.get(db)
      if(current?.job.id===job.id)current.controller.abort()
    }
  }
  function stopChangedSchedules(db:Store){
    interruptWhere(db,job=>{
      if(!job.scheduleId)return false
      const plan=db.find('ideaSchedules',job.scheduleId)
      return !plan?.enabled||plan.revision!==job.scheduleRevision
    },'计划已停用、删除或修改，原任务已终止。已发出的请求可能计费。')
  }
  function disconnect(db:Store,all=false){
    keys.get(db)!.disconnect()
    const affected=(r:IdeaRequest,web?:boolean)=>all||!r.execution||deepSeekProfile(r.execution.profile)||r.channel==='web'||!!web
    const message=all?'正式空间已启用，停止演示研究。':'已断开 DeepSeek，终止相关研究。已发出的请求可能计费。'
    interruptWhere(db,job=>affected(job.request,job.supply?.policy.strategies.includes('外部灵感研究')),message)
    for(const plan of db.all('ideaSchedules')){
      if(!plan.enabled||!affected(plan.request,plan.supply?.strategies.includes('外部灵感研究')))continue
      db.write(()=>{
        db.put('ideaSchedules',{...plan,enabled:false,nextAt:0,updatedAt:Math.max(Date.now(),plan.updatedAt+1)})
        db.log(plan.creator,'暂停创意研究计划',plan.id,plan.title,message)
      })
    }
  }
  const enqueue=(db:Store,s:Session,input:unknown)=>{
    ideaAdmin(s)
    const {request,paid,previousId,supply}=submission.parse(input)
    ensure(paid,'请先确认本次外部服务费用。')
    verifyWeb(db,request)
    const job=db.write(()=>{
      if(previousId)db.need('ideaJobs',previousId)
      const pending=active(db)
      ensure(pending.length<8,'研究队列已满，请稍后再试。',409)
      ensure(!pending.some(j=>JSON.stringify(j.request)===JSON.stringify(request)),'已有相同的研究任务正在处理。',409)
      const j=makeJob(request,s.member.id,Date.now(),resolveTools(db,request),undefined,previousId)
      if(supply){
        checkSupply(request)
        ensure(request.budget>0,'请设置每日消耗上限')
        startSupply(db,j,supply)
      }
      setConnection(db,j)
      prepareIdea(db,j)
      db.put('ideaJobs',j)
      db.log(j.creator,'启动创意研究',j.id,j.request.mode,j.origin)
      return j
    })
    setImmediate(()=>pump(db))
    return {id:job.id}
  }
  const cancel=(db:Store,s:Session,id:string)=>{
    ideaAdmin(s)
    db.write(()=>{
      const job=db.need('ideaJobs',id)
      ensure(activeJob(job),'该任务已结束。',409)
      if(job.supply)job.supply.stop='管理员终止了研究，停止补轮。'
      end(db,job,'cancelled','管理员终止了研究，未写入新创意。')
    })
    if(running.get(db)?.job.id===id)running.get(db)?.controller.abort()
  }
  // End each round and enqueue its successor in the same transaction. Stop
  // rather than replaying a paid call after cancellation or a stale lease.
  function advance(db:Store,job:IdeaJob,recoverable=false){
    const s=job.supply
    if(!s)return
    if(settleSupply(db,job,recoverable)){
      const plan=job.scheduleId?db.need('ideaSchedules',job.scheduleId):undefined
      const follow=makeJob(s.template,job.creator,Date.now(),resolveTools(db,s.template),plan)
      try{
        startSupply(db,follow,s.policy,s.revision)
        setConnection(db,follow)
      }catch(error){
        if(!(error instanceof Problem))throw error
        // Authorization and daily allowance for a new round are separate
        // from the transaction that commits this round's approved drafts.
        s.stop=error.message
        settleSupply(db,job,false)
      }
      if(!s.stop){
        db.put('ideaJobs',follow)
        if(plan)db.put('ideaSchedules',{...plan,lastJob:follow.id})
        s.next=follow.id
        db.log(job.creator,'补充创意',follow.id,'持续创意供给','第 '+follow.supply!.round+' 轮')
      }
    }
    update(job,job.step,'有效新增 '+(s.today||0)+' · 确认可用 '+(s.ready||0)+' · 调用储备 '+(s.drawn?.length||0)+' · 缺口 '+(s.gap||0)+' · '+(s.stop||'继续补充'))
    db.put('ideaJobs',job)
  }
  async function execute(db:Store,job:IdeaJob,controller:AbortController){
    const signal=AbortSignal.any([controller.signal,runtime?.timeout(job.request.depth)??AbortSignal.timeout(runLimits[job.request.depth].minutes*60000)])
    const check=()=>{
      signal.throwIfAborted()
      ensure(db.need('ideaJobs',job.id).status==='running','任务已结束。',409)
      canRun(db,job)
      verifyWeb(db,job.request)
    }
    const event=(step:string,detail:string)=>{
      signal.throwIfAborted()
      db.write(()=>{
        check()
        update(job,step,detail)
        db.put('ideaJobs',job)
      })
    }
    try{
      verifyWeb(db,job.request)
      check()
      const context={job,signal,tools:resolveTools(db,job.request),event}
      if(!runtime&&(job.supply||job.request.autoSeed)){
        job.auto=true
        const run=await planRound(db,context)
        if(!run){
          db.write(()=>{
            check()
            end(db,job,'done',job.supply!.stop!)
            advance(db,job)
          })
          return
        }
      }
      const result:IdeaResult=runtime?await runIdeaAgent(db,context,runtime,check):await researchIdeas(db,context)
      const {saved,contextVersion}=result
      signal.throwIfAborted()
      db.write(()=>{
        check()
        result.verify?.()
        const current=prepareIdea(db,job)
        ensure(current.contextVersion===contextVersion,'企业信息、岗位技能或原始灵感已变更，未写入旧结果，请重新运行。',409)
        const trace=job.trace!
        if(result.records)trace.candidates=result.records
        for(const a of saved){
          const meta=a.creative!
          const summary=trace.candidates?.find(x=>x.title===a.title&&x.result==='通过审核')
          const skip=(reason:string)=>{
            trace.skipped.push({title:a.title,reason})
            if(summary)summary.result=reason
          }
          if(meta.products.some(p=>{
            const item=db.find('assets',p.id)
            return item?.state!=='active'||item.kind!=='product'||item.updatedAt!==p.version
          })){
            skip('研究期间商品或库存状态发生变化')
            continue
          }
          if(meta.categories.some(c=>!current.categories.includes(c))){
            skip('研究期间分类发生变化')
            continue
          }
          const dup=exactDuplicate(a,current.ideas)
          if(dup){skip('已有同类创意「'+dup.title+'」');continue}
          db.put('assets',a)
          db.log(job.creator,a.state==='paused'?'创意待确认':'定时研究收录',a.id,a.title,job.request.mode)
          job.resultIds.push(a.id)
          if(summary)summary.result='已入库'
          current.ideas.push(a)
          trace.saved.push({id:a.id,title:a.title,reason:meta.reason})
        }
        if(runtime&&trace.candidates)trace.candidates=trace.candidates.filter(row=>row.result==='已入库'||row.result==='待选择版本')
        if(job.request.mode==='营销改写'){
          end(db,job,'done',job.revision?'改写已完成，请比较两个版本。':'改写未通过，已保留原文。')
          return
        }
        update(job,'写入创意库','新增 '+job.resultIds.length+' 条 · 过滤 '+trace.skipped.length+' 条')
        end(db,job,'done',job.resultIds.length?'新增 '+job.resultIds.length+' 条创意。':'没有可保留的新创意，请查看过滤原因。')
        advance(db,job)
      })
    }catch(e){
      if(closed||controller.signal.aborted)return
      const message=signal.aborted?'研究超时，已停止。可减少数量或降低研究深度后重试。':
        e instanceof Problem?e.message:'研究中断，未写入创意。请检查模型、网络和服务配置后重试。'
      db.write(()=>{
        if(db.find('ideaJobs',job.id)?.status==='running'){
          job.resultIds=[]
          job.trace!.saved=[]
          if(runtime)job.trace!.candidates=undefined
          job.revision=undefined
          end(db,job,'failed',message)
          if(job.supply&&!signal.aborted){
            let allowed=true
            try{canRun(db,job)}catch{allowed=false}
            if(allowed)advance(db,job,/未取得可核实|模型返回字段|规划未选择|研究规划含/.test(message))
          }
        }
      })
    }
  }
  function pump(db:Store){
    if(closed||running.has(db)||!db.initialized)return
    const jobs=active(db)
    if(!jobs.length)return
    const job=db.write(()=>{
      const queue=active(db)
      for(const j of queue.filter(j=>j.status==='running')){
        if(Date.now()-j.startedAt<26*60000)return
        end(db,j,'failed','上次运行中断，为避免重复计费未自动重跑。')
      }
      const next=queue.find(j=>j.status==='queued')
      if(!next)return
      if(runtime)return next
      next.status='running'
      next.startedAt=Date.now()
      update(next,'准备研究',next.request.mode)
      return db.put('ideaJobs',next)
    })
    if(!job)return
    const controller=new AbortController()
    running.set(db,{job,controller})
    const launch=async()=>{
      const release=await runtime?.acquire(db,controller.signal)
      try{
        if(controller.signal.aborted)return
        if(runtime)db.write(()=>{
          job.startedAt=Date.now()
          job.status='running'
          update(job,'准备研究',job.request.mode)
          db.put('ideaJobs',job)
        })
        await execute(db,job,controller)
      }finally{release?.()}
    }
    void launch().catch(()=>{if(!controller.signal.aborted)console.error('创意研究状态写入失败，请检查本机数据库。')}).finally(()=>{
      running.delete(db)
      if(!closed)setImmediate(()=>pump(db))
    })
  }
  function tick(now=Date.now()){
    if(closed)return
    for(const db of databases){
      if(!db.initialized)continue
      for(const plan of db.all('ideaSchedules')){
        if(!plan.enabled)continue
        // Old local-only plans have no approval for paid model usage.
        let approved=true
        if(runtime)try{
          const owner=db.member(plan.creator)
          ensure(owner.enabled&&isAdmin(owner),'授权人已无管理权限。',403)
          runtime.approve(db,plan.request,plan.request.channel==='web'||plan.supply?.strategies.includes('外部灵感研究'))
        }catch{approved=false}
        if(!approved||plan.request.provider!=='deepseek'||!(plan.request.budget>0)){
          db.write(()=>{
            const live=db.find('ideaSchedules',plan.id)
            if(!live?.enabled||live.updatedAt!==plan.updatedAt)return
            db.put('ideaSchedules',{...live,enabled:false,nextAt:0,updatedAt:Math.max(now,live.updatedAt+1)})
            db.log(live.creator,'暂停旧研究计划',live.id,live.title,'请确认连接、模型和预算后再启用。')
          })
          if(runtime)stopChangedSchedules(db)
          continue
        }
        if(!plan.nextAt||plan.nextAt>now)continue
        db.write(()=>{
          const live=db.find('ideaSchedules',plan.id)
          if(!live?.enabled||live.nextAt!==plan.nextAt||live.nextAt>now)return
          const nextAt=nextRun(live,now),pending=active(db)
          if(pending.some(j=>j.scheduleId===live.id)){
            db.put('ideaSchedules',{...live,updatedAt:now,nextAt})
            db.log(live.creator,'跳过重复计划',live.id,live.title,'上一轮仍在运行')
            return
          }
          if(live.supply){
            const {reason}=dailyAllowance(db,dayKey(now),live.request.budget,live.supply)
            if(reason){
              db.put('ideaSchedules',{...live,updatedAt:now,nextAt})
              db.log(live.creator,'跳过供给计划',live.id,live.title,reason)
              return
            }
          }
          const job=makeJob(live.request,live.creator,now,resolveTools(db,live.request),live)
          if(live.supply)startSupply(db,job,live.supply,live.revision)
          setConnection(db,job)
          db.put('ideaSchedules',{...live,lastAt:now,lastJob:job.id,updatedAt:now,nextAt})
          db.put('ideaJobs',job)
          db.log(job.creator,'定时创意研究',job.id,live.title)
        })
      }
      pump(db)
    }
  }
  const timer=setInterval(()=>{try{tick()}catch{console.error('读取创意研究计划失败，请检查本机数据库。')}},10000)
  timer.unref()
  const start=setImmediate(()=>{if(!closed)tick()})
  function close(){
    closed=true
    clearInterval(timer)
    clearImmediate(start)
    for(const k of keys.values())k.disconnect()
    for(const [db,{job,controller}] of running){
      controller.abort()
      if(activeJob(db.need('ideaJobs',job.id)))db.write(()=>end(db,job,'failed','服务已停止，未自动重启该任务。'))
    }
  }
  return {enqueue,cancel,tick,hasWeb,close,resolveTools,keysFor,stopChangedSchedules,
    temporary:(db:Store)=>keys.get(db)!.status().keySource==='memory',
    connect:(db:Store,value:unknown,check:()=>void)=>keys.get(db)!.connect(value,check),
    disconnect}
}
