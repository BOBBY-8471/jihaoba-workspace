import {RunSummary} from './Harness'
import {useEffect,useState} from 'react'
import {ArrowUpRight,ChevronDown,ChevronRight,Clock3,History,LoaderCircle,Radar,RefreshCw,RotateCcw,Square} from 'lucide-react'
import {author,clock,stamp} from '../shared/model'
import {activeJob,jobLabels,money} from '../shared/creative'
import {marketMode,marketScope,marketTitle,publication} from '../shared/market'
import type {MarketJob} from '../shared/market'
import {api,message,useApp,useBusy} from './context'
import {Button,Drawer,Empty,ErrorText,Label,Note,SearchBox,Select,usePage} from './ui'
import {Background} from './MarketResearch'

function elapsed(job:MarketJob,now:number){
  if(!job.startedAt)return '未开始执行'
  const seconds=Math.max(0,Math.floor(((job.endedAt||now)-job.startedAt)/1000))
  return (seconds>=60?Math.floor(seconds/60)+' 分 ':'')+seconds%60+' 秒'
}
function Status({job:j}:{job:MarketJob}){
  return <Label tone={j.status==='failed'?'red':j.status==='done'?'green':activeJob(j)?'blue':'gray'} dot>{jobLabels[j.status]}</Label>
}
const by=(j:MarketJob)=>j.request.mode!==marketMode(j.request)?'旧版 · 含指定要求':
  (j.scheduledDay?'每日定时研究 · ':j.previousId?'重新运行 · ':'')+(j.request.seedId?'深入研究':marketMode(j.request))
const heading=(j:MarketJob)=>marketMode(j.request)==='AI 自主探索'&&j.direction?j.direction:j.title
function resultCaption(row:NonNullable<MarketJob['trace']>['saved'][number],version?:number){
  const origin=row.hypothesis?['新增','推演时无原文']:[row.discovery?'研究时 '+row.discovery:'','增加 '+row.added+' 条依据',row.refs.join('、')]
  return [...origin,version===2?'':'旧版',row.score==null?'未评分':row.score+' 分',row.confidence==='待验证'?row.confidence:'可信度'+row.confidence].filter(Boolean).join(' · ')
}
export function MarketRecords(){
  const {state:s,go,show}=useApp()
  const [q,search]=useState(''),[status,filter]=useState('')
  const list=s.marketJobs.filter(j=>(!status||j.status===status)&&[j.title,j.direction,j.plan,j.request.focus,by(j),j.model,marketScope(j.request)].join(' ').toLowerCase().includes(q.trim().toLowerCase()))
  const {rows,pager}=usePage(list,10,status+q)
  return <section className="mk-panel box mk-history">
    <div className="toolbar">
      <SearchBox value={q} onChange={search} placeholder="搜索任务或研究范围"/>
      <Select aria="任务状态" options={[['','全部状态'],['queued','排队中'],['running','研究中'],['done','已完成'],['failed','失败'],['cancelled','已终止']]} value={status} onChange={filter}/>
      <span className="grow"/><small>{list.length} 次研究</small>
    </div>
    {rows.length?<div className="mk-jobs">{rows.map(j=>
      <button type="button" className="mk-job" key={j.id} onClick={()=>show({type:'marketTask',id:j.id})}>
        <div><div className="inline"><Status job={j}/><b className="ellipsis">{heading(j)}</b></div>
          <small>{by(j)} · {j.request.depth} · {j.model}</small>
          <small className="ellipsis" title={j.plan}>{j.plan||marketScope(j.request)||'中国大陆 · 中高端手机靓号'}</small>
        </div>
        <div><b>新增 {j.created} · {j.limit?'深化':'合并'} {j.merged}</b>
          {!!(j.limit||j.leadGoal)&&<small>有原文 {j.created-(j.hypotheses||0)} · AI 假设 {j.hypotheses||0}</small>}
          <small>候选 {j.found} · 待验证 {j.pending}</small><small>搜索 {j.searches} 次 · 有效原文 {j.pages} 页</small></div>
        <div><b>{stamp(j.startedAt||j.createdAt)}</b><small>{elapsed(j,s.now)} · {j.inputTokens+j.outputTokens} tokens</small><small>预估 ¥{money(j.estimate)}</small></div>
        <ChevronRight size={18}/>
      </button>
    )}</div>:<Empty icon={History} title={s.marketJobs.length?'未找到相关记录':'还没有研究记录'}
      detail={s.marketJobs.length?'可以更换关键词或任务状态。':'首次研究后，可以在这里查看检索过程、原文和入库结果。'}>
      {!s.marketJobs.length&&<Button icon={Radar} onClick={()=>go('insight',{tab:'research'})}>去市场研究</Button>}</Empty>}
    {!!rows.length&&pager}
  </section>
}
export function MarketTask({id}:{id:string}){
  const {state:s,show,go,refresh,toast}=useApp(),task=useBusy()
  const summary=s.marketJobs.find(j=>j.id===id)
  const [full,update]=useState<MarketJob>(),[error,warn]=useState(''),[tick,reload]=useState(0),[now,time]=useState(Date.now)
  useEffect(()=>{
    const ctrl=new AbortController()
    api<MarketJob>('market/tasks/'+encodeURIComponent(id),undefined,ctrl.signal).then(j=>{update(j);warn('')}).catch(e=>{if(!ctrl.signal.aborted)warn(message(e))})
    return ()=>ctrl.abort()
  },[id,summary?.updatedAt,tick])
  const job=full||summary,live=!!job&&activeJob(job)
  useEffect(()=>{
    if(live){const timer=setInterval(()=>time(Date.now()),1000);return ()=>clearInterval(timer)}
  },[live])
  const again=<Button variant="text" icon={RefreshCw} onClick={()=>reload(t=>t+1)}>刷新记录</Button>
  if(!job)return <Drawer title="研究详情"><ErrorText text={error}/>{error?again:'正在读取任务…'}</Drawer>
  const t=job.trace,r=job.request
  const searches=t?.events.filter(e=>e.step==='web_search')||[]
  const crossRefs=new Set(t?.crossIndustryRefs)
  const citedCross=new Set(t?.saved.flatMap(row=>row.refs).filter(ref=>crossRefs.has(ref)))
  const historical=t?.saved.filter(row=>s.marketPoints.some(p=>p.id===row.id&&p.archived)).length||0
  const stop=()=>task.run(async()=>{await api('market/stop',{id});await refresh();reload(n=>n+1);toast('研究已停止')})
  return <Drawer title="研究详情" size="large" className="mk-dialog" sub={stamp(job.startedAt||job.createdAt)+' · '+author(s,job.creator)+' · '+by(job)} footer={
    <>{again}<div className="footer-right">{live?<Button icon={Square} variant="danger" busy={task.busy} onClick={stop}>停止研究</Button>:<>
      {!job.restricted&&<Button icon={RotateCcw} onClick={()=>go('insight',{tab:'research',rerun:job.id})}>重新运行</Button>}
      <Button variant="primary" onClick={()=>go('insight')}>查看需求库</Button></>}</div></>}>
    <div className="stack">
      <div className="row-between wrap"><div className="inline"><Status job={job}/><b>{job.step}</b>{live&&<LoaderCircle className="spin" size={16}/>}</div>
        <small><Clock3 size={13}/> {elapsed(job,now)} · {job.model}</small></div>
      <h2>{heading(job)}</h2>
      <RunSummary job={job}/>
      {(job.plan||r.focus||marketScope(r))&&<div className="mk-background mk-plan">
        <div><b>发起人要求</b><p>{[r.focus,marketScope(r)].filter(Boolean).join(' · ')||'无指定问题，由研究员自主选题'}</p></div>
        {job.plan&&<div><b>研究员选题</b><p>{job.plan}</p></div>}
        {job.lens&&<><div><b>研究对象</b><p>{job.lens.customer} · {job.lens.capacity}（研究假定）· {job.lens.phase}</p></div>
          <div><b>动机与场景</b><p>{job.lens.motive} · {job.lens.trigger} · {job.lens.scene}</p></div>
          <div><b>研究方法</b><p>{job.lens.method}</p></div></>}
        {job.direction&&marketMode(r)!=='AI 自主探索'&&<div><b>研究方向</b><p>{job.direction}</p></div>}
      </div>}
      <ErrorText text={task.error||error||job.error}/>
      <div className="idea-stats">
        <div><small>新增 / {job.limit?'深化':'合并'}</small><b>{job.created} / {job.merged}</b></div>
        <div><small>候选 / 待验证</small><b>{job.found} / {job.pending}</b></div>
        <div><small>搜索 / 有效原文</small><b>{job.searches} 次 / {job.pages} 页</b></div>
        <div><small>预估费用 / 上限</small><b>¥{money(job.estimate)} / ¥{money(r.budget)}</b></div>
      </div>
      {!!(job.limit||job.leadGoal)&&(live||job.status==='done')&&<Note tone={job.shortfall?'warn':live?'info':'green'}>
        {live?job.step:<>
          {job.limit&&<p><b>新增核心 {job.core} · 新增细分 {job.scenarios} · 深化 {job.merged} · 重复跳过 {job.duplicates}</b></p>}
          新增 {job.created} 条，其中有原文 {job.created-(job.hypotheses||0)} 条，AI 假设 {job.hypotheses||0} 条。
          {job.shortfall&&<p>{job.shortfall}</p>}
        </>}
      </Note>}
      <small>{job.reads} 次网页读取 · 输入 {job.inputTokens} / 输出 {job.outputTokens} tokens · {job.run?.profile==='chatgpt'?'模型消耗订阅额度':'模型预估 ¥'+money(job.modelCost)} · 检索和阅读预估 ¥{money(Math.max(0,job.estimate-job.modelCost))}。实际以账单为准。</small>
      {!!searches.length&&<details className="mk-fold"><summary>实际检索词 · {searches.length} 轮{t?.crossIndustryRefs&&' · 引用跨行业资料 '+citedCross.size+' 段'}<ChevronDown size={15}/></summary>
        {searches.map((e,i)=><p key={i}>{e.detail}</p>)}
        {!!crossRefs.size&&<p>读到 {crossRefs.size} 段跨行业资料，仅用于推理。{citedCross.size?'入库引用了 '+[...citedCross].join('、')+'。':'入库结果没有引用这些段落。'}</p>}
      </details>}
      {job.status==='done'&&!job.created&&!job.merged&&<Note>本次没有新增需求或证据。{t?.events.find(e=>e.step==='本轮未发现需求'||e.step==='商业评估')?.detail}</Note>}
      {job.status==='cancelled'&&<Note>任务已停止，已发出的外部请求可能计费。</Note>}
      {t?.followUp&&<div className="mk-output">
        <small>当日回访问题 · 不计入新增</small>
        <b>{t.followUp.title}</b><p>{t.followUp.question}</p>
        {s.marketPoints.some(p=>p.id===t.followUp?.id)&&<button className="link" onClick={()=>show({type:'marketDetail',id:t.followUp?.id})}>查看已有需求</button>}
      </div>}
      {!!t?.withdrawn&&<Note>统计保留研究完成时的数量。其中 {t.withdrawn} 条因客群或表达不符合要求已拦截，不再进入需求库。</Note>}
      {!!t?.saved.length&&<div className="mk-results"><h3>入库结果</h3>
        {historical>0&&<small>保留当时的入库记录，其中 {historical} 条现已移至历史筛选，不计入核心需求。</small>}
        {[...t.saved].sort((a,b)=>Number(a.merged)-Number(b.merged)).map(row=>{
          const point=s.marketPoints.find(p=>p.id===row.id)||s.marketPoints.find(p=>p.jobIds.includes(job.id)&&p.aliases.includes(row.title))
          const original=point?.origin==='人工录入'||point?.archived?row.title:marketTitle(row.title)
          const updated=point&&point.id===row.id&&point.title!==original
          return <button type="button" className="outline-row" key={row.id} disabled={!point} onClick={()=>show({type:'marketDetail',id:point?.id})}>
            <Label tone={row.merged?'blue':row.hypothesis?'orange':'green'}>{row.review?.kind||(row.merged?'合并':row.hypothesis?'AI 假设':'新增')}</Label>
            <span className="grow"><b>{updated?point.title:original}</b>
              {updated&&<small className="mk-block">研究时标题　{original}</small>}
              {row.question&&<small className="mk-block">自检　{row.question}</small>}
              <small className="mk-block">{row.decision||row.need||point?.need||row.reason}</small>
              <small>{point?(point.archived?point.archived+' · ':'')+resultCaption(row,job.version):'需求已移除'}</small>
              {point&&row.discovery&&(point.discovery!==row.discovery||point.confidence!==row.confidence)&&<small className="mk-block">需求库当前为 {point.discovery} · {point.confidence==='待验证'?point.confidence:'可信度'+point.confidence}</small>}
            </span>
            <ChevronRight size={16}/>
          </button>
        })}</div>}
      {!!t?.recalled?.length&&<details className="mk-fold"><summary>选题关联的历史需求 · {t.recalled.length} 条<ChevronDown size={15}/></summary>
        {t.recalled.map(v=><p key={v.id}>{v.title}</p>)}
      </details>}
      {!!t?.reviews?.length&&<details className="mk-fold"><summary>语义去重与证据复核 · {t.reviews.length} 条<ChevronDown size={15}/></summary>
        {t.reviews.map(v=><article key={v.code} className="idea-source">
          <b>{v.code} · {v.title}</b>
          <p>{v.discarded&&v.kind!=='重复跳过'?'未收录':v.kind} · 新颖性 {v.novelty} · 营销可用性 {v.usability}</p>
          {v.target&&<p>对照需求　{v.target}</p>}<p>{v.reason}</p>
          {v.discarded&&v.discarded!==v.reason&&<p>跳过原因　{v.discarded}</p>}
          {v.evidence.map(e=><p key={e.ref}>{e.ref} · {e.relation}　{e.reason}</p>)}
          {!!v.matches.length&&<small>相关旧题　{v.matches.join('、')}</small>}
        </article>)}
      </details>}
      {t&&<section className="mk-trace"><h3>执行记录</h3>
        <div className="idea-timeline">{[...t.events].reverse().map((e,i)=><div key={t.events.length-i}>
          <span>{clock(e.at)}:{String(new Date(e.at).getSeconds()).padStart(2,'0')}</span>
          <div><b>{e.step}</b><p>{e.detail}</p></div>
        </div>)}</div>
      </section>}
      <details className="mk-fold"><summary>研究条件和企业背景<ChevronDown size={15}/></summary>
        <p>{[by(job),r.depth,marketScope(r)].filter(Boolean).join(' · ')}</p>
        {t?.context?.check&&<p>购买决策自检　{t.context.check.question}</p>}
        {job.previousId&&<Button variant="text" onClick={()=>show({type:'marketTask',id:job.previousId})}>上次研究</Button>}
        {t?.context&&<Background context={t.context}/>}
      </details>
      {!!t?.pages.length&&<section className="idea-reading"><h3>已读原文 · {t.pages.length} 页</h3>
        {t.pages.map(p=><div className="idea-source" key={p.ref}><a href={p.url} target="_blank" rel="noreferrer">{p.ref} · {p.title} <ArrowUpRight size={14}/></a>
          <small>{new URL(p.url).hostname} · {publication(p.published)||'发布日期不详'} · {stamp(p.accessed)} 阅读</small>
          {p.excerpt.split('\n').map((v,i)=>{
            const ref=p.ref+'-'+(i+1)
            return <p key={ref}><b>{ref}</b> {t.crossIndustryRefs?.includes(ref)&&<Label tone="orange">跨行业参考</Label>} {v}</p>
          })}
        </div>)}</section>}
      {!!t?.results.length&&<details className="mk-fold"><summary>网页检索结果 · {t.results.length} 条<ChevronDown size={15}/></summary>
        {t.results.map((p,i)=><div className="idea-source" key={i}>
          <a href={p.url} target="_blank" rel="noreferrer">{p.title} <ArrowUpRight size={14}/></a>
          <small>{p.status} · 关键词「{p.query}」</small><p>{p.snippet}</p>
        </div>)}</details>}
      {!!t?.skipped.length&&<details className="mk-fold" open={!t.saved.length}><summary>未收录 · {t.skipped.length} 条<ChevronDown size={15}/></summary>
        {t.skipped.map((p,i)=><p key={i}><b>{p.title}</b>　{p.reason}</p>)}</details>}
    </div>
  </Drawer>
}
