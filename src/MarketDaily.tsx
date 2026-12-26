import {ModelField,useExecution,useDefaultsFor} from './Harness'
import {connections} from '../shared/harness'
import {useEffect,useState} from 'react'
import {Bell,CalendarClock,ChevronDown,ChevronRight,Clock3,History,Pause,Settings2} from 'lucide-react'
import {activeJob,depths,jobLabels,money} from '../shared/creative'
import {author,dayKey,stamp} from '../shared/model'
import {marketLimits,marketRecommendation,marketSkillNames} from '../shared/market'
import {marketFollowUp,nextMarketRun} from '../shared/marketDaily'
import type {MarketSchedule} from '../shared/market'
import {api,useApp,useBusy} from './context'
import {Button,ErrorText,Field,Label,Note,SectionHead,Segmented} from './ui'
import {useConnection} from './IdeaTasks'
import {Connection} from './MarketResearch'

function DailySettings({plan}:{plan?:MarketSchedule}){
  const {state:s,refresh,toast,go}=useApp(),task=useBusy()
  const conn=useConnection(true)
  const defaults=useDefaultsFor('market')
  const model=useExecution(plan?.limits.execution?.profile||defaults.profile,true)
  const settings=s.marketConfig[0].settings
  const [editing,edit]=useState(!plan?.enabled)
  const [time,setTime]=useState(plan?.time||'08:30')
  const [depth,setDepth]=useState(plan?.limits.depth||defaults.depth)
  const [budget,setBudget]=useState(plan?.limits.budget??defaults.budget)
  const [paid,agree]=useState(false)
  useEffect(()=>agree(false),[model.execution?.signature])
  const {searchRate,fetchRate}=settings
  const agent=s.agents.find(a=>a.id==='insight-planner')
  const unavailable=!settings.webEnabled||!agent?.enabled||marketSkillNames.some(n=>!s.skills.some(k=>k.title===n&&k.enabled&&agent.skills.includes(k.id)))
  const running=s.marketJobs.some(j=>j.scheduledDay&&activeJob(j))
  const next=time?nextMarketRun(time,s.now,plan?.lastAt):0
  const savedNext=plan?.enabled?nextMarketRun(plan.time,s.now,plan.lastAt):0
  const invalid=searchRate<.005||fetchRate<.005||!budget||budget<searchRate+fetchRate-1e-8||budget>10000||Math.abs(budget*10000-Math.round(budget*10000))>1e-6
  const reset=()=>{agree(false);task.setError('')}
  function save(enabled:boolean){
    void task.run(async()=>{
      const updatedAt=plan?.updatedAt||0
      try{
        await api('market/daily',enabled?{enabled,updatedAt,time,paid,limits:{provider:'deepseek',execution:model.execution,depth,budget,searchRate,fetchRate}}:{enabled,updatedAt})
        toast(enabled?'已保存每日研究计划':'已暂停每日研究')
      }finally{agree(false);await refresh()}
    })
  }
  return <section className="box mk-panel mk-config mk-daily-config">
    <SectionHead title="每日计划"><Label dot tone={plan?.enabled?'green':'gray'}>{plan?.enabled?'已启用':plan?'已暂停':'未启用'}</Label></SectionHead>
    {plan?.pausedReason&&<Note tone="warn">{plan.pausedReason}</Note>}
    {plan?.enabled&&<div className="mk-output">
      <div className="inline"><Clock3 size={16}/><strong>每天 {plan.time} · {plan.limits.depth}研究</strong></div>
      <small>{plan.limits.execution?connections[plan.limits.execution.profile]:"需重新授权"} · Codex CLI</small>
      <p>每次最多 {marketLimits[plan.limits.depth]} 条候选 · 每次预估上限 ¥{money(plan.limits.budget)}</p>
      <small>{savedNext<=s.now?'今日任务等待执行':'下次运行 '+stamp(savedNext)}（北京时间）</small>
      <small>{author(s,plan.creator)} 授权 · 完成后在通知中心查看</small>
    </div>}
    {editing&&<>
      <Field label="每天运行时间（北京时间）">
        <input aria-label="每天运行时间" type="time" className="control" required value={time} onChange={e=>{reset();setTime(e.target.value)}}/>
      </Field>
      <ModelField model={model} depth={depth} onChange={reset}/>
      <Field label="每日研究深度" hint="数量为候选上限。可新增、深化或跳过重复需求。">
        <Segmented items={depths.map(d=>[d,d+' ≤'+marketLimits[d]+' 条'] as const)} value={depth} onChange={v=>{reset();setDepth(v)}}/>
      </Field>
      <Field label="每次预估费用上限（元）" hint={invalid?'上限须覆盖一次搜索和一次阅读，最多保留四位小数。':'连续运行 30 天，预估上限合计 ¥'+money(budget*30)+'。实际以账单为准。'}>
        <input aria-label="每日研究费用上限" className="control" type="number" min={.0001} max={10000} step={.0001} required value={budget||''} onChange={e=>{reset();setBudget(Number(e.target.value))}}/>
      </Field>
      <details className="mk-fold" key={String(conn.ok)} open={!conn.ok}>
        <summary>{conn.ok?'DeepSeek 已配置 · 费用明细':'检查 DeepSeek 连接'}<ChevronDown size={15}/></summary>
        <small className="mk-block">搜索 ¥{money(searchRate)}/次、阅读 ¥{money(fetchRate)}/次，与模型用量共用上限。</small>
        <Connection conn={{...conn,recheck:()=>{reset();model.recheck();conn.recheck()}}}/>
      </details>
      {unavailable&&<Note tone="warn">岗位、技能或联网已停用。<button className="link" onClick={()=>go('insight',{tab:'agent'})}>查看数字员工</button></Note>}
      {next>0&&<div className="mk-check" aria-live="polite">{next<=s.now?'今天的时间已过，启用后会补跑今天这一次。':'下次运行 '+stamp(next)+'（北京时间）'}
        {s.space==='demo'&&<p>演示空间照常计费，结果仅在本空间可见。</p>}</div>}
      <label className="mk-consent"><input type="checkbox" disabled={!model.execution||invalid||!conn.ok||unavailable} checked={paid} onChange={e=>agree(e.target.checked)}/>
        同意每天按上述预算使用 {connections[model.profile]} 运行一轮自主研究，含联网、假设推演和复核，直至暂停。</label>
      <Button variant="primary" icon={CalendarClock} busy={task.busy} disabled={!paid||!model.execution||!conn.ok||unavailable||!next||invalid||running} onClick={()=>save(true)}>
        {plan?.enabled?'保存每日计划':plan?'重新启用每日研究':'启用每日研究'}
      </Button>
    </>}
    <ErrorText text={task.error}/>
    {plan?.enabled&&<>
      <div className="mk-daily-buttons">
        <Button icon={Settings2} disabled={task.busy||running} onClick={()=>{
          reset();model.select(plan.limits.execution?.profile||defaults.profile);setTime(plan.time);setDepth(plan.limits.depth);setBudget(plan.limits.budget);edit(!editing)
        }}>{editing?'取消修改':'调整计划'}</Button>
        <Button icon={Pause} disabled={task.busy} onClick={()=>save(false)}>暂停每日研究</Button>
      </div>
      {running&&<small>暂停会同时停止正在执行的定时任务。已发出的调用可能计费。</small>}
    </>}
    <small>工作台服务运行时会自动研究，浏览器可以关闭。当天晚开机会补跑一次，过往日期不补跑。</small>
  </section>
}

export function MarketDaily(){
  const {state:s,show,go}=useApp(),plan=s.marketSchedules?.[0],date=dayKey(s.now)
  const {searchRate,fetchRate}=s.marketConfig[0].settings
  const runs=s.marketJobs.filter(j=>j.scheduledDay)
  const scheduled=new Set(runs.map(j=>j.id))
  const today=s.marketPoints.filter(p=>!p.ignored&&!p.archived&&dayKey(p.createdAt)===date&&(p.origin==='AI 联网研究'||p.origin==='AI 假设'))
    .sort((a,b)=>marketRecommendation(b)-marketRecommendation(a))
  const hypotheses=today.filter(p=>p.origin==='AI 假设').length
  const review=!today.length?marketFollowUp(s.marketPoints,date):undefined
  return <div className="mk-split mk-daily">
    <div className="stack">
      <section className="box mk-panel">
        <SectionHead title="今日 AI 新线索" aside={<small>{date}</small>}>
          <Button variant="text" onClick={()=>go('insight')}>需求库<ChevronRight size={15}/></Button>
        </SectionHead>
        <div className="mk-day-totals">
          <div><b>{today.length}</b><span>今日新增</span></div>
          <div><b>{today.length-hypotheses}</b><span>有原文</span></div>
          <div><b>{hypotheses}</b><span>AI 假设</span></div>
        </div>
        {review&&<div className="mk-output">
          <small>今日暂无 AI 新线索 · 以下回访问题不计入新增</small>
          <b>{review.title}</b><p>{review.question}</p>
          {review.id&&<button className="link" onClick={()=>show({type:'marketDetail',id:review.id})}>查看已有需求</button>}
        </div>}
        {!!today.length&&<div className="mk-daily-list">
          {today.map(p=><button type="button" key={p.id} onClick={()=>show({type:'marketDetail',id:p.id})}>
            <div><div className="inline wrap">
              <Label tone={p.origin==='AI 假设'?'orange':'blue'}>{p.origin==='AI 假设'?'AI 假设':'有原文'}</Label>
              <small>{scheduled.has(p.jobIds[0])?'定时':'手动'} · {p.confidence==='待验证'?'待验证':'可信度'+p.confidence}</small>
            </div>
            <strong>{p.title}</strong><p>{p.decision||p.need}</p></div><ChevronRight size={16}/>
          </button>)}
        </div>}
        <div className="mk-delivery"><Bell size={16}/><small>定时研究完成后，在通知中心点开当天结果。这里也展示手动发起的 AI 研究。</small></div>
      </section>
      {!!runs.length&&<section className="box mk-panel">
        <SectionHead title="最近定时研究"><Button icon={History} variant="text" onClick={()=>go('insight',{tab:'records'})}>研究记录</Button></SectionHead>
        <div className="mk-daily-list">
          {runs.slice(0,7).map(j=><button type="button" key={j.id} onClick={()=>show({type:'marketTask',id:j.id})}>
            <div><strong>{stamp(j.startedAt||j.createdAt)} · {j.direction||j.title}</strong>
              <small>{jobLabels[j.status]} · 新增 {j.created} 条 · 深化 {j.merged} 条 · AI 假设 {j.hypotheses||0} 条 · 预估 ¥{money(j.estimate)}</small>
              {(j.shortfall||j.error)&&<p>{j.error||j.shortfall}</p>}
            </div><ChevronRight size={16}/>
          </button>)}
        </div>
      </section>}
    </div>
    <DailySettings key={[s.space,s.me.id,plan?.updatedAt,searchRate,fetchRate].join('/')} plan={plan}/>
  </div>
}
