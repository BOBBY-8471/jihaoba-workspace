import {ModelBadge,useDeepSeek} from './DeepSeek'
import {useEffect,useMemo,useRef,useState} from 'react'
import {ArrowLeft,ArrowRight,BookOpen,Check,ChevronRight,CircleCheck,FileSearch,GitCompareArrows,Layers3,ScanSearch,Sparkles,X} from 'lucide-react'
import type {Asset} from '../shared/model'
import {mask,stamp,yuan} from '../shared/model'
import {analyzeNumber,phonePattern} from '../shared/phone'
import {grade,rentLabel} from '../shared/promotion'
import {catalog,groupKinds,groupLabels,productCode,searchableNumber} from '../shared/catalog'
import type {CatalogGroup} from '../shared/catalog'
import {defaultKnowledge,emptySummary,indexStudies,knowledgeLabels,modeLabels,statusText,studyLabel,targetKey} from '../shared/research'
import type {ResearchTarget,Study,StudySummary} from '../shared/research'
import {api,useApp,useBusy} from './context'
import type {Panel} from './context'
import {Button,Drawer,Empty,ErrorText,Field,Label,Note,PageTitle,SearchBox,SectionHead,Segmented,Select,SubmitBar,usePage} from './ui'

export function ResearchDialog({m}:{m:Panel}){
  if(m.type==='knowledge')return <KnowledgeForm creative={m.key==='creative'} market={m.key==='market'}/>
  if(m.type==='studyPreview')return <StudyPreview target={m.target!}/>
  return <StudyForm m={m}/>
}
function allowResearch(s:ReturnType<typeof useApp>['state']){
  const skill=s.skills.find(k=>k.title==='商品研究'&&k.category==='商品策划')
  const agent=s.agents.find(a=>a.id==='product-planner')
  return skill?.enabled&&agent?.enabled&&agent.skills.includes(skill.id)
}
export function KnowledgeForm({creative=false,market=false}:{creative?:boolean;market?:boolean}){
  const {state:s,act,show,back,toast}=useApp(),task=useBusy()
  const defaults=defaultKnowledge
  const [values,set]=useState(s.knowledge[0]||defaults)
  const skill=s.skills.find(k=>k.title===(market?'全网市场研究':creative?'营销创意研究':'商品研究'))
  const keys=Object.keys(knowledgeLabels) as (keyof typeof knowledgeLabels)[]
  const changed=keys.some(k=>values[k]!== (s.knowledge[0]||defaults)[k])
  return <Drawer size="large" className="l1-knowledge" title="企业基础信息" sub="本空间各部门共用的企业知识" busy={task.busy} onSubmit={()=>task.run(async()=>{
    await act('knowledge',values);toast('企业研究知识已保存');back()
  })} footer={<SubmitBar {...task} label="保存知识" disabled={!changed}/>}>
    <div className="stack">
      <div className="row-between wrap"><Label dot tone={s.knowledge.length?'green':'blue'}>{s.knowledge.length?'已保存的企业信息':'默认企业信息'}</Label><small>价格区间仅供研究参考，不改变商品分组或推广顺序。</small></div>
      {keys.map(k=><Field key={k} label={knowledgeLabels[k]} required hint={k==='customers'?'这里填写终端买家。同行代卖和渠道供货请写在经营策略中。':undefined}>
        {k==='brand'?<input className="control" aria-label={knowledgeLabels[k]} value={values[k]} maxLength={48} required onChange={e=>set({...values,[k]:e.target.value})}/>:
          <textarea aria-label={knowledgeLabels[k]} rows={5} maxLength={600} required value={values[k]} onChange={e=>set({...values,[k]:e.target.value})}/>}
      </Field>)}
      {skill&&<button type="button" className="outline-row" onClick={()=>show({type:'skill',id:skill.id})}><BookOpen size={17}/><span className="grow">{skill.title}技能 · v{skill.version}</span><Label tone={skill.enabled?'green':'orange'}>{skill.enabled?'已启用':'未启用'}</Label><ChevronRight size={16}/></button>}
      <Note>三个部门研究时共用这些信息。请勿填写联系方式、底价或客户资料。修改后原商品研究档案需复核。</Note>
    </div>
  </Drawer>
}

type IndexProps={groups:Map<string,CatalogGroup>;studies:Map<string,StudySummary>}
export function ResearchHub({groups,studies}:IndexProps){
  const {state:s,show,go,query}=useApp()
  const {status,recheck}=useDeepSeek()
  const [mode,choose]=useState('all'),[filter,select]=useState(query.get('filter')||''),[q,search]=useState('')
  const items=s.assets.filter(a=>a.kind==='product'&&a.state==='active'&&phonePattern.test(a.title))
  const products=useMemo(()=>new Map(s.assets.filter(a=>a.kind==='product').map(a=>[a.id,a])),[s.assets])
  const all=[...studies.values()].filter(x=>x.records.length)
  const list=all.filter(x=>{
    const r=x.records[0]
    return (mode==='all'||mode===r.target.mode)&&(!filter||(filter==='ready'?x.ready>0:filter==='review'?x.review:!!x.disabled))&&
      (!q||searchableNumber([studyLabel(r,products),r.name,r.rule,r.profile.position,...x.records.flatMap(a=>a.points.map(p=>p.title))].join(' ')).includes(searchableNumber(q)))
  })
  const {rows,pager}=usePage(list,12,mode+filter+q)
  const options=[
    {key:'single',icon:ScanSearch,detail:'从数字排列和读法出发，研究商务辨识、个人审美与换号动机。',hint:items.length+' 件在库号码',disabled:!items.length},
    {key:'group',icon:Layers3,detail:'根据组内号型和标价差异，分析潜在客群和不同预算下的选号取舍。',hint:groups.size+' 个有效分组',disabled:!groups.size},
    {key:'compare',icon:GitCompareArrows,detail:'选择 2～6 件商品，比较号型、归属地与预算取舍，找出可替代的条件。',hint:'自由选择样本',disabled:items.length<2}
  ] as const
  return <div className="page-stack l1-page">
    <div><Button icon={ArrowLeft} variant="text" onClick={()=>go('product')}>返回商品库</Button></div>
    <PageTitle title="AI 商品研究" description="从在库号码中寻找购买理由和选购顾虑，区分商品事实与客户假设。">
      <ModelBadge status={status} recheck={recheck}/><Button icon={BookOpen} onClick={()=>show({type:'knowledge'})}>企业知识</Button>
    </PageTitle>
    {status&&!status.ok&&<Note tone="warn">{status.message} 已有档案仍可查看。</Note>}
    {!allowResearch(s)&&<Note tone="warn">请在数字员工中启用商品营销策划，并为其配置「商品研究」技能。</Note>}
    <section className="l1-modes">{options.map(({key,icon:Icon,detail,hint,disabled})=>
      <button className="box l1-mode" data-mode={key} key={key} disabled={disabled} onClick={()=>show({type:'study',key})}>
        <span><i><Icon size={21}/></i><strong>{modeLabels[key]}</strong><ArrowRight size={18}/></span>
        <p>{detail}</p><small>{hint}</small>
      </button>)}</section>
    {!items.length&&<Note>当前没有在库手机号。请先添加号码或导入库存表。</Note>}
    <section className="box l1-hub">
      <div className="l1-head"><SectionHead title="研究记录" aside={<Label>{all.length} 个对象</Label>}/>
        <Segmented style="pills" value={mode} onChange={choose} items={[['all','全部'],['single','单品'],['group','分组'],['compare','对比']]}/>
      </div>
      <div className="toolbar bare">
        <SearchBox value={q} onChange={search} placeholder="搜索研究对象或营销点"/>
        <Select aria="档案筛选" value={filter} onChange={select} options={[['','全部状态'],['ready','有待用营销点'],['review','待复核'],['disabled','有停用营销点']]}/>
        <span className="grow"/><small>按最近研究时间排列</small>
      </div>
      {rows.map(summary=>{
        const r=summary.records[0]
        return <button key={r.key} className="l1-hub-row" onClick={()=>go('product',studyLocation(r.target,r,'profile',groups))}>
          <Label tone={r.target.mode==='compare'?'purple':r.target.mode==='group'?'blue':'green'}>{modeLabels[r.target.mode]}</Label>
          <div><strong>{studyLabel(r,products)}</strong><p className="ellipsis">{r.profile.position}</p></div>
          <span className={'l1-status '+(summary.ready?'ready':summary.review?'review':'')}>{statusText(summary)}</span>
          <small>{summary.records.length} 次研究</small><small>{stamp(r.createdAt)}</small><ChevronRight size={16}/>
        </button>
      })}
      {!rows.length&&<Empty icon={FileSearch} title={all.length?'没有符合条件的记录':'还没有研究记录'} detail={all.length?'请更换关键词或筛选条件。':'选择上方研究方式开始。每次研究都保留依据和模型版本。'}/>}
      {pager}
    </section>
  </div>
}
function studyLocation(target:ResearchTarget,record:Study|undefined,pane:string,groups:Map<string,CatalogGroup>):Record<string,string>{
  if(target.mode==='single')return {product:target.id,pane,hub:'1'}
  if(target.mode==='group'&&groups.has(target.id))return {group:target.id,pane,hub:'1'}
  return {report:record?.id||'',pane}
}

export function TargetList({items,onPick,remove=false}:{items:Asset[];onPick?:(id:string)=>void;remove?:boolean}){
  return <div className="l1-selected">{items.map(a=>{
    const row=<>
      <div><strong>{a.title}</strong><small>{productCode(a.id)} · {a.region}</small></div>
      <div><strong>{analyzeNumber(a.title).primary}</strong><small>{grade(a)} · {a.carrier||'运营商待核实'}</small></div>
      <div><strong>¥{yuan(a.price)}</strong><small>{rentLabel(a)}</small></div>
    </>
    return onPick?<button type="button" key={a.id} aria-label={(remove?'移除 ':'查看 ')+a.title+' '+productCode(a.id)} onClick={()=>onPick(a.id)}>{row}{remove?<X size={16}/>:<ChevronRight size={16}/>}</button>:<div key={a.id}>{row}</div>
  })}</div>
}

export function StudyPreview({target}:{target:ResearchTarget}){
  const {state:s,show,go}=useApp()
  const groups=catalog(s.assets),entry=indexStudies(s,groups).get(targetKey(target))||emptySummary()
  const a=target.mode==='single'?s.assets.find(a=>a.id===target.id):undefined
  const group=target.mode==='group'?groups.get(target.id):undefined
  const name=a?a.title+' · '+analyzeNumber(a.title).primary:group?.name
  const navigate=(pane:string)=>go('product',target.mode==='single'?{product:target.id,pane}:group?{group:group.id,pane}:{view:'research'})
  return <Drawer title="营销点预览" size="small" sub={name} footer={<>
    <Button variant="text" onClick={()=>navigate('points')}>查看全部详情 <ChevronRight size={15}/></Button>
    <div className="footer-right"><Button variant="primary" disabled={!group&&a?.state!=='active'} icon={Sparkles} onClick={()=>show({type:'study',target})}>AI 挖掘营销点</Button></div>
  </>}><div className="stack">
    <div className="row-between"><strong>待使用 {entry.ready}</strong><small>已停用 {entry.disabled}</small></div>
    {entry.points.filter(v=>!v.point.disabled).slice(0,6).map(({point})=><button className="outline-row" key={point.id} onClick={()=>navigate('points')}><CircleCheck size={16} className="positive"/><span className="grow">{point.title}</span><ChevronRight size={15}/></button>)}
    {!entry.ready&&<Note>{entry.review?'当前资料有变化，请查看历史依据并重新研究。':entry.records.length?'暂无可用营销点。':'尚未研究。可以先核对商品信息再发起研究。'}</Note>}
  </div></Drawer>
}

export function StudyForm({m}:{m:Panel}){
  const {state:s,refresh,go,back,toast}=useApp(),task=useBusy()
  const [q,search]=useState(''),[kind,choose]=useState('')
  const [ids,pick]=useState<string[]>(()=>m.target?.mode==='single'?[m.target.id]:m.target?.mode==='compare'?m.target.ids:[])
  const [groupId,select]=useState(m.target?.mode==='group'?m.target.id:'')
  const mode=m.target?.mode||((m.key==='group'||m.key==='compare')?m.key:'single')
  const groups=useMemo(()=>catalog(s.assets),[s.assets])
  const {status,recheck}=useDeepSeek()
  const ctrl=useRef<AbortController|undefined>(undefined)
  const [elapsed,tick]=useState(0)
  const [paid,agree]=useState(false)
  useEffect(()=>()=>ctrl.current?.abort(),[])
  useEffect(()=>{
    if(!task.busy)return
    const start=Date.now()
    const timer=setInterval(()=>tick(Math.floor((Date.now()-start)/1000)),1000)
    return ()=>clearInterval(timer)
  },[task.busy])
  const items=s.assets.filter(a=>a.kind==='product'&&a.state==='active'&&phonePattern.test(a.title))
  const selected=items.filter(a=>ids.includes(a.id))
  const group=groups.get(groupId)
  const target:ResearchTarget=mode==='group'?{mode,id:groupId}:mode==='single'?{mode,id:ids[0]}:{mode,ids}
  const selectedKey=mode==='group'?groupId:ids.join('|')
  useEffect(()=>agree(false),[selectedKey])
  const ready=mode==='group'?!!group:ids.length===selected.length&&(mode==='single'?ids.length===1:ids.length>=2&&ids.length<=6)
  const candidate=searchableNumber(q)
  const results=items.filter(a=>!q||searchableNumber([a.title,mask(a.title),a.region,grade(a),analyzeNumber(a.title).primary,productCode(a.id)].join(' ')).includes(candidate))
  const sets=[...groups.values()].filter(g=>(!kind||kind===g.kind)&&(!q||searchableNumber(g.name+g.rule).includes(candidate))).sort((a,b)=>b.items.length-a.items.length)
  const inHistory=ready?s.studies.filter(r=>r.key===targetKey(target)):[]
  const skillOn=allowResearch(s)
  function change(id:string){
    pick(current=>mode==='single'?[id]:current.includes(id)?current.filter(n=>n!==id):[...current,id])
  }
  async function run(){
    if(!ready||!skillOn||!status?.ok||!paid)return
    const controller=new AbortController()
    ctrl.current=controller
    tick(0)
    try{
      const result=await api<{id:string;count:number}>('research/run',{...target,provider:'deepseek',paid},controller.signal)
      await refresh()
      if(controller.signal.aborted)return
      go('product',target.mode==='compare'?{report:result.id,pane:'profile'}:
        target.mode==='group'?{group:target.id,pane:'profile'}:{product:target.id,pane:'profile'})
      toast(result.count?'研究完成，新增 '+result.count+' 条营销点':'档案已保存，暂未发现新的营销点')
    }catch(e){
      if(controller.signal.aborted){toast('已取消本次研究','info');back();return}
      if(e instanceof Error)throw e
      throw new Error('研究未完成，请重试')
    }finally{ctrl.current=undefined}
  }
  return <Drawer size="medium" title={modeLabels[mode]} sub={mode==='group'?'分析整组在库商品，不逐件生成单品档案。':mode==='compare'?'对选定样本做一次横向研究，单品档案保持独立。':'根据当前在库资料和同类样本挖掘营销点。'}
    busy={task.busy} onSubmit={()=>task.run(run)} footer={<>
      <ErrorText text={task.error}/>
      <div className="footer-right">
        <Button onClick={()=>task.busy?ctrl.current?.abort():back()}>{task.busy?'取消研究':'取消'}</Button>
        <Button type="submit" icon={Sparkles} variant="primary" busy={task.busy} disabled={!ready||!status?.ok||!skillOn||!paid}>{task.busy?'研究中 · '+elapsed+' 秒':inHistory.length?'重新研究':'开始研究'}</Button>
      </div>
    </>}>
    <div className="stack l1-launch">
      <div className="row-between wrap"><strong>研究模型</strong><ModelBadge status={status} recheck={recheck}/></div>
      {!skillOn&&<Note tone="warn">请启用商品营销策划数字员工和商品研究技能。</Note>}
      {status&&!status.ok&&<Note tone="warn">{status.message}</Note>}
      {!m.target&&!task.busy&&<>
        <div className="row-between">
          <strong>{mode==='group'?'选择一个分组':mode==='compare'?'选择 2～6 件在库商品':'选择一个号码'}</strong>
          {mode==='group'?<Select aria="研究分组类别" value={kind} onChange={choose} options={[['','所有类别'],...groupKinds.map(k=>[k,groupLabels[k]] as const)]}/>:<small>已选 {ids.length} 件</small>}
        </div>
        <SearchBox value={q} onChange={search} placeholder={mode==='group'?'搜索研究分组':'搜索号码、编号、归属地或数字结构'}/>
        <div className="l1-picker">
          {mode==='group'?sets.map(g=><button type="button" key={g.id} aria-pressed={g.id===groupId} onClick={()=>select(g.id)}>
            <Check size={15}/><span className="grow">{g.name}<small>{groupLabels[g.kind]} · {g.rule}</small></span><strong>{g.items.length} 件</strong>
          </button>):results.map(a=><button type="button" key={a.id} aria-pressed={ids.includes(a.id)} disabled={mode==='compare'&&ids.length>=6&&!ids.includes(a.id)} onClick={()=>change(a.id)}>
            <Check size={15}/><span className="grow">{a.title}　{analyzeNumber(a.title).primary}<small>{productCode(a.id)} · {a.region} · {grade(a)}</small></span><strong>¥{yuan(a.price)}</strong>
          </button>)}
          {!(mode==='group'?sets:results).length&&<p>未找到匹配对象</p>}
        </div>
      </>}
      {group?<div className="l1-group-preview">
        <strong>{group.name} · {group.items.length} 件</strong><p>{group.rule}</p>
        <small>标价 ¥{yuan(group.min)} – {yuan(group.max)}　中位数 ¥{yuan(group.median)}</small>
      </div>:!!selected.length&&<TargetList items={selected} remove onPick={mode==='compare'&&!m.target&&!task.busy?change:undefined}/>}
      {m.target&&!ready&&<Note tone="warn">可用商品已发生变化，请重新选择在库号码。</Note>}
      {task.busy?<div className="l1-progress" role="status"><Sparkles size={22}/><strong>正在研究商品资料</strong><p>DeepSeek 返回后，工作台会核对事实依据与商品状态。</p><div className="loading-line"/></div>:
        <>
          <Note>{inHistory.length?'已有 '+inHistory.length+' 次研究，保留历史档案。':''}DeepSeek 将处理企业研究知识、数字特征、标价分组、商品差异和历史营销角度。潜在资产层级仅作客群假设。完整手机号和结算价留在本机。每次最多生成 3 条营销点。</Note>
          <label className="ds-consent"><input type="checkbox" disabled={!status?.ok||!ready||!skillOn} checked={paid} onChange={e=>agree(e.target.checked)}/>同意本次调用 DeepSeek 可能产生的费用。结果未通过校验时最多再请求一次。</label>
        </>}
    </div>
  </Drawer>
}
