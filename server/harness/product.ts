import {z} from 'zod'
import {activeJob} from '../../shared/creative.ts'
import {deepSeekProfile,emptyUsage,newRun} from '../../shared/harness.ts'
import type {ProductJob,ProductSchedule} from '../../shared/harness.ts'
import {targetKey} from '../../shared/research.ts'
import {dayKey} from '../../shared/model.ts'
import {nextMarketRun as nextDailyRun} from '../../shared/marketDaily.ts'
import {digest,ensure,Problem,uid} from '../database.ts'
import type {Session,Store} from '../database.ts'
import {prepareStudy,researchPermission,runStudy,targetSchema} from '../research.ts'
import {answerSchema,parseStudy,productPrompt} from '../productResearch.ts'
import type {Input} from '../productResearch.ts'
import {publicLine} from '../ideaGuard.ts'
import {choiceSchema,executionSchema} from './config.ts'
import {selectDrafts,tool} from './task.ts'
import {memoryTools} from './memory.ts'
import type {Runtime} from './runtime.ts'

const form=z.strictObject({
  paid:z.literal(true,{error:'请确认本次模型调用与费用上限。'}),
  target:targetSchema,execution:executionSchema,depth:choiceSchema.shape.depth,budget:choiceSchema.shape.budget,
  previousId:z.string().max(64).optional()
})
const version=z.number().int().nonnegative()
const scheduleForm=z.discriminatedUnion('enabled',[
  z.strictObject({enabled:z.literal(false),updatedAt:version}),
  form.omit({previousId:true}).extend({enabled:z.literal(true),updatedAt:version,time:z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)})
])
function describe(db:Store,target:ProductJob['request']['target']){
  const {facts}=prepareStudy(db,target)
  const targetRevision=digest(JSON.stringify([targetKey(target),facts.members.map(id=>[id,facts.versions[id]])]))
  return {name:publicLine(facts.name),targetRevision}
}
function update(job:ProductJob,step:string,detail:string){
  job.updatedAt=Math.max(Date.now(),job.updatedAt+1)
  job.step=step
  job.trace.events.push({step,detail,at:Date.now()})
}
function end(db:Store,job:ProductJob,status:'done'|'cancelled'|'failed',detail:string){
  job.status=status
  job.error=status==='failed'?detail:''
  job.endedAt=Date.now()
  update(job,status==='done'?'研究完成':status==='failed'?'研究失败':'已终止',detail)
  db.put('productJobs',job)
  db.log(job.creator,'商品研究 · '+job.step,job.id,job.name,detail)
  if(job.scheduledDay)db.notify(job.creator,'企业商品部 · '+job.step,job.name+' · '+detail,job.id)
}
class NoNewPoints extends Error{}
export function productRunner(databases:Store[],runtime:Runtime){
  let closed=false
  const active=new Map<Store,{controller:AbortController;job:ProductJob}>()
  for(const db of databases){
    for(const job of db.all('productJobs').filter(activeJob)){
      db.write(()=>end(db,job,'failed','上次服务中断，未自动重试。'))
    }
  }
  async function execute(db:Store,s:Session,job:ProductJob,controller:AbortController){
    const r=job.request
    let release:(()=>void)|undefined
    let signal=controller.signal
    try{
      release=await runtime.acquire(db,signal)
      signal.throwIfAborted()
      signal=AbortSignal.any([signal,runtime.timeout(r.depth)])
      const check=()=>{
        signal.throwIfAborted()
        const member=db.member(s.member.id)
        ensure(member.enabled&&db.need('productJobs',job.id).status==='running','发起人已停用或研究已结束。',403)
        if(job.scheduledDay){
          const plan=db.find('productSchedules','daily')
          ensure(plan?.enabled&&plan.paidAt&&plan.lastJob===job.id&&plan.creator===job.creator,'定时授权已失效。',409)
        }
        const current={...s,member}
        researchPermission(current)
        runtime.approve(db,r)
        return current
      }
      const event=(step:string,detail:string)=>{
        check()
        db.write(()=>{update(job,step,detail);db.put('productJobs',job)})
      }
      db.write(()=>{
        job.startedAt=Date.now()
        job.status='running'
        update(job,'准备研究',job.name)
        db.put('productJobs',job)
      })
      ensure(describe(db,r.target).targetRevision===job.targetRevision,'排队期间商品或分组发生变化，请重新确认。',409)
      const provider=runtime.approve(db,r)
      const memory=memoryTools(db,'product')
      const generate=async(input:Input)=>{
        const drafts=new Map<string,ReturnType<typeof parseStudy>>()
        const submit=tool('submit_study','暂存一份商品研究。每个营销点使用不同的 F 事实编号，请勿填写金额、完整号码或广告语。',answerSchema,answer=>{
          const report=parseStudy(JSON.stringify(answer),input)
          const id='S'+(drafts.size+1)
          drafts.set(id,report)
          event('核对商品事实',id+' · '+report.points.length+' 条有效营销点')
          return {id,accepted:report.points.map(p=>p.ref)}
        })
        const prompt=productPrompt(input,'',true)
        const result=await runtime.execute({db,department:'product',provider,signal,job,check,event,
          instructions:prompt.system+'\n用 submit_study 提交整份商品报告，selected 最多选一份。没有新角度可以不提交，说明限制。其他在库样本只作比较，不得当作目标的 F 事实。',
          context:prompt.input,tools:[...memory.tools,submit]})
        check()
        const [value]=selectDrafts(drafts,result,1)
        if(!value?.points.length)throw new NoNewPoints()
        return {...value,model:job.model,inputTokens:job.inputTokens,outputTokens:job.outputTokens}
      }
      await runStudy(db,check(),r.target,generate,signal,()=>{memory.verify();return check()},result=>{
        job.studyId=result.id
        job.count=result.count
        end(db,job,'done','新增 '+result.count+' 条营销点，商品档案已保存。')
      })
    }catch(e){
      if(controller.signal.aborted)return
      db.write(()=>{
        if(!activeJob(db.need('productJobs',job.id)))return
        job.studyId=undefined
        job.count=0
        if(e instanceof NoNewPoints&&!signal.aborted)end(db,job,'done','没有新营销点，已保留研究记录。')
        else end(db,job,'failed',signal.aborted?'研究超时，未写入商品档案。':e instanceof Problem?e.message:'研究中断，未写入商品档案。')
      })
    }finally{
      release?.()
      if(active.get(db)?.job.id===job.id)active.delete(db)
    }
  }
  function makeJob(db:Store,s:Session,request:ProductJob['request'],at:number,previousId?:string,plan?:ProductSchedule){
    researchPermission(s)
    ensure(s.member.enabled,'管理员已停用。',403)
    const {model}=runtime.approve(db,request)
    const {target,execution}=request
    if(previousId)ensure(targetKey(db.need('productJobs',previousId).request.target)===targetKey(target),'重试对象已变化。',409)
    const info=describe(db,target)
    ensure(!plan||info.targetRevision===plan.targetRevision,'定时研究对象已变更，请核对库存和分组后重新授权。',409)
    const row:ProductJob={id:uid(),...info,request,model,run:newRun(execution.profile),creator:s.member.id,
      createdAt:at,updatedAt:at,startedAt:0,endedAt:0,step:'排队中',status:'queued',previousId,error:'',
      scheduledDay:plan?dayKey(at):undefined,
      trace:{events:[{at,step:'排队中',detail:plan?'按每日计划运行':previousId?'重新发起商品研究':'已确认本次费用'}],skipped:[]},...emptyUsage()}
    db.log(s.member.id,plan?'定时商品研究':'发起商品研究',row.id,row.name,model)
    return db.put('productJobs',row)
  }
  function launch(db:Store,s:Session,job:ProductJob){
    const controller=new AbortController()
    active.set(db,{controller,job})
    void execute(db,s,job,controller).catch(()=>console.error('保存商品研究状态失败。'))
    return {id:job.id}
  }
  function start(db:Store,s:Session,body:unknown){
    researchPermission(s)
    const {target,depth,budget,execution,previousId}=form.parse(body)
    const request={target,depth,budget,execution,profile:execution.profile}
    ensure(!active.has(db),'已有商品研究在排队或执行中。',409)
    return launch(db,s,db.write(()=>makeJob(db,s,request,Date.now(),previousId)))
  }
  function configureDaily(db:Store,s:Session,body:unknown,now=Date.now()){
    researchPermission(s)
    const fields=scheduleForm.parse(body)
    db.write(()=>{
      const old=db.find('productSchedules','daily')
      ensure((old?.updatedAt??0)===fields.updatedAt,'计划已变更，请刷新后重试。',409)
      const updatedAt=Math.max(now,fields.updatedAt+1)
      if(!fields.enabled){
        ensure(old?.enabled,'当前没有已启用的商品计划。',409)
        db.put('productSchedules',{...old,updatedAt,enabled:false,paidAt:0,pausedReason:''})
        db.log(s.member.id,'暂停定时商品研究',old.id,old.name)
        return
      }
      ensure(!active.get(db)?.job.scheduledDay,'当前定时任务未结束，请先停止。',409)
      const {target,execution,depth,budget,time}=fields
      const request={target,execution,profile:execution.profile,depth,budget}
      const provider=runtime.approve(db,request)
      const plan:ProductSchedule={id:'daily',enabled:true,paidAt:now,createdAt:old?.createdAt||now,updatedAt,
        creator:s.member.id,time,request,...describe(db,target),lastAt:old?.lastAt||0,lastJob:old?.lastJob||'',pausedReason:''}
      db.put('productSchedules',plan)
      db.log(s.member.id,'设置定时商品研究',plan.id,plan.name,'每天 '+time+' · '+provider.model+' · ¥'+budget)
    })
    if(!fields.enabled&&active.get(db)?.job.scheduledDay)interrupt(db,'已暂停定时商品研究。已发出的请求可能计费。')
    return {enabled:fields.enabled}
  }
  function tick(now=Date.now()){
    if(closed)return
    for(const db of databases){
      if(!db.initialized||active.has(db))continue
      const due=(p?:ProductSchedule)=>p?.enabled&&p.paidAt<=now&&nextDailyRun(p.time,now,p.lastAt)<=now
      if(!due(db.find('productSchedules','daily')))continue
      const entry=db.write(()=>{
        const plan=db.need('productSchedules','daily')
        if(!due(plan))return
        try{
          ensure(plan.paidAt&&plan.request.execution,'计划未授权，请重新确认模型及费用。',409)
          const session:Session={member:db.member(plan.creator),key:plan.id,view:'admin'}
          const job=makeJob(db,session,plan.request,now,undefined,plan)
          db.put('productSchedules',{...plan,lastAt:now,lastJob:job.id})
          return {session,job}
        }catch(error){
          if(!(error instanceof Problem))throw error
          db.put('productSchedules',{...plan,enabled:false,paidAt:0,pausedReason:error.message,updatedAt:Math.max(now,plan.updatedAt+1)})
          db.log(plan.creator,'暂停定时商品研究',plan.id,plan.name,error.message)
          db.notify(plan.creator,'企业商品部 · 定时研究已暂停',error.message,'product-daily',now)
        }
      })
      if(entry)launch(db,entry.session,entry.job)
    }
  }
  const timer=setInterval(()=>{try{tick()}catch{console.error('读取定时商品研究失败，请检查本机数据库。')}},10000)
  timer.unref()
  function interrupt(db:Store,message:string){
    const current=active.get(db)
    if(!current)return
    const {controller,job}=current
    controller.abort()
    active.delete(db)
    const live=db.need('productJobs',job.id)
    if(activeJob(live))db.write(()=>end(db,live,'cancelled',message))
  }
  function cancel(db:Store,s:Session,id:string){
    researchPermission(s)
    ensure(active.get(db)?.job.id===id,'任务已结束。',409)
    interrupt(db,'管理员终止了研究。已发出的请求可能计费。')
  }
  function disconnect(db:Store,all=false){
    const job=active.get(db)?.job
    const message=all?'正式空间已启用，停止演示研究。':'已断开 DeepSeek，请重新确认连接和预算。'
    if(job&&(all||deepSeekProfile(job.run.profile)))interrupt(db,message)
    const plan=db.find('productSchedules','daily')
    if(plan?.enabled&&(all||deepSeekProfile(plan.request.execution.profile)))db.write(()=>{
      db.put('productSchedules',{...plan,enabled:false,paidAt:0,pausedReason:message,updatedAt:Math.max(Date.now(),plan.updatedAt+1)})
      db.log(plan.creator,'暂停定时商品研究',plan.id,plan.name,message)
    })
  }
  return {start,cancel,configureDaily,tick,disconnect,
    close:()=>{closed=true;clearInterval(timer);for(const db of active.keys())interrupt(db,'服务已停止，任务未自动重试。')}}
}
