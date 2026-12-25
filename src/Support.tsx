import {useState} from 'react'
import { BookOpen, CalendarClock, CalendarPlus, ChevronRight, Clock3, Download, FileText, Image, Layers, Pencil, Plus, Radio, Trash2, Workflow } from 'lucide-react'
import { author,can,categories,cnDate,dayKey,fileUrl,platforms,relative,stamp,DAY } from '../shared/model'
import type { Schedule,Material } from '../shared/model'
import {useApp,useBusy} from './context'
import type {Panel} from './context'
import {Button,Drawer,Empty,Field,Label,Note,PageTitle,Platform,SearchBox,SectionHead,Select,SubmitBar,Upload,usePage} from './ui'

export function Materials(){
  const {state:s,show}=useApp()
  const [q,setQ]=useState(''),[cat,setCat]=useState('')
  const filtered=s.materials.filter(m=>(!cat||m.category===cat)&&[m.title,m.description,m.filename].join('').toLowerCase().includes(q.trim().toLowerCase()))
  const {rows,pager}=usePage(filtered,12,q+cat)
  return <div className="page-stack">
    <PageTitle title="企业素材" description="统一维护企业知识、品牌资料和可复用的创作素材。"><Button icon={Plus} variant="primary" onClick={()=>show({type:'materialForm'})}>添加素材</Button></PageTitle>
    <div className="toolbar bare"><SearchBox placeholder="搜索素材、内容或文件" value={q} onChange={setQ}/><Select value={cat} aria="素材分类" onChange={setCat} options={[['','全部分类'],...categories.material]}/><span className="grow"/><small>{filtered.length} 份素材</small></div>
    <div className="item-grid">
      {rows.map(m=><button key={m.id} className="box material-card" onClick={()=>show({type:'material',id:m.id})}>
        {m.file&&/\.(png|jpg|webp)$/.test(m.file)?<img className="material-thumb" src={fileUrl(m.file)} alt=""/>:<span className="avatar-square tone-green">{m.file?<FileText/>:<BookOpen/>}</span>}
        <h2>{m.title}</h2><p>{m.description||m.filename}</p>
        <div className="row-between"><Label>{m.category}</Label><small>{author(s,m.creator)} · {relative(m.updatedAt,s.now)}</small></div>
      </button>)}
      {!rows.length&&<div className="box wide"><Empty title="暂无对应素材" detail="添加业务知识、文案、品牌图片、视频或 PDF 文件。"/></div>}
    </div>
    {filtered.length>12&&<div className="box">{pager}</div>}
  </div>
}
export function MaterialModal({m}:{m:Panel}){
  const {state:s,show,act,confirm,toast,back,clear}=useApp(),task=useBusy()
  const live=s.materials.find(a=>a.id===m.id)
  const [old]=useState(live)
  const [values,set]=useState(old||{title:'',category:'企业资料',description:'',file:'',filename:''})
  if(m.type==='material')return live?<Drawer title="素材详情" size="side" footer={<>
    <Button icon={Trash2} variant="ghost" onClick={()=>confirm('移除素材','确认从企业素材中移除《'+live.title+'》？',async()=>{await act('remove',{collection:'materials',id:m.id,updatedAt:live.updatedAt});clear();toast('已移除素材')},true)}>移除</Button>
    <Button icon={Pencil} variant="primary" onClick={()=>show({type:'materialForm',id:m.id})}>编辑素材</Button></>}>
    <div className="stack"><div className="wrap"><Label tone="green">{live.category}</Label><small>{author(s,live.creator)} · {stamp(live.updatedAt)}</small></div>
      <h1>{live.title}</h1><p className="prose">{live.description}</p>
      {live.file&&(/\.(png|jpg|webp)$/.test(live.file)?<img className="detail-image" alt={live.title} src={fileUrl(live.file)}/>:live.file.endsWith('pdf')?null:<video className="detail-image" controls src={fileUrl(live.file)}/>)}
      {live.file&&<a className="outline-row" href={fileUrl(live.file)} download={live.filename}><Download size={17}/>{live.filename||'下载素材'}</a>}
    </div>
  </Drawer>:<Drawer title="素材"><Empty title="素材已移除"/></Drawer>
  return <Drawer title={old?'编辑素材':'添加素材'} busy={task.busy} footer={<SubmitBar {...task}/>} onSubmit={()=>task.run(async()=>{
    await act('material',{id:m.id,fields:values,updatedAt:old?.updatedAt});back();toast('素材已保存')
  })}><div className="stack">
    <Field label="素材标题" required><input aria-label="素材标题" className="control" maxLength={100} autoFocus required value={values.title} onChange={e=>set({...values,title:e.target.value})} placeholder="例如：靓号办理常见问题"/></Field>
    <Field label="分类"><Select aria="分类" options={categories.material} value={values.category} onChange={category=>set({...values,category})}/></Field>
    <Field label="资料内容"><textarea aria-label="资料内容" value={values.description} rows={6} maxLength={10000} onChange={e=>set({...values,description:e.target.value})} placeholder="记录企业资料、经验或素材的使用说明，请先脱敏"/></Field>
    <Field label="附件" hint="支持 JPG、PNG、WebP、MP4、WebM、PDF 文件。"><Upload scope="material" kind="any" value={values.file} filename={values.filename} onChange={(file,filename)=>set(v=>({...v,file,filename,title:v.title||filename.split('.')[0].slice(0,100)}))}/></Field>
  </div></Drawer>
}
export function Schedules(){
  const {state:s,page,show,go}=useApp()
  const live=page==='live',admin=s.view==='admin'
  const items=s.schedules.filter(r=>r.type===page).sort((a,b)=>a.at.localeCompare(b.at))
  const Icon=live?Radio:Workflow
  return <div className="page-stack">
    <PageTitle title={live?'直播中心':'自动化中心'} description={live?admin?'维护直播场次，安排主播与直播资料。':'查看分配给你的场次与直播资料。':'管理各部门的定时研究，保存生产计划草案。'}>
      {admin&&<Button icon={live?CalendarPlus:Plus} variant="primary" onClick={()=>show({type:'scheduleForm',key:page})}>{live?'新建场次':'新建草案'}</Button>}
    </PageTitle>
    {!live&&admin&&<button className="box padded row-between wrap" onClick={()=>go('idea',{tab:'schedules'})}>
      <span className="inline"><Workflow size={18}/><strong>创意部定时研究</strong><small>{s.ideaSchedules.filter(p=>p.enabled).length} 个计划已启用</small></span>
      <span className="link">管理定时研究 <ChevronRight size={16}/></span>
    </button>}
    {!live&&admin&&<button className="box padded row-between wrap" onClick={()=>go('insight',{tab:'daily'})}>
      <span className="inline"><CalendarClock size={18}/><strong>市场需求部定时研究</strong><small>{s.marketSchedules?.[0]?.enabled?'每天 '+s.marketSchedules[0].time:'未启用'}</small></span>
      <span className="link">查看每日线索 <ChevronRight size={16}/></span>
    </button>}
    <Note>{live?'这里可以手动安排场次和整理直播资料。开播前自动准备、实时辅助与直播复盘将在第五阶段接入。':'下方的生产计划均为草案。创意部和市场需求部的定时研究独立运行。'}</Note>
    <div className="item-grid">{items.map(item=><button className="box schedule-card" key={item.id} onClick={()=>show({type:'schedule',id:item.id})}>
      <div className="row-between"><Platform name={item.platform}/><Label tone={live?'orange':'gray'}>{live?Date.parse(item.at+'+08:00')+item.duration*60000<s.now?'已过期':'已排期':'草案'}</Label></div>
      <h2>{item.title}</h2><div className="inline"><Clock3 size={15}/>{live?item.at.replace('T',' ')+' · '+item.duration+' 分钟':'每日 '+item.at}</div>
      <div className="row-between"><span>{live?'主播 · '+author(s,item.hostId):s.agents.find(a=>a.id===item.target)?.title}</span><ChevronRight size={16}/></div>
    </button>)}
    {!items.length&&<section className="box wide"><Empty icon={Icon} title={live?'暂无直播场次':'暂无自动化草案'} detail={live?(admin?'新建场次后，主播可在员工端查看时间和讲解资料。':'由管理员安排场次后，可在这里查看。'):'可先记录岗位、平台、时间和作品补充要求。'}/></section>}</div>
  </div>
}
export function ScheduleModal({m}:{m:Panel}){
  const {state:s,show,toast,act,confirm,back,clear}=useApp(),task=useBusy()
  const item=s.schedules.find(a=>a.id===m.id)
  const [old]=useState(item),live=(old?.type||m.key)==='live'
  const hosts=s.members.filter(p=>p.enabled&&can(p,'live'))
  const [form,set]=useState<Omit<Schedule,'id'|'creator'|'createdAt'|'updatedAt'>>(old||{type:live?'live':'auto',title:'',at:live?dayKey(s.now+DAY)+'T20:00':'09:00',hostId:live?hosts[0]?.id||'':'',platform:live?'抖音':'小红书',description:'',target:live?'':'product-image',duration:90})
  const caption=live?'直播场次':'自动化草案'
  if(m.type==='schedule')return item?<Drawer title={caption} footer={s.view==='admin'?<>
    <Button icon={Trash2} variant="ghost" onClick={()=>confirm('移除'+caption,'将移除《'+item.title+'》。',async()=>{await act('remove',{collection:'schedules',id:m.id,updatedAt:item.updatedAt});clear();toast('记录已移除')},true)}>移除</Button>
    <Button icon={Pencil} variant="primary" onClick={()=>show({type:'scheduleForm',id:item.id,key:item.type})}>编辑</Button></>:null}>
    <div className="stack"><h2>{item.title}</h2><dl className="detail-dl"><dt>平台</dt><dd><Platform name={item.platform}/></dd><dt>计划时间</dt><dd>{item.at.replace('T',' ')}（北京时间）</dd>
      {live?<><dt>主播</dt><dd>{author(s,item.hostId)}</dd><dt>预计时长</dt><dd>{item.duration} 分钟</dd></>:<><dt>数字员工</dt><dd>{s.agents.find(a=>a.id===item.target)?.title}</dd></>}
      <dt>{live?'直播资料':'生产要求'}</dt><dd>{item.description||'暂无说明'}</dd></dl>
    </div>
  </Drawer>:<Drawer title={caption}><Empty title="此记录已移除"/></Drawer>
  return <Drawer title={(old?'编辑':'新建')+caption} busy={task.busy} footer={<SubmitBar {...task} label={live?'保存场次':'保存草案'}/>} onSubmit={()=>task.run(async()=>{
    await act('schedule',{id:m.id,updatedAt:old?.updatedAt,fields:form});toast(caption+'已保存');back()
  })}>
    <div className="form-grid">
      <Field wide label="名称" required><input className="control" aria-label="名称" autoFocus required maxLength={100} value={form.title} onChange={e=>set({...form,title:e.target.value})} placeholder={live?'例如：周末精品靓号专场':'例如：每日小红书图文补充'}/></Field>
      <Field label="平台"><Select value={form.platform} aria="平台" options={live?platforms.video:[...new Set([...platforms.image,...platforms.video])]} onChange={platform=>set({...form,platform})}/></Field>
      {live?<Field label="主播"><Select aria="主播" value={form.hostId} options={hosts.map(h=>[h.id,h.name] as const)} onChange={hostId=>set({...form,hostId})}/></Field>:<Field label="数字员工"><Select aria="数字员工" value={form.target} options={s.agents.map(a=>[a.id,a.title] as const)} onChange={target=>set({...form,target})}/></Field>}
      <Field label={live?'开播时间（北京时间）':'每日执行时间（北京时间）'} required wide={!live}><input className="control" aria-label="计划时间" type={live?'datetime-local':'time'} value={form.at} required onChange={e=>set({...form,at:e.target.value})}/></Field>
      {live&&<Field label="时长（分钟）"><input type="number" className="control" aria-label="时长" required min={1} max={1440} value={form.duration||''} onChange={e=>set({...form,duration:Number(e.target.value)})}/></Field>}
      <Field wide label={live?'直播资料与提纲':'生产要求'}><textarea rows={6} maxLength={3000} placeholder={live?'记下讲解顺序、商品范围和参考话术':'记录生产范围、数量和目标库存等要求'} value={form.description} onChange={e=>set({...form,description:e.target.value})}/></Field>
    </div>
  </Drawer>
}
