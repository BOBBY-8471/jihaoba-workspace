import {useEffect,useState} from 'react'
import type {ReactNode} from 'react'
import {ArrowRight,BookOpen,Bot,BriefcaseBusiness,Building2,CalendarClock,ChartNoAxesCombined,ChevronRight,CircleHelp,Ellipsis,FilePenLine,Filter,FolderOpen,Gem,Users,Heart,History,Layers3,LayoutGrid,List,LoaderCircle,Merge,Play,Plus,Radar,RotateCcw,Search,ShieldCheck,Star,Tags,Trash2,TrendingUp,Wallet,X} from 'lucide-react'
import {dayKey,kinds,relative} from '../shared/model'
import {activeJob,ideaKnowledge} from '../shared/creative'
import {budgetBands,discoveryPaths,evidenceTypes,marketCarriers,marketRecommendation,marketScore,marketSearchText,marketTaxonomy,phoneLevels,purchaseStages,sourceCount,trustLevels,valueGrades,webSources} from '../shared/market'
import type {MarketPoint} from '../shared/market'
import {titles,useApp} from './context'
import {Button,Dropdown,Empty,Field,Label,PageTitle,SearchBox,Segmented,Select,usePage} from './ui'
import {MarketAgent,MarketResearch} from './MarketResearch'
import {MarketRecords} from './MarketRecords'
import {MarketDaily} from './MarketDaily'

export function usePointActions(){
  const {state:s,show,go,act,toast,confirm,clear}=useApp()
  function run(name:string,point:MarketPoint,more:object={},done=''){
    void act(name,{id:point.id,updatedAt:point.updatedAt,...more}).then(()=>{if(done)toast(done)}).catch(e=>toast(e.message,'error'))
  }
  return {
    edit:(p:MarketPoint)=>show({type:'marketForm',id:p.id}),
    detail:(p:MarketPoint,key='overview')=>show({type:'marketDetail',id:p.id,key}),
    more:(p:MarketPoint)=>go('insight',{tab:'research',seed:p.id}),
    star:(p:MarketPoint)=>run('marketFavorite',p,{wanted:!p.starredBy.includes(s.me.id)}),
    ignore:(p:MarketPoint)=>run('marketIgnore',p,{ignored:!p.ignored},p.ignored?'需求已恢复':'已移至忽略列表，可在需求状态中恢复'),
    remove:(p:MarketPoint)=>confirm('删除这条需求？','将删除「'+p.title+'」及其关联证据，研究记录仍然保留。此操作无法撤销。',async()=>{
      await act('marketDelete',{id:p.id,updatedAt:p.updatedAt})
      clear();toast('已删除需求')
    },true)
  }
}
export function canEditPoint(p:MarketPoint,admin:boolean,user:string){return admin||p.creator===user&&p.origin==='人工录入'}
export function PointMenu({point:p,fitViewport=true}:{point:MarketPoint;fitViewport?:boolean}){
  const {state:s,show}=useApp(),actions=usePointActions()
  const admin=s.view==='admin'
  return <Dropdown fitViewport={fitViewport} trigger={<button aria-label={p.title+' 更多操作'} className="icon-btn" type="button"><Ellipsis size={18}/></button>}>{close=>{
    const invoke=(fn:()=>void)=>()=>{close();fn()}
    return <div className="menu">
      <button onClick={invoke(()=>actions.detail(p))}><FolderOpen/>查看详情</button>
      <button onClick={invoke(()=>actions.detail(p,'sources'))}><BookOpen/>查看来源</button>
      {canEditPoint(p,admin,s.me.id)&&<button onClick={invoke(()=>actions.edit(p))}><FilePenLine/>编辑需求</button>}
      {admin&&<>
        <button onClick={invoke(()=>actions.more(p))}><Radar/>深入研究</button>
        {!p.archived&&<button onClick={invoke(()=>show({type:'marketMerge',id:p.id}))}><Merge/>合并相似需求</button>}
        {!p.archived&&<button onClick={invoke(()=>actions.ignore(p))}>{p.ignored?<><RotateCcw/>恢复需求</>:<><X/>忽略需求</>}</button>}
        <button className="red" onClick={invoke(()=>actions.remove(p))}><Trash2/>删除需求</button>
      </>}
    </div>
  }}</Dropdown>
}
export function Favorite({point:p}:{point:MarketPoint}){
  const {state:s}=useApp(),actions=usePointActions(),on=p.starredBy.includes(s.me.id)
  return <button className={'icon-btn mk-favorite'+(on?' chosen':'')} aria-label={(on?'取消收藏':'收藏')+p.title} title={on?'取消收藏':'收藏'} aria-pressed={on} type="button" onClick={()=>actions.star(p)}>
    <Star size={17} fill={on?'currentColor':'none'}/>
  </button>
}
export function PointScore({point:p}:{point:MarketPoint}){
  const value=marketScore(p.ratings)
  return value?<Label tone={value.grade==='S'?'orange':value.grade==='A'?'green':'gray'}>{value.grade} 级 · {value.score} 分</Label>:<span className="mk-muted">未评分</span>
}
export function PointTrust({point:p}:{point:MarketPoint}){
  const c=p.confidence
  return <Label tone={c==='高'?'green':c==='中'?'blue':c==='低'?'gray':'orange'} dot>{c==='待验证'?c:'可信度'+c}</Label>
}
const catIcons=[Users,BriefcaseBusiness,Building2,ChartNoAxesCombined,TrendingUp,Gem,Heart,Wallet,ShieldCheck]
function categoryIcon(name:string){
  return catIcons[marketTaxonomy.findIndex(g=>g.name===name)]||Tags
}
export function PointVoice({point:p}:{point:MarketPoint}){
  return <div className="mk-voice"><span>客户内心独白 · 模拟</span><p>{p.voice}</p></div>
}
export function evidenceBrief(p:MarketPoint){
  const main=p.sources.find(v=>!v.crossIndustry&&v.type==='直接需求')||p.sources.find(v=>!v.crossIndustry)||p.sources[0]
  if(!main)return p.next||'暂无原始材料，待补充'
  const cross=p.sources.some(v=>v.crossIndustry)
  const label=main.crossIndustry?'跨行业参考':main.channel+(cross?'与跨行业参考':'')
  return label+' · '+(main.reason&&main.reason!=='人工补充'?main.reason:main.title)
}
function PointCard({point:p,staff}:{point:MarketPoint;staff:boolean}){
  const actions=usePointActions(),Icon=categoryIcon(p.category)
  return <article className="box mk-card">
    <div className="mk-card-top">
      <span className="mk-topic"><Icon size={15}/>{p.category}</span>
      {p.archived?<Label>{p.archived}</Label>:p.ignored?<Label>已忽略</Label>:<PointTrust point={p}/>}
      <span className="grow"/><Favorite point={p}/><PointMenu point={p}/>
    </div>
    <button type="button" className="mk-title" onClick={()=>actions.detail(p)}><h3>{p.title}</h3></button>
    {p.voice?<PointVoice point={p}/>:<p className="mk-summary">{p.need||p.scene||'尚未补充具体诉求'}</p>}
    <div className="mk-facts">
      <span>目标客户</span><b>{p.audience||'待补充'}</b>
      {p.scene&&<><span>触发场景</span><b>{p.scene}</b></>}
      {p.cause&&<><span>深层动机</span><b>{p.cause}</b></>}
      <span>决策障碍</span><b>{p.pain||'待补充'}</b>
      <span>{p.sources.length?'研究依据':'待验证方向'}</span><b>{evidenceBrief(p)}</b>
    </div>
    <div className="mk-card-tags">
      <Label tone={p.discovery==='直接发现'?'blue':'gray'}>{p.discovery}</Label>
      {p.ratings.length>0?<PointScore point={p}/>:p.topic&&<Label>{p.topic}</Label>}
      <small>{p.origin}</small>
      {p.review&&<small title={p.review.reason}>{p.review.kind} · 新颖性 {p.review.novelty} · 营销可用性 {p.review.usability}</small>}
    </div>
    <div className="mk-card-footer">
      <Button variant="ghost" icon={BookOpen} onClick={()=>actions.detail(p,'sources')}>{p.sources.length?sourceCount(p)+' 个来源':'查看来源'}</Button>
      <span className="grow"/>
      <Button variant="ghost" onClick={()=>actions.detail(p)}>详情</Button>
      {!staff&&<Button variant="text" onClick={()=>actions.more(p)}>深入研究<ArrowRight size={14}/></Button>}
    </div>
  </article>
}
function PointList({list}:{list:MarketPoint[]}){
  const {state:s}=useApp(),actions=usePointActions()
  return <div className="box scroll-table mk-table"><table>
    <thead><tr>{['需求点 / 客户','分类','商业价值','证据可信度','来源','更新','操作'].map(k=><th key={k}>{k}</th>)}</tr></thead>
    <tbody>{list.map(p=><tr key={p.id}>
      <td><button className="mk-list-title" onClick={()=>actions.detail(p)}><b>{p.title}</b><small>{p.audience||'客群待补充'} · {p.archived||p.discovery} · {p.origin}</small></button></td>
      <td>{p.category}</td><td><PointScore point={p}/></td><td><PointTrust point={p}/></td>
      <td><button className="link" onClick={()=>actions.detail(p,'sources')}>{sourceCount(p)} 个</button></td><td>{relative(p.updatedAt,s.now)}</td>
      <td><div className="inline"><Favorite point={p}/><PointMenu point={p}/></div></td>
    </tr>)}</tbody>
  </table></div>
}
const initFilters={category:'',audience:'',band:'',level:'',carrier:'',region:'',source:'',grade:'',trust:'',stage:'',from:'',to:'',status:'',type:'',discovery:''}
const unique=(items:string[])=>[...new Set(items.filter(Boolean))]
const high=(p:MarketPoint)=>(marketScore(p.ratings)?.score??0)>=80
export function Market({staff,legacy}:{staff:boolean;legacy:ReactNode}){
  const {state:s,page,go,show,query}=useApp()
  const tab=staff?'library':query.get('tab')||'library'
  const current=s.marketJobs?.find(activeJob)
  const [old,openOld]=useState(false)
  const taskId=!staff&&tab==='records'?query.get('task'):null
  const pointId=query.get('point'),sources=query.get('view')==='sources'
  const hasTask=!!taskId&&s.marketJobs?.some(t=>t.id===taskId)
  const hasPoint=!!pointId&&s.marketPoints?.some(p=>p.id===pointId)
  useEffect(()=>{
    if(hasTask&&taskId)show({type:'marketTask',id:taskId})
    else if(hasPoint&&pointId)show({type:'marketDetail',id:pointId,key:sources?'sources':'overview'})
  },[taskId,pointId,hasTask,hasPoint,sources,show])
  const research=()=>go('insight',{tab:'research'})
  const labels:Record<string,string>={library:'市场需求库',research:'市场研究',daily:'定时研究',records:'研究记录',agent:'数字员工'}
  if(!s.marketConfig)return <div className="page-stack"><PageTitle title="市场需求库"/><Empty title="当前服务还没有载入市场需求部" detail="请重新启动新版工作台。"/>{legacy}</div>
  return <div className="page-stack mk-page">
    <PageTitle title={staff?titles[page]:labels[tab]||labels.library} description={staff?null:(s.knowledge[0]||ideaKnowledge).brand+' · 市场需求部'}>
      {tab==='library'&&<Button icon={Plus} variant={staff?'primary':'plain'} onClick={()=>show({type:'marketForm'})}>新增需求</Button>}
      {!staff&&tab!=='research'&&<Button variant="primary" icon={Radar} onClick={research}>发起研究</Button>}
    </PageTitle>
    {staff?<Segmented style="tabs" value="insight" items={kinds.map(k=>[k,titles[k]] as const)} onChange={kind=>go('marketing',{kind})}/>:
    <div className="mk-nav">
      <Segmented style="tabs" value={tab} onChange={t=>go('insight',t==='library'?{}:{tab:t})} items={[
        ['library',<><Layers3 size={16}/>市场需求库</>],['research',<><Radar size={16}/>市场研究</>],
        ['daily',<><CalendarClock size={16}/>定时研究</>],
        ['records',<><History size={16}/>研究记录{current&&<i className="idea-live"/>}</>],['agent',<><Bot size={16}/>数字员工</>]
      ]}/>
      <div className="inline">
        {tab==='library'&&<Button variant="ghost" icon={Tags} onClick={()=>show({type:'marketCategories'})}>分类管理</Button>}
        <Button variant="ghost" icon={BookOpen} onClick={()=>show({type:'knowledge',key:'market'})}>企业知识</Button>
      </div>
    </div>}
    {current&&tab!=='records'&&<button className="idea-progress" onClick={()=>show({type:'marketTask',id:current.id})}><LoaderCircle size={16} className="spin"/><span className="grow">{current.title} · {current.step}</span>查看进度<ChevronRight size={16}/></button>}
    {tab==='research'?<MarketResearch/>:tab==='daily'?<MarketDaily/>:tab==='records'?<MarketRecords/>:tab==='agent'?<MarketAgent/>:<>
      <MarketLibrary staff={staff}/>
      {!!s.assets.some(a=>a.kind==='insight')&&<div className="mk-legacy">
        <Button variant="ghost" icon={History} onClick={()=>openOld(v=>!v)} aria-expanded={old}>{old?'收起历史情报':'查看历史情报'} · {s.assets.filter(a=>a.kind==='insight').length} 条</Button>
        {old&&legacy}
      </div>}
    </>}
  </div>
}

function MarketLibrary({staff}:{staff:boolean}){
  const {state:s,go,show}=useApp()
  const points=s.marketPoints,groups=s.marketConfig[0]?.groups||marketTaxonomy
  const finished=new Map(s.marketJobs.map(j=>[j.id,j.endedAt]))
  const [filters,set]=useState(initFilters),[search,change]=useState(''),[expand,open]=useState(false),[shortcut,pick]=useState('')
  const [layout,view]=useState(localStorage.getItem('market-layout')==='list'?'list':'grid'),[sort,order]=useState('更新优先')
  const patch=(values:Partial<typeof filters>)=>set(old=>({...old,...values}))
  const reset=()=>{set(initFilters);change('');pick('')}
  const starred=(p:MarketPoint)=>p.starredBy.includes(s.me.id)
  const today=(p:MarketPoint)=>p.origin!=='演示示例'&&dayKey(p.createdAt)===dayKey(s.now)
  const pending=(p:MarketPoint)=>p.confidence==='待验证'
  const active=points.filter(p=>!p.ignored&&!p.archived),running=s.marketJobs.find(activeJob)
  const stats=[
    {key:'',label:'全部需求',count:active.length,Icon:Layers3,tone:'blue'},
    {key:'today',label:'今日新增',count:active.filter(today).length,Icon:ChartNoAxesCombined,tone:'green'},
    {key:'high',label:'高价值需求',count:active.filter(high).length,Icon:Gem,tone:'purple'},
    {key:'pending',label:'待验证',count:active.filter(pending).length,Icon:CircleHelp,tone:'orange'},
    {key:'saved',label:'我的收藏',count:active.filter(starred).length,Icon:Star,tone:'orange'},
    ...staff?[]:[{key:'jobs',label:'研究任务',count:running?'运行中':'空闲',Icon:running?LoaderCircle:Radar,tone:'green'}]
  ]
  const f=filters,q=search.trim().toLowerCase()
  const list=points.filter(p=>{
    if(f.status!=='全部状态'&&(f.status==='已忽略'?!p.ignored:f.status?p.archived!==f.status:p.ignored||!!p.archived))return false
    if(f.discovery&&p.discovery!==f.discovery)return false
    if(shortcut==='today'&&!today(p)||shortcut==='high'&&!high(p)||shortcut==='pending'&&!pending(p)||shortcut==='saved'&&!starred(p))return false
    if(f.audience&&!p.audience.includes(f.audience)||f.band&&p.band!==f.band||f.level&&!p.levels.includes(f.level)||
      f.carrier&&!p.carriers.includes(f.carrier)||f.region&&!p.region.includes(f.region)||f.trust&&p.confidence!==f.trust||
      f.stage&&p.stage!==f.stage||f.grade&&marketScore(p.ratings)?.grade!==f.grade||f.type&&p.type!==f.type||
      f.source&&p.origin!==f.source&&!p.sources.some(v=>v.channel===f.source)||
      f.from&&dayKey(p.createdAt)<f.from||f.to&&dayKey(p.createdAt)>f.to)return false
    return !q||marketSearchText(p).toLowerCase().includes(q)
  })
  const hasLibrary=!!active.length||!!f.status
  const score=(p:MarketPoint)=>marketScore(p.ratings)?.score??-1
  // All results from a research task appear together. Show the strongest ones first within that batch.
  const updated=(p:MarketPoint)=>Math.max(p.updatedAt,finished.get(p.jobIds.at(-1)||'')||0)
  const value=(p:MarketPoint)=>sort==='综合推荐'?marketRecommendation(p):sort==='高分优先'?score(p):sort==='最新创建'?p.createdAt:sort==='来源最多'?sourceCount(p):updated(p)
  const filtered=list.filter(p=>!f.category||p.category===f.category).sort((a,b)=>value(b)-value(a)||score(b)-score(a)||b.createdAt-a.createdAt)
  const {rows,pager}=usePage(filtered,layout==='grid'?12:15,JSON.stringify([filters,search,sort,layout,shortcut]))
  const moreCount=Object.entries(filters).filter(([k,v])=>v&&!['category','grade','trust'].includes(k)).length
  const option=(k:keyof typeof filters,title:string,options:readonly string[])=>
    <Field label={title}><Select value={f[k]} aria={title} options={[['','不限'],...options]} onChange={v=>patch({[k]:v})}/></Field>
  return <>
    <section className="box mk-stats" aria-label="需求统计">
      {stats.map(({key,label,count,Icon,tone})=><button key={key} type="button" className={shortcut===key&&shortcut?'selected':''} aria-pressed={shortcut===key}
        title={key==='high'?'商业评分达到 80 分，证据可信度单独展示':undefined}
        onClick={()=>{
          if(key==='jobs')return running?show({type:'marketTask',id:running.id}):go('insight',{tab:'records'})
          reset();if(key!==shortcut)pick(key)
        }}>
        <span className={'dept-icon tone-'+tone}><Icon size={18} className={key==='jobs'&&running?'spin':''}/></span>
        <span><small>{label}</small><strong className={key==='jobs'?'mk-running':''}>{count}</strong></span>
      </button>)}
    </section>
    <div className="mk-layout">
      <aside className="box mk-cats">
        <h3>需求分类</h3>
        <nav aria-label="需求分类">{['',...groups.map(g=>g.name)].map(k=>{
          const Icon=k?categoryIcon(k):LayoutGrid
          return <button key={k} aria-pressed={f.category===k} className={f.category===k?'current':''} onClick={()=>patch({category:k})}>
            <Icon size={16}/><span>{k||'全部需求'}</span><small>{k?list.filter(p=>p.category===k).length:list.length}</small>
          </button>
        })}</nav>
      </aside>
      <div className="mk-gallery">
        <div className="mk-toolbar">
          <SearchBox value={search} onChange={change} placeholder="搜索需求、客户或原文"/>
          <Select aria="商业价值" value={f.grade} options={[['','商业价值'],...valueGrades.map(g=>[g,g+' 级'] as const)]} onChange={grade=>patch({grade})}/>
          <Select aria="证据可信度" value={f.trust} options={[['','证据可信度'],...trustLevels]} onChange={trust=>patch({trust})}/>
          <Button icon={Filter} variant={expand||moreCount?'soft':'plain'} onClick={()=>open(!expand)} aria-expanded={expand}>筛选{moreCount?' · '+moreCount:''}</Button>
          <Segmented value={layout} onChange={v=>{view(v);localStorage.setItem('market-layout',v)}} items={[
            ['grid',<span aria-label="卡片视图" title="卡片视图"><LayoutGrid size={17}/></span>],['list',<span aria-label="列表视图" title="列表视图"><List size={18}/></span>]
          ]}/>
        </div>
        {expand&&<div className="box mk-advanced">
          <Field label="客户群体"><input className="control" aria-label="客户群体" value={f.audience} onChange={e=>patch({audience:e.target.value})} placeholder="输入或选择客户" list="mk-filter-customer"/>
            <datalist id="mk-filter-customer">{unique(points.map(p=>p.audience)).map(c=><option key={c} value={c}/>)}</datalist>
          </Field>
          {option('band','预算区间',budgetBands)}{option('level','号码等级',phoneLevels)}{option('carrier','运营商',marketCarriers)}
          <Field label="地区"><input className="control" aria-label="地区" placeholder="省份或城市" value={f.region} onChange={e=>patch({region:e.target.value})}/></Field>
          {option('source','需求来源',['AI 联网研究','AI 假设','人工录入',...s.space==='demo'?['演示示例']:[],'企业真实咨询','经营观察',...webSources])}
          {option('discovery','发现方式',discoveryPaths)}{option('type','证据类型',evidenceTypes)}{option('stage','购买阶段',purchaseStages)}
          <Field label="创建时间从"><input className="control" aria-label="创建时间从" type="date" value={f.from} max={f.to} onChange={e=>patch({from:e.target.value})}/></Field>
          <Field label="创建时间至"><input className="control" aria-label="创建时间至" type="date" value={f.to} min={f.from} onChange={e=>patch({to:e.target.value})}/></Field>
          {!staff&&<Field label="需求状态"><Select value={f.status} aria="需求状态" options={[['','核心需求'],'已忽略','历史服务问题',...s.space==='demo'?['旧版示例']:[],'全部状态']} onChange={status=>patch({status})}/></Field>}
          <Button variant="ghost" icon={RotateCcw} onClick={reset}>重置筛选</Button>
        </div>}
        <div className="mk-sort">
          <span>{shortcut?stats.find(t=>t.key===shortcut)?.label:f.category||f.status||'全部需求'} · {filtered.length} 条</span>
          {Boolean(shortcut||q||Object.values(f).some(Boolean))&&<Button variant="text" onClick={reset}>清除筛选</Button>}
          <span className="grow"/><Select aria="需求排序" value={sort} options={['更新优先','综合推荐','最新创建','高分优先','来源最多']} onChange={order}/>
        </div>
        {rows.length?layout==='grid'?<div className="mk-grid">{rows.map(p=><PointCard key={p.id} point={p} staff={staff}/>)}</div>:<PointList list={rows}/>:
          <div className="box"><Empty icon={hasLibrary?Search:Radar} title={hasLibrary?'没有符合条件的需求':'从一个客户问题开始'}
            detail={hasLibrary?'可以更换关键词，或放宽筛选条件。':'记录客户动心或迟疑的时刻，或让研究员自主研究高价购号的原因。'}>
            {hasLibrary?<Button onClick={reset}>查看全部需求</Button>:<div className="inline"><Button icon={Plus} onClick={()=>show({type:'marketForm'})}>新增需求</Button>
              {!staff&&<Button icon={Play} variant="primary" onClick={()=>go('insight',{tab:'research'})}>发起研究</Button>}</div>}
          </Empty></div>}
        {!!rows.length&&pager}
      </div>
    </div>
  </>
}
