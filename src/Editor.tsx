import {useEffect,useMemo,useRef,useState} from 'react'
import {Check,ChevronDown,ChevronRight,Clapperboard,Download,Expand,ImagePlus,Images,Layers,Palette,RefreshCw,RotateCcw,Save,Sparkles,Undo2,X} from 'lucide-react'
import {author,canReadNumber,fileUrl,formatName,kindName,platforms,yuan} from '../shared/model'
import type {Asset,Format,Kind} from '../shared/model'
import {city,features,grade,linkedIds,rentLabel,tailOf} from '../shared/promotion'
import {brandModes,buildDesign,chooseCity,describe,effectiveBrief,effects,emptyStyle,factConflict,infoFields,layouts,marketingTitle,multipleCarriers,numbers,ratios,scenes,styleCompatible,unique,visuals} from '../shared/studio'
import type {Design,StyleItem} from '../shared/studio'
import {api,useApp,useBusy} from './context'
import type {Panel} from './context'
import {Button,Choose,Drawer,ErrorText,Field,IconButton,Label,Note,Platform,Segmented,Select} from './ui'
import {SourcePicker} from './AssetForms'
import {ElementPicker,LayoutPicker,VisualPicker} from './StudioParts'
import {ReferenceShelf} from './ReferenceShelf'
import {Carrier} from './Recommendations'

type Out={format:Format;platform:string}
type Patch=(p:Partial<Design>)=>void
function Choices({items,value,onChange}:{items:string[];value:string;onChange:(s:string)=>void}){
  return <div className="choices">{items.map(k=><button type="button" key={k} aria-pressed={value===k} className={value===k?'selected':''} onClick={()=>onChange(k)}>{k}</button>)}</div>
}
function Prompts({d,ps,change}:{d:Design;ps:Asset[];change:Patch}){
  const {act,toast,state:s}=useApp(),task=useBusy()
  const prompts=s.styles.filter(i=>i.type==='prompt'&&i.status==='enabled')
  function setText(text:string){
    const negative=[...text.matchAll(/(?:不要|排除|避免|去掉|不希望出现|不出现|不使用)([^，。；\n]+)/g)].map(m=>m[1])
    const removed=[d.scene,...d.elements].filter(v=>v&&negative.some(x=>x.includes(v)))
    const forbidden=d.background&&s.styles.find(i=>i.file===d.background&&[i.scene,...i.elements].some(x=>x&&removed.includes(x)))
    change({prompt:text,scene:removed.includes(d.scene)?'':d.scene,elements:d.elements.filter(x=>!removed.includes(x)),
      ...(forbidden?{background:'studio/minimal.webp',refs:d.refs.filter(r=>r.file!==d.background)}:{})})
  }
  function compose(optimize:boolean){
    if(optimize&&!d.prompt.trim())return toast('请先输入画面要求','info')
    const base=describe(d,ps)
    const raw=d.original||d.prompt
    const cleaned=raw.trim().replace(/\s+/g,' ').replace(/[。！]+$/,'')
    const message=optimize?[cleaned+'。',d.mode==='自由模式'?'':base,'文字区域保留足够留白，主体清晰，避免遮挡重要信息。'].filter(Boolean).join('\n'):base
    if(message.length>6000)return toast('描述过长，请精简后再试','info')
    change({prompt:message,original:raw})
    toast(optimize?'已按本地规则整理，原文可恢复':'已根据配置生成画面描述')
  }
  const save=()=>task.run(async()=>{
    const title=d.prompt.trim().slice(0,32)
    if(!title)throw new Error('请先填写要求')
    if(prompts.some(p=>p.prompt===d.prompt))throw new Error('这条要求已保存')
    await act('style',{fields:{...emptyStyle(),type:'prompt',title,category:'常用要求',prompt:d.prompt}})
    toast('已保存到素材资源')
  })
  return <div className="stack prompt-fields">
    <Segmented value={d.mode} items={[['补充模式','补充模式'],['自由模式','自由模式']]} onChange={mode=>change({mode})}/>
    <textarea aria-label="自定义画面要求" value={d.prompt} maxLength={6000} rows={5} onChange={e=>setText(e.target.value)} placeholder={d.mode==='自由模式'?'直接输入完整画面要求，商品资料仍按库存校验。':'补充人物、场景、构图、光影和文字位置等要求…'}/>
    <div className="wrap"><Button variant="soft" className="sm" icon={Sparkles} onClick={()=>compose(true)}>AI 优化描述</Button>
      <Button className="sm" onClick={()=>compose(false)}>根据已选内容生成描述</Button>
      <Button className="sm" variant="text" onClick={()=>change({prompt:'',original:d.original||d.prompt})}>清空</Button>
      {s.view==='admin'&&<Button variant="text" className="sm" busy={task.busy} onClick={save}>保存为常用要求</Button>}
    </div>
    <ErrorText text={task.error}/>
    {d.original&&d.original!==d.prompt&&<details className="fold"><summary>原始描述</summary><p className="prose">{d.original}</p><Button variant="text" icon={Undo2} onClick={()=>change({prompt:d.original,original:''})}>恢复原文</Button></details>}
    {!!prompts.length&&<Select aria="选择常用要求" value="" onChange={id=>{const p=prompts.find(i=>i.id===id);if(p)change({prompt:p.prompt,original:d.prompt})}} options={[['','选择常用要求'],...prompts.map(i=>[i.id,i.title] as const)]}/>}
    <details className="fold" open={!!d.negative||undefined}><summary>不希望出现的内容</summary><textarea aria-label="不希望出现的内容" rows={2} maxLength={1000} value={d.negative} placeholder="如 广州塔、强光、夸张的金色特效" onChange={e=>{
      const negative=e.target.value
      const blocked=s.styles.find(i=>i.file===d.background&&[i.scene,...i.elements].some(x=>x&&negative.includes(x)))
      change({negative,scene:d.scene&&negative.includes(d.scene)?'':d.scene,elements:d.elements.filter(x=>!negative.includes(x)),
        ...(blocked?{background:'studio/minimal.webp',refs:d.refs.filter(r=>r.file!==d.background)}:{})})
    }}/></details>
    <small>当前使用本地规则整理描述。自定义要求随作品保存，模板预览不会生成新场景。</small>
  </div>
}
function ProductSettings({d,ps,change}:{d:Design;ps:Asset[];change:Patch}){
  const {state:s}=useApp()
  const brands=unique(ps.map(p=>p.carrier))
  const files=s.styles.filter(i=>i.category==='品牌素材'&&i.carrier&&i.status==='enabled'&&styleCompatible(i,ps))
  const modes=brandModes.filter(k=>ps.length>1?['不展示','对比展示','仅文字'].includes(k):k!=='对比展示')
  return <>
    <Field label="真实运营商"><div className="wrap">{brands.map(k=><Carrier key={k} name={k} full/>)}</div></Field>
    <Field label="运营商展示"><Choices value={d.brandMode} items={modes} onChange={v=>change({brandMode:v,fields:v==='不展示'?d.fields.filter(x=>x!=='运营商'):unique([...d.fields,'运营商']),logo:v==='Logo 展示'?files[0]?.file||'':''})}/></Field>
    {d.brandMode!=='不展示'&&<Field label="品牌视觉融入程度"><Choices value={d.emphasis} items={['轻度','标准','突出']} onChange={emphasis=>change({emphasis})}/></Field>}
    {d.brandMode==='Logo 展示'&&(files.length?<Field label="品牌素材"><Select aria="选择品牌 Logo" value={d.logo} options={files.map(i=>[i.file,i.title] as const)} onChange={logo=>change({logo})}/></Field>:<Note tone="warn">请先在素材资源中上传对应运营商的品牌素材并启用。</Note>)}
    <Field label="号码展示" hint={d.number==='完整号码'?'将公开完整号码，请确认企业允许公开。':undefined}>
      <Choices items={numbers.filter(n=>(ps.length>1||n!=='多号码展示')&&(n!=='完整号码'||canReadNumber(s.me)))} value={d.number} onChange={number=>change({number,fields:unique([...d.fields,'手机号码'])})}/>
    </Field>
    <Field label="数字呈现"><Choices items={effects} value={d.effect} onChange={effect=>change({effect})}/></Field>
  </>
}
function Outfit({d,ps,change}:{d:Design;ps:Asset[];change:Patch}){
  const {state:s}=useApp()
  const area=chooseCity(d,ps[0])
  
  const knownAreas=unique([...Object.keys(scenes),...s.assets.filter(a=>a.kind==='product').map(p=>city(p.region)).filter(Boolean)])
  function sceneChange(scene:string){
    const hit=s.styles.find(i=>i.type==='style'&&i.status==='enabled'&&i.scene===scene&&city(i.region)===area&&styleCompatible(i,ps))
    change({scene,...(hit?{background:hit.file,refs:[{file:hit.file,role:'背景'},...d.refs.filter(x=>x.role!=='背景'&&x.file!==hit.file)].slice(0,12)}:{})})
  }
  return <>
    <Field label="画面元素"><ElementPicker value={d.elements} onChange={elements=>change({elements})}/></Field>
    <Field label={'地域场景'+(area?' · '+area:'')}>
      <Choices items={ps.length?['自动读取商品归属地','手动选择城市','不限制地域']:['手动选择城市','不限制地域']} value={d.regionMode}
        onChange={regionMode=>change({regionMode,region:d.region||area,scene:''})}/>
      {d.regionMode==='手动选择城市'&&<><input className="control" list="known-cities" aria-label="场景城市" maxLength={40} value={d.region} onChange={e=>change({region:e.target.value,scene:''})} placeholder="选择或输入城市"/><datalist id="known-cities">{knownAreas.map(k=><option key={k} value={k}/>)}</datalist></>}
      {!!area&&<Choices value={d.scene||'AI 自由选择'} items={[...scenes[area]||[],'AI 自由选择']} onChange={v=>sceneChange(v==='AI 自由选择'?'':v)}/>}
      <input className="control" value={d.scene} maxLength={60} aria-label="具体场景" placeholder="自定义具体场景" onChange={e=>change({scene:e.target.value})}/>
    </Field>
    <Field label="视觉风格"><VisualPicker selected={d.visual} update={visual=>{
      const alternative=s.styles.filter(i=>i.type==='style'&&i.status==='enabled'&&i.visual===visual&&(!i.region||city(i.region)===area)&&styleCompatible(i,ps))
        .sort((a,b)=>Number(!!b.region)-Number(!!a.region))[0]
      const explicit=d.refs.some(r=>r.role==='背景'&&r.file===d.background)
      change({visual,...(!explicit&&alternative?{background:alternative.file,palette:alternative.palette}:{})})
    }}/></Field>
    <Field label="辅助风格"><Select aria="辅助风格" options={[['','不使用辅助风格'],...visuals.filter(v=>v!==d.visual)]} value={d.secondary} onChange={secondary=>change({secondary})}/></Field>
    <Field label="主色调"><input className="control" aria-label="配色" placeholder="如 暖金、深灰" value={d.palette} maxLength={60} onChange={e=>change({palette:e.target.value})}/></Field>
  </>
}
function Outputs({d,ps,change,outputs,setOutputs,kind}:{d:Design;ps:Asset[];change:Patch;outputs:Out[];setOutputs:(o:Out[])=>void;kind:Kind}){
  return <>
    {(['image','video'] as Format[]).map(format=><Field label={format==='image'?'图文平台':'视频脚本与封面'} key={format}><div className="platform-options">{platforms[format].filter(p=>p!=='闲鱼'||kind==='product').map(platform=>{
      const selected=outputs.some(o=>o.format===format&&o.platform===platform)
      return <button type="button" key={platform} aria-pressed={selected} className={selected?'chosen':''} onClick={()=>setOutputs(selected?outputs.filter(o=>o.format!==format||o.platform!==platform):[...outputs,{format,platform}])}><Platform name={platform}/>{selected&&<Check size={14}/>}</button>
    })}</div></Field>)}
    <Field label="图片比例"><Choices items={ratios} value={d.ratio} onChange={ratio=>change({ratio})}/></Field>
    <Field label="图片数量（每件图文）"><div className="inline"><Choices items={['1','2','4']} value={String(d.quantity)} onChange={v=>change({quantity:Number(v)})}/>
      <input className="control" type="number" aria-label="自定义图片数量" min={1} max={12} value={d.quantity||''} onChange={e=>change({quantity:Number(e.target.value)})}/></div></Field>
    <Field label="图片用途"><Choices items={['封面','正文配图','商品海报','视频封面']} value={d.use} onChange={use=>change({use})}/></Field>
    <Field label="生成方式"><Choices items={['已有素材合成','AI 生成背景','AI 完整生图']} value={d.method} onChange={method=>change({method})}/></Field>
    <Field label="文字处理"><Choices items={['模板排版','AI 生成','混合处理']} value={d.lettering} onChange={lettering=>change({lettering})}/></Field>
    {(d.method!=='已有素材合成'||d.lettering!=='模板排版')&&<Note tone="warn">AI 服务尚未接入。所选方式会记入制作要求，当前仅输出本地合成样稿。</Note>}
  </>
}

const sections=['内容与标题','画面与风格','商品展示','排版布局','画面要求','输出规格']
export function Editor({m,embedded=false}:{m:Panel;embedded?:boolean}){
  const {state:s,show,act,go,toast,back}=useApp()
  const task=useBusy(),admin=s.view==='admin'
  const [source,setSource]=useState<Kind|'custom'>(m.kind||'custom')
  const kind:Kind=source==='custom'?'idea':source
  const [ids,select]=useState(m.ids||[]),[extra,link]=useState(m.productIds||[])
  const byId=useMemo(()=>new Map(s.assets.map(a=>[a.id,a])),[s.assets])
  const sources=ids.map(id=>byId.get(id)).filter(Boolean) as Asset[]
  const productIds=kind==='product'?ids:extra
  const ps=productIds.map(id=>byId.get(id)).filter(Boolean) as Asset[]
  const p=ps[0],first=sources[0]
  const plan=s.plans.find(i=>i.id===m.planId)
  const [step,setStep]=useState(m.key==='ai'?4:m.design&&m.kind?1:0)
  const [draftId,setDraftId]=useState(m.draftId)
  const draft=s.drafts.find(d=>d.id===draftId)
  const [initial]=useState<Design>(()=>{
    const value=m.design||buildDesign(first,m.style,ps)
    return {...value,...(plan&&!m.design?{title:plan.title}:{}),...(m.key==='ai'?{method:'AI 生成背景'}:{})}
  })
  const [d,set]=useState(initial)
  const change:Patch=patch=>set(v=>({...v,...patch}))
  const [outputs,setOutputs]=useState<Out[]>(m.outputs||[{format:m.format||'image',platform:m.format==='video'?'抖音':'小红书'}])
  const [preview,setPreview]=useState(''),[previewError,err]=useState(''),[rendering,loading]=useState(false)
  const [large,zoom]=useState(''),[versions,remember]=useState<{image:string;design:Design}[]>([])
  const [generation,newPreview]=useState(0),[expanded,expand]=useState(!ids.length)
  const [angle,angleSet]=useState(m.angle||plan?.title.slice(0,45)||'自主搭配')
  const [tab,showTab]=useState('configure')
  const [sure,check]=useState(false)
  const [saveOut,saveImage]=useState(false)
  const [saveLook,savePreset]=useState(false)
  const title=d.title.trim(),custom=source==='custom',conflict=factConflict(d,ps)
  const style=s.styles.find(i=>i.id===d.styleId)
  const issue=conflict||((!custom&&!ids.length)?'请先选择创作资料':custom&&!title?'请填写自定义创作标题':
    custom&&title.length>100?'独立创意标题请控制在 100 字以内':
    [...sources,...ps].some(a=>a.state!=='active')?'选中资料已不可用于推广，请重新选择':
    !outputs.length?'请选择图文或视频平台':ps.length>6?'单张商品海报最多选择 6 件商品':
    ps.length>1&&![10,11,17].includes(d.layout)?'多商品请选择双号码、多号码合集或多运营商对比布局':
    [10,11,17].includes(d.layout)&&ps.length<2?'请关联至少两件在库商品，或更换单图布局':
    d.layout===10&&ps.length!==2?'双号码对比只适合 2 件商品':
    d.layout===17&&!multipleCarriers(ps)?'多运营商对比需要选择不同运营商的商品':
    d.number==='完整号码'&&ps.some(a=>a.title.includes('*'))?'脱敏商品不能恢复完整号码':
    !Number.isInteger(d.quantity)||d.quantity<1||d.quantity>12?'图文数量范围为 1 到 12 张':'')
  const similar=useMemo(()=>{
    if(!d.title&&!ids.length)return []
    const normal=(t:string)=>t.replace(/[\d*]+|中国移动|中国电信|中国联通|中国广电|广州|长沙|深圳|成都|重庆|北京|上海|杭州|\s/g,'')
    return s.works.filter(w=>w.design&&!['failed','invalid'].includes(w.status)&&(
      w.title===d.title||normal(w.title).length>=5&&normal(w.title)===normal(d.title)||
      linkedIds(w).some(id=>[...ids,...extra].includes(id))&&
      (w.design.background===d.background||w.design.visual===d.visual&&w.design.layout===d.layout||d.scene&&d.scene===w.design.scene)))
  },[s.works,d,ids,extra])
  const [startVersions,setVersions]=useState<Record<string,number>>(()=>Object.fromEntries([...sources,...ps].map(i=>[i.id,i.updatedAt])))
  const outdated=[...sources,...ps].some(i=>i.updatedAt!==startVersions[i.id])
  const request=JSON.stringify({ids:productIds,design:d})
  const [readyKey,ready]=useState('')
  useEffect(()=>{
    if(conflict){err(conflict);loading(false);return}
    const controller=new AbortController()
    loading(true);err('')
    const timer=setTimeout(()=>{
      void api<{image:string}>('preview',JSON.parse(request),controller.signal).then(({image})=>{
        if(!controller.signal.aborted){setPreview(image);ready(request)}
      }).catch(e=>{if(!controller.signal.aborted)err(e.message)})
      .finally(()=>{if(!controller.signal.aborted)loading(false)})
    },240)
    return ()=>{clearTimeout(timer);controller.abort()}
  },[request,generation,conflict])
  useEffect(()=>{check(false)},[request,outputs,source,ids])
  function chooseSource(next:Kind|'custom'){
    setSource(next);select([]);link([]);setVersions({});expand(true)
    set({...buildDesign(undefined,style),layout:d.layout,ratio:d.ratio,background:d.background,refs:d.refs,prompt:d.prompt,negative:d.negative,visual:d.visual});setDraftId(undefined);remember([])
    if(next!=='product')setOutputs(v=>v.filter(o=>o.platform!=='闲鱼'))
  }
  function choose(idsNext:string[],linked=false){
    const active=idsNext.map(k=>byId.get(k)!)
    if(!linked)select(idsNext);else link(idsNext)
    const products=linked||kind==='product'?active:ps
    const current=linked?first:active[0]
    setVersions(Object.fromEntries([...(linked?sources:active),...products].map(i=>[i.id,i.updatedAt])))
    const base=buildDesign(current,style,products)
    const multi=products.length>1
    const before=d.title===marketingTitle(first,style,ps)
    const shouldReset=!d.title||before||kind==='product'&&!linked
    change({title:shouldReset?base.title:d.title,subtitle:shouldReset?base.subtitle:d.subtitle,
      fields:base.fields,number:base.number,brandMode:base.brandMode,logo:'',regionMode:base.regionMode,region:base.region,
      layout:multi?(d.layout===11?11:products.length===2&&d.layout!==17?10:multipleCarriers(products)?17:11):[10,11,17].includes(d.layout)&&ps.length>1?1:d.layout})
    remember([])
  }
  function applyStyle(i:StyleItem){
    const base=buildDesign(first,i,ps)
    set({...base,title:d.title||base.title,subtitle:d.subtitle||base.subtitle,prompt:d.prompt||base.prompt,original:d.original,negative:d.negative,quantity:d.quantity})
    toast('已套用「'+i.title+'」')
  }
  const saveDraft=()=>task.run(async()=>{
    if(!ids.length&&source!=='custom')throw new Error('先选择创作来源')
    if(outdated)throw new Error('请先核对已更新的商品信息')
    const r=await act('draft',{id:draft?.id,updatedAt:draft?.updatedAt,kind,sourceIds:ids,productIds:extra,design:d,outputs,planId:m.planId||''})
    setDraftId(r.id);toast('草稿已保存，可继续编辑')
  })
  function styleFields(){
    const file=d.background||'studio/minimal.webp'
    const template={...d,title:'',subtitle:'',number:d.number==='完整号码'?'脱敏号码':d.number}
    return {...emptyStyle(),title:[chooseCity(d,p),d.visual,layouts[d.layout-1]].filter(Boolean).join(' · ').slice(0,100),
      file,images:unique(d.refs.map(r=>r.file).filter(k=>k!==file)),subject:style?.subject||'通用',visual:d.visual,region:chooseCity(d,p),scene:d.scene,
      carrier:style?.carrier||(['Logo 展示','品牌配色'].includes(d.brandMode)&&p?p.carrier:''),elements:d.elements,layouts:[d.layout],palette:d.palette,
      prompt:d.prompt,ratio:d.ratio,design:template}
  }
  async function savePicture(){
    if(!preview||readyKey!==request)throw new Error('请等待当前预览完成')
    const bytes=Uint8Array.from(atob(preview.split(',')[1]),ch=>ch.charCodeAt(0))
    const blob=new Blob([bytes],{type:'image/jpeg'})
    const {key}=await api<{key:string}>('upload/studio',blob)
    await act('style',{fields:{...emptyStyle(),title:(d.title||d.styleName).slice(0,100),type:'resource',category:'参考图片',file:key,ratio:d.ratio,
      subject:style?.subject||'通用',visual:d.visual,elements:d.elements,region:chooseCity(d,p),scene:d.scene,prompt:d.prompt}})
  }
  function generate(){
    if(preview&&readyKey===request)remember(prev=>[{image:preview,design:d},...prev].slice(0,5))
    change({variant:(d.variant+1)%5});newPreview(n=>n+1)
  }
  const confirm=()=>task.run(async()=>{
    if(issue||outdated||previewError||readyKey!==request)throw new Error(issue||previewError||'请重新核对最新预览')
    if(!sure){check(true);showTab('preview');return}
    const result=await act('produce',{kind,sources:ids,productIds:extra,planId:plan?.id||'',outputs,angle:angle.trim()||'自主搭配',brief:'',quantity:1,split:false,design:d,
      customTitle:custom?title:undefined,draftId:draft?.id,versions:startVersions})
    let partial=''
    try{
      if(admin&&saveLook)await act('style',{fields:styleFields()})
      if(admin&&saveOut)await savePicture()
    }catch(e){partial='，搭配或素材未保存，请查看风格空间'}
    const format=outputs[0].format
    go(admin?format==='image'?'images':'videos':'library',{format})
    toast('已提交 '+(result.ids?.length||0)+' 件作品，完成后待审核'+partial,partial?'info':'ok')
  })
  const chooseProduct=<SourcePicker kind="product" selected={productIds} onChange={v=>choose(v,kind!=='product')}/>
  const configuration=<div className="design-panel">
    <nav className="config-nav">{sections.map((title,i)=><button type="button" aria-pressed={i===step} key={title} onClick={()=>setStep(i)}>{title}</button>)}</nav>
    <div className="config-scroll stack" key={step}>
      {step===0&&<>
        {!plan?<Field label="创作来源"><Segmented style="pills" items={[['product','商品'],['idea','创意'],['insight','情报'],['custom','自定义']]} value={source} onChange={chooseSource}/></Field>:<strong>{plan.title}</strong>}
        {!custom&&!plan&&<details className="fold" open={expanded} onToggle={e=>expand(e.currentTarget.open)}>
          <summary>{first?'更换或添加'+kindName[kind]+' · 已选 '+ids.length:'选择'+kindName[kind]}</summary>
          {kind==='product'?chooseProduct:<SourcePicker kind={kind} selected={ids} onChange={v=>choose(v)}/>}
        </details>}
        {kind!=='product'&&<details className="fold"><summary>关联在库商品（可选） · {extra.length} 件</summary>{chooseProduct}</details>}
        {custom&&<Note>可独立预览和保存素材。确认制作时，标题会作为创意保存在创意库。</Note>}
        <Field label="营销标题" required><input maxLength={custom?100:200} className="control" aria-label="营销标题" value={d.title} onChange={e=>change({title:e.target.value})} placeholder="填写主题或创作标题"/></Field>
        <Field label="副标题"><input maxLength={240} className="control" aria-label="副标题" value={d.subtitle} onChange={e=>change({subtitle:e.target.value,fields:unique([...d.fields,'副标题'])})} placeholder="可选，补充一句话"/></Field>
        <Field label="创作方向"><input maxLength={50} className="control" aria-label="创作方向" value={angle} onChange={e=>angleSet(e.target.value)}/></Field>
        {plan&&<p className="prose">{plan.strategy}</p>}
        {first&&first.kind!=='product'&&<p className="prose">{first.description}</p>}
      </>}
      {step===1&&<Outfit d={d} ps={ps} change={change}/>}
      {step===2&&<>
        {ps.length?<ProductSettings d={d} ps={ps} change={change}/>:<Note>当前没有关联商品。<button className="link" onClick={()=>setStep(0)}>选择在库商品</button> 后可设置运营商与号码展示。</Note>}
        <Field label="画面展示信息" hint="仅控制图片上的文字，发布文案独立保留商品资料。">
          <Choose items={ps.length?infoFields:infoFields.slice(7)} selected={d.fields} onChange={fields=>change({fields,brandMode:!fields.includes('运营商')?'不展示':d.brandMode==='不展示'?'仅文字':d.brandMode})}/>
        </Field>
      </>}
      {step===3&&<Field label={'排版布局 · '+layouts[d.layout-1]}><LayoutPicker selected={[d.layout]} onChange={layout=>change({layout})}/></Field>}
      {step===4&&<>{d.method!=='已有素材合成'&&<Note>当前为本地模板体验，暂未接入真实 AI 生图。可以先选图、定版并保存画面要求。</Note>}<Prompts d={d} ps={ps} change={change}/></>}
      {step===5&&<Outputs d={d} ps={ps} change={change} outputs={outputs} setOutputs={setOutputs} kind={kind}/>}
      {step<5&&<Button variant="soft" onClick={()=>setStep(step+1)}>下一步 · {sections[step+1]}<ChevronRight size={15}/></Button>}
    </div>
  </div>
  const previewPanel=<section className="design-preview">
    <div className="canvas-label"><span><i/> 本地模板预览</span><div className="inline"><span>{d.ratio} · {layouts[d.layout-1]}</span><IconButton label="放大查看" icon={Expand} onClick={()=>zoom(preview)} disabled={!preview}/></div></div>
    <div className="preview-stage">
      {preview&&!previewError?<button className={'poster-photo '+(rendering?'fading':'')} type="button" title="放大预览" onClick={()=>zoom(preview)}><img src={preview} alt="当前画面预览"/></button>:
      <div className="preview-message"><Palette size={30}/><p>{previewError||'正在准备画面'}</p></div>}
    </div>
    {versions.length>0&&<div className="version-strip"><span>最近版本</span>{versions.map(({image,design},i)=><button type="button" key={i} onClick={()=>set(design)} title="恢复此版"><img src={image} alt={'版本 '+(versions.length-i)}/></button>)}</div>}
    <div className="preview-actions"><Button variant="plain" className="sm" icon={RefreshCw} busy={rendering} onClick={generate}>{versions.length?'重新生成':'生成预览'}</Button>
      {admin&&<Button className="sm" icon={ImagePlus} disabled={!preview||rendering||!!previewError} onClick={()=>task.run(async()=>{await savePicture();toast('预览图已保存到素材资源')})}>保存素材</Button>}
      <Button variant="text" className="sm" onClick={()=>{setStep(5);showTab('configure')}}>输出规格</Button>
    </div>
    <details className="design-summary"><summary>创作说明 · {d.method} · {outputs.length} 个输出</summary>
      <p className="prose">{effectiveBrief(d,ps)||'未填写画面要求'}</p>
    </details>
  </section>
  const body=<div className={'studio-editor editor-'+tab}>
    <div className="design-top"><div className="design-facts">
      {ps.length?ps.map(a=><button type="button" onClick={()=>show({type:'asset',id:a.id})} key={a.id}><b>{a.title}</b><Carrier name={a.carrier}/><span>{city(a.region)} · {grade(a)}</span><span>¥{yuan(a.price)} · {rentLabel(a)}</span></button>):<strong>{first?.title||'自定义创作'}</strong>}
    </div>
    <Button variant="text" className="sm" onClick={()=>{if(custom&&!title&&!ps.length)chooseSource('product');setStep(0);showTab('configure');expand(true)}}>{ps.length?'编辑选择':'选择商品'}</Button></div>
    <div className="editor-tabs"><Segmented items={[['configure','创作配置'],['preview','画面预览'],['resource','参考图片']]} value={tab} onChange={showTab}/></div>
    <div className="editor-columns">{configuration}{previewPanel}<ReferenceShelf d={d} products={ps} change={change} applyStyle={applyStyle}/></div>
    {large&&<div className="zoomed" role="dialog" aria-label="放大预览" onClick={()=>zoom('')}><button aria-label="关闭预览" onClick={()=>zoom('')}><X/></button><img src={large} alt="画面大图"/></div>}
    {sure&&<div className="confirm-layer"><div className="confirm-design stack">
      <div className="row-between"><h2>确认制作内容</h2><IconButton label="返回调整" icon={X} onClick={()=>check(false)}/></div>
      <div className="confirm-cover"><img src={preview} alt="确认画面"/><div className="stack"><h3>{d.title||d.styleName}</h3>
        {ps.map(a=><p key={a.id}>{a.title} · {a.carrier||'运营商待核实'} · {a.region} · {grade(a)}<br/>¥{yuan(a.price)}　{rentLabel(a)}</p>)}
        {!ps.length&&<p>{d.subtitle||first?.title}</p>}
        <div className="wrap">{outputs.map(o=><Label key={o.format+o.platform}>{o.platform} · {o.format==='image'?d.quantity+' 张图文':'脚本与封面'}</Label>)}</div></div>
      </div>
      {!!similar.length&&<Note tone="warn">检测到 {similar.length} 件标题、背景或版式相近的作品。允许沿用系列风格，同一平台的相同作品将被拦截。</Note>}
      <Note>将按当前预览用本地模板制作，画面要求会一并保存。作品完成后需管理员审核，通过后才可领取。</Note>
      {admin&&<div className="wrap"><label className="check-line"><input type="checkbox" checked={saveLook} onChange={e=>savePreset(e.target.checked)}/>同时保存搭配</label><label className="check-line"><input type="checkbox" checked={saveOut} onChange={e=>saveImage(e.target.checked)}/>将预览保存为素材</label></div>}
      <ErrorText text={task.error}/><div className="footer-right"><Button onClick={()=>check(false)}>返回调整</Button><Button variant="primary" icon={Check} busy={task.busy} onClick={confirm}>确认制作 {outputs.length} 件</Button></div>
    </div></div>}
  </div>
  const footer=<>
    <div className="editor-left-actions"><Button variant="ghost" className="sm" icon={RotateCcw} onClick={()=>{set(initial);select(m.ids||[]);link(m.productIds||[]);setSource(m.kind||'custom');remember([])}}>{m.design&&m.kind?'恢复 AI 推荐':'恢复初始'}</Button>
      <Button className="sm" onClick={saveDraft} busy={task.busy}>存草稿</Button>
      {admin&&<Button className="sm" icon={Save} onClick={()=>show({type:'styleEdit',style:{...styleFields(),id:'',creator:s.me.id,createdAt:s.now,updatedAt:s.now,favorites:[]}})}>保存搭配</Button>}
    </div>
    {outdated?<button type="button" className="red" onClick={()=>{setVersions(Object.fromEntries([...sources,...ps].map(a=>[a.id,a.updatedAt])));setStep(0);change({title:marketingTitle(first,style,ps)})}}>商品资料已更新，点击重新核对</button>:
    task.error||previewError||issue?<div className="editor-issue">{!task.error&&!previewError&&((custom&&!title)||!first&&!custom)?<span className="small">{issue}</span>:<ErrorText text={task.error||previewError||issue}/>}</div>:<button type="button" className="output-pill" onClick={()=>{setStep(5);showTab('configure')}}>{outputs.slice(0,2).map(o=>o.platform+(o.format==='video'?'脚本':'图文')).join(' · ')}{outputs.length>2?' 等 '+outputs.length+' 件':''}</button>}
    <div className="footer-right">
      {similar.length>0&&!issue&&<Button variant="text" className="sm" onClick={()=>show({type:'work',id:similar[0].id})}>相似作品 {similar.length}</Button>}
      <Button icon={Sparkles} variant="primary" disabled={!!issue||outdated||!!previewError||rendering||readyKey!==request||sure} busy={task.busy} onClick={confirm}>确认制作</Button>
    </div>
  </>
  return embedded?<section className="box lab-editor">{s.drafts.filter(i=>!i.sourceIds.length).map(i=><button className="link" key={i.id} onClick={()=>show({type:'studio',design:i.design,draftId:i.id,outputs:i.outputs,productIds:i.productIds})}>继续草稿 · {i.design.title||i.design.styleName}</button>)}{body}<footer className="modal-footer">{footer}</footer></section>:
    <Drawer className="edit-dialog" title={<span className="inline"><Palette size={20}/> {m.design?.styleName||m.style?.title||'自主搭配'}</span>} footer={footer} busy={task.busy} onClose={()=>{if(large)zoom('');else if(sure)check(false);else back()}}>{body}</Drawer>
}

