import {z} from 'zod'
import {money} from '../shared/creative.ts'
import {blankMarketRequest} from '../shared/market.ts'
import {marketFollowUp,nextMarketRun} from '../shared/marketDaily.ts'
import type {MarketJob,MarketRequest,MarketSchedule} from '../shared/market.ts'
import {isAdmin} from '../shared/model.ts'
import {ensure,Problem} from './database.ts'
import type {Store,Session} from './database.ts'
import {marketAdmin,marketConfig,settingSchema} from './marketService.ts'
import {prepareMarket} from './marketResearch.ts'
import {reviewedPoint} from './marketEvidence.ts'

const clock=z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/,'请设置有效的北京时间。')
const version=z.number().int().nonnegative()
const planForm=z.discriminatedUnion('enabled',[
  z.object({enabled:z.literal(false),updatedAt:version}),
  z.object({enabled:z.literal(true),updatedAt:version,time:clock,limits:settingSchema,
    paid:z.literal(true,{error:'请确认每日定时研究的付费调用和每次费用上限。'})})
])
type VerifyWeb=(db:Store,request:MarketSchedule['limits'])=>void

// Only the time and approved cost settings persist. Rebuild a blank exploration from
// the current library on every run, never from an earlier manual search or local plan.
function dailyRequest(db:Store,plan:MarketSchedule,checkWeb:VerifyWeb){
  const owner=db.member(plan.creator)
  ensure(owner.enabled&&isAdmin(owner),'计划授权人已无管理权限，请由管理员重新启用。',403)
  const limits=settingSchema.safeParse(plan.limits)
  ensure(plan.paidAt>0&&limits.success&&clock.safeParse(plan.time).success,'请重新确认每日费用和运行时间。',409)
  const {searchRate,fetchRate}=marketConfig(db).settings
  ensure(limits.data.searchRate===searchRate&&limits.data.fetchRate===fetchRate,'搜索或阅读单价已更新，请重新确认每日预算。',409)
  checkWeb(db,limits.data)
  return blankMarketRequest({...limits.data,webEnabled:true})
}

export function saveMarketSchedule(db:Store,s:Session,data:unknown,checkWeb:VerifyWeb,now:number){
  marketAdmin(s)
  const fields=planForm.parse(data)
  return db.write(()=>{
    const old=db.find('marketSchedules','daily')
    ensure((old?.updatedAt??0)===fields.updatedAt,'每日计划已更新，请刷新后重试。',409)
    const updatedAt=Math.max(now,fields.updatedAt+1)
    if(!fields.enabled){
      ensure(old?.enabled,'当前没有启用的每日计划。',409)
      db.put('marketSchedules',{...old,updatedAt,enabled:false,paidAt:0,pausedReason:''})
      db.log(s.member.id,'暂停每日研究',old.id,'市场需求部')
      return false
    }
    const latest=old?.lastJob?db.find('marketJobs',old.lastJob):undefined
    ensure(latest?.status!=='running'&&latest?.status!=='queued','当天定时研究正在执行，请在完成后调整计划。',409)
    const plan:MarketSchedule={id:'daily',enabled:true,time:fields.time,limits:fields.limits,creator:s.member.id,
      createdAt:old?.createdAt||now,updatedAt,paidAt:now,lastAt:old?.lastAt||0,lastJob:old?.lastJob||'',pausedReason:''}
    prepareMarket(db,dailyRequest(db,plan,checkWeb))
    db.put('marketSchedules',plan)
    db.log(s.member.id,old?.enabled?'调整每日研究':'启用每日研究',plan.id,'市场需求部',
      '已确认研究付费调用，每天 '+plan.time+'（北京时间）· '+plan.limits.depth+' · 每次预估上限 ¥'+money(plan.limits.budget))
    return true
  })
}

export function pauseMarketSchedule(db:Store,plan:MarketSchedule,reason:string,now:number){
  db.put('marketSchedules',{...plan,enabled:false,paidAt:0,pausedReason:reason,updatedAt:Math.max(plan.updatedAt+1,now)})
  db.log(plan.creator,'每日研究已暂停',plan.id,'市场需求部',reason)
  db.notify(plan.creator,'市场需求部 · 每日研究已暂停',reason,'market-daily',now)
}

// Claim the day's slot and create its job in the same transaction, before any network call.
export function claimMarketDay(db:Store,now:number,checkWeb:VerifyWeb,create:(creator:string,request:MarketRequest)=>MarketJob){
  const plan=db.find('marketSchedules','daily')
  if(!plan?.enabled||now<plan.paidAt||nextMarketRun(plan.time,now,plan.lastAt)>now)return
  return db.write(()=>{
    const live=db.find('marketSchedules','daily')
    if(!live?.enabled||now<live.paidAt||nextMarketRun(live.time,now,live.lastAt)>now)return
    if(db.db.prepare("SELECT 1 FROM objects WHERE collection='marketJobs' AND json_extract(payload,'$.status') IN ('queued','running') LIMIT 1").get())return
    try{
      const request=dailyRequest(db,live,checkWeb)
      const job=create(live.creator,request)
      db.put('marketSchedules',{...live,lastAt:now,lastJob:job.id})
      return job
    }catch(e){
      if(!(e instanceof Problem))throw e
      pauseMarketSchedule(db,live,e.message,now)
    }
  })
}

export function notifyMarketDay(db:Store,job:MarketJob,detail:string){
  if(!job.scheduledDay)return
  const summary=job.status==='done'?'新增 '+job.created+' 条线索':job.step
  const first=job.trace?.saved.find(p=>!p.merged)
  const summaryText=job.status==='done'
    ? '有原文 '+(job.created-(job.hypotheses||0))+' 条，AI 假设 '+(job.hypotheses||0)+' 条，深化 '+job.merged+' 条。'+(first?.title||'')
    : detail
  const canReview=!job.created&&job.status!=='cancelled'&&db.members().some(m=>m.id===job.creator&&m.enabled&&isAdmin(m))
  const followup=canReview?marketFollowUp(db.all('marketPoints').map(reviewedPoint),job.scheduledDay):undefined
  if(followup&&job.trace)job.trace.followUp=followup
  const content=summaryText+(followup?' 今日回访问题（不计新增） '+followup.question.slice(0,140):'')
  db.notify(job.creator,'市场需求部 · '+job.scheduledDay.slice(5)+' · '+summary,content,job.id)
}
