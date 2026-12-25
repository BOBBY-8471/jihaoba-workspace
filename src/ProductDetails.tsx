import {useState} from 'react'
import {ArrowLeft,ChevronRight,Layers3,PenLine,Sparkles} from 'lucide-react'
import type {Asset,Work} from '../shared/model'
import {author,can,fileUrl,sourceLabel,stamp,yuan} from '../shared/model'
import {grade,linkedIds,promotionHistory,rentLabel,wasPublished} from '../shared/promotion'
import {analyzeNumber,dataWarnings,locationParts} from '../shared/phone'
import {definitions,productCode} from '../shared/catalog'
import type {CatalogGroup} from '../shared/catalog'
import {emptySummary,modeLabels,statusText,targetKey} from '../shared/research'
import type {StudySummary,ResearchTarget} from '../shared/research'
import {useApp} from './context'
import {Button,Empty,Label,Note,PageTitle,SectionHead,Segmented} from './ui'
import {AssetMenu} from './Assets'
import {GroupedWorks,LastPromotion,Recommendations} from './Recommendations'
import {ProductTable} from './ProductTable'
import {TargetList} from './ResearchHub'
import {ResearchResults} from './ResearchResults'

type Props={groups:Map<string,CatalogGroup>;studies:Map<string,StudySummary>;history:Map<string,Work[]>}
export function ProductDetails({groups,studies,history}:Props){
  const {state:s,go,query,show}=useApp()
  const record=s.studies.find(r=>r.id===query.get('report'))
  const productId=query.get('product')||(record?.target.mode==='single'?record.target.id:undefined)
  const product=s.assets.find(a=>a.kind==='product'&&a.id===productId)
  const group=groups.get(query.get('group')||'')
  const from=groups.get(query.get('from')||'')
  const target:ResearchTarget|undefined=product?{mode:'single',id:product.id}:group?{mode:'group',id:group.id}:record?.target
  const parent=query.has('hub')||record?'研究记录':group?'分组列表':from?from.name:'全量商品'
  const back=()=>go('product',query.has('hub')||record?{view:'research'}:group?{view:group.kind}:{
    ...(from?{group:from.id}:{}),...(query.has('list')?{list:query.get('list')!}:{}),...(query.has('stage')?{stage:query.get('stage')!}:{})
  })
  const [pane,choose]=useState(query.get('pane')||(product?'info':group?'items':'profile'))
  if(!target)return <Empty title="暂无可显示的商品或分组" detail="分组内没有在库号码时会自动隐藏，过往研究保留在研究记录中。"><Button onClick={back}>返回商品库</Button></Empty>
  const summary=studies.get(targetKey(target))||emptySummary()
  const entries=product?[product]:group?.items||record!.members.map(id=>s.assets.find(a=>a.id===id)).filter((a):a is Asset=>!!a)
  const works=product?s.works.filter(w=>linkedIds(w).includes(product.id)):group?history.get(group.id)||[]:[]
  const active=entries.length>0&&entries.every(a=>a.state==='active'&&analyzeNumber(a.title).phone)&&(!record||record.members.length===entries.length)&&
    (target.mode!=='group'||groups.has(target.id))
  const tabs:[string,string][]=[
    ...(product?[['info','基础资料'] as [string,string]]:[['items',(group?'组内商品 ':target.mode==='compare'?'对比商品 ':'历史成员 ')+entries.length] as [string,string]]),
    ['profile','研究档案'],['points','营销点 '+summary.ready],
  ]
  if(product)tabs.push(['plans','营销方案'])
  if(product||group)tabs.push(['works',(group?'历史推广 ':'关联作品 ')+works.length])
  const title=product?product.title:group?.name||record!.name
  const stats=product?promotionHistory([product],works,s.now).get(product.id)!:undefined
  const jump=(id:string)=>go('product',{product:id,...(group?{from:group.id}:{hub:'1'})})
  return <div className="l1-page l1-detail page-stack">
    <div><Button icon={ArrowLeft} variant="text" onClick={back}>返回{parent}</Button></div>
    <PageTitle title={title} description={product?[productCode(product.id),product.region,product.carrier||'运营商待核实',grade(product),sourceLabel(product)].join(' · '):group?.rule||record!.rule}>
      {product&&<><AssetMenu asset={product}/>
        {can(s.me,'editProduct')&&<Button icon={PenLine} onClick={()=>show({type:'assetForm',kind:'product',id:product.id})}>编辑资料</Button>}
        <Button disabled={product.state!=='active'} onClick={()=>show({type:'studio',kind:'product',ids:[product.id]})}>自主搭配</Button>
      </>}
      <Button variant="primary" icon={Sparkles} disabled={!active} onClick={()=>show({type:'study',target})}>
        {summary.current.length?'再次研究':modeLabels[target.mode]}</Button>
    </PageTitle>
    {product&&<div className="box l1-statline">
      <div><small>靓号标价</small><strong>¥{yuan(product.price)}</strong></div>
      <div><small>套餐资费</small><strong>{rentLabel(product)}</strong></div>
      <div><small>数字结构</small><strong>{analyzeNumber(product.title).primary}</strong></div>
      <div><small>上次推广时间</small><LastPromotion at={stats!.last} onOpen={()=>choose('works')}/></div>
      <div><small>研究进度</small><strong>{statusText(summary)}</strong></div>
    </div>}
    {group&&<div className="box l1-statline">
      <div><small>在库号码</small><strong>{group.items.length} 件</strong></div>
      <div><small>最低标价</small><strong>¥{yuan(group.min)}</strong></div>
      <div><small>最高标价</small><strong>¥{yuan(group.max)}</strong></div>
      <div><small>标价中位数</small><strong>¥{yuan(group.median)}</strong></div>
      <div><small>分组研究</small><strong>{statusText(summary)}</strong></div>
    </div>}
    {summary.review&&<Note tone="warn">商品资料、分组成员或研究配置已变化。原档案保留供核对，其中的营销点已移出待用统计。</Note>}
    <Segmented style="tabs" items={tabs} value={pane} onChange={choose}/>
    {product&&pane==='info'&&<ProductInfo a={product} groups={groups} works={works} summary={summary} onProfile={()=>choose('profile')}/>}
    {product&&pane==='plans'&&<div className="box"><Recommendations a={product} history={stats}/></div>}
    {group&&pane==='items'&&<ProductTable items={group.items} groupId={group.id} studies={studies}/>}
    {record&&pane==='items'&&<div className="box l1-pad stack">
      <div className="l1-caption">下方为研究对象的当前资料。研究时的标价、套餐和比较依据请查看「研究档案」。</div>
      <TargetList items={entries} onPick={jump}/></div>}
    {pane==='works'&&<section className="box l1-pad">
      {group&&<div className="l1-caption">按发布时商品资料归组，同一作品只统计一次。早期无快照的作品使用当前资料。</div>}
      <GroupedWorks works={works}/>
    </section>}
    {(pane==='profile'||pane==='points')&&<ResearchResults key={pane} summary={summary} pane={pane} target={target} active={active} initial={record?.id} onPick={jump}/>}
  </div>
}

function ProductInfo({a,groups,works,summary,onProfile}:{a:Asset;groups:Map<string,CatalogGroup>;works:Work[];summary:StudySummary;onProfile:()=>void}){
  const {state:s,go,show}=useApp()
  const facts=analyzeNumber(a.title),issues=dataWarnings(a,facts)
  const region=locationParts(a.region)
  const related=definitions(a,facts).filter(g=>a.state==='active'&&groups.has(g.id))
  const published=works.filter(w=>wasPublished(w,s.now)).sort((a,b)=>b.publishedAt-a.publishedAt)
  const latest=summary.current[0]
  return <div className="l1-columns">
    <section className="box l1-pad stack">
      <SectionHead title="商品资料" aside={<Label dot tone={a.state==='active'?'green':'gray'}>{sourceLabel(a)}</Label>}/>
      <dl className="l1-facts">
        <dt>商品编号</dt><dd>{productCode(a.id)}</dd>
        <dt>手机号码</dt><dd>{a.title}</dd>
        <dt>归属地</dt><dd>{[...new Set([region.province,region.city].filter(Boolean))].join(' · ')||a.region}
          {a.regionPending&&<>　<Label tone="orange">公式缓存待核实</Label></>}</dd>
        <dt>运营商</dt><dd>{a.carrier||'待核实'}</dd>
        <dt>号码分类</dt><dd>{grade(a)}{a.origin?'　原表归类 · '+a.origin.category:''}</dd>
        <dt>结构特征</dt><dd className="wrap">{facts.patterns.map(p=><Label tone="green" key={p.name}>{p.name}{p.example&&!p.name.includes('连')&&!p.name.startsWith('含')?' · '+p.example:''}</Label>)}</dd>
        <dt>套餐与办理</dt><dd>{[rentLabel(a),a.description].filter(Boolean).join(' · ')}</dd>
        {a.origin&&<><dt>导入来源</dt><dd>{a.origin.file} · {a.origin.sheet} · 第 {a.origin.row} 行</dd></>}
        <dt>最近更新</dt><dd>{stamp(a.updatedAt)}　录入人 · {author(s,a.creator)}</dd>
      </dl>
      {issues.length>0&&<Note tone="warn">{issues.join('。')}。</Note>}
      {a.photo&&<a href={fileUrl(a.photo)} target="_blank" rel="noreferrer"><img src={fileUrl(a.photo)} className="detail-image" alt="商品实拍图"/></a>}
    </section>
    <div className="stack">
      <section className="box l1-pad stack">
        <SectionHead title="研究摘要"><Button variant="text" onClick={onProfile}>查看档案 <ChevronRight size={14}/></Button></SectionHead>
        {latest?<><p>{latest.profile.position}</p><small>{summary.ready} 条待用营销点 · {stamp(latest.createdAt)}</small></>:
          a.state==='active'&&facts.phone?<><p className="small">结合号型与同类选择，分析客户的购买动机、替代偏好和交易顾虑。</p><Button variant="soft" icon={Sparkles} onClick={()=>show({type:'study',target:{mode:'single',id:a.id}})}>开始单品研究</Button></>:<p className="small">仅在库手机号码可发起新研究。</p>}
      </section>
      <section className="box l1-pad stack">
        <SectionHead title="所属分组" aside={<Label>{related.length}</Label>}/>
        <div className="wrap">{related.map(g=><button key={g.id} className="l1-link" onClick={()=>go('product',{group:g.id})}><Layers3 size={14}/>{g.name}<ChevronRight size={13}/></button>)}
        {!related.length&&<p className="small">暂未归入有效分组。</p>}</div>
      </section>
      <section className="box l1-pad stack">
        <SectionHead title="推广情况"/>
        <div className="row-between"><span>成功发布 {published.length} 次</span><small>{published.length?'最近 '+stamp(published[0].publishedAt):'尚未推广'}</small></div>
      </section>
    </div>
  </div>
}
