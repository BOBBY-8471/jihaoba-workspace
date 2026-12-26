import {ModelField,useExecution,useDefaultsFor} from './Harness'
import {connections,runLimits} from '../shared/harness'
import {useEffect,useState} from 'react'
import {ArrowUpRight,BookOpen,Bot,Check,ChevronDown,ChevronRight,Compass,FileSearch,Globe2,History,Layers3,ListFilter,MessageSquareText,Play,Radar,Settings2,Square,X} from 'lucide-react'
import {activeJob,depths,money,webLimits} from '../shared/creative'
import {blankMarketRequest,customerChecks,customerTypes,decisionCheck,marketBusiness,marketCarriers,marketDefaults,marketDirections,marketLimits,allowHypotheses,marketMode,marketModes,marketSkillNames,marketTime,originalOnly,phoneLevels,requestCheck,sourceCount,updatedCategory,webSources} from '../shared/market'
import {marketRequestIssue,policyMessages} from '../shared/customerPolicy'
import {dayKey} from '../shared/model'
import type {MarketContext,MarketPoint,MarketRequest,MarketSettings} from '../shared/market'
import {api,message,useApp,useBusy} from './context'
import {Button,Choose,ErrorText,Field,Label,Note,SectionHead,Segmented,Select,Toggle} from './ui'
import {ApiConnection,useConnection} from './IdeaTasks'

const modes=[
  {Icon:Compass,description:'结合企业和研究记录自主选题'},
  {Icon:ListFilter,description:'按客群、预算或地区设定范围'},
  {Icon:MessageSquareText,description:'用自己的话提出研究问题'}
]
const examples=[
  ['日常成交','预算 2 万元左右，刚创业的中小企业主在什么情况下愿意换一个好记的商务手机号？'],
  ['纪念礼赠','公司成立十周年，什么样的经历会让创业者想为自己选一个有纪念意义的手机靓号？'],
  ['圈层认同','商会里越来越多同行在用靓号，什么情况下会让原本没想过换号的老板开始看号？'],
  ['事业发展','公司刚扩张、开始接触更大的客户，什么事会促使创始人考虑添一个商务号码？'],
  ['价值异议','大家都在加微信，为什么还有人愿意花高价买一个手机号？哪些人最终放弃了？'],
  ['存量升级','已经拥有五连号的人会为什么再次加价？请比较号段、归属地、整体排列和连号等级。'],
  ['低调审美','不想太张扬的商务人士，为什么仍愿为一个内行能看出门道的号码付费？'],
  ['大额交易','购买几十万元的手机号码时，什么样的付款与过户安排会影响客户的交易决定？']
]
function numeric(s:string){return s===''?null:Number(s)}
export function AudienceInput({value,change,maxLength=100}:{value:string;change:(v:string)=>void;maxLength?:number}){
  return <Field label="客户群体"><input aria-label="客户群体" className="control" value={value} maxLength={maxLength} onChange={e=>change(e.target.value)} list="mk-audiences" placeholder="选择或输入客户群体"/>
    <datalist id="mk-audiences">{customerTypes.map(v=><option key={v} value={v}/>)}</datalist></Field>
}
function CheckHint({check}:{check:ReturnType<typeof requestCheck>}){
  return <div className="mk-check" aria-live="polite">
    <b>购买决策自检{check.customer&&' · '+check.customer}</b><p>{check.question}</p>
  </div>
}
function ResearchOptions({r,patch,check}:{r:MarketRequest;patch:(fields:Partial<MarketRequest>)=>void;check?:ReturnType<typeof requestCheck>}){
  return <div className="stack mk-options">
    <div className="form-grid">
      <AudienceInput value={r.audience} change={audience=>patch({audience})}/>
      <Field label="研究地区"><input className="control" aria-label="研究地区" maxLength={60} placeholder="全国，或输入省份、城市" value={r.region} onChange={e=>patch({region:e.target.value})}/></Field>
      <Field label="购号预算（元）"><div className="mk-pair">
        <input className="control" aria-label="客户预算下限" placeholder="最低" type="number" min={0} step="any" value={r.min??''} onChange={e=>patch({min:numeric(e.target.value)})}/>
        <span>至</span><input className="control" aria-label="客户预算上限" placeholder="最高" type="number" min={0} step="any" value={r.max??''} onChange={e=>patch({max:numeric(e.target.value)})}/>
      </div></Field>
      <Field label="信息时间"><Select aria="信息时间" value={r.range} options={marketTime} onChange={range=>patch({range,from:'',to:''})}/></Field>
      {r.range==='自定义'&&<>
        <Field label="开始日期"><input type="date" className="control" aria-label="开始日期" value={r.from} required max={r.to} onChange={e=>patch({from:e.target.value})}/></Field>
        <Field label="截止日期"><input type="date" className="control" aria-label="截止日期" value={r.to} required min={r.from} onChange={e=>patch({to:e.target.value})}/></Field>
      </>}
    </div>
    {check&&<CheckHint check={check}/>}
    <Field label="号码等级"><Choose items={phoneLevels} selected={r.levels} onChange={levels=>patch({levels})}/></Field>
    <Field label="运营商"><Choose items={marketCarriers} selected={r.carriers} onChange={carriers=>patch({carriers})}/></Field>
    <Field label="搜索来源" hint="不选时，由研究员自行选择公开来源。"><Choose items={webSources} selected={r.channels} onChange={channels=>patch({channels})}/></Field>
  </div>
}
type RunOptions=Omit<MarketSettings,'webEnabled'>
function RunFields({r,change,leads,webOnly}:{r:RunOptions;webOnly?:boolean;change:(partial:Partial<RunOptions>)=>void;leads?:React.ReactNode}){
  const limit=webLimits[r.depth]
  return <>
    {!webOnly&&<><Field label="研究深度" hint={'最多 '+limit.rounds+' 轮搜索 · 阅读 '+limit.reads+' 页 · '+runLimits[r.depth].minutes+' 分钟'}>
      <Segmented items={depths.map(d=>[d,d] as const)} value={r.depth} onChange={depth=>change({depth})}/>
    </Field>
    {leads}
    <Field label="本次费用上限（元）" hint="按预估费用控制，实际以服务账单为准。">
      <input type="number" className="control" aria-label="本次费用上限" min={.0001} max={10000} step={.0001} required value={r.budget||''} onChange={e=>change({budget:Number(e.target.value)})}/>
    </Field></>}
    <details className="mk-fold" open={webOnly}><summary>搜索与阅读单价<ChevronDown size={15}/></summary>
      <div className="form-grid">
        <Field label="每次搜索（元）"><input type="number" aria-label="每次搜索" className="control" min={.005} max={10000} step={.0001} value={r.searchRate||''} onChange={e=>change({searchRate:Number(e.target.value)})}/></Field>
        <Field label="每次阅读（元）"><input type="number" aria-label="每次阅读" className="control" min={.005} max={10000} step={.0001} value={r.fetchRate||''} onChange={e=>change({fetchRate:Number(e.target.value)})}/></Field>
      </div>
      <small>本次检索与阅读最多预估 ¥{money(r.searchRate*limit.rounds+r.fetchRate*limit.reads)}。模型调用按所选连接计费。</small>
    </details>
  </>
}
export function Connection({conn}:{conn:ReturnType<typeof useConnection>}){
  const {state:s}=useApp(),{content,tools,recheck}=conn
  return <div className="mk-connection">
    <h3><Globe2 size={16}/> 网页搜索与阅读</h3>
    {content}
    {tools&&(tools.source==='未配置'||tools.temporary)&&(s.space==='demo'&&s.companyExists?<Note tone="warn">请切换到正式空间使用联网研究。</Note>:
      <ApiConnection temporary={!!tools.temporary} recheck={recheck}/>)}
  </div>
}
function buildSeed(seed:MarketPoint,settings:MarketSettings):MarketRequest{
  return {...blankMarketRequest(settings),mode:'自定义研究',depth:'深度',seedId:seed.id,
    focus:'深入研究「'+seed.title+'」。'+(seed.next||'寻找独立原文，核对这一购买障碍和使用场景是否有依据。')}
}
export function MarketResearch(){
  const {state:s,query,go,show,refresh}=useApp(),task=useBusy()
  const defaults=useDefaultsFor('market')
  const config=s.marketConfig[0],settings={...config.settings,depth:defaults.depth,budget:defaults.budget}
  const old=s.marketJobs.find(j=>!j.restricted&&j.id===query.get('rerun'))
  const seed=s.marketPoints.find(p=>p.id===(old?.request.seedId||query.get('seed')))
  const [r,set]=useState<MarketRequest>(()=>old?{...old.request,includeHypotheses:old.request.includeHypotheses??true,mode:marketMode(old.request),provider:'deepseek',seedId:s.marketPoints.some(p=>p.id===old.request.seedId)?old.request.seedId:'',
    categories:[...new Set(old.request.categories.map(c=>old.version===2?c:updatedCategory(c)))].filter(c=>config.groups.some(g=>g.name===c))}:seed?buildSeed(seed,settings):blankMarketRequest(settings))
  const [paid,agree]=useState(false),conn=useConnection(true)
  const model=useExecution(old?.request.execution?.profile||defaults.profile,true)
  useEffect(()=>agree(false),[model.execution?.signature])
  const connected={...conn,recheck:()=>{agree(false);conn.recheck();model.recheck()}}
  const invalid=!model.execution||!conn.ok||r.budget<r.searchRate+r.fetchRate-1e-8||r.budget>10000||r.fetchRate<.005||r.searchRate<.005
  const working=s.marketJobs.find(activeJob)
  const agent=s.agents.find(a=>a.id==='insight-planner')
  const patch=(fields:Partial<MarketRequest>)=>{set(prev=>({...prev,...fields}));agree(false)}
  const custom=r.mode==='自定义研究',guided=r.mode==='指定方向研究'
  const check=requestCheck(r,seed)
  const allow=allowHypotheses(r),issue=marketRequestIssue(r)
  const today=s.marketPoints.filter(p=>!p.archived&&!p.ignored&&p.origin!=='演示示例'&&dayKey(p.createdAt)===dayKey(s.now))
  const unavailable=!settings.webEnabled||!agent?.enabled||marketSkillNames.some(n=>!s.skills.some(k=>k.title===n&&k.enabled&&agent.skills.includes(k.id)))
  const start=()=>task.run(async()=>{
    const {id}=await api<{id:string}>('market/run',{request:{...r,execution:model.execution},paid,previousId:old?.id})
    agree(false);await refresh();show({type:'marketTask',id})
  })
  const chooseMode=(mode:MarketRequest['mode'])=>{
    const {provider,depth,budget,searchRate,fetchRate,includeHypotheses}=r
    patch({...blankMarketRequest(settings),provider,depth,budget,searchRate,fetchRate,includeHypotheses,mode})
  }
  return <div className="mk-split">
    <div className="stack">
      <section className="box mk-panel">
        <SectionHead title="研究方式"/>
        <div className="mk-modes">{marketModes.map((mode,i)=>{
          const {Icon,description}=modes[i]
          return <button type="button" key={mode} aria-pressed={mode===r.mode} onClick={()=>{if(r.mode!==mode)chooseMode(mode)}}>
            <Icon size={21}/><b>{mode}</b><small>{description}</small>{mode===r.mode&&<Check size={16}/>}
          </button>
        })}</div>
        {old&&<Note>{!custom&&!guided?'本次将根据最新研究记录重新选题。':old.request.mode!==marketMode(old.request)?'上次填写过研究要求，已按指定条件载入。切回自主探索会清空这些要求。':'已载入上次的研究条件，可调整后重新运行。'}</Note>}
        {seed&&r.seedId&&<div className="mk-seed"><FileSearch size={20}/><div className="grow"><small>深入研究 · 已有 {sourceCount(seed)} 个来源</small><b>{seed.title}</b></div>
          <button type="button" aria-label="移除深入研究对象" onClick={()=>patch({seedId:'',focus:''})}><X size={16}/></button></div>}
        {guided&&<>
          <Field label="研究分类" hint="均为可选，多选会同时作为研究方向。"><Choose items={config.groups.map(g=>g.name)} selected={r.categories} onChange={categories=>patch({categories})}/></Field>
          <ResearchOptions r={r} patch={patch} check={check}/>
        </>}
        {!custom&&!guided&&<><div className="mk-flow">
          <h3>自主研究重点</h3>
          {[
            ['自主选题','结合企业业务、商品结构、客户群体和 '+s.marketPoints.filter(p=>!p.ignored&&!p.archived&&p.origin!=='演示示例').length+' 条已有需求，兼顾日常成交和低频高价值需求。'],
            ['联网寻找依据','查找买家经历与公开交易，也可参考腕表、白酒、豪车等高端消费研究。跨行业推理只作为待验证假设。'],
            ['购买决策自检',decisionCheck]
          ].map(([t,d],i)=><div key={t}><span>{i+1}</span><div><b>{t}</b><p>{d}</p></div></div>)}
        </div>
        <details className="mk-fold">
          <summary>成交与经营重点 · 六类客群自检<ChevronDown size={16}/></summary>
          <p>{marketBusiness}</p>
          <p>下列问题中的金额仅供参考。研究时优先采用你指定的预算和场景。</p>
          <div className="mk-background mk-checks">{customerChecks.map(([name,question])=>
            <div key={name}><b>{name}</b><p>{question}</p></div>)}</div>
        </details>
        <details className="mk-fold">
          <summary>九个研究方向 · 购买动机与升级占 75%<ChevronDown size={16}/></summary>
          <p>这是长期探索比例。研究员根据近期研究、需求覆盖和公开信息自行选择本次问题。指定任务按你的要求研究。</p>
          <div className="mk-weights">{marketDirections.map(d=><div key={d.name}>
            <Label tone={d.priority==='S'?'green':'gray'}>{d.priority}</Label><span>{d.name}</span><b>{d.weight}%</b>
          </div>)}</div>
        </details></>}
        {(custom||guided)&&<Field label={custom?'研究问题':'补充要求'} required={custom} hint={r.focus.length+' / 1000 · 请勿填写客户隐私或完整号码。'}>
          <textarea className="control" aria-label={custom?'研究问题':'补充要求'} maxLength={1000} value={r.focus} rows={custom?5:3}
            onChange={e=>patch({focus:e.target.value})} placeholder={custom?'例如，创业者在成为行业协会负责人后，会重新考虑自己的商务号码吗？':'可留空，或说明希望重点了解的情况'}/>
        </Field>}
        {custom&&<div className="choices">{examples.map(([title,value])=><button key={title} type="button" onClick={()=>patch({focus:value})}>{title}</button>)}</div>}
        {custom&&<details className="mk-fold"><summary>指定研究条件（可选）<ChevronDown size={16}/></summary><ResearchOptions r={r} patch={patch}/></details>}
        {custom&&<CheckHint check={check}/>}
      </section>
    </div>
    <section className="box mk-panel mk-config">
      <SectionHead title="本次设置"><Button variant="text" icon={Settings2} onClick={()=>go('settings',{tab:'ai'})}>AI 执行设置</Button></SectionHead>
      <ModelField model={model} depth={r.depth} onChange={()=>agree(false)}/>
      <RunFields r={r} change={patch} leads={<div className="mk-output">
        <div className="row-between"><strong>允许独立推演 AI 假设</strong>
          <Toggle label="允许独立推演 AI 假设" value={allow} disabled={originalOnly(r)} onChange={includeHypotheses=>patch({includeHypotheses})}/>
        </div>
        <p aria-live="polite"><b>本次最多 {marketLimits[r.depth]} 条候选。</b> {allow?<>只收录有新信息的需求或依据，无原文的假设标为待验证。</>:
          originalOnly(r)?'已按研究要求限定为有原文的线索。':'仅收录有原文依据的线索，可能没有新增。'}</p>
        <small>今日新增 {today.length} 条 · 其中 AI 假设 {today.filter(p=>p.origin==='AI 假设').length} 条</small>
      </div>}/>
      <Connection conn={connected}/>
      {s.space==='demo'&&<small>演示空间使用样例库存。联网时会实际检索公开网页，结果只保存在本空间。</small>}
      {unavailable&&<Note tone="warn">岗位、技能或联网已停用，请到「数字员工」中启用。</Note>}
      {issue&&<Note tone="warn">{policyMessages[issue]}</Note>}
      <small>所选模型将处理企业资料、商品概况、研究任务与脱敏历史记录。检索词及入选网址将交由 DeepSeek 或授权浏览器处理。</small>
      {invalid&&model.execution&&conn.ok&&<Note tone="warn">搜索和阅读单价各不低于 ¥0.005，预算需覆盖两者，最高 ¥10000。</Note>}
      <label className="mk-consent"><input type="checkbox" disabled={!!issue||invalid||unavailable} checked={paid} onChange={e=>agree(e.target.checked)}/>同意使用 {connections[model.profile]} 及联网服务，按本次预算运行{allow?'，含假设推演和复核':'，含复核'}</label>
      <ErrorText text={task.error}/>
      {working?<Button icon={History} onClick={()=>show({type:'marketTask',id:working.id})}>查看正在运行的任务</Button>:
        <Button icon={Play} variant="primary" busy={task.busy} disabled={!!issue||!paid||invalid||unavailable||custom&&!r.focus.trim()||!r.budget||!r.searchRate||!r.fetchRate} onClick={start}>开始研究</Button>}
    </section>
  </div>
}

export function Background({context:c}:{context:MarketContext}){
  return <div className="mk-background">
    {[
      ['企业业务',c.enterprise],['客户假设',c.customers],['研究原则',c.principles],['商品概况',c.inventory],
      ...(c.business?[['成交与战略',c.business]]:[]),
      ...(c.customerCoverage?[['客群覆盖',c.customerCoverage.join(' · ')+'。仅统计已识别客群的在库需求，不代表客户人数或成交占比。']]:[]),
      ...(c.priorities?[['自主研究分配',c.priorities.map(p=>p.name+' · 目标 '+p.weight+'% · 近期 '+p.runs+' 次').join('\n')]]:[]),
      ...(c.distribution?[['全库覆盖',c.distribution.join('\n')]]:[]),
      ...(c.recentPlans?.length?[['近期选题',c.recentPlans.join('\n')]]:[]),
      ['需求分布',c.coverage.join(' · ')],['近期需求',c.recent.join('、')||'尚无历史需求'],['近期检索词',c.recentSearches?.join('、')||'尚无检索记录'],
      ['岗位要求',c.instructions],['研究技能',c.skills.join('\n')]
    ].map(([key,value])=><div key={key}><b>{key}</b><p>{value}</p></div>)}
  </div>
}
export function MarketAgent(){
  const {state:s,show,go,act,toast,refresh}=useApp()
  const agent=s.agents.find(a=>a.id==='insight-planner')!
  const [config]=useState(s.marketConfig[0]),[at]=useState(agent.updatedAt)
  const defaults=useDefaultsFor('market')
  const [settings,set]=useState({...config.settings||marketDefaults,depth:defaults.depth,budget:defaults.budget})
  const [enabled,toggle]=useState(agent.enabled),[instructions,edit]=useState(agent.instructions)
  const conn=useConnection(true),task=useBusy()
  const [preview,update]=useState<MarketContext>(),[error,warn]=useState('')
  const running=s.marketJobs.find(activeJob),last=running||s.marketJobs[0]
  const knowledge=s.knowledge[0]?.updatedAt
  useEffect(()=>{
    const ctrl=new AbortController()
    api<MarketContext>('market/context',undefined,ctrl.signal).then(c=>{update(c);warn('')}).catch(e=>{if(!ctrl.signal.aborted)warn(message(e))})
    return ()=>ctrl.abort()
  },[agent.updatedAt,knowledge,s.marketConfig[0].updatedAt,s.marketPoints.length,s.marketJobs[0]?.endedAt,s.assets.length,s.skills.map(k=>k.version).join(',')])
  const change=(v:Partial<MarketSettings>)=>set(o=>({...o,...v}))
  const save=()=>task.run(async()=>{
    await act('marketSettings',{updatedAt:config.updatedAt,agentAt:at,settings,instructions,enabled})
    toast('市场研究设置已保存')
    go('insight',{tab:'agent',v:String(Date.now())})
  })
  const stop=()=>task.run(async()=>{
    await api('market/stop',{id:running!.id});await refresh();toast('研究已停止')
  })
  return <div className="mk-split">
    <div className="stack">
      <section className="box mk-panel">
        <div className="mk-profile"><span className="dept-icon tone-blue"><Bot size={24}/></span><div className="grow"><h2>{agent.title}</h2><small>市场需求部 · {agent.output}</small></div>
          <label className="inline"><Toggle value={enabled} onChange={toggle} label="启用研究员"/>{enabled?'已启用':'已停用'}</label></div>
        <Field label="系统提示词" hint="修改后点击保存。联网正文作为研究资料，提炼结果须遵循统一的字段要求。">
          <textarea className="control" aria-label="系统提示词" rows={5} value={instructions} maxLength={4000} onChange={e=>edit(e.target.value)}/>
        </Field>
        <div><SectionHead title="研究技能"><Button variant="text" icon={Settings2} onClick={()=>show({type:'agent',id:agent.id})}>岗位设置</Button></SectionHead>
          <div className="mk-skills">{marketSkillNames.map(title=>{
            const k=s.skills.find(skill=>skill.title===title),on=k?.enabled&&agent.skills.includes(k.id)
            return <button type="button" key={title} disabled={!k} onClick={()=>show({type:'skill',id:k?.id})}>
              <Layers3 size={16}/><b className="grow">{title}</b><Label tone={on?'green':'gray'}>{on?'已启用':'未启用'}</Label><ChevronRight size={15}/>
            </button>
          })}</div>
        </div>
        <details className="mk-fold">
          <summary>查看企业背景与历史需求<ChevronDown size={16}/></summary>
          {preview&&<Background context={preview}/>}<ErrorText text={error}/>
          <Button icon={BookOpen} onClick={()=>show({type:'knowledge',key:'market'})}>编辑企业知识</Button>
        </details>
      </section>
      <section className="box mk-panel">
        <SectionHead title="调试窗口">
          {running?<Button icon={Square} variant="danger" onClick={stop}>停止研究</Button>:
            <Button icon={Play} onClick={()=>go('insight',{tab:'research'})}>发起研究</Button>}
        </SectionHead>
        {last?<button type="button" className="outline-row" onClick={()=>show({type:'marketTask',id:last.id})}>
          <Radar size={18}/><div className="grow"><b>{last.title}</b><small className="mk-block">{last.step} · 搜索 {last.searches} 次 · 有效原文 {last.pages} 页</small></div>
          查看过程<ArrowUpRight size={16}/>
        </button>:<p className="prose">尚未运行研究。发起后可以查看实际的检索词、阅读结果、提炼依据和入库记录。</p>}
      </section>
    </div>
    <section className="box mk-panel mk-config">
      <SectionHead title="默认研究设置"/>
      <div className="row-between"><strong>Harness 联网搜索</strong><Toggle label="启用联网搜索" value={settings.webEnabled} onChange={webEnabled=>change({webEnabled})}/></div>
      <div className="hx-report">
        <strong>{connections[defaults.profile]} · {defaults.depth} · ¥{money(defaults.budget)}</strong>
        <Button variant="text" icon={Settings2} onClick={()=>go('settings',{tab:'ai'})}>调整模型、深度与预算</Button>
      </div>
      <RunFields r={settings} change={change} webOnly/>
      <Connection conn={conn}/>
      <ErrorText text={task.error}/>
      <Button variant="primary" busy={task.busy} disabled={!instructions.trim()||settings.searchRate<.005||settings.fetchRate<.005} onClick={save}>保存研究设置</Button>
    </section>
  </div>
}
