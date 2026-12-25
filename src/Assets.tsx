import { useMemo,useState } from 'react'
import { ArrowDownToLine, ArrowUpFromLine, ArrowUpDown, Check, ChevronRight, Ellipsis, FilePenLine, FileText, FolderArchive, Lightbulb, ListFilter, Package, PackageOpen, Pencil, Play, Plus, Radar, RotateCcw, Search, Sparkles, SquarePen } from 'lucide-react'
import { author, can, categories, deptName, fileUrl, kindName, kinds, relative, sourceLabel, stamp, yuan } from '../shared/model'
import type { Asset, Kind, Plan, Work } from '../shared/model'
import { useApp,titles } from './context'
import type { Panel } from './context'
import { Button, Drawer, Dropdown, Empty, Field, IconButton, Label, More, Note, PageTitle, Platform, SearchBox, SectionHead, Segmented, Select, Status, kindTone, usePage } from './ui'
import {GroupedWorks,LastPromotion,useRecommendations} from './Recommendations'
import {buildDesign,matchStyle} from '../shared/studio'
import {linkedIds,promotionHistory,grade,features,rentLabel} from '../shared/promotion'

function AssetState({a}:{a:Asset}){
  return <Label tone={a.state==='active'?'green':a.state==='out'?'gray':'orange'} dot>{sourceLabel(a)}</Label>
}
function PriceNumber({a}:{a:Asset}){
  const display=a.title
  return <span className="product-no">{display.slice(0,-4)}<b>{display.slice(-4)}</b></span>
}

export function AssetMenu({asset:a}:{asset:Asset}){
  const {state:s,show,go}=useApp()
  const own=a.creator===s.me.id||s.view==='admin'
  const edit=a.kind==='product'?can(s.me,'editProduct'):own
  const stock=a.kind==='product'?can(s.me,'stock'):own
  return <Dropdown trigger={<button className="icon-btn" type="button" aria-label={a.title+' 更多操作'}><Ellipsis size={18}/></button>}>{close=>{
    const open=(type:Panel['type'],key?:string)=>{close();show({type,id:a.id,ids:[a.id],kind:a.kind,key})}
    return <div className="menu">
      <button onClick={()=>{if(a.kind==='product'&&s.view==='admin'){close();go('product',{product:a.id})}else open('asset')}}><FileText/>查看详情</button>
      {edit&&<button onClick={()=>open('assetForm')}><Pencil/>编辑资料</button>}
      {stock&&a.state!=='active'&&<button onClick={()=>open('stock','active')}><RotateCcw/>{a.kind==='product'?a.state==='paused'?'恢复推广':'恢复入库':'恢复使用'}</button>}
      {stock&&a.state==='active'&&a.kind==='product'&&<button onClick={()=>open('stock','paused')}><FolderArchive/>暂停推广</button>}
      {stock&&a.state!=='out'&&<button className="red" onClick={()=>open('stock','out')}><PackageOpen/>{a.kind==='product'?'商品出库':'归档资料'}</button>}
    </div>
  }}</Dropdown>
}
export function RelatedWorks({works}:{works:Work[]}){
  const {show}=useApp()
  const {rows,pager}=usePage(works,6)
  return <div className="related">{rows.map(w=><button key={w.id} onClick={()=>show({type:'work',id:w.id})}>
    {w.cover?<img src={fileUrl(w.cover)} alt=""/>:<span className="dept-icon tone-gray"><FileText size={15}/></span>}
    <div className="grow"><strong className="ellipsis">{w.title}</strong><small>{w.platform} · {w.format==='image'?'图文':'视频'} · {stamp(w.createdAt)}</small></div><Status work={w}/><ChevronRight size={15}/>
  </button>)}{!rows.length&&<p className="small">暂无关联作品</p>}{works.length>6&&pager}</div>
}
export function AssetDetail({id,initial}:{id:string;initial?:string}){
  const {state:s,show}=useApp()
  const a=s.assets.find(a=>a.id===id)
  const [tab,set]=useState(initial||'info')
  const styles=useRecommendations().get(id)||[]
  if(!a)return <Drawer title="资料详情"><Empty title="资料已移除"/></Drawer>
  const works=s.works.filter(w=>linkedIds(w).includes(a.id))
  const plans=s.plans.filter(p=>p.sources.includes(a.id))
  const edit=a.kind==='product'?can(s.me,'editProduct'):s.view==='admin'||a.creator===s.me.id
  const product=a.kind==='product'
  return <Drawer size="side" title={kindName[a.kind]+'详情'} footer={<><AssetMenu asset={a}/><div className="footer-right">
    {edit&&<Button icon={Pencil} onClick={()=>show({type:'assetForm',id:a.id,kind:a.kind})}>编辑资料</Button>}
    <Button icon={Sparkles} variant="primary" disabled={a.state!=='active'} onClick={()=>show({type:'studio',kind:a.kind,ids:[a.id]})}>制作内容</Button></div></>}>
    <div className="stack asset-detail">
      <div className="detail-summary"><div className="wrap"><AssetState a={a}/><Label>{product?grade(a):a.category}</Label>{product&&features(a.title).map(f=><Label key={f}>{f}</Label>)}</div><h1>{product?<PriceNumber a={a}/>:a.title}</h1>
        {product?<div className="item-prices"><span>靓号价格 <strong>¥{yuan(a.price)}</strong></span><span>套餐资费 <strong>{rentLabel(a)}</strong></span></div>:<p>{a.source||'未注明来源'}</p>}
      </div>
      <Segmented style="tabs" items={[['info','基本资料'],['plans',<>营销方案 <b>{plans.length+styles.length}</b></>],['works',<>关联作品 <b>{works.length}</b></>]]} value={tab} onChange={set}/>
      {tab==='info'&&<>
        <dl className="detail-dl">
          {product?<><dt>归属地</dt><dd>{a.region||'—'}</dd><dt>运营商</dt><dd>{a.carrier||'未填写'}</dd><dt>号码分类</dt><dd>{grade(a)==='待确认'?a.category+' · 待确认':a.category}</dd><dt>上次推广时间</dt><dd><LastPromotion at={promotionHistory([a],works,s.now).get(a.id)!.last} onOpen={()=>set('works')}/></dd></>:<><dt>适合形式</dt><dd>{a.formats.map(f=>f==='image'?'图文':'视频').join('、')}</dd></>}
          {a.kind==='insight'&&<><dt>营销价值</dt><dd>{a.value}</dd><dt>研究依据</dt><dd>{a.evidence||'待补充'}</dd></>}
          <dt>{product?'套餐条件':a.kind==='idea'?'创意内容':'分析结论'}</dt><dd>{a.description||'暂未填写'}</dd>
          {!product&&<><dt>建议选题</dt><dd>{a.topic||'—'}</dd></>}
          <dt>添加人</dt><dd>{author(s,a.creator)}</dd><dt>更新时间</dt><dd>{stamp(a.updatedAt)}</dd>
        </dl>
        {a.photo&&<a href={fileUrl(a.photo)} target="_blank" rel="noreferrer"><img className="detail-image" alt="商品实拍图" src={fileUrl(a.photo)}/></a>}
        <h3>历史营销情况</h3>
        <div className="summary-line">{['图文产出','视频产出','已发布'].map((title,i)=><div key={title}><b>{works.filter(w=>i===2?w.status==='published':w.generatedAt&&w.format===(i?'video':'image')).length}</b><small>{title}</small></div>)}</div>
        {s.view==='admin'&&works.some(w=>w.feedback)&&<div className="note green">已登记 {works.filter(w=>w.feedback).length} 条发布反馈，共收到 {works.reduce((n,w)=>n+(w.feedback?.inquiries||0),0)} 次咨询。</div>}
      </>}
      {tab==='works'&&<GroupedWorks works={works}/>}
      {tab==='plans'&&<>
        {s.view==='admin'&&<Button icon={Plus} onClick={()=>show({type:'planForm',kind:a.kind,ids:[a.id]})}>新增营销方案</Button>}
        {styles.map(style=>{
          const item=matchStyle(style,a,s.works,s.now)
          return <button className="outline-row" key={style.id} disabled={a.state!=='active'} onClick={()=>show({type:'studio',kind:a.kind,ids:[a.id],angle:item.direction,design:buildDesign(a,style,product?[a]:[])})}>
            <img width="42" height="44" style={{objectFit:'cover',borderRadius:6}} src={fileUrl(style.file)} alt=""/><span className="grow">{style.title}<small style={{display:'block'}}>{item.title}</small></span><Label tone="green">匹配 {item.score}</Label>
          </button>
        })}
        {plans.map(p=><button className="outline-row" key={p.id} onClick={()=>show({type:'plan',id:p.id})}><FileText size={17}/><span className="grow">{p.title}</span><ChevronRight size={16}/></button>)}
        {!plans.length&&!styles.length&&<Empty title="还没有营销方案"/>}
      </>}
    </div>
  </Drawer>
}
export function PlanDetail({id}:{id:string}){
  const {state:s,show,act,toast,confirm,clear}=useApp()
  const p=s.plans.find(p=>p.id===id)
  if(!p)return <Drawer title="营销方案"><Empty title="方案已移除"/></Drawer>
  const linked=s.assets.filter(a=>p.sources.includes(a.id))
  const works=s.works.filter(w=>w.planId===p.id)
  return <Drawer size="side" title="营销方案" footer={<>
    {s.view==='admin'&&<Button icon={Pencil} onClick={()=>show({type:'planForm',kind:p.kind,id})}>编辑方案</Button>}
    <div className="footer-right"><Button variant="primary" icon={Sparkles} disabled={linked.some(a=>a.state!=='active')} onClick={()=>show({type:'studio',kind:p.kind,ids:p.sources,planId:p.id})}>制作内容</Button></div></>}>
    <div className="stack detail-text">
      <div className="wrap"><Label tone={kindTone[p.kind]}>{deptName[p.kind]}</Label><Label>{p.priority}优先级</Label></div>
      <h1>{p.title}</h1>
      <h3>关联{kindName[p.kind]}</h3>
      <div className="wrap">{linked.map(a=><button key={a.id} className="link" onClick={()=>show({type:'asset',id:a.id})}>{a.title} · {sourceLabel(a)}</button>)}</div>
      <h3>营销依据</h3><p className="prose">{p.basis||'暂无说明'}</p>
      <h3>目标客户</h3><p className="prose">{p.audience||'暂无说明'}</p>
      <h3>营销思路</h3><p className="prose">{p.strategy}</p>
      <h3>推荐平台</h3><div className="wrap">{p.platforms.map(name=><Platform name={name} key={name}/>)}{!p.platforms.length&&'不限'}</div>
      <div className="divider"/><h3>关联作品 · {works.length}</h3><RelatedWorks works={works}/>
      {s.view==='admin'&&!works.length&&<button className="red" onClick={()=>confirm('移除方案','将移除《'+p.title+'》，关联的基础资料会保留。',async()=>{await act('remove',{collection:'plans',id,updatedAt:p.updatedAt});clear();toast('方案已移除')},true)}>移除方案</button>}
    </div>
  </Drawer>
}

