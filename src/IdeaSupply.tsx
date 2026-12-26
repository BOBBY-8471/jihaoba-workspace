import {ArrowUpRight,ChevronDown,Layers3,CalendarCheck2,Sparkles} from 'lucide-react'
import type {IdeaJob,SupplyPolicy} from '../shared/creative'
import {defaultSupply,money,strategies} from '../shared/creative'
import {ideaLibrary} from '../shared/ideaLibrary'
import {useApp,useBusy} from './context'
import {Button,ErrorText,Field,Label,Toggle} from './ui'

type Library=ReturnType<typeof ideaLibrary>
export function SupplySummary({library:l,reserve,staff}:{library:Library;reserve:boolean;staff:boolean}){
  const {state:s,show}=useApp()
  const jobs=s.ideaJobs.filter(j=>j.supply?.day===l.day)
  const rule=s.ideaSchedules.find(p=>p.enabled&&p.supply)
  const policy=rule?.supply||jobs[0]?.supply?.policy
  const {goal,reserveDays}=policy||s.ideaTarget||defaultSupply()
  const labels=reserve?[
    ['累计收录',l.all.filter(a=>a.state==='active').length,'条'],
    ['重点推荐',l.all.filter(a=>a.state==='active'&&a.creative?.featured).length,'条'],
    ['可用储备',l.reserve.length,'条'],
    ['近 7 天日均使用',+(l.weekly/7).toFixed(1),'条'],
    ['按日目标可用',+(l.reserve.length/goal).toFixed(1),'天']
  ]:[
    ['今日新增',l.today.filter(a=>a.state!=='out').length,'条'],
    ...staff?[]:[['系统有效新增',l.added.length,'条'],['今日人工采纳',l.adopted.length,'条']],
    ['今日调用储备',l.drawn.length,'条'],
    ['可供制作',l.ready.length,'条']
  ]
  const amount=reserve?l.reserve.length:l.supplied
  const target=reserve?goal*reserveDays:goal
  const used=jobs.reduce((n,j)=>n+j.estimate,0)
  const open=(id:string)=>show({type:'asset',kind:'idea',id})
  return <div className="box supply-overview">
    <div className="supply-metrics">{labels.map(([title,n,u])=><div key={title}><small>{title}</small><strong>{n} <span>{u}</span></strong></div>)}</div>
    <div className="supply-progress">
      <div className="inline">{reserve?<Layers3 size={16}/>:<CalendarCheck2 size={16}/>}
        <b>{reserve?'储备目标':'今日供给'}</b><span>{amount} / {target}</span>
        <progress value={Math.min(amount,target)} max={target} aria-label={reserve?'储备进度':'供给进度'}/>
        <span>{amount>=target?'已达标':'还差 '+(target-amount)+' 条'}</span>
      </div>
      {!staff&&<div className="inline"><small>{jobs.length?'今日 '+jobs.length+' 轮 · 估价 ¥'+money(used):rule?'每天目标 '+goal+' 条':'未启用计划 · 按参考目标展示'}</small>
        <Button variant="text" onClick={()=>show({type:'ideaSchedule',id:rule?.id,key:'supply'})}>{rule?'供给设置':'设置持续供给'}<ArrowUpRight size={14}/></Button></div>}
    </div>
    <details><summary>{reserve?'哪些创意计入储备？':'查看今日可用清单与统计口径'}<ChevronDown size={14}/></summary>
      <p>{reserve?'储备为人工确认或重点推荐、未调取、未使用且在有效期内的创意。必要商品须有效。已调取的创意可登记使用或放回。按每日 '+goal+' 条、储备 '+reserveDays+' 天估算。日均使用按近七天有使用记录的不同创意统计。':
        '今日新增按北京时间的创建日期统计，改写不重复计数。系统有效新增通过双重评分与事实检查，仍需人工确认。可供制作包括今日新收录、今日采纳和调取后仍可用的创意，已去重。今日供给还包含今日已使用的 '+l.usedToday.length+' 条，同一条只算一次。'}</p>
      {!reserve&&l.ready.map(a=><button key={a.id} className="outline-row" onClick={()=>open(a.id)}><Label>{a.creative?.drawnAt?'储备':'当日'}</Label><span className="grow">{a.title}</span><ArrowUpRight size={14}/></button>)}
    </details>
  </div>
}

export function SupplyFields({value:v,onChange}:{value:SupplyPolicy;onChange:(x:SupplyPolicy)=>void}){
  return <section className="supply-settings stack">
    <div className="row-between wrap"><h3>持续创意供给</h3><Label tone="green">人工确认后使用</Label></div>
    <div className="idea-money">{([['goal','每日有效新增',100],['maxRounds','每日最多轮次',30],['reserveDays','储备天数',90]] as const).map(([k,label,max])=>
      <Field key={k} label={label} required><input className="control" aria-label={label} type="number" min="1" max={max} step="1" required value={v[k]||''} onChange={e=>onChange({...v,[k]:Number(e.target.value)})}/></Field>)}</div>
    <Field label="可用策略" hint="AI 根据当日缺口、近期选题和优质母题安排每轮方向。">
      <div className="choices">{strategies.map(k=>{
        const on=v.strategies.includes(k)
        return <button key={k} type="button" aria-pressed={on} className={on?'selected':''} onClick={()=>onChange({...v,strategies:on?v.strategies.filter(x=>x!==k):[...v.strategies,k]})}>{k}</button>
      })}</div>
    </Field>
    <div className="supply-toggles">{([['explore','优先保留自主探索'],['refill','有效新增不足时自动补充'],['draw','确认可用不足时调用储备']] as const).map(([k,name])=>
      <label key={k} className="inline"><Toggle label={name} value={v[k]} onChange={b=>onChange({...v,[k]:b})}/>{name}</label>)}</div>
    <small>每轮最多按期望数量提交。达到有效新增目标、轮次或费用上限即结束补充。{v.explore?'即使已有足量创意，也预留一轮已启用的自主或联网探索。':''}储备目标 {v.goal*v.reserveDays} 条。储备不足时保留每轮完整批次，超出目标的优质创意可确认入储。调取不等于使用。</small>
  </section>
}
export function RoundReview({job}:{job:IdeaJob}){
  const {state:s,show,act,toast}=useApp(),task=useBusy(),round=job.supply
  const rev=job.revision,source=rev&&s.assets.find(a=>a.id===rev.sourceId)
  if(rev)return <section className="idea-reading">
    <div className="row-between"><h3>营销表达对照</h3><Label>{job.request.part||'标题与正文'}</Label></div>
    <div className="copy-compare">
      <article><small>{rev.appliedAt?'采用前':'当前版本'}</small>
        <h3>{rev.appliedAt?source?.creative?.versions?.find(v=>v.at===rev.sourceVersion)?.title:source?.title}</h3>
        <p className="prose">{rev.appliedAt?source?.creative?.versions?.find(v=>v.at===rev.sourceVersion)?.description:source?.description}</p>
      </article>
      <article><small>新版本 · 创意 {rev.audit.value} / 表达 {rev.audit.copy}</small><h3>{rev.title}</h3><p className="prose">{rev.description}</p></article>
    </div>
    <small>{rev.audit.expression}</small>
    {!!rev.appliedAt?<Label tone="green">已采用，原文保留在版本记录中</Label>:source?.updatedAt!==rev.sourceVersion?
      <ErrorText text="原创意已变化，请重新生成对照。"/>:
      <div className="row-between wrap"><small>保留原始构思，不计入新增。</small>
      <Button variant="primary" busy={task.busy} onClick={()=>task.run(async()=>{
        await act('applyIdeaRevision',{id:source.id,updatedAt:source.updatedAt,jobId:job.id})
        toast('已采用新版本，原文已保留')
      })}>采用新版本</Button></div>}
    <ErrorText text={task.error}/>
  </section>
  if(!round)return null
  return <section className="supply-settings stack">
    <div className="row-between wrap"><h3>持续供给 · 第 {round.round} 轮</h3><Label tone="blue">{round.strategy||'研究规划'}</Label></div>
    {round.plan&&<p>{round.plan}</p>}
    <small>{round.day} · 今日上限 {round.policy.maxRounds} 轮 / ¥{money(round.limit)} · 日目标 {round.policy.goal} 条</small>
    {round.today!=null&&<div className="wrap">{['本轮有效 '+round.effective?.length,'今日有效 '+round.today,'调取前可用 '+round.ready,'今日已用 '+(round.consumed||0),'调取储备 '+(round.drawn?.length||0),'剩余缺口 '+round.gap].map(t=><Label key={t}>{t}</Label>)}</div>}
    {round.stop&&<strong>{round.stop}</strong>}
    {round.drawn?.map(id=><button key={id} className="outline-row" onClick={()=>show({type:'asset',id,kind:'idea'})}><Layers3 size={15}/><span className="grow">储备 · {s.assets.find(a=>a.id===id)?.title||'已移除'}</span></button>)}
    {round.next&&<Button variant="text" icon={Sparkles} onClick={()=>show({type:'ideaTask',id:round.next})}>查看下一轮补充</Button>}
  </section>
}
