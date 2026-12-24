import {useMemo,useState} from 'react'
import {ArrowUpRight,Check,ChevronDown,Filter,Heart,ImagePlus,Images,Layers3,Palette,Pencil,Plus,RotateCcw,Sparkles,Trash2,Upload,X} from 'lucide-react'
import type {StyleItem} from '../shared/studio'
import {buildDesign,emptyStyle,layouts,layoutId,ratios,resourceTypes,scenes,styleUsage,unique,visuals} from '../shared/studio'
import {fileUrl,stamp} from '../shared/model'
import {carriers,daysSince} from '../shared/promotion'
import {useApp,useBusy} from './context'
import type {Panel} from './context'
import {Button,Drawer,Empty,ErrorText,Field,IconButton,Label,Note,PageTitle,SearchBox,Segmented,Select,SubmitBar,usePage} from './ui'
import {ElementPicker,ImageUpload,LayoutPicker,LayoutThumb} from './StudioParts'
import {Editor} from './Editor'

const tabs=[['gallery','风格广场'],['resources','素材资源'],['layouts','排版模板'],['lab','风格实验室']] as const
const subjects=['通用','地域','商务','财富','品牌','数字','价格','自然','情感','节日','知识','互动']
const labels={enabled:'已启用',pending:'待审核',disabled:'已停用'}
const emptyFilters={subject:'',visual:'',region:'',carrier:'',feature:'',layout:'',category:'',ratio:'',usage:'',favorite:''}
const controlNames:Record<keyof typeof emptyFilters,string>={subject:'画面题材',visual:'视觉风格',region:'适用地域',carrier:'运营商',feature:'号码特征',layout:'排版布局',category:'资产形式',ratio:'图片比例',usage:'使用情况',favorite:'收藏情况'}
function Favorite({item}:{item:StyleItem}){
  const {act,state:s,toast}=useApp()
  const selected=item.favorites.includes(s.me.id)
  return <button type="button" className="heart" aria-label={(selected?'取消收藏 ':'收藏 ')+item.title} aria-pressed={selected} onClick={()=>void act('favorite',{id:item.id}).catch(e=>toast(e.message,'error'))}><Heart fill={selected?'currentColor':'none'} size={17}/></button>
}
function useStyleActions(){
  const {show}=useApp()
  return {
    view:(i:StyleItem)=>show({type:'styleView',id:i.id}),
    edit:(i:StyleItem)=>show({type:'styleEdit',id:i.id,key:i.type}),
    use:(i:StyleItem)=>show({type:'studio',style:i,design:i.type==='prompt'?{...buildDesign(),prompt:i.prompt}:buildDesign(undefined,i)})
  }
}
export function Studio(){
  const {query,show,go}=useApp()
  const tab=tabs.find(([k])=>k===query.get('tab'))?.[0]||'gallery'
  const lab=tab==='lab'
  return <div className="page-stack studio-page">
    <PageTitle title="风格空间">{!lab&&<>
      <Button icon={Upload} onClick={()=>show({type:'styleEdit',key:'resource'})}>上传素材</Button>
      <Button icon={Sparkles} onClick={()=>go('studio',{tab:'lab',mode:'ai'})}>AI 生成素材</Button>
      <Button icon={Plus} variant="primary" onClick={()=>show({type:'styleEdit'})}>新建风格</Button>
    </>}</PageTitle>
    <Segmented style="tabs" items={tabs} value={tab} onChange={t=>go('studio',{tab:t})}/>
    {lab?<Editor embedded m={{type:'studio',key:query.get('mode')||''}}/>:tab==='layouts'?<LayoutGallery/>:<Gallery resources={tab==='resources'}/>}
  </div>
}
function LayoutGallery(){
  const {show}=useApp()
  const [n,set]=useState(1)
  const design={...buildDesign(),layout:n}
  return <section className="box padded stack layout-showcase">
    <div className="row-between"><div><h2>{layoutId(n)}　{layouts[n-1]}</h2><p className="small">点击构图查看版式，进入搭配后可设置商品、比例和展示信息。</p></div>
      <Button variant="primary" icon={Palette} onClick={()=>show({type:'studio',design})}>使用此布局</Button></div>
    <LayoutPicker large selected={[n]} onChange={set}/>
  </section>
}
function Gallery({resources}:{resources:boolean}){
  const {state:s,show}=useApp(),actions=useStyleActions()
  const [status,setStatus]=useState(''),[q,setQ]=useState(''),[extra,more]=useState(false),[f,set]=useState(emptyFilters)
  const all=useMemo(()=>{
    const pool=resources?s.styles.filter(i=>i.type!=='style'||i.creator==='system'):s.styles.filter(i=>i.type==='style')
    return pool.sort((a,b)=>b.createdAt-a.createdAt).map(i=>({i,usage:styleUsage(s.works,i)}))
  },[s.styles,s.works,resources])
  const options:Record<keyof typeof f,string[]>={
    subject:subjects,visual:unique([...visuals,...s.styles.map(i=>i.visual)]),region:['全国通用',...unique([...Object.keys(scenes),...s.styles.map(i=>i.region).filter(Boolean)])],
    carrier:['通用',...carriers],feature:unique(['连号','顺子','纪念','回文','双对','交叉',...s.styles.flatMap(i=>i.matches)]),
    layout:layouts,category:resourceTypes,ratio:ratios,usage:['未使用','近 21 天使用','常用（3 次以上）'],favorite:['已收藏','未收藏']
  }
  const visible=all.filter(({i,usage})=>{
    const favorite=i.favorites.includes(s.me.id)
    const category=resources&&i.creator==='system'?i.region?'地域素材':'背景图片':i.category
    return (!q.trim()||[i.title,i.category,i.subject,i.visual,i.region,i.carrier,i.scene,...i.elements,...i.matches,i.prompt].join(' ').toLowerCase().includes(q.trim().toLowerCase()))
      &&(!status||(status==='starred'?favorite:status==='recent'?daysSince(usage.last,s.now)<21:i.status===status))
      &&(!f.subject||i.subject===f.subject)&&(!f.visual||i.visual===f.visual)&&(!f.region||(i.region||'全国通用')===f.region)
      &&(!f.carrier||(i.carrier||'通用')===f.carrier)&&(!f.feature||i.matches.some(m=>f.feature==='连号'?m.includes('连'):m.includes(f.feature)))
      &&(!f.layout||i.layouts.includes(layouts.indexOf(f.layout)+1))&&(!f.category||category===f.category)&&(!f.ratio||i.ratio===f.ratio)
      &&(!f.favorite||(f.favorite==='已收藏')===favorite)&&(!f.usage||(f.usage==='未使用'?!usage.count:f.usage==='近 21 天使用'?daysSince(usage.last,s.now)<21:usage.count>=3))
  })
  if(status==='recent')visible.sort((a,b)=>b.usage.last-a.usage.last)
  const {rows,pager}=usePage(visible,24,JSON.stringify([q,f,status]))
  const on=Object.values(f).filter(Boolean).length
  function reset(){set(emptyFilters);setQ('');setStatus('')}
  return <>
    <div className="studio-controls">
      <Segmented style="pills" value={status} onChange={setStatus} items={[['',resources?'全部素材':'全部风格'],['starred',<><Heart size={14}/> 我的收藏</>],['enabled','已启用'],['pending','待审核'],['recent','最近使用'],['disabled','已停用']]}/>
      <div className="toolbar bare">
        <SearchBox value={q} onChange={setQ} placeholder="搜索名称、画面元素或尾号"/>
        {(Object.keys(f) as (keyof typeof f)[]).filter((k,i)=>i<4||extra).map(k=><Select aria={controlNames[k]} key={k} value={f[k]} onChange={v=>set({...f,[k]:v})} options={[['',controlNames[k]],...options[k]]}/>)}
        <Button icon={Filter} variant={extra||on?'soft':'plain'} onClick={()=>more(!extra)}>更多筛选{on?' · '+on:''}</Button>
        {(on>0||q||status)&&<Button icon={RotateCcw} variant="text" onClick={reset}>重置</Button>}
      </div>
    </div>
    {resources&&<div className="row-between"><small>内置背景与上传素材可重复使用。企业图片可直接引用，原件保留在企业素材。</small><Button variant="text" icon={ImagePlus} onClick={()=>show({type:'styleEdit',key:'resource',message:'company'})}>引用企业素材</Button></div>}
    <div className="style-grid">{rows.map(({i,usage})=><article className="box style-card" key={i.id}>
      <div className="style-top"><button type="button" className="style-art" aria-label={'预览 '+i.title} onClick={()=>actions.view(i)}>
        {i.file?<img src={fileUrl(i.file)} loading="lazy" alt={i.title}/>:<span className="prompt-card">{i.prompt}</span>}
        <span className="style-caption">{i.status!=='enabled'?labels[i.status]:resources?i.creator==='system'?i.region?'地域素材':'背景图片':i.category:i.visual}</span>
      </button><Favorite item={i}/></div>
      <div className="style-data">
        <button className="style-name ellipsis" onClick={()=>actions.view(i)}>{i.title}</button>
        <div className="style-keywords">{unique([i.region,i.subject,...i.elements].filter(Boolean)).slice(0,3).map(k=><Label key={k}>{k}</Label>)}</div>
        <div className="style-note"><span>{i.carrier||'运营商通用'}</span><span>{resources?i.ratio:<>{i.images.length+1} 张素材 · {i.layouts.length} 种布局</>}</span></div>
        <div className="row-between"><small>{usage.count?'使用 '+usage.count+' 次':i.status==='enabled'?'暂未使用':labels[i.status]}</small><div className="inline">
          <Button variant="text" className="sm" onClick={()=>actions.edit(i)}>编辑</Button>
          {i.status==='enabled'?<Button className="sm" variant="soft" onClick={()=>actions.use(i)}>使用 <ArrowUpRight size={14}/></Button>:<Button className="sm" onClick={()=>actions.view(i)}>查看</Button>}
        </div></div>
      </div>
    </article>)}</div>
    {!rows.length&&<div className="box"><Empty icon={Images} title="没有符合条件的内容" detail={status==='recent'?'确认制作后，使用过的风格会出现在这里。':'更换筛选条件，或上传一张新图片。'}><Button onClick={reset}>查看全部</Button></Empty></div>}
    {visible.length>24&&<div className="box">{pager}</div>}
  </>
}
export function StyleView({id}:{id:string}){
  const {state:s,show,act,toast,confirm,clear}=useApp(),actions=useStyleActions()
  const [file,set]=useState('')
  const item=s.styles.find(i=>i.id===id)
  if(!item)return <Drawer title="风格详情"><Empty title="该风格已移除"/></Drawer>
  const usage=styleUsage(s.works,item)
  return <Drawer title={item.title} size="large" footer={<>
    {item.creator!=='system'&&<Button icon={Trash2} variant="ghost" onClick={()=>confirm('删除风格资产','将从风格空间移除这条记录，已制作的作品会保留。',async()=>{await act('deleteStyle',{id,updatedAt:item.updatedAt});clear();toast('已移除')},true)}>删除</Button>}
    <div className="footer-right"><Button icon={Pencil} onClick={()=>actions.edit(item)}>编辑</Button>
      {item.status==='enabled'?<Button variant="primary" icon={Palette} onClick={()=>actions.use(item)}>使用风格</Button>:<Button variant="primary" icon={Check} onClick={()=>void act('style',{id,updatedAt:item.updatedAt,fields:{...item,status:'enabled'}}).then(()=>toast('已启用')).catch(e=>toast(e.message,'error'))}>审核并启用</Button>}</div></>}>
    <div className="style-detail">{item.file&&<div><img className="style-full" src={fileUrl(file||item.file)} alt={item.title}/>
      <div className="style-files">{[item.file,...item.images].map(k=><button type="button" key={k} onClick={()=>set(k)}><img src={fileUrl(k)} alt="查看图片"/></button>)}</div></div>}
      <div className="stack"><div className="wrap"><Label tone="green">{labels[item.status]}</Label><Label>{item.visual}</Label><Label>{item.ratio}</Label></div>
        <dl className="detail-dl">{[['适用地域',item.region||'全国通用'],['场景',item.scene||'不限'],['运营商',item.carrier||'通用'],['配色',item.palette||'未指定'],['适用特征',item.matches.join('、')||'不限'],['画面元素',item.elements.join('、')||'不限'],['使用次数',usage.count+' 次'],['最近使用',usage.last?stamp(usage.last):'未使用']].map(([label,v])=><FragmentRow key={label} label={label} value={v}/>)}</dl>
        <div className="wrap">{item.layouts.map(n=><div className="small-layout" title={layouts[n-1]} key={n}><LayoutThumb id={n}/><small>{layoutId(n)}</small></div>)}</div>
        {item.prompt&&<p className="prose">{item.prompt}</p>}
        {usage.matches.slice(0,5).map(w=><button key={w.id} className="outline-row" onClick={()=>show({type:'work',id:w.id})}>{w.title} · {w.platform}</button>)}
      </div>
    </div>
  </Drawer>
}
function FragmentRow({label,value}:{label:string;value:string}){return <><dt>{label}</dt><dd>{value}</dd></>}
export function StyleForm({m}:{m:Panel}){
  const {state:s,back,act,toast}=useApp(),task=useBusy()
  const [old]=useState(()=>s.styles.find(i=>i.id===m.id))
  const [f,set]=useState<Omit<StyleItem,'id'|'updatedAt'|'createdAt'|'creator'|'favorites'>>(()=>old||m.style||{...emptyStyle(),type:m.key==='resource'?'resource':'style',category:m.key==='resource'?'背景图片':'风格组合'})
  const [source,change]=useState(m.message==='company'?'company':'upload')
  const [match,setMatch]=useState(f.matches.join('、'))
  const update=(patch:Partial<typeof f>)=>set(x=>({...x,...patch}))
  const files=unique([f.file,...f.images].filter(Boolean))
  const pool=s.styles.filter(i=>i.file&&i.status==='enabled'&&i.id!==old?.id)
  const company=s.materials.filter(r=>/\.(jpg|png|webp)$/i.test(r.file))
  const resource=f.type==='resource',prompt=f.type==='prompt'
  function attach(keys:string[],name:string,originalId?:string){
    const next=unique([...files,...keys])
    if(next.length>13){task.setError('单组最多 13 张图片');return}
    update({file:next[0],images:next.slice(1),title:f.title||name.slice(0,100),originalId:f.file?f.originalId:originalId})
  }
  const save=()=>task.run(async()=>{
    const fields={...f,matches:unique(match.split(/[，,、\s]+/).filter(Boolean))}
    if(fields.design)fields.design={...fields.design,visual:f.visual,scene:f.scene,region:f.region,elements:f.elements,layout:f.layouts[0],prompt:f.prompt,palette:f.palette,ratio:f.ratio,background:f.file}
    await act('style',{fields,id:old?.id,updatedAt:old?.updatedAt})
    back();toast(old?'已保存修改':resource?'素材已保存':'已保存到风格空间')
  })
  return <Drawer title={old?'编辑'+(resource?'素材':'风格'):resource?'上传素材':m.style?'保存搭配':'新建风格'} size="large" busy={task.busy} onSubmit={save} footer={<SubmitBar {...task} label={old?'保存修改':'确认保存'}/>}>
    <div className="stack">
      {!prompt&&<Field label={resource?'素材图片':'风格参考图'} required hint="支持 JPG、PNG 和 WebP，每张不超过 12 MB。点击缩略图可将它设为主图。">
        <div className="style-files">{files.map(k=><div className={k===f.file?'selected':''} key={k}>
          <button type="button" onClick={()=>update({file:k,images:files.filter(x=>x!==k),originalId:company.find(x=>x.file===k)?.id})}><img src={fileUrl(k)} alt="设为主图"/></button>
          <button type="button" className="remove-image" aria-label="移除图片" onClick={()=>{const next=files.filter(t=>t!==k);update({file:next[0]||'',images:next.slice(1),originalId:company.find(x=>x.file===next[0])?.id})}}><X size={13}/></button>
        </div>)}</div>
        <Segmented style="pills" items={[['upload','本地上传'],['assets','已有图片'],['company','企业素材']]} value={source} onChange={change}/>
        {source==='upload'?<ImageUpload onDone={(keys,names)=>attach(keys,names[0])} label="选择图片，可多选" limit={13-files.length}/>:<div className="ref-pool small-pool">
          {(source==='company'?company:pool).map(i=><button type="button" key={i.id} aria-pressed={files.includes(i.file)} onClick={()=>attach([i.file],i.title,source==='company'?i.id:undefined)}><img src={fileUrl(i.file)} alt={i.title}/><span>{i.title}</span></button>)}
          {source==='company'&&!company.length&&<small className="wide">企业素材中暂无图片，可以先上传本地文件。</small>}
        </div>}
      </Field>}
      <div className="form-grid">
        <Field label={resource?'素材名称':'风格名称'} required><input className="control" required value={f.title} maxLength={100} aria-label="名称" placeholder="为系列或图片取个名字" onChange={e=>update({title:e.target.value})}/></Field>
        <Field label="启用状态"><Select aria="启用状态" options={Object.entries(labels).map(([k,v])=>[k,v] as const)} value={f.status} onChange={status=>update({status:status as StyleItem['status']})}/></Field>
        {!prompt&&<>
          <Field label="资产形式"><Select aria="资产形式" options={resourceTypes.filter(t=>t!=='常用要求')} value={f.category} onChange={category=>update({category})}/></Field>
          <Field label="画面题材"><Select aria="画面题材" options={subjects} value={f.subject} onChange={subject=>update({subject})}/></Field>
          <Field label="视觉风格"><Select aria="视觉风格" options={visuals} value={f.visual} onChange={visual=>update({visual})}/></Field>
          <Field label="适用运营商"><Select aria="适用运营商" value={f.carrier} options={[['','通用'],...carriers]} onChange={carrier=>update({carrier})}/></Field>
          <Field label="适用地域"><input className="control" aria-label="适用地域" maxLength={40} placeholder="留空则全国通用" value={f.region} onChange={e=>update({region:e.target.value})}/></Field>
          <Field label="具体场景"><input className="control" aria-label="具体场景" maxLength={60} placeholder="如 珠江新城" value={f.scene} onChange={e=>update({scene:e.target.value})}/></Field>
          <Field label="主色调"><input className="control" aria-label="主色调" maxLength={60} placeholder="如 暖金、深灰" value={f.palette} onChange={e=>update({palette:e.target.value})}/></Field>
          <Field label="图片比例"><Select aria="图片比例" value={f.ratio} options={ratios} onChange={ratio=>update({ratio})}/></Field>
          <Field label="推荐数字、尾号或特征" wide><input className="control" aria-label="推荐数字" value={match} placeholder="如 6、8、1688、顺子、纪念" onChange={e=>setMatch(e.target.value)}/></Field>
          <Field label="画面元素" wide><ElementPicker value={f.elements} onChange={elements=>update({elements})}/></Field>
          <details className="fold wide"><summary>推荐布局 · {f.layouts.map(n=>layouts[n-1]).join('、')}</summary>
            <LayoutPicker selected={f.layouts} onChange={n=>update({layouts:f.layouts.includes(n)?f.layouts.filter(v=>v!==n):[...f.layouts,n]})}/>
          </details>
        </>}
      </div>
      <Field label="自定义画面要求"><textarea aria-label="画面要求" rows={3} maxLength={6000} value={f.prompt} onChange={e=>update({prompt:e.target.value})} placeholder="描述画面、光影与构图等要求"/></Field>
    </div>
  </Drawer>
}

