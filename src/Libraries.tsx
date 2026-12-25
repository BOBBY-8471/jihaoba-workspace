import {Fragment,useState} from 'react'
import {ArrowUpFromLine,ChevronRight,Lightbulb,Plus,Radar} from 'lucide-react'
import {can,categories,kindName,kinds,relative} from '../shared/model'
import type {Asset,Kind} from '../shared/model'
import {ProductTable} from './ProductTable'
import {Products} from './Products'
import {Ideas} from './Ideas'
import {Market} from './Market'
import {titles,useApp} from './context'
import {AssetMenu} from './Assets'
import {Button,Empty,Label,PageTitle,SearchBox,Segmented,Select,usePage} from './ui'
import {Recommendations,useRecommendations} from './Recommendations'

export function Libraries(){
  const {state:s,page,query,go,show}=useApp()
  const staff=page==='marketing'
  const kind=kinds.find(k=>k===(staff?query.get('kind'):page))||'product'
  const list=s.assets.filter(a=>a.kind===kind)
  if(kind==='product'&&!staff)return <Products items={list}/>
  if(kind==='idea')return <Ideas items={list} staff={staff}/>
  if(kind==='insight')return <Market staff={staff} legacy={<Topics kind={kind} items={list}/>}/>
  return <div className="page-stack assets-page">
    <PageTitle title={titles[page]}>{(kind!=='product'||can(s.me,'addProduct'))&&<>
      {kind==='product'&&<Button icon={ArrowUpFromLine} onClick={()=>show({type:'import'})}>批量导入</Button>}
      <Button variant="primary" icon={Plus} onClick={()=>show({type:'assetForm',kind})}>添加{kindName[kind]}</Button>
    </>}</PageTitle>
    {staff&&<Segmented style="tabs" items={kinds.map(k=>[k,titles[k]] as const)} value={kind} onChange={k=>go('marketing',{kind:k})}/>}
    {kind==='product'?<ProductTable items={list}/>:<Topics kind={kind} items={list}/>}
  </div>
}
function useExpanded(){
  const [open,set]=useState<string[]>([])
  return {open,toggle:(id:string)=>set(ids=>ids.includes(id)?ids.filter(x=>x!==id):[...ids,id])}
}
function Topics({kind,items}:{kind:Kind;items:Asset[]}){
  const {show,state:s}=useApp()
  const [q,setQ]=useState(''),[cat,setCat]=useState(''),[value,setV]=useState(''),[arch,setArch]=useState(false)
  const {open,toggle}=useExpanded(),recs=useRecommendations()
  const insight=kind==='insight',Icon=insight?Radar:Lightbulb
  const filtered=items.filter(a=>(a.state==='out')===arch&&(!cat||a.category===cat)&&(!value||value===a.value)&&[a.title,a.description,a.topic,a.source].join(' ').toLowerCase().includes(q.trim().toLowerCase()))
  const {rows,pager}=usePage(filtered,12,[q,cat,value,arch].join('|'))
  return <section className="box topics-list">
    <div className="toolbar"><SearchBox value={q} onChange={setQ} placeholder={insight?'搜索情报、来源或选题':'搜索创意、灵感或案例'}/>
      <Select value={cat} onChange={setCat} aria="资料分类" options={[['','全部分类'],...new Set([...items.map(a=>a.category),...categories[kind]])]}/>
      {insight&&<Select value={value} onChange={setV} aria="营销价值" options={[['','营销价值'],['高','高价值'],['中','中价值'],['低','低价值']]}/>}
      <span className="grow"/><Segmented items={[['open','可用'],['archive','已归档']]} value={arch?'archive':'open'} onChange={k=>setArch(k==='archive')}/>
    </div>
    {rows.map(a=>{
      const expanded=open.includes(a.id),n=(recs.get(a.id)?.length||0)+s.plans.filter(p=>p.sources.includes(a.id)).length
      return <Fragment key={a.id}><div className={'topic-record '+(expanded?'is-expanded':'')} onClick={()=>toggle(a.id)}>
        <button className="topic-title" aria-expanded={expanded}><ChevronRight size={16}/><span className={'dept-icon tone-'+(insight?'blue':'purple')}><Icon size={19}/></span>
          <div className="grow"><strong>{a.title}</strong><p className="ellipsis">{a.topic||a.description||a.source}</p></div></button>
        <div className="topic-meta"><Label>{a.category}</Label>{insight&&<Label tone={a.value==='高'?'green':'gray'}>{a.value}价值</Label>}</div>
        <span className="small">{relative(a.createdAt,s.now).split(' ')[0]}</span><button className={n?'positive':'muted'}>{n?n+' 个方案':'未生成'}</button>
        <div className="inline" onClick={e=>e.stopPropagation()}><Button variant="text" onClick={()=>show({type:'asset',id:a.id})}>详情</Button><AssetMenu asset={a}/></div>
      </div>{expanded&&<Recommendations a={a}/>}</Fragment>
    })}
    {!rows.length&&<Empty icon={Icon} title={'暂无匹配的'+kindName[kind]} detail={arch?'归档记录会显示在这里。':'可调整筛选条件，或添加一条新资料。'}/>}
    {pager}
  </section>
}

