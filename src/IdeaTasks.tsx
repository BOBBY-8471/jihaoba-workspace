import {Limits,ModelField,RunSummary,useDefaultsFor,useExecution} from './Harness'
import {connections} from '../shared/harness'
import {ModelBadge,useDeepSeek} from './DeepSeek'
import {useEffect,useRef,useState} from 'react'
import {ArrowUpRight,CalendarClock,ChevronDown,ChevronRight,Clock3,FileSearch,Globe2,Lightbulb,LoaderCircle,Plus,RefreshCw,RotateCcw,Sparkles,Square,Trash2} from 'lucide-react'
import {excludedConcept,expired} from '../shared/ideaLibrary'
import {author,clock,stamp,dayKey} from '../shared/model'
import {activeJob,audienceFocus,audiences,blankRequest,categoriesFor,ideaKnowledge,ideaLimit,jobLabels,money,noveltyLevels,productModes,purposes,thinkModes,timeRanges,webLimits,webModes} from '../shared/creative'
import type {IdeaJob,IdeaRequest,IdeaSchedule} from '../shared/creative'
import {defaultSupply,rewriteParts} from '../shared/creative'
import {requestParents} from '../shared/ideaLibrary'
import {SupplyFields,RoundReview} from './IdeaSupply'
import {api,message,useApp,useBusy} from './context'
import type {Panel} from './context'
import {Button,Choose,Drawer,Empty,ErrorText,Field,Label,Note,Segmented,Select,SubmitBar,Toggle,usePage} from './ui'

const weekdays=['日','一','二','三','四','五','六']
const presets=[
  ['企业主及创业者','精准获客','结合企业主营的中高端手机号码，从反差、独特排列或第一印象中找值得讨论的角度。'],
  ['靓号升级客户','老客升级','已有靓号的客户还会被哪些数字打动？尝试不同于单纯增加连号的消费取舍。'],
  ['高管及商务人士','娱乐互动','从商务社交与消费观念中寻找有趣的分歧，欢迎相反的答案。'],
  ['个性化及纪念型客户','需求激发','探索特别数字作为礼物带来的惊喜与家庭消费分歧。虚构情景须写明。'],
  ['高净值个人消费者','品牌传播','发掘只有仔细看整串号码才会发现的数字规律，让看惯连号的人也有新鲜感。']
] as const
const webExamples=[
  ['同行研究','国内靓号平台','研究精品号码包装、标价专题与互动玩法，保留原始发现。'],
  ['社会热点研究','手机靓号司法拍卖','核实事件日期、起拍与落槌金额及是否履约，区分历史新闻和近期事件。'],
  ['名人话题研究','公开数字故事','仅参考官方采访或可靠新闻中的本人公开表达，不推测联系方式。'],
  ['跨行业研究','高端腕表品牌','研究长期偏好与消费选择，提炼能迁移到靓号业务的讨论机制。'],
  ['营销节点研究','','查找未来 30 天与靓号有自然关联的营销节点，先核实日期。']
] as const
export function useConnection(web:boolean){
  const {status:tools,recheck}=useDeepSeek()
  return {ok:!!tools?.ok,tools,recheck,content:<div className="idea-check">
    <div className="row-between wrap">
      <ModelBadge status={tools} recheck={recheck}/>
      {web&&tools?.ok&&<Label tone="blue" dot>网页搜索与阅读</Label>}
    </div>
    {tools&&!tools.ok&&<small>{tools.message}</small>}
  </div>}
}
export function ApiConnection({temporary,expanded,recheck}:{temporary:boolean;expanded?:boolean;recheck:()=>void}){
  const key=useRef<HTMLInputElement>(null),task=useBusy(),{toast}=useApp()
  const run=()=>task.run(async()=>{
    const input=key.current?.value||''
    if(key.current)key.current.value=''
    await api('ideas/connection',temporary?{action:'disconnect'}:{action:'connect',key:input})
    toast(temporary?'已断开临时连接':'已验证 DeepSeek 模型列表')
    recheck()
  })
  if(temporary)return <div><div className="row-between wrap"><small>临时连接在工作台服务停止后失效。断开将终止依赖 DeepSeek 的研究，并暂停相关计划。</small><Button variant="text" busy={task.busy} onClick={run}>断开临时连接</Button></div><ErrorText text={task.error}/></div>
  return <details className="idea-connect" open={expanded}><summary>临时连接选项</summary>
    <Field label="临时连接 DeepSeek" hint="只请求官方模型列表验证连接。密钥仅在本空间服务内存中使用，服务停止后清除。">
      <div className="inline">
        <input ref={key} type="password" autoComplete="off" aria-label="DeepSeek API Key" placeholder="粘贴 DeepSeek API Key" className="control" maxLength={255}
          onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();void run()}}}/>
        <Button busy={task.busy} onClick={run}>验证并连接</Button>
      </div>
    </Field>
    <ErrorText text={task.error}/>
  </details>
}
const showDays=(xs:number[])=>xs.length===7?'每天':xs.length===5&&[1,2,3,4,5].every(x=>xs.includes(x))?'工作日':'每周'+[1,2,3,4,5,6,0].filter(d=>xs.includes(d)).map(d=>weekdays[d]).join('、')
function useDefaults(m:Panel){
  const {state:s}=useApp()
  const defaults=useDefaultsFor('idea')
  const [old]=useState(m.type==='ideaSchedule'?s.ideaSchedules.find(v=>v.id===m.id):undefined)
  const [request,set]=useState<IdeaRequest>(()=>{
    const base=old?.request??m.ideaRequest??(m.key==='supply'?{...blankRequest(),count:5,product:'无需商品' as const}:blankRequest())
    return {...base,budget:base.budget||defaults.budget,depth:old||base.execution?base.depth:defaults.depth,provider:'deepseek'}
  })
  const [plan,change]=useState({title:old?.title||(m.key==='supply'?'每日创意供给':''),enabled:old?.enabled??false,weekdays:old?.weekdays||(m.key==='supply'?[1,2,3,4,5,6,0]:[1,2,3,4,5]),time:old?.time||'09:00',review:old?.review??true})
  return {old,request,plan,change,set,defaults}
}
export function IdeaRun({m}:{m:Panel}){
  const {state:s,act,show,back,toast,refresh}=useApp(),task=useBusy()
  const {old,request:r,set,plan,change,defaults}=useDefaults(m)
  const [custom,customize]=useState(!!r.audience&&!audiences.some(a=>a===r.audience))
  const [paid,agree]=useState(false)
  const [continuous,modeSupply]=useState(!!old?.supply||m.key==='supply')
  const [supply,policy]=useState(old?.supply||m.supply||defaultSupply())
  const fusion=r.mode==='创意融合',rewrite=r.mode==='营销改写',usesSeeds=fusion||r.mode==='创意延伸'
  const web=r.channel==='web',scheduled=m.type==='ideaSchedule',runNow=!scheduled||plan.enabled
  const canWeb=web||continuous&&supply.strategies.includes('外部灵感研究')
  const {tools,content,recheck}=useConnection(canWeb)
  const model=useExecution(r.execution?.profile||defaults.profile,canWeb)
  useEffect(()=>agree(false),[model.execution?.signature,plan])
  const ok=!!model.execution&&(!canWeb||r.searchRate>=.005&&r.fetchRate>=.005&&r.budget>=r.searchRate+r.fetchRate-1e-8)
  const limits=webLimits[r.depth]
  const seed=s.assets.find(a=>a.id===r.seedId),selected=!!r.seedId
  const label=continuous?'持续创意供给':rewrite?'改写营销表达':fusion?'AI 创意融合':web?'AI 联网研究':r.mode==='创意延伸'?'AI 延伸创意':r.mode==='完善灵感'?'AI 深度完善':'AI 自主构思'
  const pendingBudget=runNow&&!r.budget
  const patch=(fields:Partial<IdeaRequest>)=>{set(prev=>({...prev,...fields}));agree(false)}
  const audience=custom?'custom':r.audience
  const enable=(!runNow||ok&&paid&&!pendingBudget)&&(!continuous||supply.strategies.length>0)&&(!fusion||!!r.autoSeed||!!r.partnerIds?.length)
  const continueFrom=m.key==='continue'?m.id:undefined
  const title=scheduled?old?'编辑定时研究':'新增定时研究':continueFrom?'继续研究':label
  const seedRequired=(usesSeeds&&!r.autoSeed)||r.mode==='完善灵感'||rewrite
  const available=s.assets.filter(a=>a.kind==='idea'&&a.state!=='out'&&!excludedConcept(a.title+a.description)&&(!usesSeeds||a.creative?.extendable!==false&&!expired(a,dayKey(s.now))))
  const extra=continuous?{supply}:{}
  const submit=()=>task.run(async()=>{
    if(!enable)return
    const request={...r,execution:model.execution}
    if(scheduled){
      await act('ideaSchedule',{id:old?.id,updatedAt:old?.updatedAt,fields:{...plan,...extra,request},paid})
      back();toast(plan.enabled?'已启用定时研究':'定时研究已保存，当前未启用')
    }else{
      const {id}=await api<{id:string}>('ideas/run',{...extra,request,paid,previousId:continueFrom})
      await refresh()
      back();show({type:'ideaTask',id})
    }
  })
  return <Drawer size="large" className="idea-modal" title={title} sub={(s.knowledge[0]||ideaKnowledge).brand+' · '+(scheduled?'按北京时间运行':web?'先阅读网页正文，再提炼创意':'结果默认待确认')} onSubmit={submit} busy={task.busy}
    footer={<SubmitBar {...task} label={scheduled?'保存计划':continuous?'开始今日供给':rewrite?'生成对照':web?'开始联网研究':'开始构思'} disabled={!enable||seedRequired&&!seed||custom&&!r.audience.trim()}>
      {runNow&&<label className="idea-consent"><input type="checkbox" disabled={!ok||!r.budget} checked={paid} onChange={e=>agree(e.target.checked)}/>{continuous?'同意在每日上限内调用付费服务':scheduled?'同意按计划和每次预算调用付费服务':'同意使用所选模型，按上述预算运行本次研究'}</label>}
    </SubmitBar>}>
    <div className="stack">
      {scheduled&&<>
        <div className="form-grid">
          <Field label="计划名称" required><input className="control" aria-label="计划名称" required maxLength={70} value={plan.title} onChange={e=>change({...plan,title:e.target.value})} placeholder="例如，每周一商务用号研究"/></Field>
          <Field label="执行时间" required><input type="time" className="control" aria-label="执行时间" required value={plan.time} onChange={e=>change({...plan,time:e.target.value})}/></Field>
          <Field label="执行日期" wide required>
            <div className="wrap"><div className="choices">{[1,2,3,4,5,6,0].map(d=><button key={d} type="button" className={plan.weekdays.includes(d)?'selected':''} aria-pressed={plan.weekdays.includes(d)}
              onClick={()=>change({...plan,weekdays:plan.weekdays.includes(d)?plan.weekdays.filter(x=>x!==d):[...plan.weekdays,d]})}>周{weekdays[d]}</button>)}</div>
              <Button variant="text" onClick={()=>change({...plan,weekdays:[1,2,3,4,5,6,0]})}>每天</Button></div>
          </Field>
        </div>
        <div className="row-between wrap">
          <label className="inline"><Toggle value={plan.enabled} onChange={enabled=>{change({...plan,enabled});agree(false)}} label="启用计划"/>启用计划</label>
          {!continuous&&<label className="inline"><Toggle value={plan.review} onChange={review=>{change({...plan,review});agree(false)}} label="入库后人工确认"/>入库后人工确认</label>}
        </div>
        {!plan.review&&<Note tone="warn">通过校验的结果自动收录，建议优化的创意仍会保留待确认。</Note>}
        <div className="divider"/>
        <Segmented items={[['think','AI 自主构思'],['web','AI 联网研究'],['supply','持续创意供给']]} value={continuous?'supply':r.channel} onChange={channel=>{
          const enabling=channel==='supply'
          modeSupply(enabling)
          change({...plan,review:enabling||plan.review,title:plan.title||(enabling?'每日创意供给':'')})
          set({...blankRequest(channel==='web'?'web':'think'),audience:r.audience,purpose:r.purpose,
            depth:r.depth,budget:r.budget,searchRate:r.searchRate,fetchRate:r.fetchRate,focus:r.focus,count:r.count||(enabling?5:0),product:enabling?'无需商品':'AI 判断'})
          agree(false)
        }}/>
      </>}
      {continuous&&<SupplyFields value={supply} onChange={v=>{policy(v);agree(false)}}/>}
      {canWeb&&content}
      {tools&&(tools.source==='未配置'||tools.temporary)&&(s.space==='demo'&&s.companyExists?<Note tone="warn">已有正式空间，请在正式空间运行付费服务。</Note>:<ApiConnection temporary={!!tools.temporary} expanded={tools.temporaryOnly} recheck={()=>{agree(false);recheck();model.recheck()}}/>)}
      {continueFrom&&<Note>沿用上次条件和创意库记录，联网研究会跳过上次已阅读的网址。可在补充要求中指定新的方向。</Note>}
      {seed&&<div className="idea-seed"><Lightbulb size={17}/><div><small>原始灵感 · 保留原稿</small><strong>{seed.title}</strong></div></div>}
      {!continuous&&!selected&&!old&&!usesSeeds&&!rewrite&&<div className="idea-examples">
        <small>试试这些方向</small>
        <div className="choices">{web?webExamples.map(([mode,subject,focus])=><button key={mode} type="button" onClick={()=>patch({mode,subject,focus,range:mode==='营销节点研究'?'未来30天':'AI 判断'})}>{subject||'未来 30 天'}</button>):
          presets.map(([audience,purpose,focus],i)=><button key={audience} type="button" onClick={()=>{customize(false);patch({audience,purpose,focus,mode:'指定方向'})}}>{['中高端获客','老号升级','消费观点','家庭礼赠','数字审美'][i]}</button>)}</div>
      </div>}
      <div className="form-grid">
        {!continuous&&<Field label={web?'研究模式':'构思模式'}>
          <Select aria={web?'研究模式':'构思模式'} value={r.mode} options={web?webModes:thinkModes.filter(k=>!scheduled||k!=='营销改写')} onChange={mode=>patch({mode,partnerIds:[],autoSeed:false,
            seedId:web||['创意延伸','创意融合','完善灵感','营销改写'].includes(mode)?r.seedId:'',
            count:mode==='营销改写'?1:r.count,part:undefined,
            ...(mode==='营销节点研究'?{range:'未来30天' as const}:r.mode==='营销节点研究'?{range:'AI 判断' as const}:{}),
            ...(mode==='商品特征'?{product:'结合商品库' as const}:{})})}/>
        </Field>}
        {rewrite?<Field label="调整范围"><Select value={r.part||'标题与正文'} aria="调整范围" options={rewriteParts} onChange={part=>patch({part})}/></Field>:
        <Field label={continuous?'每轮期望数量':'期望数量'}><Select aria="期望数量" value={String(r.count)} options={[['0','AI 判断'],...Array.from({length:ideaLimit},(_,i)=>[String(i+1),(i+1)+' 条'] as const)]} onChange={v=>patch({count:Number(v)})}/></Field>}
        {usesSeeds&&<label className="inline field wide"><Toggle label="AI 自动选择母题" value={!!r.autoSeed} onChange={autoSeed=>patch({autoSeed,seedId:'',partnerIds:[]})}/>AI 自动选择母题</label>}
        {(seedRequired||scheduled&&selected)&&<Field label="选择原始创意" wide required>
          <Select value={r.seedId} aria="选择原始创意" options={[['','请选择'],...available.map(a=>[a.id,a.title] as const)]} onChange={seedId=>patch({seedId,partnerIds:r.partnerIds?.filter(id=>id!==seedId)})}/>
        </Field>}
        {fusion&&!r.autoSeed&&<Field label="融合母题" wide required hint="连同原始创意，共可选择 2 至 4 个不同的母题。">
          {(r.partnerIds||[]).map(id=><button className="outline-row" key={id} type="button" onClick={()=>patch({partnerIds:r.partnerIds!.filter(k=>k!==id)})}><span className="grow">{available.find(a=>a.id===id)?.title}</span>移除</button>)}
          {(r.partnerIds||[]).length<3&&<Select aria="添加融合母题" value="" options={[['','选择另一条创意'],...available.filter(a=>!requestParents(r).includes(a.id)).map(a=>[a.id,a.title] as const)]}
            onChange={id=>id&&patch({partnerIds:[...r.partnerIds||[],id]})}/>}
        </Field>}
        {rewrite&&<div className="field wide"><small>原始构思、商品与研究依据保持不变。生成后先比较，由你决定是否使用新版本。</small></div>}
        {!rewrite&&<>
        <Field label="目标客户">
          <Select aria="目标客户" value={audience} options={[['','继承企业目标客户'],...audiences,['custom','自定义客户']]} onChange={v=>{
            customize(v==='custom');patch({audience:v==='custom'?'':v})
          }}/>
          {custom&&<input className="control" aria-label="自定义客户" required maxLength={60} value={r.audience} placeholder="例如，偏爱特殊排列的老玩家" onChange={e=>patch({audience:e.target.value})}/>}
        </Field>
        <Field label="营销目的"><Select aria="营销目的" value={r.purpose} onChange={purpose=>patch({purpose})} options={[['','不指定'],...purposes]}/></Field>
        {Object.hasOwn(audienceFocus,r.audience)&&<div className="field wide"><small>研究时会考虑　{audienceFocus[r.audience]}</small></div>}
        {canWeb&&<>
          {web&&<Field label="指定研究对象" wide><input className="control" aria-label="指定研究对象" value={r.subject} maxLength={240} onChange={e=>patch({subject:e.target.value})} placeholder="品牌、行业、公开网站或关键词"/></Field>}
          <Field label="时间范围"><Select aria="时间范围" value={r.range} options={timeRanges} onChange={range=>patch({range})}/></Field>
          {r.range==='自定义'&&<>
            <Field label="开始日期"><input className="control" aria-label="开始日期" type="date" value={r.from} onChange={e=>patch({from:e.target.value})} required/></Field>
            <Field label="结束日期"><input className="control" aria-label="结束日期" type="date" min={r.from} value={r.to} onChange={e=>patch({to:e.target.value})} required/></Field>
          </>}
        </>}
        <Field label="商品关联"><Select aria="商品关联" disabled={r.mode==='商品特征'} value={r.product} options={continuous?productModes.filter(m=>m!=='结合商品库'):productModes} onChange={product=>patch({product})}/></Field>
        <Field label="创新程度"><Select aria="创新程度" value={r.novelty} options={noveltyLevels} onChange={novelty=>patch({novelty})}/></Field>
        </>}
        <Field label="补充要求" wide><textarea rows={3} aria-label="补充要求" className="control" maxLength={800} value={r.focus} onChange={e=>patch({focus:e.target.value})} placeholder={web?'希望参考哪些做法？请勿填写客户隐私和内部报价。':'可指定标价范围、传播角度或希望避开的方向。'}/></Field>
      </div>
      {!rewrite&&<details className="idea-disclosure"><summary>创意分类 · {r.categories.length?'已选 '+r.categories.length+' 项':'不限'}<ChevronDown size={15}/></summary>
        <Choose items={categoriesFor(s.ideaConfig[0]?.custom)} selected={r.categories} onChange={categories=>patch({categories})}/>
      </details>}
      <ModelField model={model} depth={r.depth} onChange={()=>agree(false)}/>
      <Limits depth={r.depth} budget={r.budget} change={patch} daily={continuous}/>
      {canWeb&&<details className="idea-disclosure">
        <summary>搜索与阅读单价 · ¥{money(r.searchRate)} / ¥{money(r.fetchRate)}<ChevronDown size={15}/></summary>
        <div className="form-grid">{([['searchRate','每次搜索单价'],['fetchRate','每页阅读单价']] as const).map(([k,t])=>
          <Field key={k} label={t+'（元）'}><input type="number" className="control" step="0.0001" min="0.005" required max="10000" aria-label={t} value={r[k]||''} onChange={e=>patch({[k]:Number(e.target.value)})}/></Field>
        )}</div>
      </details>}
      {canWeb&&!ok&&model.execution&&<Note tone="warn">搜索与阅读单价须各不少于 ¥0.005，预算须覆盖一次搜索和阅读。</Note>}
      <Note tone="warn">所选模型将处理任务要求、企业信息、脱敏商品特征、创意摘要和相关反馈。请勿填写隐私或内部信息。{canWeb&&<>每轮最多搜索 {limits.rounds} 次、阅读 {limits.reads} 页。检索词和入选网址由 DeepSeek 或授权浏览器处理。</>} 预估费用以实际账单为准。</Note>
    </div>
  </Drawer>
}

function JobStatus({job}:{job:IdeaJob}){
  return <Label tone={job.status==='failed'?'red':activeJob(job)?'blue':job.status==='done'?'green':'gray'} dot>{jobLabels[job.status]}</Label>
}
function brief(j:IdeaJob){
  return [j.request.audience||'客户不限',j.request.purpose,j.request.subject||j.request.focus].filter(Boolean).join(' · ')
}
export function IdeaTasks(){
  const {state:s,show}=useApp()
  const [status,choose]=useState('all')
  const list=s.ideaJobs.filter(j=>status==='all'||(status==='active'?activeJob(j):j.status===status))
  const {rows,pager}=usePage(list,12,status)
  return <section className="box idea-tasks">
    <div className="row-between wrap"><h2>研究任务 <small>{s.ideaJobs.length}</small></h2><Select value={status} aria="任务筛选" options={[['all','全部状态'],['active','进行中'],['done','已完成'],['failed','失败'],['cancelled','已终止']]} onChange={choose}/></div>
    {rows.map(j=><button key={j.id} className="idea-task-row" onClick={()=>show({type:'ideaTask',id:j.id})}>
      <span className={'dept-icon '+(j.request.channel==='web'?'tone-blue':'tone-purple')}>{j.request.channel==='web'?<Globe2 size={18}/>:<Sparkles size={18}/>}</span>
      <div className="grow"><strong>{j.supply?'持续供给 · 第 '+j.supply.round+' 轮 · '+(j.supply.strategy||'规划'):j.request.mode} {j.scheduleId&&<Label>定时</Label>}</strong><small className="ellipsis">{brief(j)}</small></div>
      <div className="idea-task-meta"><span>{activeJob(j)?j.step:j.revision?j.revision.appliedAt?'已采用':'查看改写对照':'新增 '+j.resultIds.length+' 条'}</span><small>{stamp(j.createdAt)}</small></div>
      <JobStatus job={j}/><ChevronRight size={16}/>
    </button>)}
    {!rows.length&&<Empty icon={FileSearch} title={status==='all'?'还没有研究任务':'暂无匹配任务'} detail="在这里查看研究进度、真实来源、过滤原因和费用。"/>}
    {pager}
  </section>
}
export function IdeaSchedules(){
  const {state:s,show,act,confirm,toast}=useApp()
  const current=s.ideaSchedules.find(p=>p.supply&&p.enabled)
  const remove=(p:IdeaSchedule)=>confirm('删除定时研究？','将停止「'+p.title+'」，保留已有任务记录和创意。',async()=>{
    await act('deleteIdeaSchedule',{id:p.id,updatedAt:p.updatedAt})
    toast('已删除定时研究')
  },true)
  return <section className="box padded stack idea-schedules">
    <div className="row-between wrap"><h2>定时研究 <small>{s.ideaSchedules.filter(p=>p.enabled).length} 个启用中</small></h2>
      <div className="wrap"><Button onClick={()=>show({type:'ideaRun',key:'supply',ideaRequest:current?.request,supply:current?.supply})}>运行今日供给</Button>
      <Button icon={Sparkles} variant="soft" onClick={()=>show({type:'ideaSchedule',key:'supply',id:current?.id})}>{current?'编辑供给计划':'持续创意供给'}</Button>
      <Button icon={Plus} onClick={()=>show({type:'ideaSchedule'})}>新增定时研究</Button></div></div>
    <small>按北京时间运行，需保持工作台服务开启。错过多个周期时仅补跑最近一轮。</small>
    {s.ideaSchedules.map(p=><div key={p.id} className="idea-schedule-row">
      <div className="grow">
        <div className="wrap"><strong>{p.title}</strong><Label tone={p.enabled?'green':'gray'} dot>{p.enabled?'已启用':'未启用'}</Label></div>
        <span>{showDays(p.weekdays)} {p.time} · {p.supply?'持续创意供给 · 目标 '+p.supply.goal+' 条 · 最多 '+p.supply.maxRounds+' 轮':p.request.mode} · {p.request.audience||'自主判断客群'} · {p.review?'待确认':'自动收录'}</span>
        <small>{p.request.execution?connections[p.request.execution.profile]+' · ':''}{p.enabled?'下次 '+stamp(p.nextAt):'暂停执行'}{p.request.budget?(p.supply?' · 每日上限 ¥':' · 每次预算 ¥')+money(p.request.budget):''}</small>
      </div>
      <div className="wrap">
        {p.lastJob&&<Button variant="text" onClick={()=>show({type:'ideaTask',id:p.lastJob})}>上次任务</Button>}
        {p.enabled&&<Button variant="ghost" onClick={()=>void act('ideaSchedule',{id:p.id,updatedAt:p.updatedAt,fields:{...p,enabled:false}}).then(()=>toast('已停用定时研究')).catch(e=>toast(e.message,'error'))}>停用</Button>}
        <Button onClick={()=>show({type:'ideaSchedule',id:p.id})}>编辑</Button>
        <Button variant="ghost" icon={Trash2} aria-label={'删除'+p.title} onClick={()=>remove(p)}/>
      </div>
    </div>)}
    {!s.ideaSchedules.length&&<Empty icon={CalendarClock} title="暂未设置定时研究" detail="可安排每日构思、每周同行研究，或提前寻找营销节点。计划默认关闭。"/>}
  </section>
}
function elapsed(j:IdeaJob,now:number){
  if(!j.startedAt)return '待启动'
  const total=Math.max(0,Math.floor(((j.endedAt||now)-j.startedAt)/1000))
  return total>=60?Math.floor(total/60)+' 分 '+(total%60)+' 秒':total+' 秒'
}
export function IdeaTask({id}:{id:string}){
  const {state:s,refresh,show,confirm,toast}=useApp()
  const summary=s.ideaJobs.find(j=>j.id===id)
  const [detail,set]=useState<IdeaJob>(),[error,warn]=useState(''),[now,tick]=useState(Date.now)
  const ongoing=summary&&activeJob(summary)
  const [reload,update]=useState(0)
  useEffect(()=>{
    const ctrl=new AbortController()
    api<IdeaJob>('ideas/tasks/'+encodeURIComponent(id),undefined,ctrl.signal).then(j=>{set(j);warn('')}).catch(e=>{if(!ctrl.signal.aborted)warn(message(e))})
    return ()=>ctrl.abort()
  },[id,summary?.updatedAt,reload])
  useEffect(()=>{
    if(!ongoing)return
    const timer=setInterval(()=>tick(Date.now()),1000)
    return ()=>clearInterval(timer)
  },[ongoing])
  const job=detail?.id===id&&(!summary||detail.updatedAt>=summary.updatedAt)?detail:summary
  const retry=<Button variant="text" icon={RefreshCw} onClick={()=>update(x=>x+1)}>刷新记录</Button>
  if(!job)return <Drawer title="研究任务"><ErrorText text={error}/>{error?retry:<small>正在读取任务…</small>}</Drawer>
  const r=job.request,trace=job.trace
  const stop=()=>confirm('终止研究？','终止后不会写入本轮候选。已发出的外部请求可能计费。',async()=>{
    await api('ideas/stop',{id});await refresh();update(v=>v+1);toast('已终止任务')
  },true)
  const again=(more=false)=>show({type:'ideaRun',id:job.id,key:job.supply?'supply':more?'continue':'retry',ideaRequest:{...job.supply?.template||r},supply:job.supply?.policy})
  return <Drawer title="研究任务详情" size="large" className="idea-modal" sub={job.request.mode+' · '+stamp(job.createdAt)+' · '+author(s,job.creator)}
    footer={<>{retry}<div className="footer-right">{activeJob(job)?<Button variant="danger" icon={Square} onClick={stop}>终止任务</Button>:<>
      {job.supply?<Button onClick={()=>again()}>继续今日供给</Button>:<><Button icon={RotateCcw} onClick={()=>again()}>重新运行</Button>
      <Button icon={Sparkles} variant="primary" onClick={()=>again(true)}>继续研究</Button></>}
    </>}</div></>}>
    <div className="stack idea-report">
      <div className="row-between wrap"><div className="inline"><JobStatus job={job}/><strong>{job.step}</strong>{activeJob(job)&&<LoaderCircle size={15} className="spin"/>}</div><small><Clock3 size={14}/> {elapsed(job,now)}</small></div>
      <ErrorText text={error||job.error}/>
      <RunSummary job={job}/>
      <RoundReview job={job}/>
      <div className="idea-stats">
        <div><small>新增创意</small><b>{job.resultIds.length} 条</b></div>
        <div><small>搜索 / 读取</small><b>{job.searches} / {job.reads} 次</b></div>
        <div><small>输入 / 输出 tokens</small><b>{job.inputTokens} / {job.outputTokens}</b></div>
        <div><small>预估费用</small><b>{!job.searches&&r.provider==='local'?'历史记录':'¥'+money(job.estimate)}</b></div>
      </div>
      {(r.channel==='web'||r.provider==='deepseek')&&<small>{job.run?.profile==='chatgpt'?'模型消耗订阅额度':'模型预估 ¥'+money(job.modelCost||0)} · 检索及阅读预估 ¥{money(Math.max(0,job.estimate-(job.modelCost||0)))}{r.budget?' · 预算 ¥'+money(r.budget):''}。按调用预估，实际以服务账单为准。</small>}
      <details className="idea-disclosure"><summary>任务要求 · {job.model}<ChevronDown size={15}/></summary>
        <p>{[r.audience||'继承企业目标客户',r.purpose||'AI 判断目的',r.product,r.novelty,r.count?r.count+' 条':'AI 判断数量',...r.categories].join(' · ')}</p>
        {r.channel==='web'&&<p>{[r.depth,r.range,r.from,r.to,r.subject].filter(Boolean).join(' · ')}</p>}
        {r.focus&&<p className="prose">{r.focus}</p>}
        {requestParents(r).map(id=><Button key={id} variant="text" onClick={()=>show({type:'asset',id})}>母题 · {s.assets.find(a=>a.id===id)?.title||'已移除'}</Button>)}
        {job.previousId&&<Button variant="text" onClick={()=>show({type:'ideaTask',id:job.previousId})}>查看上次研究</Button>}
      </details>
      {!!trace?.saved.length&&<section className="idea-reading"><h3>研究成果</h3>{trace.saved.map(row=>{
        const item=s.assets.find(a=>a.id===row.id)
        return <button className="outline-row" key={row.id} disabled={!item} onClick={()=>show({type:'asset',id:row.id})}>
          <Lightbulb size={18}/><span className="grow">{row.title}<small className="idea-block">{item?row.reason:'创意已移除'}</small></span><ChevronRight size={16}/>
        </button>
      })}</section>}
      {trace?.pending?.map((hint,i)=><Note key={i}>{hint}</Note>)}
      {!job.supply&&!job.revision&&job.status==='done'&&!job.resultIds.length&&!trace?.pending?.length&&<Note>本次没有保留新创意，请查看过滤与执行记录。</Note>}
      {!!trace?.candidates?.length&&<details className="idea-disclosure">
        <summary>模型候选与审核 · {trace.candidates.length} 条<ChevronDown size={15}/></summary>
        {trace.candidates.map((row,i)=><div className="idea-source" key={i}>
          <b>{row.title}</b>{row.description&&<p>{row.description}</p>}
          {row.hook&&<p>吸引机制　{row.hook}</p>}{row.value&&<p>商业价值　{row.value}</p>}
          <small>{[row.refs.join('、'),row.audit?'创意 '+row.audit.value+' / 表达 '+row.audit.copy:row.score!=null?row.score+' 分':'',row.grade,row.result].filter(Boolean).join(' · ')}</small>
          {row.reason&&row.reason!==row.result&&<small>{row.reason}</small>}
        </div>)}
      </details>}
      {!!trace?.products?.length&&<details className="idea-disclosure">
        <summary>本次商品样本 · {trace.products.length} 件<ChevronDown size={15}/></summary>
        {trace.products.map(row=><p key={row.ref}><b>{row.ref}</b>　{row.info}</p>)}
      </details>}
      {!!trace?.skipped.length&&<details className="idea-disclosure" open={!job.resultIds.length}><summary>过滤记录 · {trace.skipped.length} 条<ChevronDown size={15}/></summary>
        {trace.skipped.map((item,i)=><div className="idea-skip" key={i}><b>{item.title}</b><span>{item.reason}</span></div>)}
      </details>}
      {!!trace?.pages.length&&<section className="idea-reading"><h3>实际阅读 · {trace.pages.length} 页</h3>
        {trace.pages.map(p=><div key={p.ref} className="idea-source"><a href={p.url} target="_blank" rel="noreferrer">{p.ref} · {p.title} <ArrowUpRight size={14}/></a><small>{new URL(p.url).hostname} · {p.published?.split('T')[0]||'日期未明'} · {stamp(p.accessed)} 阅读</small><p>{p.excerpt}</p></div>)}
      </section>}
      {!!trace?.results.length&&<details className="idea-disclosure"><summary>检索结果 · {trace.results.length} 条<ChevronDown size={15}/></summary>{trace.results.map(p=>
        <div key={p.url} className="idea-source"><a href={p.url} target="_blank" rel="noreferrer">{p.title} <ArrowUpRight size={14}/></a>
          <small>{p.status} · 检索词「{p.query}」</small><p>{p.snippet}</p></div>)}</details>}
      {trace&&<section className="idea-reading"><h3>执行记录</h3><div className="idea-timeline">
        {trace.events.map((item,i)=><div key={i}><span>{clock(item.at)}:{String(new Date(item.at).getSeconds()).padStart(2,'0')}</span><div><b>{item.step}</b><p>{item.detail}</p></div></div>)}
      </div></section>}
    </div>
  </Drawer>
}
