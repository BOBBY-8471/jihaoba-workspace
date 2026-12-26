import {useState} from 'react'
import {ArrowUpRight,ChevronDown,ChevronRight,FilePenLine,History,Merge,Radar} from 'lucide-react'
import {author,stamp} from '../shared/model'
import {budgetBands,emptyMarketFields,evidenceTypes,factors,marketCarriers,marketCheck,marketScore,phoneLevels,previousFactors,publication,purchaseStages,scoringPrinciple,sourceCount,webSources} from '../shared/market'
import type {MarketFields,MarketPoint,Rating} from '../shared/market'
import {useApp,useBusy} from './context'
import type {Panel} from './context'
import {Button,Choose,Drawer,Empty,Field,Label,Note,SearchBox,Segmented,Select,SubmitBar,Toggle} from './ui'
import {canEditPoint,evidenceBrief,Favorite,PointMenu,PointScore,PointTrust,PointVoice,usePointActions} from './Market'
import {MarketTask} from './MarketRecords'
import {AudienceInput} from './MarketResearch'

export function MarketDialog({m}:{m:Panel}){
  const {state:s}=useApp()
  if(m.type==='marketTask')return <MarketTask id={m.id!}/>
  if(m.type==='marketCategories')return <MarketCategories/>
  const point=s.marketPoints.find(p=>p.id===m.id)
  if(!point&&m.id)return <Drawer title="市场需求"><Empty title="这条需求已被合并或删除"/></Drawer>
  if(m.type==='marketForm')return <PointForm point={point}/>
  if(m.type==='marketMerge')return <MergePoint point={point!}/>
  return <PointDetail p={point!} initial={m.key}/>
}
const parts=[
  ['audience','目标客户'],['scene','需求触发场景'],['cause','深层购买动机'],['pain','购买决策障碍'],['need','具体诉求'],['decision','购买决策自检'],['fit','业务关联'],['next','待验证方向']
] as const
function Ratings({point}:{point:MarketPoint}){
  const {ratings,adjusted}=point
  const score=marketScore(ratings)
  const oldScore=!!score&&!point.scoring
  const legacy=marketScore(point.previousRatings||[],true)
  return <div className="stack">
    {score?<div className="mk-grade"><strong>{score.grade}</strong><div><h2>{score.score} 分 · {['核心商业需求','高价值市场需求','常规市场需求','潜在市场需求','低匹配需求']['SABCD'.indexOf(score.grade)]}</h2><small>{adjusted?'人工评分':'AI 评估'} · 系统按六项权重计算，证据可信度单独显示。</small></div></div>:
      <Empty title="尚未评分" detail="编辑需求可以填写六项分数与判断依据。"/>}
    {point.review&&<Note><b>{point.review.kind} · 研究新颖性 {point.review.novelty} · 营销可用性 {point.review.usability}</b>
      <p>{point.review.reason}</p><small>综合推荐按商业价值 60%、研究新颖性 20%、营销可用性 20% 排序。未复核的旧卡沿用原商业分。</small></Note>}
    {oldScore&&<small>保留调整前的评分和理由。新研究与重新评分会按客群、成交机会和资源承接能力判断。</small>}
    <details className="mk-fold"><summary>查看当前评分标准<ChevronDown size={16}/></summary>
      <p>{scoringPrinciple}</p>
      {factors.map(([name,weight,guide])=><p key={name}><b>{name} · {weight}%</b>　{guide}</p>)}
    </details>
    {ratings.map(({points,reason},i)=><div key={i} className="mk-rating">
      <div className="row-between"><b>{oldScore&&i===2?'高客单价决策影响':factors[i][0]} <small>权重 {factors[i][1]}%</small></b><b>{points} 分</b></div>
      <div className="mk-bar"><i style={{width:points+'%'}}/></div>
      <p>{reason||'尚未补充理由'}</p>
    </div>)}
    {legacy&&<details className="mk-fold"><summary>旧版评分 · {legacy.score} 分 · {point.previousAdjusted?'人工评分':'AI 评估'}<ChevronDown size={16}/></summary>
      <p>旧版计算包含证据强度，保留供回看，不参与当前商业价值排序。</p>
      {point.previousRatings!.map(({points,reason},i)=><p key={i}><b>{previousFactors[i][0]} · {previousFactors[i][1]}% · {points} 分</b>　{reason}</p>)}
    </details>}
  </div>
}
function PointDetail({p,initial}:{p:MarketPoint;initial?:string}){
  const {state:s,show}=useApp(),actions=usePointActions()
  const [tab,select]=useState(initial||'overview')
  const admin=s.view==='admin',jobs=s.marketJobs.filter(j=>p.jobIds.includes(j.id))
  return <Drawer title="需求详情" size="large" className="mk-dialog" sub={p.origin+' · '+author(s,p.creator)+' · '+stamp(p.createdAt)}
    footer={<><div className="inline"><Favorite point={p}/><PointMenu point={p} fitViewport={false}/></div><div className="footer-right">
      {canEditPoint(p,admin,s.me.id)&&<Button icon={FilePenLine} onClick={()=>actions.edit(p)}>编辑需求</Button>}
      {admin&&<Button variant="primary" icon={Radar} onClick={()=>actions.more(p)}>深入研究</Button>}</div></>}>
    <div className="stack">
      <div><h2 className="mk-detail-title">{p.title}</h2><div className="wrap">
        <Label tone="blue">{p.category}</Label>{p.topic&&<Label>{p.topic}</Label>}<Label>{p.discovery}</Label>{p.archived&&<Label>{p.archived}</Label>}
        <PointTrust point={p}/><PointScore point={p}/>{p.review&&<Label>{p.review.kind}</Label>}{p.ignored&&<Label>已忽略</Label>}
      </div></div>
      {p.origin==='演示示例'&&<Note>这是演示空间中的需求示例，未经过联网验证。</Note>}
      {p.origin==='AI 假设'&&<Note>{p.sources.length?'这条线索最初由 AI 推演。后续补充的依据可在「证据来源」核对。':'这条线索由 AI 根据业务场景推演，尚无可核对的原文。可按「待验证方向」核实。'}</Note>}
      {p.archived==='历史服务问题'&&<Note>原始资料涉及日常通信服务，缺少与高价购号决定的直接联系。本条仅供历史回看，不参与核心需求统计。</Note>}
      <Segmented style="tabs" items={[['overview','需求概览'],['sources','证据来源 · '+sourceCount(p)],['rating','商业评分']]} value={tab} onChange={select}/>
      {tab==='overview'?<>
        <div className="wrap">{[p.stage,p.band,p.region,...p.levels,...p.carriers].filter(Boolean).map(v=><Label key={v}>{v}</Label>)}</div>
        {p.voice&&<PointVoice point={p}/>}
        <div className="mk-background">{parts.map(([field,label])=><div key={field}><b>{label}</b><div>
          {field==='decision'&&!p.archived&&<small>{p.decisionQuestion||marketCheck(p).question}</small>}<p>{p[field]||'待补充'}</p>
        </div></div>)}
          <div><b>研究依据</b><div>{p.sources.length?<><p>{evidenceBrief(p)}</p><Button variant="text" onClick={()=>select('sources')}>查看原始依据</Button></>:<p>暂无原始材料，待验证。</p>}</div></div>
        </div>
        {!!p.aliases.length&&<small>合并自 {p.aliases.join('、')}</small>}
      </>:tab==='rating'?<>
        {s.space==='demo'&&p.jobIds.length>0&&<Note>本次研究参考演示空间的样例库存，商业评分仅供试用。</Note>}
        <Ratings point={p}/>
      </>:<>
        <div className="row-between"><strong>{p.sources.length?sourceCount(p)+' 个来源 · '+p.sources.length+' 条依据':'判断依据'}</strong><PointTrust point={p}/></div>
        {!!p.sources.length&&p.discovery==='潜在推理'&&<Note>以下资料用于提出假设，尚不能证明靓号客户有相同的购买动机。模拟独白不属于原文。</Note>}
        {!p.sources.length&&<Empty title="还没有原始依据" detail="可以在编辑中补充经营观察，也可以发起深入研究寻找公开原文。"/>}
        {p.sources.map((v,i)=><article key={i} className="idea-source">
          <div className="wrap"><Label tone="blue">{v.channel}</Label><Label>{v.type}</Label>{v.relation?<Label>{v.relation}</Label>:v.crossIndustry&&<Label tone="orange">跨行业参考</Label>}<small>{v.jobId||v.fromResearch?'联网原文':'人工录入'}</small></div>
          {v.url?<a href={v.url} target="_blank" rel="noreferrer">{v.title} <ArrowUpRight size={15}/></a>:<b>{v.title}</b>}
          <small>{v.url&&new URL(v.url).hostname+' · '}{v.published&&'发布于 '+publication(v.published)+' · '}{stamp(v.accessed)} {v.jobId||v.fromResearch?'阅读':'录入'}</small>
          {v.quote&&<blockquote>{v.quote}</blockquote>}
          {(v.jobId||v.fromResearch)&&v.reason&&<p><b>AI 判断　</b>{v.reason}</p>}
        </article>)}
      </>}
      {admin&&!!jobs.length&&<div className="mk-results"><h3>相关研究记录</h3>{jobs.map(j=>
        <button key={j.id} type="button" className="outline-row" onClick={()=>show({type:'marketTask',id:j.id})}><History size={15}/><span className="grow">{j.title}</span><small>{stamp(j.createdAt)}</small><ChevronRight size={16}/></button>
      )}</div>}
    </div>
  </Drawer>
}
const sourceTypes=[...webSources,'企业真实咨询','经营观察'] as const
function PointForm({point}:{point?:MarketPoint}){
  const {state:s,act,back,toast}=useApp(),busy=useBusy()
  const groups=s.marketConfig[0].groups
  const [old]=useState(point)
  const [form,set]=useState<MarketFields>(()=>{
    const fields=emptyMarketFields(groups[0].name)
    if(!point)return fields
    return Object.fromEntries(Object.keys(fields).map(k=>[k,point[k as keyof MarketFields]])) as MarketFields
  })
  const [source,sourceSet]=useState<{channel:typeof sourceTypes[number];type:typeof evidenceTypes[number];title:string;url:string;quote:string;crossIndustry:boolean}>(
    {channel:'经营观察',type:'潜在需求',title:'',url:'',quote:'',crossIndustry:false})
  const patch=(v:Partial<MarketFields>)=>set(f=>({...f,...v}))
  const [rated,enable]=useState(!!form.ratings.length)
  const [ratings,mark]=useState(form.ratings.length?form.ratings:factors.map(()=>({points:50,reason:''})))
  const update=(i:number,v:Partial<Rating>)=>mark(rows=>rows.map((r,index)=>i===index?{...r,...v}:r))
  const score=marketScore(ratings)
  const save=()=>busy.run(async()=>{
    await act('marketSave',{id:old?.id,updatedAt:old?.updatedAt,fields:{...form,ratings:rated?ratings:[]},source})
    back();toast(old?'需求已更新':'已添加到市场需求库')
  })
  return <Drawer title={old?'编辑需求':'新增需求'} sub="记录客户为什么想买、为什么犹豫，以及什么事会让他改变主意" size="large" className="mk-dialog"
    busy={busy.busy} onSubmit={save} footer={<SubmitBar {...busy} disabled={!form.title.trim()} label={old?'保存修改':'保存需求'}/>}>
    <div className="stack">
      <Field label="需求名称" required><input className="control" autoFocus aria-label="需求名称" required maxLength={100} value={form.title} onChange={e=>patch({title:e.target.value})} placeholder="例如，公司做大了，要不要换掉创业时的普通号码？"/></Field>
      <div className="form-grid">
        <Field label="需求分类"><Select aria="需求分类" value={form.category} options={groups.map(g=>g.name)} onChange={category=>patch({category,topic:''})}/></Field>
        <Field label="二级分类"><input aria-label="二级分类" maxLength={60} className="control" list="mk-subtopics" value={form.topic} onChange={e=>patch({topic:e.target.value})} placeholder="可选择或输入"/>
          <datalist id="mk-subtopics">{groups.find(g=>g.name===form.category)?.topics.map(t=><option key={t} value={t}/>)}</datalist></Field>
        <AudienceInput value={form.audience} change={audience=>patch({audience})} maxLength={140}/>
        <Field label="购买阶段"><Select aria="购买阶段" value={form.stage} options={[['','未知'],...purchaseStages]} onChange={stage=>patch({stage})}/></Field>
      </div>
      <Field label="客户内心独白 · 模拟" hint="用第一人称代拟当时的想法。客户原话请单独填在证据来源中。"><textarea aria-label="客户内心独白" className="control" maxLength={500} rows={3} value={form.voice} onChange={e=>patch({voice:e.target.value})} placeholder="上回商会聚餐，好几个同行都用了连号。我也该换一个吗？"/></Field>
      <Field label="具体诉求"><textarea aria-label="具体诉求" className="control" maxLength={800} rows={3} value={form.need} onChange={e=>patch({need:e.target.value})} placeholder="客户想解决什么问题？"/></Field>
      <div className="form-grid">
        {parts.filter(([field])=>field!=='audience'&&field!=='need').map(([field,label])=><Field key={field} label={label} wide={field==='decision'||field==='next'} hint={field==='decision'?marketCheck(form).question:undefined}>
          <textarea className="control" aria-label={label} maxLength={500} rows={2} value={form[field]} onChange={e=>patch({[field]:e.target.value})}/>
        </Field>)}
      </div>
      <details className="mk-fold"><summary>预算、地区与号码条件<ChevronDown size={16}/></summary>
        <div className="form-grid">
          <Field label="预算区间"><Select aria="预算区间" options={[['','未确认'],...budgetBands]} value={form.band} onChange={band=>patch({band})}/></Field>
          <Field label="地区"><input className="control" aria-label="地区" value={form.region} maxLength={60} onChange={e=>patch({region:e.target.value})}/></Field>
          <Field label="号码等级" wide><Choose items={phoneLevels} selected={form.levels} onChange={levels=>patch({levels})}/></Field>
          <Field label="运营商" wide><Choose items={marketCarriers} selected={form.carriers} onChange={carriers=>patch({carriers})}/></Field>
        </div>
      </details>
      <details className="mk-fold"><summary>补充证据来源{old?.sources.length?' · 已有 '+sourceCount(old)+' 个来源':''}<ChevronDown size={16}/></summary>
        <div className="form-grid">
          <Field label="来源类型"><Select aria="来源类型" value={source.channel} options={sourceTypes} onChange={channel=>sourceSet({...source,channel})}/></Field>
          <Field label="证据类型"><Select aria="证据类型" value={source.type} options={source.crossIndustry?['潜在需求']:evidenceTypes} onChange={type=>sourceSet({...source,type})}/></Field>
          <Field label="跨行业参考" wide hint="其他行业的资料只用于推理。仅有此类依据时，需求保留为待验证。">
            <label className="inline"><input type="checkbox" checked={source.crossIndustry} onChange={e=>sourceSet({...source,crossIndustry:e.target.checked,type:'潜在需求'})}/>来自其他行业或消费心理研究</label>
          </Field>
          <Field label="来源名称"><input className="control" aria-label="来源名称" maxLength={140} value={source.title} onChange={e=>sourceSet({...source,title:e.target.value})}/></Field>
          <Field label="公开链接"><input className="control" type="url" aria-label="公开链接" placeholder="https://" maxLength={1200} value={source.url} onChange={e=>sourceSet({...source,url:e.target.value})}/></Field>
          <Field label="原文或脱敏记录" wide hint="请勿输入联系方式或客户身份信息。没有原文时按待验证假设保存。"><textarea aria-label="原文或脱敏记录" className="control" rows={3} maxLength={1000} value={source.quote} onChange={e=>sourceSet({...source,quote:e.target.value})}/></Field>
        </div>
      </details>
      <details className="mk-fold"><summary>商业评分{rated&&score?' · '+score.grade+' 级 '+score.score+' 分':''}<ChevronDown size={16}/></summary>
        <label className="inline"><Toggle value={rated} onChange={enable} label="启用商业评分"/>记录六项商业评分</label>
        {rated&&<p>{scoringPrinciple}{old?.ratings.length&&!old.scoring?' 仍保留之前的评分，请在重新评分时核对六项理由。':''}</p>}
        {rated&&ratings.map(({points,reason},i)=><div key={i}>
          <div className="mk-rate-field">
            <b>{factors[i][0]} <small>{factors[i][1]}%</small></b>
            <input className="control" type="number" min={0} max={100} step={1} required value={points} onChange={e=>update(i,{points:Number(e.target.value)})} aria-label={factors[i][0]+'分数'}/>
            <input className="control" value={reason} maxLength={240} placeholder="评分依据" onChange={e=>update(i,{reason:e.target.value})} aria-label={factors[i][0]+'理由'}/>
          </div>
          <small>{factors[i][2]}</small>
        </div>)}
      </details>
    </div>
  </Drawer>
}

function MergePoint({point}:{point:MarketPoint}){
  const {state:s,act,clear,show,toast}=useApp(),task=useBusy()
  const [query,search]=useState(''),[target,set]=useState<MarketPoint>(),[old]=useState(point)
  const options=s.marketPoints.filter(p=>p.id!==point.id&&(p.origin==='演示示例')===(point.origin==='演示示例')&&!p.ignored&&!p.archived&&
    (p.title+p.category+p.need).includes(query.trim())).sort((a,b)=>Number(b.category===point.category)-Number(a.category===point.category))
  return <Drawer title="合并相似需求" sub={'将「'+point.title+'」并入另一条需求'} busy={task.busy}
    onSubmit={()=>task.run(async()=>{
      if(!target)return
      await act('marketMerge',{id:old.id,updatedAt:old.updatedAt,target:{id:target.id,updatedAt:target.updatedAt}})
      clear();show({type:'marketDetail',id:target.id});toast('需求和来源已合并')
    })} footer={<SubmitBar {...task} label="确认合并" disabled={!target}/>}>
    <div className="stack">
      <Note>保留下方所选需求的标题、内容和已有评分，合并来源、收藏及研究记录，原条目从列表移除。</Note>
      <SearchBox value={query} onChange={v=>{search(v);set(undefined)}} placeholder="搜索要保留的需求" className="full"/>
      {target&&<b>保留「{target.title}」</b>}
      <div className="mk-pick">{options.map(p=><button key={p.id} type="button" aria-pressed={target?.id===p.id} onClick={()=>set(p)}>
        <Merge size={16}/><span className="grow"><b>{p.title}</b><small className="mk-block">{p.category} · {sourceCount(p)} 个来源</small></span>
      </button>)}</div>
      {!options.length&&<Empty title="没有可合并的需求" detail="示例只能与其他示例合并。"/>}
    </div>
  </Drawer>
}
function MarketCategories(){
  const {state:s,act,toast}=useApp(),task=useBusy()
  const config=s.marketConfig[0],names=config.groups.map(g=>g.name)
  const [mode,choose]=useState('新增'),[from,pick]=useState(names[0]),[to,set]=useState('')
  const save=()=>task.run(async()=>{
    await act('marketCategory',{mode,from:mode==='新增'?'':from,to,updatedAt:config.updatedAt})
    choose('新增');set('');pick(mode==='新增'?names[0]:to.trim());toast('分类已更新')
  })
  return <Drawer title="需求分类管理" busy={task.busy} onSubmit={save} footer={<SubmitBar {...task} disabled={!to.trim()||mode!=='新增'&&from===to.trim()} label={mode==='新增'?'新增分类':mode==='改名'?'保存名称':'确认合并'}/>}>
    <div className="stack">
      <Segmented items={['新增','改名','合并'].map(k=>[k,k] as const)} value={mode} onChange={k=>{choose(k);set('');task.setError('')}}/>
      {mode!=='新增'&&<Field label="原分类"><Select aria="原分类" value={from} options={names} onChange={v=>{pick(v);set('')}}/></Field>}
      {mode==='合并'?<>
        <Field label="并入分类"><Select aria="并入分类" options={[['','选择保留的分类'],...names.filter(t=>t!==from)]} value={to} onChange={set}/></Field>
        <Note>该分类中的需求和二级分类会一并移入目标分类。</Note>
      </>:<Field label="分类名称" required><input aria-label="分类名称" className="control" maxLength={32} required value={to} onChange={e=>set(e.target.value)}/></Field>}
      <div className="mk-cat-guide">{config.groups.map(g=><details key={g.name} className="mk-fold">
        <summary>{g.name} · {s.marketPoints.filter(p=>!p.archived&&!p.ignored&&p.category===g.name).length} 条<ChevronDown size={15}/></summary>
        <p>{g.topics.join('、')||'可在录入需求时填写二级分类。'}</p>
      </details>)}</div>
    </div>
  </Drawer>
}
