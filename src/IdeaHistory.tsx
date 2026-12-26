import {useState} from 'react'
import {ArrowUpRight,Bookmark,Check,ChevronDown,Clock3,RotateCcw,Waypoints} from 'lucide-react'
import {creativeOf,valueWeights,copyWeights} from '../shared/creative'
import {expired,ideaLibrary,ideaRelations} from '../shared/ideaLibrary'
import type {Asset} from '../shared/model'
import {stamp} from '../shared/model'
import {useApp,useBusy} from './context'
import {Button,ErrorText,Label,Toggle} from './ui'

export function CardAudit({a}:{a:Asset}){
  const c=creativeOf(a),audit=c.audit
  if(!audit)return null
  return <details className="idea-disclosure">
    <summary>创意价值 {audit.value}　营销表达 {audit.copy}<ChevronDown size={15}/></summary>
    <div className="idea-reading">
      {([['创意价值',valueWeights,audit.valueScores],['营销表达',copyWeights,audit.copyScores]] as const).map(([label,weights,scores])=>
        <div key={label}><h4>{label}</h4><div className="idea-score">{Object.entries(weights).map(([key,weight])=>{
          const v=(scores as Record<string,number>)[key]
          return <div key={key}><span>{key}</span><small>{weight}%</small><meter min={0} max={10} value={v} aria-label={key}/><b>{v} / 10</b></div>
        })}</div><p>{label==='营销表达'?audit.expression:c.reason}</p></div>
      )}
      <small>两项分别按百分制评分。AI 评估仅供筛选，研究来源与人工评价另行记录。</small>
    </div>
  </details>
}
export function LibraryControl({a}:{a:Asset}){
  const {state:s,act,toast}=useApp(),task=useBusy()
  const c=creativeOf(a),l=ideaLibrary(s.assets,s.works,s.now)
  const [date,setDate]=useState(c.expiresOn||'')
  const alter=(op:string,value:boolean)=>task.run(async()=>{
    await act('ideaControl',{id:a.id,updatedAt:a.updatedAt,op,value,date})
    toast('已更新创意设置')
  })
  const work=l.uses.has(a.id)
  return <section className="idea-reading">
    <div className="row-between wrap"><h3>储备与使用</h3>
      <div className="wrap">
        {l.used(a)?<Label>已使用</Label>:c.drawnAt?<Label tone="blue">已调取</Label>:l.reserve.some(x=>x.id===a.id)?<Label tone="green">可用储备</Label>:<Label>未入储备</Label>}
        {expired(a,l.day)&&<Label tone="orange">已过期</Label>}{c.needsDate&&<Label tone="orange">有效期待确认</Label>}
      </div>
    </div>
    {a.state==='active'&&<div className="wrap">
      <Button variant={c.featured?'soft':'plain'} icon={Bookmark} disabled={task.busy} onClick={()=>alter('featured',!c.featured)}>{c.featured?'取消重点推荐':'重点推荐'}</Button>
      {!work&&<Button icon={c.usedAt?RotateCcw:Check} disabled={task.busy} onClick={()=>alter('used',!c.usedAt)}>{c.usedAt?'撤销使用登记':'登记已使用'}</Button>}
      {c.drawnAt&&!l.used(a)&&<Button disabled={task.busy} onClick={()=>alter('release',true)}>放回储备</Button>}
    </div>}
    {a.state==='active'&&!l.eligible(a)&&!l.used(a)&&<small>{!l.current(a)?'请先核对商品或有效期。':!a.description?'请先补充正文。':'人工灵感、历史记录或编辑后的创意，可在确认内容后设为重点推荐。'}</small>}
    <div className="row-between wrap">
      <label className="inline"><Toggle label="允许继续延伸" disabled={task.busy} value={c.extendable!==false} onChange={v=>alter('extendable',v)}/>允许继续延伸</label>
      <span className="inline small"><Clock3 size={14}/>{c.expiresOn?'有效至 '+c.expiresOn:c.needsDate?'待指定有效期':'长期有效'}</span>
    </div>
    <div className="wrap idea-expiry"><input className="control" type="date" aria-label="创意有效期" value={date} onChange={e=>setDate(e.target.value)}/>
      <Button disabled={!date||task.busy||date===c.expiresOn} onClick={()=>alter('expiry',true)}>设为截止日</Button>
      {(c.expiresOn||c.needsDate)&&<Button variant="text" disabled={task.busy} onClick={()=>alter('expiry',false)}>长期有效</Button>}
    </div>
    <ErrorText text={task.error}/>
  </section>
}
export function IdeaHistory({a}:{a:Asset}){
  const {state:s,show}=useApp()
  const c=creativeOf(a),rows=s.assets.filter(b=>b.kind==='idea')
  const lib=ideaRelations(rows),parents=lib.parents.get(a.id)||[],children=lib.children.get(a.id)||[]
  const roots=lib.roots(a.id).filter(id=>id!==a.id&&!parents.includes(id))
  const works=s.works.filter(w=>w.kind==='idea'&&w.sources.includes(a.id)&&!w.sample)
  const link=(id:string,label:string,why?:string)=>{
    const item=rows.find(b=>b.id===id)
    if(!item)return null
    return <button className="outline-row" key={id} type="button" onClick={()=>show({type:'asset',kind:'idea',id})}>
      <Waypoints size={15}/><span className="grow"><small>{label}</small><br/>{item.title}
        {why&&<small className="idea-block">{why}</small>}</span><ArrowUpRight size={14}/></button>
  }
  return <>
    <details className="idea-disclosure">
      <summary>创意家族与使用记录<ChevronDown size={15}/></summary>
      <div className="idea-reading">
        {roots.map(id=>link(id,'家族起点'))}
        {parents.map((id,i)=>link(id,'母题 '+(i+1),c.brief?.contributions[i]))}
        {children.map(x=>link(x.id,'衍生创意 · '+stamp(x.createdAt)))}
        {!parents.length&&!children.length&&<small>暂无关联创意</small>}
        {c.adoptedAt&&<small>人工采纳 · {stamp(c.adoptedAt)}</small>}
        {c.drawnAt&&<small>调取储备 · {stamp(c.drawnAt)}</small>}
        {c.usedAt&&<small>手动登记使用 · {stamp(c.usedAt)}</small>}
        {works.map(w=><button key={w.id} className="outline-row" onClick={()=>show({type:'work',id:w.id})}><span className="grow">{w.title}</span><small>{stamp(w.createdAt)}</small></button>)}
        {!works.length&&!c.usedAt&&<small>暂无使用记录</small>}
      </div>
    </details>
    {!!c.versions?.length&&<details className="idea-disclosure"><summary>历史版本 · {c.versions.length}<ChevronDown size={15}/></summary>
      {c.versions.map(v=><div className="idea-source" key={v.at}><small>{stamp(v.at)}{v.audit?' · 创意 '+v.audit.value+' / 表达 '+v.audit.copy:''}</small><h3>{v.title}</h3><p className="prose">{v.description}</p></div>)}
    </details>}
  </>
}
