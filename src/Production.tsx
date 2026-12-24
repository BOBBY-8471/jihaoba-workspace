import {useState} from 'react'
import { Check, Clapperboard, Image, Layers, Plus, Trash2 } from 'lucide-react'
import {assetLabel, angles, deptName, formatName, kindName, kinds, platforms} from '../shared/model'
import type {Format,Kind} from '../shared/model'
import {useApp,useBusy} from './context'
import type {Panel} from './context'
import {Button,Drawer,Field,Label,Note,Platform,Segmented,Select,SubmitBar,Upload} from './ui'
import {SourcePicker} from './AssetForms'

const methods=[['image','图文'],['video','视频'],['both','图文与视频']] as const
const sources=[['product','商品库'],['idea','创意库'],['insight','情报库']] as const
export function destination(staff:boolean,format:Format){return staff?'library':format==='image'?'images':'videos'}
export function Production({m}:{m:Panel}){
  const {state:s,go,act,toast,page}=useApp(),task=useBusy()
  const first=s.assets.find(a=>a.id===m.ids?.[0])
  const plan=s.plans.find(p=>p.id===m.planId)
  const [kind,setKind]=useState<Kind>(m.kind||'product')
  const [picked,pick]=useState(m.ids||[])
  const [split,setSplit]=useState(false)
  const [format,changeFormat]=useState<Format|'both'>(m.format||(page==='videos'?'video':first?.formats[0]||'image'))
  const [channels,update]=useState<Record<Format,string[]>>({image:['小红书'],video:['抖音']})
  const [quantity,setQuantity]=useState('1'),[angle,setAngle]=useState(angles[kind][0])
  const [brief,setBrief]=useState('')
  const types:Format[]=format==='both'?['image','video']:[format]
  const outputs=types.flatMap(f=>channels[f].filter(p=>kind==='product'||p!=='闲鱼').map(platform=>({format:f,platform})))
  const count=outputs.length*Number(quantity)*(split?picked.length:1)
  const ok=picked.length>0&&count>0&&count<=40&&types.every(f=>outputs.some(o=>o.format===f))
  const updateKind=(k:Kind)=>{
    setKind(k);pick([]);setSplit(false);setAngle(angles[k][0])
    update({image:['小红书'],video:['抖音']})
  }
  const toggle=(f:Format,p:string)=>update(prev=>({...prev,[f]:prev[f].includes(p)?prev[f].filter(i=>i!==p):[...prev[f],p]}))
  const submit=()=>task.run(async()=>{
    if(!ok)return
    await act('produce',{kind,sources:picked,planId:plan?.id||'',angle,brief,split:split&&picked.length>1,quantity:Number(quantity),outputs})
    go(destination(s.view==='staff',types[0]),{format:types[0]})
    toast('已发起 '+count+' 件作品，完成后等待管理员审核')
  })
  return <Drawer title="发起制作" size="large" className="production-modal" busy={task.busy} onSubmit={submit}
    footer={<SubmitBar {...task} disabled={!ok} label="确认制作">{!task.error&&<span className="production-count">预计制作 <b>{picked.length?count:0}</b> 件{count>40?' · 每次最多 40 件':''}</span>}</SubmitBar>}>
    <div className="stack">
      {plan?<div className="plan-summary"><Label tone="green">{deptName[plan.kind]}</Label><h3>{plan.title}</h3><span className="small">{s.assets.filter(a=>picked.includes(a.id)).map(assetLabel).join('、')}</span></div>:<>
        <Field label="选择来源" required>
          <Segmented items={sources} value={kind} onChange={updateKind}/>
          <SourcePicker kind={kind} selected={picked} onChange={v=>{pick(v);if(v.length<=1)setSplit(false)}}/>
        </Field>
        {picked.length>1&&<Field label="商品组织方式"><Segmented items={[['merge','组合制作'],['split','分别制作']]} value={split?'split':'merge'} onChange={v=>setSplit(v==='split')}/></Field>}
      </>}
      <Field label="生产形式" required>
        <div className="format-options">{methods.map(([k,t])=>{
          const Icon=k==='image'?Image:k==='video'?Clapperboard:Layers
          return <button key={k} type="button" aria-pressed={k===format} className={k===format?'chosen':''} onClick={()=>changeFormat(k)}><Icon size={18}/>{t}</button>
        })}</div>
      </Field>
      {types.map(f=><Field key={f} label={formatName[f]+'平台'} required>
        <div className="platform-options">{platforms[f].filter(p=>kind==='product'||p!=='闲鱼').map(p=><button key={p} type="button" aria-pressed={channels[f].includes(p)} className={channels[f].includes(p)?'chosen':''} onClick={()=>toggle(f,p)}><Platform name={p}/>{channels[f].includes(p)&&<Check size={14}/>}</button>)}</div>
      </Field>)}
      <div className="form-grid">
        <Field label="营销类型"><Select aria="营销类型" value={angle} onChange={setAngle} options={angles[kind]}/></Field>
        <Field label="每组每平台数量"><input className="control" aria-label="每组每平台数量" required type="number" min="1" max="10" value={quantity} onChange={e=>setQuantity(e.target.value)}/></Field>
      </div>
      <Field label="补充要求"><textarea aria-label="补充要求" maxLength={1000} rows={2} placeholder="可选，记录人群、风格或需要强调的业务条件" value={brief} onChange={e=>setBrief(e.target.value)}/></Field>
      <Note>当前使用本地模板制作样稿，暂未连接 AI。营销类型和要求会随作品保存。完成后由管理员审核，通过后进入领取池。</Note>
    </div>
  </Drawer>
}

export function Manual({m}:{m:Panel}){
  const {state:s,act,toast,go}=useApp(),task=useBusy()
  const format=m.format||'image',image=format==='image'
  const [kind,setKind]=useState<Kind>('product'),[ids,setIds]=useState<string[]>([])
  const [platform,setPlatform]=useState(platforms[format][0])
  const [files,setFiles]=useState<string[]>(['']),[cover,setCover]=useState('')
  const [title,setTitle]=useState(''),[body,setBody]=useState(''),[tags,setTags]=useState('')
  const [names,setNames]=useState<Record<string,string>>({})
  function upload(i:number,key:string,name:string){
    setNames(v=>({...v,[key]:name}))
    setFiles(prev=>prev.map((f,j)=>i===j?key:f))
  }
  return <Drawer title={'上传'+formatName[format]+'成品'} size="medium" busy={task.busy} footer={<SubmitBar {...task} label="放入公共作品库" disabled={!files.some(Boolean)||(!image&&!cover)}/>} onSubmit={()=>task.run(async()=>{
    await act('manual',{kind,sources:ids,planId:'',platform,format,angle:'人工上传',title,body,tags,files:files.filter(Boolean),cover})
    go(destination(s.view==='staff',format),{format});toast('已入库，等待员工领取')
  })}><div className="stack">
    <div className="form-grid"><Field label="内容来源"><Select aria="内容来源" value={kind} options={kinds.map(k=>[k,deptName[k]] as const)} onChange={k=>{setKind(k);setIds([]);if(platform==='闲鱼')setPlatform('小红书')}}/></Field>
      <Field label="适用平台"><Select aria="适用平台" value={platform} options={platforms[format].filter(p=>kind==='product'||p!=='闲鱼')} onChange={setPlatform}/></Field></div>
    <details open={platform==='闲鱼'} className="fold"><summary>关联{kindName[kind]} {ids.length?'（'+ids.length+'）':platform==='闲鱼'?'（必填）':'（可选）'}</summary>
      <SourcePicker kind={kind} selected={ids} onChange={setIds}/>
    </details>
    <Field label="作品标题" required><input className="control" aria-label="作品标题" required value={title} onChange={e=>setTitle(e.target.value)} maxLength={200}/></Field>
    <Field label={image?'作品图片':'视频成片'} required hint={image?'第一张用作封面，最多 12 张。支持 JPG、PNG、WebP，每张不超过 12 MB。':'支持 MP4、WebM，单个视频不超过 100 MB。'}>
      {files.map((file,i)=><div key={i} className="upload-line"><Upload kind={format} scope="work" title={image?'上传第 '+(i+1)+' 张图片':'选择视频'} value={file} filename={names[file]} onChange={(k,n)=>upload(i,k,n)}/>{files.length>1&&<button className="icon-btn" type="button" title="删除此行" onClick={()=>setFiles(v=>v.filter((_,j)=>i!==j))}><Trash2 size={16}/></button>}</div>)}
      {image&&files.length<12&&<Button icon={Plus} variant="text" onClick={()=>setFiles(v=>[...v,''])}>添加一张</Button>}
    </Field>
    {!image&&<Field label="视频封面" required><Upload scope="work" value={cover} onChange={setCover} title="上传封面图片"/></Field>}
    <Field label="发布文案" required><textarea aria-label="发布文案" maxLength={8000} required value={body} onChange={e=>setBody(e.target.value)} rows={4}/></Field>
    <Field label="话题"><input className="control" aria-label="话题" maxLength={480} value={tags} placeholder="#手机靓号 #选号" onChange={e=>setTags(e.target.value)}/></Field>
  </div></Drawer>
}

