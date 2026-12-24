import {useState} from 'react'
import {Check,Download,FileText,Palette,Pencil,RotateCcw} from 'lucide-react'
import type {Work} from '../shared/model'
import {fileUrl} from '../shared/model'
import {linkedIds} from '../shared/promotion'
import {layouts} from '../shared/studio'
import {useApp,useBusy} from './context'
import type {Panel} from './context'
import {Button,Drawer,Field,Note,SubmitBar} from './ui'

export function ReviewButtons({w}:{w:Work}){
  const {state:s,show,act,toast,confirm}=useApp()
  const admin=s.view==='admin'
  const live=linkedIds(w).map(id=>s.assets.find(a=>a.id===id)).filter(a=>a?.state==='active')
  const sources=live.filter(a=>a?.kind===w.kind).map(a=>a!.id)
  const extra=w.kind==='product'?[]:live.filter(a=>a?.kind==='product').map(a=>a!.id)
  const again=()=>show({type:'studio',kind:w.kind,ids:sources,productIds:extra,angle:w.angle,
    design:w.reviewNeeded?undefined:w.design,outputs:[{format:w.format,platform:w.platform}]})
  return <>
    {admin&&w.status==='review'&&!w.reviewNeeded&&<>
      <Button onClick={()=>show({type:'reviewAction',key:'returnReview',id:w.id})}>退回修改</Button>
      <Button variant="primary" icon={Check} onClick={()=>confirm('审核通过','请确认封面、文案和商品资料准确。通过后员工可在公共作品库领取。',async()=>{
        await act('approve',{id:w.id,updatedAt:w.updatedAt});toast('审核通过，已开放领取')
      })}>审核通过</Button>
    </>}
    {w.status==='returned'&&!w.reviewNeeded&&(admin||w.creator===s.me.id)&&<Button variant="primary" icon={Pencil} onClick={()=>show({type:'reviewAction',key:'resubmit',id:w.id})}>修改并送审</Button>}
    {(admin||w.creator===s.me.id)&&['returned','published','review','invalid'].includes(w.status)&&!(!w.reviewNeeded&&w.status==='review')&&
      <Button icon={Palette} onClick={again}>{w.reviewNeeded?'核对并重做':'二次创作'}</Button>}
  </>
}
export function ReviewAction({m}:{m:Panel}){
  const {state:s,back,act,toast}=useApp(),task=useBusy()
  const [old]=useState(()=>s.works.find(w=>w.id===m.id)!)
  const [title,setTitle]=useState(old.title),[body,setBody]=useState(old.body),[tags,setTags]=useState(old.tags),[reason,setReason]=useState('')
  const reject=m.key==='returnReview'
  return <Drawer title={reject?'退回修改':'修改文案并重新送审'} busy={task.busy} footer={<SubmitBar {...task} label={reject?'确认退回':'重新送审'}/>} onSubmit={()=>task.run(async()=>{
    await act(m.key!,{id:m.id,updatedAt:old.updatedAt,...(reject?{reason}:{title,body,tags})})
    back();toast(reject?'已退回给发起人':'已提交审核')
  })}>
    <div className="stack">
      {reject?<Field label="退回原因" required><textarea aria-label="退回原因" placeholder="请说明需要调整的地方" value={reason} required maxLength={500} onChange={e=>setReason(e.target.value)}/></Field>:<>
        <Note tone="warn">{old.reason}　此处修改发布文案。如需更换封面，请使用二次创作。</Note>
        <Field label="标题" required><input className="control" aria-label="标题" maxLength={200} required value={title} onChange={e=>setTitle(e.target.value)}/></Field>
        <Field label="正文" required><textarea aria-label="正文" rows={8} maxLength={8000} value={body} required onChange={e=>setBody(e.target.value)}/></Field>
        <Field label="话题"><input className="control" aria-label="话题" value={tags} maxLength={480} onChange={e=>setTags(e.target.value)}/></Field>
      </>}
    </div>
  </Drawer>
}
export function WorkSpecs({w,download}:{w:Work;download:boolean}){
  const d=w.design,shoot=w.shooting
  if(!d&&!shoot)return null
  const specs=shoot?[['口播脚本',shoot.speech],['拍摄建议',shoot.advice],['素材清单',shoot.checklist],['AI 视频提示词',shoot.videoPrompt],['剪辑建议',shoot.edit]]:[]
  function save(){
    if(!shoot)return
    const lines=[w.title,w.platform,'口播脚本',shoot.speech,'分镜脚本',...shoot.shots.map(sh=>[sh.time,sh.view,sh.action].join('　')),
      ...specs.slice(1).flat(),'发布文案',w.body,w.tags]
    const url=URL.createObjectURL(new Blob(['\ufeff'+lines.join('\r\n\r\n')],{type:'text/plain;charset=utf-8'}))
    const a=document.createElement('a');a.href=url;a.download='拍摄方案-'+w.id.slice(0,8)+'.txt';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)
  }
  return <>
    {shoot&&<section className="stack shoot-panel"><div className="row-between"><h3>视频拍摄方案</h3>{download&&<Button variant="text" icon={Download} onClick={save}>下载脚本</Button>}</div>
      <details className="fold" open><summary>口播脚本</summary><p className="prose">{shoot.speech}</p></details>
      <details className="fold" open><summary>分镜脚本</summary>{shoot.shots.map((shot,i)=><div key={i} className="shot-row">
        {shot.file&&<a target="_blank" rel="noreferrer" href={fileUrl(shot.file)}><img src={fileUrl(shot.file)} alt="分镜参考"/></a>}
        <div><b>{shot.time} · {shot.view}</b><p>{shot.action}</p></div>
      </div>)}</details>
      {specs.slice(1).map(([label,t])=><details className="fold" key={label}><summary>{label}</summary><p className="prose">{t}</p></details>)}
    </section>}
    {d&&<details className="fold"><summary>使用风格 · {d.styleName}</summary><p className="prose">{[d.visual,d.secondary,d.scene,layouts[d.layout-1],d.ratio,d.brandMode].filter(Boolean).join(' · ')}</p>
      <p className="prose">{d.elements.join('、')}</p>{w.brief&&<p className="prose">{w.brief}</p>}
      {d.original&&<p className="prose">原始描述　{d.original}</p>}
      <div className="work-refs">{d.refs.map(r=><a key={r.file} href={fileUrl(r.file)} target="_blank" rel="noreferrer"><img src={fileUrl(r.file)} alt={r.role}/><small>{r.role}</small></a>)}</div>
    </details>}
  </>
}

