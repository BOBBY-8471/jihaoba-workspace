import {Fragment,useMemo,useState} from 'react'
import {ArrowDown,ArrowUp,ArrowUpDown,ChevronRight,Filter,GitCompareArrows,PackageOpen,Palette,RotateCcw} from 'lucide-react'
import {can,categories,mask,yuan} from '../shared/model'
import type {Asset} from '../shared/model'
import {carriers,city,features,grade,overdueDays,promotionHistory,rentLabel} from '../shared/promotion'
import {dataWarnings,analyzeNumber,phonePattern} from '../shared/phone'
import {matchRun,productCode,searchableNumber} from '../shared/catalog'
import {statusText} from '../shared/research'
import type {StudySummary} from '../shared/research'
import {useApp} from './context'
import {AssetMenu} from './Assets'
import {Button,Empty,Field,Label,SearchBox,Select,usePage} from './ui'
import {Carrier,LastPromotion,promotionHelp,PromotionLegend,Recommendations,useRecommendations} from './Recommendations'

function useExpanded(){
  const [open,set]=useState<string[]>([])
  return {open,toggle:(id:string)=>set(ids=>ids.includes(id)?ids.filter(x=>x!==id):[...ids,id])}
}
const quickFilters=['全部商品','从未推广','21天未推广','已有推荐','待发布','已出库']
// Keep only the last list in this tab. Never put number searches into the URL,
// browser history payload, or persistent storage.
type ProductListState={
  key:string;owner:string;page:number;q:string;carrier:string;region:string;cat:string;state:string
  stage:string;digit:string;countRun:string;rule:string;verified:string;status:string;extra:boolean
  amount:string[];feature:string;sort:string;picked:string[]
}
let lastList:ProductListState|undefined
export function ProductTable({items,studies,groupId}:{items:Asset[];studies?:Map<string,StudySummary>;groupId?:string}){
  const {state:s,show,query,go}=useApp()
  const admin=s.view==='admin'
  const owner=[s.space,s.me.id,s.view,groupId].join('/')
  const [saved]=useState(()=>admin&&lastList?.owner===owner&&[history.state?.productList,query.get('list')].includes(lastList.key)?lastList:undefined)
  const summary=(a:Asset)=>studies?.get('single:'+a.id)
  const facts=useMemo(()=>new Map(items.map(a=>[a.id,analyzeNumber(a.title)])),[items])
  const collisions=useMemo(()=>{
    const counts=new Map<string,number>()
    for(const a of s.assets)if(a.kind==='product'){
      const key=a.title
      counts.set(key,(counts.get(key)||0)+1)
    }
    return counts
  },[s.assets])
  const [stage,filterStage]=useState(saved?.stage??query.get('stage')??'')
  const [digit,setDigit]=useState(saved?.digit||''),[countRun,setRun]=useState(saved?.countRun||''),[rule,setRule]=useState(saved?.rule||'exact')
  const [verified,filterVerified]=useState(saved?.verified||'')
  function openDetail(a:Asset,pane='info'){
    const key=crypto.randomUUID()
    lastList={owner,key,page,q,carrier,region,cat,state,stage,digit,countRun,rule,verified,status,extra,amount,feature,sort,picked}
    history.replaceState({...history.state,productList:key},'')
    go('product',{product:a.id,pane,list:key,...(groupId?{from:groupId}:{})})
  }
  function matchStudy(a:Asset){
    if(!stage)return true
    if(a.state!=='active'||!facts.get(a.id)?.phone)return false
    const entry=summary(a)
    return stage==='stock'||(stage==='ready'?!!entry?.ready:stage==='done'?!!entry?.current.length:
      stage==='check'?!!dataWarnings(a,facts.get(a.id)).length:stage==='review'?entry?.review:!entry?.records.length)
  }
  const [q,setQ]=useState(saved?.q??query.get('q')??''),[carrier,setCarrier]=useState(saved?.carrier||''),[region,setRegion]=useState(saved?.region||''),[cat,setCat]=useState(saved?.cat||'')
  const [state,setState]=useState(saved?.state||''),[status,setStatus]=useState(saved?.status||quickFilters[0]),[extra,setExtra]=useState(!!saved?.extra)
  const [amount,setAmount]=useState(saved?.amount||['','','','']),[feature,setFeature]=useState(saved?.feature||'')
  const [picked,pick]=useState<string[]>(()=>saved?.picked.filter(id=>items.some(a=>a.id===id))||[]),[sort,setSort]=useState(saved?.sort||'last')
  const {open,toggle}=useExpanded()
  const stats=useMemo(()=>promotionHistory(s.assets,s.works,s.now),[s.assets,s.works,s.now])
  const recommendations=useRecommendations()
  const count=(a:Asset)=>recommendations.get(a.id)?.length||0
  const manual=useMemo(()=>{
    const m=new Map<string,number>()
    for(const p of s.plans)for(const id of p.sources)m.set(id,(m.get(id)||0)+1)
    return m
  },[s.plans])
  const more=!!(amount.some(Boolean)||feature||countRun||digit||verified)
  const filteredOn=!!(stage||q||carrier||region||cat||state||more||status!==quickFilters[0]||sort!=='last')
  const quick=(a:Asset,label:string)=>{
    const m=stats.get(a.id)!
    if(label==='全部商品')return true
    if(label==='已出库')return a.state==='out'
    if(a.state!=='active')return false
    return label==='从未推广'?!m.last:label==='21天未推广'?!!m.last&&m.days>=overdueDays:label==='已有推荐'?count(a)>0:m.pending>0
  }
  const base=items.filter(a=>matchStudy(a)&&(!carrier||(a.carrier||'pending')===carrier)&&
    (!countRun&&!digit||matchRun(facts.get(a.id)!,digit,Number(countRun)||4,rule==='exact'&&!!countRun))&&
    (!verified||(verified==='region'?a.regionPending:verified==='plan'?a.rentKnown===false:verified==='masked'?a.title.includes('*'):!a.carrier))&&(!region||city(a.region)===region)&&(!cat||grade(a)===cat)&&
    (!feature||features(a.title).includes(feature))&&(!state||a.state===state)&&
    (!amount[0]||a.rentKnown!==false&&a.rent>=+amount[0]*100)&&(!amount[1]||a.rentKnown!==false&&a.rent<=+amount[1]*100)&&
    (!amount[2]||a.price>=+amount[2]*100)&&(!amount[3]||a.price<=+amount[3]*100)&&
    (!q||searchableNumber([a.title,a.region,mask(a.title),productCode(a.id),a.category,a.carrier,a.description,a.tariffText,
      ...facts.get(a.id)!.patterns.map(p=>p.name),...summary(a)?.points.map(p=>p.point.title)||[]].join(' ')).includes(searchableNumber(q))))
  const filtered=base.filter(a=>quick(a,status))
  const sortKey=sort.replace('-','')
  const value=(a:Asset)=>sortKey==='last'?stats.get(a.id)!.last:sortKey==='price'?a.price:a.rent
  filtered.sort((a,b)=>{
    if(sortKey==='last'&&a.state!==b.state)return ['active','paused','out'].indexOf(a.state)-['active','paused','out'].indexOf(b.state)
    if(sortKey==='rent'&&(a.rentKnown===false)!==(b.rentKnown===false))return a.rentKnown===false?1:-1
    return (value(a)-value(b))*(sort.startsWith('-')?-1:1)
  })
  const {rows,pager,page}=usePage(filtered,15,[stage,q,status,state,cat,amount,carrier,region,sort,feature,countRun,digit,rule,verified].join('|'),saved?.page)
  const selected=items.filter(a=>picked.includes(a.id))
  const validSelection=selected.length===picked.length&&selected.every(a=>a.state==='active')
  const viewLabel=admin?'搜索号码、结构、编号或营销点':'搜索号码或尾号'
  const all=!!rows.length&&rows.every(r=>picked.includes(r.id))
  function selectAll(){pick(all?picked.filter(k=>!rows.some(a=>a.id===k)):[...new Set([...picked,...rows.map(a=>a.id)])])}
  function stock(key:string){show({type:'stock',ids:picked,key,kind:'product',onConfirm:async()=>pick([])})}
  function reset(){filterStage('');setRun('');setDigit('');setRule('exact');filterVerified('');setExtra(false);setQ('');setStatus(quickFilters[0]);setState('');setCat('');setRegion('');setCarrier('');setAmount(['','','','']);setFeature('');setSort('last')}
  const cities=[...new Set(items.map(a=>city(a.region)).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'zh'))
  const head=(key:string,title:string)=>{
    const Icon=sortKey!==key?ArrowUpDown:sort.startsWith('-')?ArrowDown:ArrowUp
    return <button title={key==='last'?promotionHelp:undefined} className={'sort '+(key===sortKey?'positive':'')} onClick={()=>setSort(sort===key?'-'+key:key)}>{title}<Icon size={13}/></button>
  }
  const choose=(id:string)=>pick(v=>v.includes(id)?v.filter(x=>x!==id):[...v,id])
  return <section className="box v-products">
    <div className={'v-filters'+(extra?' showing':'')}>
      <div className="toolbar bare">
        <SearchBox value={q} onChange={setQ} placeholder={viewLabel}/>
        <Select aria="归属地" value={region} onChange={setRegion} options={[['','全部归属地'],...cities]}/>
        <Select aria="号码分类" value={cat} onChange={setCat} options={[['','号码分类'],...categories.product,...(items.some(a=>grade(a)==='待确认')?['待确认']:[])]}/>
        {!groupId&&<Select aria="库存状态" value={state} onChange={v=>{setState(v);if(v!=='active'&&v||status==='已出库')setStatus(quickFilters[0])}} options={[['','库存状态'],['active','在库'],['paused','暂停推广'],['out','已出库']]}/>}
        {admin&&<Select aria="研究状态" value={stage} onChange={v=>{filterStage(v);setStatus(quickFilters[0]);setState('')}} options={[['','研究状态'],['stock','在库号码'],['done','已研究'],['ready','有待用营销点'],['todo','待研究'],['review','待复核'],['check','待核实资料']]}/>}
        <Button icon={Filter} className="l1-filters-toggle" aria-expanded={extra} variant={extra||more?'soft':'plain'} onClick={()=>setExtra(!extra)}>{extra?'收起筛选':'更多筛选'}{more?' · 已选':''}</Button>
        {filteredOn&&<Button variant="text" icon={RotateCcw} onClick={reset}>重置</Button>}
      </div>
      {extra&&<div className="range-filters">
        {['套餐资费（元/月）','靓号价格（元）'].map((name,i)=><Field key={name} label={name}><div className="inline">{['最低','最高'].map((ph,j)=><Fragment key={j}>{j>0&&<span>–</span>}<input type="number" min={0} step=".01" aria-label={ph+name} className="control" placeholder={ph} value={amount[2*i+j]} onChange={e=>setAmount(vals=>vals.map((x,n)=>n===2*i+j?e.target.value:x))}/></Fragment>)}</div></Field>)}
        <Field label="尾部连号"><div className="inline l1-run">
          <Select aria="匹配方式" value={rule} onChange={setRule} options={[['exact','恰好'],['min','至少']]}/>
          <Select aria="连号长度" value={countRun} onChange={setRun} options={[['',digit?'至少四连':'不限长度'],...[3,4,5,6,7,8,9,10,11].map(n=>[String(n),n+' 连'] as const)]}/>
          <Select aria="连号数字" value={digit} onChange={v=>{setDigit(v);if(v&&!countRun){setRun('4');setRule('min')}}} options={[['','任意数字'],...'0123456789']}/>
        </div></Field>
        <Field label="资料核实"><Select aria="资料核实" value={verified} onChange={filterVerified} options={[['','全部资料'],['region','归属地待核实'],['carrier','运营商待核实'],['plan','套餐待核实'],['masked','脱敏号码']]}/></Field>
        <Field label="营销特征"><Select aria="营销特征" value={feature} onChange={setFeature} options={[['','全部特征'],...new Set(items.flatMap(a=>features(a.title)))]}/></Field>
      </div>}
      <div className="carriers" aria-label="运营商筛选">{['',...carriers,...(items.some(a=>!a.carrier)?['pending']:[])].map(name=><button key={name} type="button" aria-pressed={carrier===name} onClick={()=>setCarrier(name)}>{name?<Carrier name={name==='pending'?'待核实':name} full/>:'全部运营商'}</button>)}</div>
    </div>
    <div className="quick-filters">{quickFilters.filter(k=>!groupId||k!=='已出库').map(k=><button key={k} aria-pressed={k===status} onClick={()=>{setStatus(k);if(state==='out'||state==='paused'||k==='已出库')setState('')}}>{k}<small>{base.filter(a=>quick(a,k)).length}</small></button>)}</div>
    <div className="mobile-sort"><Select value={sort} aria="排序方式" onChange={setSort} options={[['-last','最近推广优先'],['last','长期未推广优先'],['price','价格从低到高'],['-price','价格从高到低'],['rent','套餐从低到高'],['-rent','套餐从高到低']]}/></div>
    {!!picked.length&&<div className="selection-bar"><strong>已选 {picked.length} 件</strong><button onClick={()=>pick([])}>取消选择</button><span className="grow"/>
      {can(s.me,'stock')&&<>{selected.every(a=>a.state==='active')&&<button onClick={()=>stock('paused')}>暂停推广</button>}{selected.every(a=>a.state!=='active')&&<button onClick={()=>stock('active')}>恢复推广</button>}{selected.every(a=>a.state!=='out')&&<button className="red" onClick={()=>stock('out')}>批量出库</button>}</>}
      {admin&&picked.length>=2&&<Button variant="soft" className="sm" icon={GitCompareArrows} disabled={!validSelection||picked.length>6||selected.some(a=>!phonePattern.test(a.title))} onClick={()=>show({type:'study',target:{mode:'compare',ids:picked}})}>对比研究</Button>}
      <Button variant="primary" className="sm" icon={Palette} disabled={!validSelection||picked.length>6} onClick={()=>show({type:'studio',kind:'product',ids:picked})}>{picked.length>1?'组合对比':'自主搭配'}</Button>
      {picked.length>6&&<small>对比研究和对比海报最多选择 6 个号码</small>}
    </div>}
    {rows.length?<div className="v-table" role="table" aria-label="商品列表">
      <div className="v-row v-header" role="row">
        <input aria-label="选择当前页" type="checkbox" checked={all} onChange={selectAll} ref={e=>{if(e)e.indeterminate=!all&&rows.some(a=>picked.includes(a.id))}}/>
        <span>商品号码</span><span className="v-carrier">运营商</span><span className="v-city">归属地</span><span>分类</span>
        <span>{head('rent','套餐')}</span><span>{head('price','靓号价格')}</span><span>{head('last','上次推广时间')}</span><span>营销方案</span><span>操作</span>
      </div>
      {rows.map(a=>{
        const m=stats.get(a.id)!,expanded=open.includes(a.id),plans=count(a)+(manual.get(a.id)||0)
        const n=a.title,f=facts.get(a.id)!,result=summary(a)
        const detail=admin?()=>openDetail(a):()=>toggle(a.id)
        return <Fragment key={a.id}><div className={'v-row v-record'+(expanded?' is-expanded':'')} role="row" onClick={detail}>
          <input aria-label={'选择 '+n+' '+productCode(a.id)} type="checkbox" checked={picked.includes(a.id)} onClick={e=>e.stopPropagation()} onChange={()=>choose(a.id)}/>
          <div className="v-title l1-number">
            <button type="button" className="l1-number-link" title={productCode(a.id)+' · '+f.primary} onClick={e=>{e.stopPropagation();detail()}}>
              <strong>{n.slice(0,-4)}<b>{n.slice(-4)}</b></strong>{(collisions.get(n)||0)>1&&<span className="l1-code" title={'显示相同的号码 · '+productCode(a.id)}>#{productCode(a.id).slice(1,5)}</span>}{!admin&&<ChevronRight size={14}/>}
            </button>
            <div className="l1-subline"><span title={f.primary}>{f.primary}</span>
              {admin&&f.phone&&<button type="button" className={'l1-status '+(result?.ready?'ready':result?.review?'review':'')} onClick={e=>{
                e.stopPropagation();show({type:'studyPreview',target:{mode:'single',id:a.id}})
              }}>{a.state==='active'?statusText(result):'查看档案'}</button>}
            </div>
            {a.state!=='active'&&<span className="small">{a.state==='out'?'已出库':'暂停推广'}</span>}
            <small>{a.region} · {a.carrier||'待核实'}</small>
          </div>
          <span className="v-carrier"><Carrier name={a.carrier}/></span><span className="v-city ellipsis" title={a.region}>{city(a.region)||'—'}</span><span className="v-grade"><Label>{grade(a)==='个性号码'?'个性':grade(a)}</Label></span>
          <span className="v-rent ellipsis" title={rentLabel(a)}><i>套餐 </i>{a.rentKnown===false?a.tariffText||'—':'¥'+yuan(a.rent)}</span><strong className="v-price"><i>售价 </i>¥{yuan(a.price)}</strong>
          <span className="v-recent"><i>上次推广时间</i><LastPromotion at={m.last} onOpen={()=>admin?openDetail(a,'works'):show({type:'asset',id:a.id,key:'works'})}/></span>
          <button className={'v-plans '+(plans?'positive':'muted')} onClick={e=>{e.stopPropagation();if(admin)openDetail(a,'plans');else toggle(a.id)}}><i>营销方案 </i>{plans?plans+' 个':'未生成'}</button>
          <div className="inline v-options" onClick={e=>e.stopPropagation()}><Button variant="text" onClick={()=>admin?openDetail(a):show({type:'asset',id:a.id})}>详情</Button><AssetMenu asset={a}/></div>
        </div>{expanded&&<Recommendations a={a} history={m}/>}</Fragment>
      })}
    </div>:<Empty title={items.length?'没有匹配的商品':'商品库还是空的'} icon={PackageOpen} detail={items.length?'请调整搜索条件或清空筛选。':'可以单条添加商品，或用表格统一导入。'}>{filteredOn&&<Button onClick={reset}>清空筛选</Button>}</Empty>}
    {rows.length>0&&<PromotionLegend/>}
    {pager}
  </section>
}
