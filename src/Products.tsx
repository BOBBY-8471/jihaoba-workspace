import {useMemo,useState} from 'react'
import {ArrowRight,ArrowUpFromLine,BookOpen,Boxes,BrainCircuit,ChevronDown,ChevronRight,CircleHelp,FolderSearch,Layers3,MapPin,PackageOpen,Plus,ScanSearch,Sparkles,Tags,Wallet,Waypoints,Wifi} from 'lucide-react'
import type {Asset,Work} from '../shared/model'
import {can,yuan} from '../shared/model'
import {analyzeNumber,dataWarnings,phonePattern} from '../shared/phone'
import {catalog,groupKinds,groupLabels,groupSort,publishedGroups,searchableNumber} from '../shared/catalog'
import type {CatalogGroup,GroupKind} from '../shared/catalog'
import {indexStudies,statusText} from '../shared/research'
import type {StudySummary} from '../shared/research'
import {useApp} from './context'
import {Button,Empty,Label,PageTitle,SearchBox,Segmented,Select} from './ui'
import {ProductTable} from './ProductTable'
import {LastPromotion,promotionHelp,PromotionLegend} from './Recommendations'
import {ProductDetails} from './ProductDetails'
import {ResearchHub} from './ResearchHub'

const groupIcons={area:MapPin,tail:Waypoints,grade:Tags,price:Wallet,carrier:Wifi}
const tabs=[['all','全量商品'],...groupKinds.map(k=>[k,groupLabels[k]] as const)] as const

export function Products({items}:{items:Asset[]}){
  const {state:s,query,go,show}=useApp()
  const groups=useMemo(()=>catalog(s.assets),[s.assets])
  const studies=useMemo(()=>indexStudies(s,groups),[s,groups])
  const history=useMemo(()=>publishedGroups(s.assets,s.works,s.now),[s.assets,s.works,s.now])
  const view=query.get('view')||'all'
  const kind=groupKinds.find(k=>k===view)
  if(query.has('group')||query.has('product')||query.has('report'))return <ProductDetails groups={groups} studies={studies} history={history}/>
  if(view==='research')return <ResearchHub groups={groups} studies={studies}/>
  const live=items.filter(a=>a.state==='active'&&phonePattern.test(a.title))
  const records=live.map(a=>studies.get('single:'+a.id))
  const done=records.filter(r=>r?.current.length).length
  const pending=records.filter(r=>!r?.records.length).length
  const review=records.filter(r=>r?.review).length
  const checked=live.filter(a=>dataWarnings(a).length).length
  const points=[...studies.values()].reduce((n,r)=>n+r.ready,0)
  const metrics=[
    {key:'stock',icon:Boxes,label:'在库号码',value:live.length,hint:'当前可推广的手机号',color:'green'},
    {key:'done',icon:BrainCircuit,label:'已研究单品',value:done,hint:'仅统计有效的单品档案',color:'blue'},
    {key:'todo',icon:ScanSearch,label:'待研究单品',value:pending,hint:'尚未完成研究的在库号码',color:'purple'},
    {key:'points',icon:Layers3,label:'待用营销点',value:points,hint:'包括单品、分组及对比研究',color:'green'},
    {key:'check',icon:CircleHelp,label:'待核实资料',value:checked,hint:'含运营商、套餐、归属地或号型待核实的号码',color:'orange'}
  ]
  return <div className="page-stack assets-page l1-page">
    <PageTitle title="商品库">
      <Button icon={BookOpen} variant="ghost" onClick={()=>show({type:'knowledge'})}>企业知识</Button>
      {can(s.me,'addProduct')&&<>
        <Button icon={ArrowUpFromLine} onClick={()=>show({type:'import'})}>批量导入</Button>
        <Button icon={Plus} onClick={()=>show({type:'assetForm',kind:'product'})}>添加商品</Button>
      </>}
      <Button icon={Sparkles} variant="primary" onClick={()=>go('product',{view:'research'})}>AI 商品研究</Button>
    </PageTitle>
    <section className="box l1-metrics" aria-label="商品研究概况">
      {metrics.map(({key,icon:Icon,label,value,color,hint})=>
        <button key={key} title={hint} onClick={()=>go('product',key==='points'?{view:'research',filter:'ready'}:{stage:key})}>
          <i className={'tone-'+color}><Icon size={19}/></i>
          <span><small>{label}</small><strong>{value.toLocaleString('zh-CN')}</strong></span>
          <ChevronRight size={14}/>
        </button>)}
    </section>
    <div className="l1-nav">
      <Segmented style="tabs" items={tabs} value={kind||'all'} onChange={k=>go('product',k==='all'?{}:{view:k})}/>
      {review>0&&<Button variant="text" onClick={()=>go('product',{stage:'review'})}>{review} 件待复核 <ArrowRight size={14}/></Button>}
    </div>
    {kind?<GroupList kind={kind} groups={groups} studies={studies} history={history}/>:<ProductTable items={items} studies={studies}/>}
  </div>
}

type GroupProps={kind:GroupKind;groups:Map<string,CatalogGroup>;studies:Map<string,StudySummary>;history:Map<string,Work[]>}
function GroupList({kind,groups,studies,history}:GroupProps){
  const {state:s,go,show}=useApp()
  const list=[...groups.values()].filter(g=>g.kind===kind)
  const [q,set]=useState(''),[family,select]=useState(''),[open,expand]=useState<string[]>([])
  const [sort,order]=useState('default')
  const branches=new Map<string,CatalogGroup[]>()
  const matches=(g:CatalogGroup)=>searchableNumber([g.name,g.rule,g.parent,g.family].join(' ')).includes(searchableNumber(q))
  const filtered=list.filter(g=>{
    if(!family)return true
    if(family==='eligible')return g.items.length>=3
    if(family==='todo')return !studies.get('group:'+g.id)?.current.length
    return g.family===family
  })
  const compare=(a:CatalogGroup,b:CatalogGroup)=>sort==='last'||sort==='-last'?
    ((history.get(a.id)?.[0]?.publishedAt||0)-(history.get(b.id)?.[0]?.publishedAt||0))*(sort==='last'?1:-1)||groupSort(a,b):sort==='size'?b.items.length-a.items.length:sort==='min'?a.min-b.min:sort==='max'?b.max-a.max:groupSort(a,b)
  for(const g of filtered)if(g.parent&&matches(g)){
    if(!branches.has(g.parent))branches.set(g.parent,[])
    branches.get(g.parent)!.push(g)
  }
  const parents=list.filter(g=>!g.parent&&(filtered.includes(g)&&matches(g)||branches.has(g.id))).sort(compare)
  const families=[...new Set(list.map(g=>g.family).filter(Boolean) as string[])]
  const max=Math.max(...list.map(g=>g.items.length),1)
  const Icon=groupIcons[kind]
  const nested=kind==='tail'||kind==='area'
  function row(g:CatalogGroup){
    const children=branches.get(g.id)||[]
    const unfolded=open.includes(g.id)||!!q||!!family
    const summary=studies.get('group:'+g.id)
    const last=history.get(g.id)?.[0]
    const goGroup=(pane='items')=>go('product',{group:g.id,pane})
    const toggle=()=>expand(o=>o.includes(g.id)?o.filter(id=>id!==g.id):[...o,g.id])
    return <div key={g.id}>
      <div className={'l1-group-row'+(g.parent?' child':'')} role="row">
        <div className="inline l1-group-name">
          {nested&&<span className="l1-tree">{!!children.length&&<button aria-label={(unfolded?'收起':'展开')+g.name} aria-expanded={unfolded} onClick={toggle} disabled={!!q||!!family}>{unfolded?<ChevronDown size={16}/>:<ChevronRight size={16}/>}</button>}</span>}
          {!g.parent&&<i><Icon size={17}/></i>}
          <button onClick={()=>goGroup()}><strong>{g.name}</strong><small>{g.rule}</small></button>
        </div>
        <button className="l1-count" onClick={()=>goGroup()}><strong>{g.items.length}</strong><span><i style={{width:100*g.items.length/max+'%'}}/></span></button>
        <span className="l1-interval">{g.min===g.max?'¥'+yuan(g.min):'¥'+yuan(g.min)+' – '+yuan(g.max)}</span>
        <span className="l1-middle">¥{yuan(g.median)}</span>
        <button className={'l1-status '+(summary?.ready?'ready':summary?.review?'review':'')} onClick={()=>show({type:'studyPreview',target:{mode:'group',id:g.id}})}>{statusText(summary)}</button>
        <span className="l1-latest"><i>上次推广时间</i><LastPromotion at={last?.publishedAt||0} onOpen={()=>goGroup('works')}/></span>
        <button className="l1-open" onClick={()=>goGroup()}>查看 <ChevronRight size={15}/></button>
      </div>
      {unfolded&&children.sort(compare).map(row)}
    </div>
  }
  return <section className="box l1-groups">
    <div className="toolbar">
      <SearchBox value={q} onChange={set} placeholder={kind==='area'?'搜索省份或城市':kind==='tail'?'搜索结构，如五连8':'搜索分组名称'}/>
      <Select aria="分组筛选" value={family} onChange={select} options={[['','全部分组'],['eligible','至少 3 件'],['todo','待研究或待复核'],...families]}/>
      <Select aria="分组排序" value={sort} onChange={order} options={[['default','默认排序'],['size','在库量从高到低'],['min','最低价从低到高'],['max','最高价从高到低'],['last','长期未推广优先'],['-last','最近推广优先']]}/>
      <span className="grow"/>
      {nested&&<Button variant="text" disabled={!!q||!!family} onClick={()=>expand(open.length?[]:[...branches.keys()])}>{open.length?'全部收起':'全部展开'}</Button>}
      <span className="small">{list.length} 个有效分组</span>
    </div>
    {parents.length?<div role="table" aria-label={groupLabels[kind]}>
      <div className="l1-group-row header" role="row"><span>分组名称</span><span>在库量</span><span className="l1-interval">标价范围（元）</span><span className="l1-middle">中位数</span><span>营销点</span><span className="l1-latest" title={promotionHelp}>上次推广时间</span><span>操作</span></div>
      {parents.map(row)}
      <PromotionLegend/>
      <div className="l1-foot">{kind==='tail'?'同一号码可有多个特征。连号系列按至少四连统计，精确分组只计可确认的尾部长度。':kind==='area'?'省份包含下属城市的在库号码。直辖市单列，公式缓存值请在商品详情核实。':'统计当前在库手机号码，调价和出入库后自动更新。'}</div>
    </div>:<Empty title="没有匹配的分组" icon={FolderSearch} detail={list.length?'请调整搜索词或筛选条件。':'添加在库手机号后，将按实际资料生成分组。'}/>}
  </section>
}
