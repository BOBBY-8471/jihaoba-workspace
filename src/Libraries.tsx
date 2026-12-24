import {Fragment,useMemo,useState} from 'react'
import {ArrowDown,ArrowUp,ArrowUpDown,ArrowUpFromLine,ChevronDown,ChevronRight,Filter,Info,Lightbulb,PackageOpen,Palette,Plus,Radar,RotateCcw} from 'lucide-react'
import {can,categories,kindName,kinds,mask,relative,sourceLabel,yuan} from '../shared/model'
import type {Asset,Kind} from '../shared/model'
import {carrierShort,carriers,city,features,grade,linkedIds,lastLabel,promotionIndex,rentLabel} from '../shared/promotion'
import {titles,useApp} from './context'
import {AssetMenu} from './Assets'
import {Button,Empty,Field,Label,PageTitle,SearchBox,Segmented,Select,usePage} from './ui'
import {Carrier,Recommendations,Score,useRecommendations} from './Recommendations'

export function Libraries(){
  const {state:s,page,query,go,show}=useApp()
  const staff=page==='marketing'
  const kind=kinds.find(k=>k===(staff?query.get('kind'):page))||'product'
  const list=s.assets.filter(a=>a.kind===kind)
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
const quickFilters=['全部商品','从未推广','21天未推广','已有推荐','待发布','已出库']
function ProductTable({items}:{items:Asset[]}){
  const {state:s,show,query}=useApp()
  const [q,setQ]=useState(query.get('q')||''),[carrier,setCarrier]=useState(''),[region,setRegion]=useState(''),[cat,setCat]=useState('')
  const [state,setState]=useState(''),[status,setStatus]=useState(quickFilters[0]),[extra,setExtra]=useState(false)
  const [amount,setAmount]=useState(['','','','']),[feature,setFeature]=useState('')
  const [picked,pick]=useState<string[]>([]),[sort,setSort]=useState('-score')
  const {open,toggle}=useExpanded()
  const stats=useMemo(()=>promotionIndex(s.assets,s.works,s.now),[s.assets,s.works,s.now])
  const recommendations=useRecommendations()
  const count=(a:Asset)=>recommendations.get(a.id)?.length||0
  const manual=useMemo(()=>{
    const m=new Map<string,number>()
    for(const p of s.plans)for(const id of p.sources)m.set(id,(m.get(id)||0)+1)
    return m
  },[s.plans])
  const more=!!(amount.some(Boolean)||feature)
  const filteredOn=!!(q||carrier||region||cat||state||more||status!==quickFilters[0]||sort!=='-score')
  const quick=(a:Asset,label:string)=>{
    const m=stats.get(a.id)!
    if(label==='全部商品')return true
    if(label==='已出库')return a.state==='out'
    if(a.state!=='active')return false
    return label==='从未推广'?!m.last:label==='21天未推广'?m.days>=21:label==='已有推荐'?count(a)>0:m.pending>0
  }
  const base=items.filter(a=>(!carrier||a.carrier===carrier)&&(!region||city(a.region)===region)&&(!cat||grade(a)===cat)&&
    (!feature||features(a.title).includes(feature))&&(!state||a.state===state)&&
    (!amount[0]||a.rentKnown!==false&&a.rent>=+amount[0]*100)&&(!amount[1]||a.rentKnown!==false&&a.rent<=+amount[1]*100)&&
    (!amount[2]||a.price>=+amount[2]*100)&&(!amount[3]||a.price<=+amount[3]*100)&&
    [a.title,a.region,mask(a.title),a.category,a.carrier,a.description].join(' ').toLowerCase().includes(q.trim().toLowerCase()))
  const filtered=base.filter(a=>quick(a,status))
  const sortKey=sort.replace('-','')
  const value=(a:Asset)=>sortKey==='score'?stats.get(a.id)!.score||0:sortKey==='last'?stats.get(a.id)!.last:sortKey==='price'?a.price:a.rent
  filtered.sort((a,b)=>{
    if(sortKey==='score'&&a.state!==b.state)return ['active','paused','out'].indexOf(a.state)-['active','paused','out'].indexOf(b.state)
    if(sortKey==='rent'&&(a.rentKnown===false)!==(b.rentKnown===false))return a.rentKnown===false?1:-1
    return (value(a)-value(b))*(sort.startsWith('-')?-1:1)
  })
  const {rows,pager}=usePage(filtered,15,[q,status,state,cat,amount,carrier,region,sort,feature].join('|'))
  const selected=items.filter(a=>picked.includes(a.id))
  const all=!!rows.length&&rows.every(r=>picked.includes(r.id))
  function selectAll(){pick(all?picked.filter(k=>!rows.some(a=>a.id===k)):[...new Set([...picked,...rows.map(a=>a.id)])])}
  function stock(key:string){show({type:'stock',ids:picked,key,kind:'product',onConfirm:async()=>pick([])})}
  function reset(){setQ('');setStatus(quickFilters[0]);setState('');setCat('');setRegion('');setCarrier('');setAmount(['','','','']);setFeature('');setSort('-score')}
  const cities=[...new Set(items.map(a=>city(a.region)).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'zh'))
  const head=(key:string,title:string)=>{
    const Icon=sortKey!==key?ArrowUpDown:sort.startsWith('-')?ArrowDown:ArrowUp
    return <button className={'sort '+(key===sortKey?'positive':'')} onClick={()=>setSort(sort===key?'-'+key:key)}>{title}<Icon size={13}/></button>
  }
  const choose=(id:string)=>pick(v=>v.includes(id)?v.filter(x=>x!==id):[...v,id])
  return <section className="box v-products">
    <div className="v-filters">
      <div className="toolbar bare">
        <SearchBox value={q} onChange={setQ} placeholder="搜索号码或尾号"/>
        <Select aria="归属地" value={region} onChange={setRegion} options={[['','全部归属地'],...cities]}/>
        <Select aria="号码分类" value={cat} onChange={setCat} options={[['','号码分类'],...categories.product,...(items.some(a=>grade(a)==='待确认')?['待确认']:[])]}/>
        <Select aria="库存状态" value={state} onChange={v=>{setState(v);if(v!=='active'&&v||status==='已出库')setStatus(quickFilters[0])}} options={[['','库存状态'],['active','在库'],['paused','暂停推广'],['out','已出库']]}/>
        <Button icon={Filter} variant={extra||more?'soft':'plain'} onClick={()=>setExtra(!extra)}>更多筛选{more?' · 已选':''}</Button>
        {filteredOn&&<Button variant="text" icon={RotateCcw} onClick={reset}>重置</Button>}
      </div>
      {extra&&<div className="range-filters">
        {['套餐资费（元/月）','靓号价格（元）'].map((name,i)=><Field key={name} label={name}><div className="inline">{['最低','最高'].map((ph,j)=><Fragment key={j}>{j>0&&<span>–</span>}<input type="number" min={0} step=".01" aria-label={ph+name} className="control" placeholder={ph} value={amount[2*i+j]} onChange={e=>setAmount(vals=>vals.map((x,n)=>n===2*i+j?e.target.value:x))}/></Fragment>)}</div></Field>)}
        <Field label="营销特征"><Select aria="营销特征" value={feature} onChange={setFeature} options={[['','全部特征'],...new Set(items.flatMap(a=>features(a.title)))]}/></Field>
      </div>}
      <div className="carriers" aria-label="运营商筛选">{['',...carriers].map(name=><button key={name} type="button" aria-pressed={carrier===name} onClick={()=>setCarrier(name)}>{name?<Carrier name={name} full/>:'全部运营商'}</button>)}</div>
    </div>
    <div className="quick-filters">{quickFilters.map(k=><button key={k} aria-pressed={k===status} onClick={()=>{setStatus(k);if(state==='out'||state==='paused'||k==='已出库')setState('')}}>{k}<small>{base.filter(a=>quick(a,k)).length}</small></button>)}</div>
    <div className="mobile-sort"><Select value={sort} aria="排序方式" onChange={setSort} options={[['-score','推广指数从高到低'],['score','推广指数从低到高'],['-last','最近推广优先'],['last','长期未推广优先'],['price','价格从低到高'],['-price','价格从高到低'],['rent','套餐从低到高'],['-rent','套餐从高到低']]}/></div>
    {!!picked.length&&<div className="selection-bar"><strong>已选 {picked.length} 件</strong><button onClick={()=>pick([])}>取消选择</button><span className="grow"/>
      {can(s.me,'stock')&&<>{selected.every(a=>a.state==='active')&&<button onClick={()=>stock('paused')}>暂停推广</button>}{selected.every(a=>a.state!=='active')&&<button onClick={()=>stock('active')}>恢复推广</button>}{selected.every(a=>a.state!=='out')&&<button className="red" onClick={()=>stock('out')}>批量出库</button>}</>}
      <Button variant="primary" className="sm" icon={Palette} disabled={selected.some(a=>a.state!=='active')||picked.length>6} onClick={()=>show({type:'studio',kind:'product',ids:picked})}>{picked.length>1?'组合对比':'自主搭配'}</Button>
      {picked.length>6&&<small>单张对比海报最多展示 6 个号码</small>}
    </div>}
    {rows.length?<div className="v-table" role="table" aria-label="商品列表">
      <div className="v-row v-header" role="row">
        <input aria-label="选择当前页" type="checkbox" checked={all} onChange={selectAll} ref={e=>{if(e)e.indeterminate=!all&&rows.some(a=>picked.includes(a.id))}}/>
        <span>商品号码</span><span className="v-carrier">运营商</span><span className="v-city">归属地</span><span>分类</span>
        <span>{head('rent','套餐')}</span><span>{head('price','靓号价格')}</span><span>{head('score','推广指数')}</span><span>营销方案</span><span>{head('last','最近推广')}</span><span>操作</span>
      </div>
      {rows.map(a=>{
        const m=stats.get(a.id)!,expanded=open.includes(a.id),plans=count(a)+(manual.get(a.id)||0)
        const n=mask(a.title)
        return <Fragment key={a.id}><div className={'v-row v-record'+(expanded?' is-expanded':'')} role="row" onClick={()=>toggle(a.id)}>
          <input aria-label={'选择 '+a.title} type="checkbox" checked={picked.includes(a.id)} onClick={e=>e.stopPropagation()} onChange={()=>choose(a.id)}/>
          <button className="v-title" aria-expanded={expanded}><ChevronRight size={16}/><div><strong>{n.slice(0,-4)}<b>{n.slice(-4)}</b></strong><small>{a.region} · {a.carrier}</small></div></button>
          <span className="v-carrier"><Carrier name={a.carrier}/></span><span className="v-city ellipsis" title={a.region}>{city(a.region)||'—'}</span><span className="v-grade"><Label>{grade(a)==='个性号码'?'个性':grade(a)}</Label></span>
          <span className="v-rent" title={rentLabel(a)}><i>套餐 </i>{a.rentKnown===false?'—':'¥'+yuan(a.rent)}</span><strong className="v-price"><i>售价 </i>¥{yuan(a.price)}</strong>
          <span className="v-index"><i>推广指数 </i><Score a={a} index={m}/></span>
          <button className={'v-plans '+(plans?'positive':'muted')} aria-expanded={expanded}><i>营销方案 </i>{plans?plans+' 个':'未生成'}</button>
          <span className="v-recent">{lastLabel(m.days)}</span>
          <div className="inline v-options" onClick={e=>e.stopPropagation()}><Button variant="text" onClick={()=>show({type:'asset',id:a.id})}>详情</Button><AssetMenu asset={a}/></div>
        </div>{expanded&&<Recommendations a={a} index={m}/>}</Fragment>
      })}
    </div>:<Empty title={items.length?'没有匹配的商品':'商品库还是空的'} icon={PackageOpen} detail={items.length?'请调整搜索条件或清空筛选。':'可以单条添加商品，或用表格统一导入。'}>{filteredOn&&<Button onClick={reset}>清空筛选</Button>}</Empty>}
    {pager}
  </section>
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

