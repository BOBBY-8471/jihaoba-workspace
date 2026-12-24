import {useMemo,useState} from 'react'
import {ArrowRight,ChevronDown,CircleHelp,Clapperboard,FileText,GalleryVerticalEnd,Images,Palette,Plus,RefreshCw,Sparkles,Trash2} from 'lucide-react'
import {assetLabel,author,fileUrl,formatName,kindName,stamp,statusName,yuan} from '../shared/model'
import type {Asset,Work} from '../shared/model'
import {city,carrierShort,carrierColor,carriers,daysSince,features,grade,lastLabel,linkedIds,priority,promotionIndex,rentLabel,tailOf} from '../shared/promotion'
import type {Promotion} from '../shared/promotion'
import {buildDesign,layouts,matchStyle,supports} from '../shared/studio'
import type {Suggestion} from '../shared/studio'
import {useApp,useBusy} from './context'
import {Button,Drawer,Empty,ErrorText,Label,Note,Platform,Segmented,Status} from './ui'

export function Carrier({name,full=false}:{name:string;full?:boolean}){
  const i=carriers.indexOf(name)
  return <span className="carrier-chip" style={{color:carrierColor[i]||'#6f7e8d'}}><i/>{full?name||'未填写':carrierShort(name)}</span>
}
export function Score({a,index}:{a:Asset;index:Promotion}){
  const {show}=useApp()
  if(index.score===null)return <span className="small">{a.state==='out'?'已出库':'暂停推广'}</span>
  const [label,color]=priority(index.score)
  return <button type="button" className="promo-score" style={{color}} aria-label={'查看推广指数 '+index.score+' 的原因'} title={[label,...index.reasons].join('\n')} onClick={e=>{e.stopPropagation();show({type:'score',id:a.id})}}>
    <i/>{index.score}<span>{label}</span>
  </button>
}
export function PromotionDetail({id}:{id:string}){
  const {state:s,show}=useApp()
  const a=s.assets.find(a=>a.id===id)!,result=promotionIndex(s.assets,s.works,s.now).get(id)!
  const [name,color]=priority(result.score||0)
  return <Drawer title="推广指数" size="small" footer={<div className="footer-right"><Button variant="primary" icon={Images} onClick={()=>show({type:'asset',id,key:'works'})}>查看关联作品</Button></div>}>
    <div className="stack"><div className="score-head"><div><h2>{assetLabel(a)}</h2><small>{a.region} · {a.carrier} · {grade(a)}</small></div>
      <div style={{color}}><b>{result.score??'—'}</b> {result.score===null?'停止推广':name}</div></div>
      {['商品未推广时间','全国同尾号','同地域同尾号','运营商覆盖','待发布内容'].map((label,i)=>{
        const max=[45,20,15,10,10][i]
        return <section className="factor" key={label}><div className="row-between"><strong>{label}</strong><span>{Number(result.points[i].toFixed(2))} / {max} 分</span></div>
          <div><i style={{width:result.points[i]/max*100+'%'}}/></div><p>{result.reasons[i]}</p></section>
      })}
      <Note>按北京时间统计近 21 个自然日，只有成功登记发布才更新最近推广时间。每个维度按权重计分，合计后四舍五入。</Note>
    </div>
  </Drawer>
}
export function useRecommendations(){
  const {state:s}=useApp()
  return useMemo(()=>{
    const styles=new Map(s.styles.map(v=>[v.id,v]))
    const byId=new Map(s.assets.map(a=>[a.id,a]))
    return new Map(s.recommendations.map(r=>{
      const a=byId.get(r.id)
      return [r.id,r.styleIds.flatMap(key=>{const i=styles.get(key);return i&&a&&supports(i,a)?[i]:[]})] as const
    }))
  },[s.styles,s.assets,s.recommendations])
}

export function Recommendations({a,index}:{a:Asset;index?:Promotion}){
  const {state:s,show,act,toast,confirm}=useApp()
  const task=useBusy(),[filter,setFilter]=useState('')
  const styles=useRecommendations().get(a.id)||[]
  const prod=a.kind==='product',active=a.state==='active',admin=s.view==='admin'
  const plans=s.plans.filter(p=>p.sources.includes(a.id))
  const works=s.works.filter(w=>linkedIds(w).includes(a.id))
  const drafts=s.drafts.filter(d=>d.sourceIds.includes(a.id))
  const all=styles.map(i=>matchStyle(i,a,s.works,s.now)).sort((x,y)=>y.score-x.score)
  const comparisons=prod?s.assets.filter(x=>x.id!==a.id&&x.kind==='product'&&x.state==='active'&&city(x.region)===city(a.region)&&tailOf(x)===tailOf(a)&&x.carrier!==a.carrier):[]
  const others=comparisons.filter((x,i)=>comparisons.findIndex(p=>p.carrier===x.carrier)===i).slice(0,2)
  function recommend(){
    void task.run(async()=>{const r=await act('recommend',{id:a.id});setFilter('');toast('已匹配 '+r.count+' 个创作方向')})
  }
  const custom=()=>show({type:'studio',kind:a.kind,ids:[a.id]})
  const related=()=>show({type:'asset',id:a.id,key:'works'})
  const tag=(m:Suggestion)=>{
    if(m.related.some(w=>['making','editing'].includes(w.status)))return '制作中'
    if(m.related.some(w=>w.status==='published'))return '已发布'
    if(m.related.some(w=>['review','held','open'].includes(w.status)))return '已制作'
    if(drafts.some(t=>t.design.styleId===m.style.id))return '已选择'
    if(m.related.some(w=>w.status==='returned'))return '已退回'
    if(m.related.length)return '已停止'
    return '未制作'
  }
  const filtered=all.filter(m=>!filter||(filter==='已使用'?m.related.length>0:filter==='已制作'?m.related.some(w=>!!w.generatedAt):tag(m)===filter))
  const edit=(m:Suggestion)=>{
    const saved=drafts.find(t=>t.design.styleId===m.style.id)
    show({type:'studio',kind:a.kind,ids:saved?.sourceIds||[a.id],productIds:saved?.productIds,
      design:saved?.design||buildDesign(a,m.style,prod?[a]:[]),draftId:saved?.id,angle:m.direction,outputs:saved?.outputs})
  }
  return <section className="recommendations">
    <div className="row-between reco-title"><div className="inline"><Sparkles size={18}/><h3>AI 创作推荐{all.length?'（'+all.length+'）':''}</h3><span className="small">本地规则匹配</span></div>
      <div className="wrap">{active&&<>
        {!!all.length&&<Button variant="text" icon={RefreshCw} busy={task.busy} onClick={recommend}>重新推荐</Button>}
        {!!all.length&&<Button icon={Palette} className="sm" onClick={custom}>自主搭配</Button>}
      </>}<Button variant="text" onClick={related}>关联作品 {works.length}<ArrowRight size={14}/></Button></div>
    </div>
    {prod&&<div className="rec-facts"><span>{assetLabel(a)}</span><Carrier name={a.carrier} full/><span>{a.region}</span><span>{grade(a)}</span><span>¥{yuan(a.price)} · {rentLabel(a)}</span>
      {features(a.title).map(f=><Label key={f}>{f}</Label>)}
      {active&&!!others.length&&<Button variant="text" icon={GalleryVerticalEnd} onClick={()=>{
        const ps=[a,...others]
        show({type:'studio',kind:'product',ids:ps.map(p=>p.id),angle:'运营商对比',design:buildDesign(a,undefined,ps)})
      }}>同城同尾号对比 · {others.length+1} 家运营商</Button>}
    </div>}
    {!prod&&<p className="prose">{a.description||a.topic}{a.source&&<small>　来源 · {a.source}</small>}</p>}
    {active&&!!index?.pending&&<button className="reco-hint" onClick={related}>{index.reasons[4]} <ArrowRight size={14}/></button>}
    <ErrorText text={task.error}/>
    {active&&all.length>0&&<Segmented style="pills" items={[['','全部推荐'],['未制作','未制作'],['已制作','已制作'],['已使用','已使用']]} value={filter} onChange={setFilter}/>}
    {!active?<Note>当前{kindName[a.kind]}已{a.state==='paused'?'暂停推广':prod?'出库':'归档'}，停止推荐和制作。可查看历史关联作品。</Note>:
      !all.length?<div className="rec-blank">
        <strong>当前{kindName[a.kind]}尚未生成创作推荐</strong><p>{prod?'按运营商、归属地、号码特征、套餐资费和靓号价格匹配创作方向。':'根据选题和内容，从风格空间匹配画面与布局。'}</p>
        <div className="wrap"><Button icon={Sparkles} variant="primary" busy={task.busy} onClick={recommend}>AI 推荐方案</Button><Button icon={Palette} onClick={custom}>自主搭配</Button></div>
      </div>:filtered.length?<div className="rec-rail">{filtered.map(m=>{
        const style=m.style,state=tag(m)
        const latest=m.related[0]
        const view=()=>show({type:'work',id:latest.id})
        return <article className="rec-card" key={style.id}>
          <button type="button" className="rec-cover" onClick={()=>edit(m)}><img src={fileUrl(style.file)} alt={style.title}/><span>匹配指数 <b>{m.score}</b></span></button>
          <div><div className="row-between"><strong className="ellipsis" title={style.title}>{style.title}</strong><small className={state==='未制作'?'':'positive'}>{state}</small></div>
            <span className="rec-tags">{[style.visual,layouts[style.layouts[0]-1]].join(' · ')}</span>
            <p title={m.reason}>{m.reason}</p><details className="rec-brief"><summary>建议标题</summary>{m.title}</details>
            <div className="row-between"><Button className="sm" variant="text" onClick={()=>edit(m)}>{latest?'二次创作':'调整'}</Button>
              <Button variant={latest?'plain':'soft'} className="sm" onClick={latest?view:()=>edit(m)}>{latest?state==='制作中'?'查看进度':state==='已发布'?'查看结果':state==='已停止'?'查看历史':'查看作品':state==='已选择'?'继续编辑':'选择制作'}</Button>
            </div></div>
        </article>
      })}</div>:<p className="small">当前筛选没有匹配的推荐。</p>}
    {active&&drafts.map(d=><div key={d.id} className="row-between rec-draft"><span className="ellipsis">草稿 · {d.design.title||d.design.styleName}</span><div className="inline"><Button variant="text" onClick={()=>show({type:'studio',kind:d.kind,ids:d.sourceIds,productIds:d.productIds,planId:d.planId,design:d.design,draftId:d.id,outputs:d.outputs})}>继续编辑</Button>
      <Button variant="ghost" icon={Trash2} aria-label="删除草稿" onClick={()=>confirm('删除草稿','确认移除这份搭配草稿？',async()=>{await act('dropDraft',{id:d.id})},true)}/></div></div>)}
    {(plans.length>0||admin&&active)&&<div className="rec-records">{plans.map(p=><button className="link" key={p.id} onClick={()=>show({type:'plan',id:p.id})}><FileText size={15}/> {p.title} · {works.filter(w=>w.planId===p.id).length} 件作品</button>)}
      {admin&&active&&<button onClick={()=>show({type:'planForm',kind:a.kind,ids:[a.id]})}><Plus size={14}/> 记录营销思路</button>}</div>}
  </section>
}
export function GroupedWorks({works}:{works:Work[]}){
  const {state:s,show}=useApp()
  const [tab,set]=useState('')
  const list=works.filter(w=>!tab||w.status===tab)
  const groups=new Map<string,Work[]>()
  for(const w of list){
    const id=w.planId||w.design?.styleId||w.design?.styleName||w.angle||w.id
    if(!groups.has(id))groups.set(id,[])
    groups.get(id)!.push(w)
  }
  const statuses=['','open','held','published','review','returned','making','editing','failed','invalid'] as const
  return <div className="stack grouped-works">
    <Segmented style="pills" items={statuses.filter(k=>!k||works.some(w=>w.status===k)).map(k=>[k,(k?statusName[k]:'全部')+' '+works.filter(w=>!k||w.status===k).length] as const)} value={tab} onChange={set}/>
    {[...groups].map(([key,items],i)=>{
      const w=items[0]
      const title=s.plans.find(p=>p.id===w.planId)?.title||w.design?.styleName||w.angle
      return <details className="work-cluster" key={key} open={i===0}>
        <summary><ChevronDown size={17}/><div className="grow"><strong>{title}</strong>
          <small>{[w.design?.visual,w.design?.scene,'已制作 '+items.filter(w=>w.generatedAt).length+' 件','已发布 '+items.filter(w=>w.status==='published').length+' 件'].filter(Boolean).join(' · ')}</small></div></summary>
        {items.map(w=><button key={w.id} onClick={()=>show({type:'work',id:w.id})}><Platform name={w.platform}/><span>{w.shooting?'视频脚本':formatName[w.format]}</span><Status work={w}/><small>{w.assignee?author(s,w.assignee):'—'}</small></button>)}
      </details>
    })}
    {!list.length&&<Empty title="暂无关联作品"/>}
  </div>
}

