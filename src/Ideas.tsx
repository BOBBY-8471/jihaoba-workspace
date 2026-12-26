import {useState} from 'react'
import {AlarmClock,Archive,CalendarPlus,Combine,ArrowRight,ArrowUpRight,BookOpen,Check,ChevronDown,ChevronRight,Ellipsis,FilePenLine,FolderOpen,Globe2,History,Layers3,Lightbulb,ListChecks,LoaderCircle,PauseCircle,Plus,RotateCcw,Sparkles,Tags,Trash2,UserRound,Waypoints,X} from 'lucide-react'
import {dayKey,author,fileUrl,kinds,relative,stamp,yuan} from '../shared/model'
import type {Asset} from '../shared/model'
import {activeJob,analysisLabels,audiences,blankRequest,categoriesFor,creativeOf,currentIdeaProducts,grades,ideaCategories,ideaKnowledge,ideaPriceOptions,ideaStatus,matchesIdeaPrice,origins,purposes,researchLink,scoreWeights,validHttpLink} from '../shared/creative'
import type {Creative,IdeaRequest,Purpose} from '../shared/creative'
import {titles,useApp,useBusy} from './context'
import type {Panel} from './context'
import {Button,Choose,Drawer,Dropdown,Empty,ErrorText,Field,IconButton,Label,PageTitle,SearchBox,Segmented,Select,SubmitBar,Upload,usePage} from './ui'
import {IdeaRun,IdeaSchedules,IdeaTask,IdeaTasks} from './IdeaTasks'
import {excludedConcept,expired,ideaLibrary,ideaSource} from '../shared/ideaLibrary'
import {SupplySummary} from './IdeaSupply'
import {CardAudit,IdeaHistory,LibraryControl} from './IdeaHistory'

export function IdeaDialog({m}:{m:Panel}){
  if(m.type==='asset')return <IdeaDetail id={m.id!}/>
  if(m.type==='assetForm')return <IdeaForm id={m.id}/>
  if(m.type==='ideaCategories')return <CategoryManager suggestion={m.title}/>
  if(m.type==='ideaTask')return <IdeaTask id={m.id!}/>
  return <IdeaRun m={m}/>
}

const statusText=(a:Asset)=>a.state==='active'?'active':a.state==='paused'?'pending':'archived'
const tagTone=(a:Asset)=>a.state==='paused'?'orange':a.state==='out'?'gray':'green'
const gradeTone=(g:string)=>g===grades[0]?'green':g===grades[1]?'blue':g===grades[2]?'orange':'gray'
const view=(a:Asset)=>({type:'asset' as const,id:a.id,kind:'idea' as const})
function useIdeaActions(){
  const {show,act,confirm,toast,clear}=useApp()
  const change=async(a:Asset,state:'active'|'out')=>{
    await act('ideaStatus',{id:a.id,updatedAt:a.updatedAt,state})
    toast(state==='out'?'创意已停用':a.state==='paused'?'已采纳创意':'创意已恢复')
  }
  return {
    status:(a:Asset)=>a.state==='active'?confirm('停用这条创意？','停用后将停止用于新制作，未发布的关联作品会失效。',()=>change(a,'out'),true):
      void change(a,'active').catch(e=>toast(e.message,'error')),
    remove:(a:Asset)=>confirm('永久删除创意？','「'+a.title+'」将从创意库移除，删除后无法恢复。已有引用的创意会保留。',async()=>{
      await act('ideaDelete',{id:a.id,updatedAt:a.updatedAt})
      clear();toast('已删除创意')
    },true),
    edit:(a:Asset)=>show({type:'assetForm',id:a.id,kind:'idea'}),
    run:(a:Asset,mode:'创意延伸'|'完善灵感'|'自主研究'|'创意融合'|'营销改写')=>{
      const meta=creativeOf(a)
      const request:IdeaRequest={...blankRequest(mode==='自主研究'?'web':'think'),mode,seedId:a.id,
        audience:meta.audience,purpose:meta.purpose,count:['营销改写','完善灵感'].includes(mode)?1:0,
        subject:mode==='自主研究'?researchLink(meta.link):''}
      show({type:'ideaRun',ideaRequest:request})
    }
  }
}
function IdeaMenu({a}:{a:Asset}){
  const {state:s,show}=useApp(),actions=useIdeaActions()
  const admin=s.view==='admin',edit=admin||a.creator===s.me.id&&!a.creative?.jobId
  const usable=a.state!=='out'&&!excludedConcept(a.title+a.description)
  const canExtend=usable&&a.creative?.extendable!==false&&!expired(a,dayKey(s.now))
  return <Dropdown trigger={<button type="button" className="icon-btn" aria-label={a.title+' 更多操作'}><Ellipsis size={19}/></button>}>{close=>{
    const invoke=(f:()=>void)=>()=>{close();f()}
    return <div className="menu">
      <button onClick={invoke(()=>show(view(a)))}><FolderOpen/>查看详情</button>
      {edit&&<button onClick={invoke(()=>actions.edit(a))}><FilePenLine/>编辑创意</button>}
      {admin&&<>
        {usable&&<button onClick={invoke(()=>actions.run(a,'完善灵感'))}><Sparkles/>AI 深度完善</button>}
        {canExtend&&<button onClick={invoke(()=>actions.run(a,'创意延伸'))}><Waypoints/>AI 延伸创意</button>}
        {canExtend&&<button onClick={invoke(()=>actions.run(a,'创意融合'))}><Combine/>AI 创意融合</button>}
        {usable&&<button onClick={invoke(()=>actions.run(a,'营销改写'))}><FilePenLine/>改写标题与正文</button>}
        {usable&&<button onClick={invoke(()=>actions.run(a,'自主研究'))}><Globe2/>继续联网研究</button>}
        <button onClick={invoke(()=>actions.status(a))}>{a.state==='active'?<><PauseCircle/>停用创意</>:a.state==='paused'?<><Check/>采纳创意</>:<><RotateCcw/>恢复创意</>}</button>
        <button className="red" onClick={invoke(()=>actions.remove(a))}><Trash2/>删除创意</button>
      </>}
    </div>
  }}</Dropdown>
}

export function Ideas({items,staff}:{items:Asset[];staff:boolean}){
  const {state:s,show,query,go,page}=useApp()
  const library=ideaLibrary(s.assets,s.works,s.now)
  const tab=query.get('tab')||(query.has('status')||query.has('q')||query.has('price')?'library':'today')
  const recent=s.ideaJobs.find(activeJob),chosen=tab==='today'?library.today:tab==='reserve'?library.reserve:items
  const pending=chosen.filter(a=>a.state==='paused').length
  const navigate=(next:string)=>staff?go('marketing',{kind:'idea',tab:next}):go('idea',{tab:next})
  const brand=(s.knowledge[0]||ideaKnowledge).brand
  return <div className="page-stack idea-page">
    <PageTitle title={titles[page]} description={staff?null:brand+' · 营销创意部'}>
      {!staff&&<>
        <Button icon={Sparkles} onClick={()=>show({type:'ideaRun',ideaRequest:blankRequest()})}>AI 自主构思</Button>
        <Button icon={Globe2} onClick={()=>show({type:'ideaRun',ideaRequest:blankRequest('web')})}>AI 联网研究</Button>
      </>}
      <Button variant="primary" icon={Plus} onClick={()=>show({type:'assetForm',kind:'idea'})}>新增创意</Button>
    </PageTitle>
    {staff&&<Segmented style="tabs" items={kinds.map(k=>[k,titles[k]] as const)} value={'idea'} onChange={kind=>go('marketing',{kind})}/>}
    <div className="idea-nav">
      <Segmented style="tabs" value={tab} onChange={navigate} items={[
        ['today',<><CalendarPlus size={16}/>今日新增 <span>{library.today.filter(a=>a.state!=='out').length}</span></>],
        ['reserve',<><Archive size={16}/>创意储备 <span>{library.reserve.length}</span></>],
        ['library',<><Lightbulb size={16}/>全部创意</>],
        ...staff?[]:[['jobs',<><ListChecks size={16}/>研究任务{recent&&<i className="idea-live"/>}</>] as const,
          ['schedules',<><AlarmClock size={16}/>定时研究</>] as const]
      ]}/>
      {!staff&&<div className="inline">
        <Button icon={Tags} variant="ghost" onClick={()=>show({type:'ideaCategories'})}>分类管理</Button>
        <Button icon={BookOpen} variant="ghost" onClick={()=>show({type:'knowledge',key:'creative'})}>企业信息</Button>
      </div>}
    </div>
    {recent&&!staff&&!['jobs','schedules'].includes(tab)&&<button className="idea-progress" onClick={()=>show({type:'ideaTask',id:recent.id})}><LoaderCircle size={16} className="spin"/><span className="grow">{recent.supply?'持续供给 · 第 '+recent.supply.round+' 轮':recent.request.mode} · {recent.step}</span>查看任务<ChevronRight size={16}/></button>}
    {(tab==='today'||tab==='reserve')&&<SupplySummary library={library} reserve={tab==='reserve'} staff={staff}/>}
    {!staff&&tab==='jobs'?<IdeaTasks/>:!staff&&tab==='schedules'?<IdeaSchedules/>:
      chosen.length||tab==='library'?<Gallery key={tab} items={chosen} pending={pending} staff={staff} library={library} reserve={tab==='reserve'}/>:
        <div className="box"><Empty icon={tab==='today'?CalendarPlus:Archive} title={tab==='today'?'今天还没有新增创意':'暂无可用储备'}
          detail={tab==='today'?'记录一条新灵感，或查看已有创意。':'已确认、有正文、未使用且在有效期内的创意会显示在这里。'}>
          <Button onClick={()=>navigate('library')}>查看全部创意</Button>
        </Empty></div>}
  </div>
}
function Gallery({items,pending,staff,library,reserve}:{items:Asset[];pending:number;staff:boolean;library:ReturnType<typeof ideaLibrary>;reserve:boolean}){
  const {state:s,query,show}=useApp()
  const [q,search]=useState(query.get('q')||''),[status,setStatus]=useState(query.get('status')||'all')
  const [category,setCat]=useState(''),[audience,setAudience]=useState(''),[purpose,setPurpose]=useState(''),[origin,setOrigin]=useState(''),[grade,setGrade]=useState('')
  const [price,setPrice]=useState(ideaPriceOptions.find(([id])=>id===query.get('price'))?.[0]||'')
  const [usage,setUsage]=useState('')
  const linked=new Map(s.assets.filter(a=>a.kind==='product').map(a=>[a.id,a]))
  const cats=Array.from(new Set([...categoriesFor(s.ideaConfig[0]?.custom),...items.flatMap(a=>creativeOf(a).categories)]))
  const people=Array.from(new Set([...audiences,...items.map(a=>creativeOf(a).audience).filter(Boolean)]))
  const filtered=items.filter(a=>{
    const c=creativeOf(a)
    if(status==='all'?a.state==='out':statusText(a)!==status)return false
    if(!matchesIdeaPrice(a,price,id=>linked.get(id)))return false
    if(usage==='star'&&!c.featured||usage==='used'&&!library.used(a)||usage==='new'&&library.used(a)||usage==='drawn'&&(!c.drawnAt||library.used(a))||
      usage==='extend'&&(c.extendable===false||a.state==='out'||expired(a,library.day)||excludedConcept(a.title+a.description))||usage==='expired'&&!expired(a,library.day)||usage==='match'&&c.dependency!=='待匹配商品'||usage==='date'&&!c.needsDate)return false
    if(category&&!c.categories.includes(category)||audience&&c.audience!==audience||purpose&&c.purpose!==purpose||origin&&c.origin!==origin||grade&&c.grade!==grade)return false
    return [a.title,a.description,c.brief?.concept,c.brief?.plan,c.brief?.action,a.topic,a.source,c.note,c.audience,c.purpose,c.hook,c.scene,c.value,c.concern,c.motivation,c.transfer,c.finding,c.mechanism,c.foundation,c.eventDate,c.event?.stage,...(c.priceBands||[]),...c.categories,...c.directions,...c.sources.flatMap(p=>[p.title,p.url])].join(' ').toLowerCase().includes(q.trim().toLowerCase())
  }).sort((a,b)=>b.createdAt-a.createdAt)
  const {rows,pager}=usePage(filtered,12,[q,category,audience,purpose,status,origin,grade,price,usage].join('|'))
  const reset=()=>{search('');setUsage('');setAudience('');setCat('');setPurpose('');setGrade('');setOrigin('');setPrice('');setStatus('all')}
  const active=items.filter(a=>a.state==='active').length
  const [expanded,expand]=useState(false)
  const filters=[audience,purpose,category,origin,grade,price,usage].filter(Boolean).length
  return <section className={'idea-library stack'+(expanded?' is-expanded':'')}>
    <div className="idea-filters">
      <SearchBox placeholder="搜索创意、机制或来源" value={q} onChange={search}/>
      <Select value={audience} onChange={setAudience} options={[['','全部客户'],...people]} aria="筛选目标客户"/>
      <Select value={purpose} onChange={setPurpose} options={[['','营销目的'],...purposes]} aria="筛选营销目的"/>
      <Select value={category} onChange={setCat} options={[['','全部分类'],...cats]} aria="筛选创意分类"/>
      <Select value={origin} onChange={setOrigin} options={[['','全部来源'],...origins]} aria="筛选创意来源"/>
      <Select value={grade} onChange={setGrade} options={[['','推荐等级'],...grades]} aria="筛选推荐等级"/>
      <button type="button" className="idea-expand" aria-expanded={expanded} onClick={()=>expand(v=>!v)}>
        {expanded?'收起筛选':'筛选'}{filters?' · '+filters:''}<ChevronDown size={14}/>
      </button>
    </div>
    <div className="idea-sort row-between wrap">
      {reserve?<span className="small">可用储备 · {filtered.length} 条</span>:<Segmented value={status} style="pills" onChange={setStatus} items={[['all','全部 '+(active+pending)],...(!staff?[['pending','待确认 '+pending] as const]:[]),['active','已收录 '+active],['archived','已停用 '+(items.length-active-pending)]]}/>}
      <div className="inline idea-price">
        {(q||category||audience||purpose||origin||grade||price||usage)?<Button variant="text" icon={X} onClick={reset}>清空筛选</Button>:<span className="small">按创建时间排序</span>}
        <Select aria="筛选使用状态" value={usage} onChange={setUsage} options={[['','全部使用状态'],['star','重点推荐'],['extend','可继续延伸'],...reserve?[]:[['new','未使用'] as const,['used','已使用'] as const,['drawn','已调取未使用'] as const,['expired','已过期'] as const,['date','待确认有效期'] as const,['match','待匹配商品'] as const]]}/>
        <Select aria="筛选关联商品标价" value={price} onChange={setPrice} options={ideaPriceOptions}/>
      </div>
    </div>
    {price&&<small>匹配 {filtered.length} 条 · 按关联的在库商品标价筛选，已排除待复核商品、假设预算和拍卖金额。</small>}
    {!!rows.length&&<div className="idea-grid">{rows.map(a=><IdeaCard key={a.id} a={a} used={library.used(a)}/>)}</div>}
    {!rows.length&&<div className="box"><Empty icon={Lightbulb} title={items.length?'暂无符合条件的创意':'记下第一条灵感'} detail={items.length?'换个关键词或调整筛选条件。':'从一个词开始，例如「春节」。也可以让 AI 发掘值得讨论的靓号话题。'}>
      {items.length?<Button onClick={reset}>查看全部</Button>:<Button icon={Plus} onClick={()=>show({type:'assetForm',kind:'idea'})}>记录灵感</Button>}
    </Empty></div>}
    {pager}
  </section>
}
function Motif({index}:{index:number}){
  return <svg aria-hidden="true" viewBox="0 0 180 70" className="idea-motif" fill="none" stroke="currentColor" strokeWidth=".85">
    {Array.from({length:15},(_,i)=>index%4===0?<ellipse key={i} cx={104+i*3} cy="36" rx={25+i*2.7} ry={44-i*.95} transform={'rotate('+(30+i*3)+' 120 34)'}/>:
      index%4===1?<path key={i} d={'M0 '+(48+i*2.4)+' Q50 '+(90-i*3)+' 77 '+(36+i*.55)+' T180 '+(4+i*4.4)}/>:
      index%4===2?<rect key={i} x={80+i*1.5} y={-22+i*2.7} width={100-i*3.2} height={100-i*3.2} rx="18" transform={'rotate('+(24+i*3)+' 130 34)'}/>:
      <path key={i} d={'M25 85 C65 '+(45-i*5)+' 125 '+(i*6)+' 137 17 S180 -10 196 '+(52+i*2)}/>)}
  </svg>
}
function IdeaCard({a,used}:{a:Asset;used:boolean}){
  const {show,state:s}=useApp(),actions=useIdeaActions(),c=creativeOf(a)
  const i=ideaCategories.indexOf(c.categories[0]),index=i<0?2:i
  const stale=!currentIdeaProducts(a,id=>s.assets.find(item=>item.id===id))
  return <article className={'box idea-card tint-'+(index%6)} aria-label={a.title}>
    <div className={'idea-band'+(a.photo?' with-photo':'')}>
      {a.photo?<img src={fileUrl(a.photo)} alt=""/>:<Motif index={index}/>}
      <button onClick={()=>show(view(a))} className="idea-tag"><Layers3 size={15}/>{c.categories[0]||'未分类'}{c.categories.length>1&&<small>+{c.categories.length-1}</small>}</button>
      <IdeaMenu a={a}/>
    </div>
    <button className="idea-summary" onClick={()=>show(view(a))}>
      <strong>{a.title}</strong>
      <span className="idea-copy">{a.description||a.topic||c.note||'已记录灵感，可继续补充或请 AI 完善。'}</span>
      <small className="idea-credit">{a.source==='演示灵感'?a.source:ideaSource(a)} · {relative(a.createdAt,s.now).split(' ')[0]}{c.products.length?' · 商品 '+c.products.length+' 件':''}</small>
      <span className="wrap">
        <Label tone={tagTone(a)} dot>{ideaStatus(a)}</Label>
        {c.featured?<Label tone="green">重点推荐</Label>:c.grade&&<Label tone={gradeTone(c.grade)}>{c.grade}</Label>}
        {stale?<Label tone="orange">{c.dependency==='待匹配商品'?c.dependency:'商品需复核'}</Label>:c.foundation&&<Label>{c.event?.recency||c.foundation}</Label>}
        {used?<Label>已使用</Label>:c.drawnAt?<Label tone="blue">已调取</Label>:null}
        {c.needsDate?<Label tone="orange">待定有效期</Label>:expired(a,dayKey(s.now))&&<Label tone="orange">已过期</Label>}
      </span>
    </button>
    <div className="idea-card-end">
      <button className="link" onClick={()=>show(view(a))}>查看详情 <ArrowRight size={14}/></button>
      {s.view==='admin'&&a.state!=='out'&&!excludedConcept(a.title+a.description)&&<div className="inline">
        {c.extendable!==false&&!expired(a,dayKey(s.now))&&<Button variant="text" onClick={()=>actions.run(a,'创意延伸')}>延伸创意</Button>}
        {a.state==='paused'&&(!stale||c.dependency==='待匹配商品')?<Button variant="text" icon={Check} onClick={()=>actions.status(a)}>采纳</Button>:
          c.extendable!==false&&<Button variant="text" onClick={()=>actions.run(a,'创意融合')}>融合</Button>}
      </div>}
    </div>
  </article>
}

export function IdeaForm({id}:{id?:string}){
  const {state:s,act,show,back,toast}=useApp(),task=useBusy()
  const [old]=useState(s.assets.find(a=>a.id===id))
  const c=old&&creativeOf(old)
  const [analysis,revise]=useState(c&&(c.hook||c.scene)&&s.view==='admin'?{
    scene:c.scene,motivation:c.motivation,hook:c.hook,value:c.value,concern:c.concern,directions:c.directions.join('\n')
  }:undefined)
  const [fields,set]=useState({
    title:old?.title||'',description:old?.description||'',note:c?.note||'',link:c?.link||'',photo:old?.photo||'',topic:old?.topic||'',
    source:old?.source||'',formats:old?.formats||['image','video'],categories:c?.categories||[],purpose:c?.purpose||'' as Purpose|'',audience:c?.audience||''
  })
  const [custom,customize]=useState(!!c?.audience&&!audiences.some(v=>v===c.audience))
  const [next,after]=useState('save')
  const tags=Array.from(new Set([...categoriesFor(s.ideaConfig[0]?.custom),...(c?.categories||[])]))
  const patch=(data:Partial<typeof fields>)=>set(f=>({...f,...data}))
  if(id&&!old)return <Drawer title="编辑创意"><Empty title="此创意已移除"/></Drawer>
  return <Drawer title={id?'编辑创意':'新增创意'} size="large" className="idea-modal" sub={id?'保留原始来源与研究记录':'一个词、一句话，或一条完整的创意都可以。'} busy={task.busy}
    onSubmit={()=>task.run(async()=>{
      const result=await act('saveIdea',{id,updatedAt:old?.updatedAt,fields:{...fields,
        analysis:analysis&&{...analysis,directions:analysis.directions.split('\n').map(v=>v.trim()).filter(Boolean)}}})
      back()
      toast(next==='save'?'创意已保存':'已保存原始灵感，请确认研究方向')
      if(next!=='save'){
        const r=blankRequest(next==='web'?'web':'think')
        if(next==='refine')r.mode='完善灵感'
        if(next==='extend')r.mode='创意延伸'
        show({type:'ideaRun',ideaRequest:{...r,seedId:result.id!,count:next==='refine'?1:0,audience:fields.audience,purpose:fields.purpose,
          subject:next==='web'?researchLink(fields.link):''}})
      }
    })}
    footer={<SubmitBar {...task} label={next==='save'?'保存创意':'保存并继续'} disabled={!fields.title.trim()}>
      {s.view==='admin'&&<Select aria="保存后操作" value={next} onChange={after} options={[['save','直接保存'],['refine','AI 深度完善'],['extend','AI 延伸创意'],['web','AI 联网研究']]}/>}
    </SubmitBar>}>
    <div className="form-grid">
      <Field label="创意名称" required wide><input autoFocus className="control" aria-label="创意名称" required value={fields.title} maxLength={100} placeholder="一个词或一句话，例如「开门红」" onChange={e=>patch({title:e.target.value})}/></Field>
      <Field label="创意内容" wide><textarea className="control" aria-label="创意内容" rows={3} value={fields.description} maxLength={4000} onChange={e=>patch({description:e.target.value})} placeholder="可选，记录有意思的细节、一段观点或消息线索"/></Field>
      <Field label="目标客户">
        <Select aria="目标客户" value={custom?'custom':fields.audience} options={[['','继承企业目标客户'],...audiences,['custom','自定义客户']]} onChange={v=>{customize(v==='custom');patch({audience:v==='custom'?'':v})}}/>
        {custom&&<input className="control" required aria-label="自定义客户" maxLength={60} value={fields.audience} onChange={e=>patch({audience:e.target.value})}/>}
      </Field>
      <Field label="营销目的"><Select aria="营销目的" value={fields.purpose} options={[['','暂不指定'],...purposes]} onChange={purpose=>patch({purpose})}/></Field>
      {analysis&&<Field wide label="研究内容">
        <details className="idea-disclosure"><summary>修改创意分析与延伸方向<ChevronDown size={15}/></summary>
          <small>修订后保留原始证据，AI 评估将标为历史记录。</small>
          <div className="form-grid">
            {Object.entries(analysisLabels).map(([key,label])=><Field key={key} label={label} required={key==='hook'||key==='value'}>
              <textarea className="control" aria-label={label} required={key==='hook'||key==='value'} rows={3} maxLength={400} value={analysis[key as keyof typeof analysisLabels]} onChange={e=>revise({...analysis,[key]:e.target.value})}/>
            </Field>)}
            <Field label="延伸方向" hint="每行一个方向，最多 6 条。">
              <textarea className="control" aria-label="延伸方向" rows={3} value={analysis.directions} onChange={e=>revise({...analysis,directions:e.target.value})}/>
            </Field>
          </div>
        </details>
      </Field>}
      <Field label="创意分类 · 可多选" wide><Choose items={tags} selected={fields.categories} onChange={categories=>patch({categories})}/></Field>
      <Field label="参考链接" wide><input type="url" className="control" placeholder="https://" aria-label="参考链接" maxLength={1000} value={fields.link} onChange={e=>patch({link:e.target.value})}/></Field>
      <Field label="参考图片" hint="图片保存在本机，供团队参考。"><Upload scope="idea" value={fields.photo} title="添加参考图片" onChange={photo=>patch({photo})}/></Field>
      <Field label="补充说明"><textarea className="control" aria-label="补充说明" placeholder="值得借鉴的思路、注意事项等" rows={3} maxLength={1500} value={fields.note} onChange={e=>patch({note:e.target.value})}/></Field>
      {old&&!c?.jobId&&<>
        <Field label="来源说明"><input className="control" aria-label="来源说明" value={fields.source} maxLength={500} onChange={e=>patch({source:e.target.value})}/></Field>
        {!analysis&&<Field label="延伸方向"><input className="control" aria-label="延伸方向" value={fields.topic} maxLength={240} onChange={e=>patch({topic:e.target.value})}/></Field>}
      </>}
    </div>
  </Drawer>
}

function CustomerAnalysis({c}:{c:Creative}){
  return <section className="idea-reading">
    <div className="inline"><h3>创意分析</h3>{c.mechanism&&<Label tone="blue">{c.mechanism}</Label>}</div>
    <dl>{Object.entries(analysisLabels).filter(([key])=>c[key as keyof typeof analysisLabels]).map(([key,title])=><div key={key}><dt>{title}</dt><dd>{c[key as keyof typeof analysisLabels]}</dd></div>)}</dl>
    {c.motivation&&<small>客户心理有待咨询或销售反馈验证。</small>}
  </section>
}
export function IdeaDetail({id}:{id:string}){
  const {state:s,act,show,toast}=useApp(),actions=useIdeaActions(),task=useBusy()
  const [feedback,set]=useState('')
  const a=s.assets.find(a=>a.id===id)
  if(!a)return <Drawer title="创意详情"><Empty title="此创意已被移除"/></Drawer>
  const c=creativeOf(a),admin=s.view==='admin'
  const editable=admin||a.creator===s.me.id&&!c.jobId
  const record=(reject=false)=>task.run(async()=>{
    await act('ideaFeedback',{id,updatedAt:a.updatedAt,text:feedback,reject})
    set('')
    toast(reject?'已移至停用，下一轮研究会参考原因':'已保存，后续研究会参考这条反馈')
  })
  const products=c.products.map(v=>({p:s.assets.find(p=>p.id===v.id),version:v.version,features:v.features}))
  const stale=c.dependency!=='待匹配商品'&&!currentIdeaProducts(a,id=>s.assets.find(item=>item.id===id))
  return <Drawer title="创意详情" size="side" className="idea-modal" sub={ideaSource(a)+' · '+author(s,a.creator)+' · '+stamp(a.createdAt)} footer={<>
    <IdeaMenu a={a}/><div className="footer-right">
      {editable&&<Button icon={FilePenLine} onClick={()=>actions.edit(a)}>编辑创意</Button>}
      {a.state==='active'?<Button onClick={()=>show({type:'ideaRecords',id:a.id,key:'works'})} icon={History}>关联记录</Button>:admin&&<Button disabled={stale} variant="primary" icon={Check} onClick={()=>actions.status(a)}>{a.state==='paused'?'采纳创意':'恢复创意'}</Button>}
    </div></>}>
    <div className="idea-detail stack">
      <div className="wrap"><Label dot tone={tagTone(a)}>{ideaStatus(a)}</Label>{c.categories.map(t=><Label key={t}>{t}</Label>)}</div>
      <div className="idea-main-copy"><h2>{a.title}</h2>{a.description&&<p className="prose">{a.description}</p>}</div>
      <div className="wrap">
        {c.foundation&&<Label tone="blue">{c.foundation}</Label>}
        {c.event?<><Label>{c.event.recency} · {c.event.date}</Label><Label>{c.event.stage}</Label><Label>{c.event.fulfillment}</Label></>:
          c.eventDate&&<Label>营销节点 · {c.eventDate}</Label>}
        {c.priceBands?.map(b=><Label key={b}>{b}</Label>)}
      </div>
      {stale&&<ErrorText text="关联商品已变化，请按最新在库资料重新研究后再使用。"/>}
      {c.dependency==='待匹配商品'&&<small>待匹配商品 · 保留创意，核实后再用于制作。</small>}
      {!!products.length&&<section className="idea-reading">
        <div className="inline"><h3>商品关联</h3><Label>{c.dependency}</Label></div>
        {products.map(({p,version,features},i)=>p?<button key={p.id} className="outline-row" onClick={()=>show({type:'asset',id:p.id})}>
          <span className="grow">{p.title.replace(/^(\d{3})\d{4}(\d{4})$/,'$1****$2')} · {p.region} · {p.category}{p.carrier?' · '+p.carrier:''}<small className="idea-block">{p.price?'表内标价 ¥'+yuan(p.price):'标价待核实'}</small>
            {features&&<small className="idea-block idea-features">研究时的排列　{features}</small>}
          </span>
          {(p.state!=='active'||p.updatedAt!==version)&&<Label tone="orange">需复核</Label>}<ChevronRight size={16}/>
        </button>:<small key={i}>关联商品已缺失</small>)}
        {!!products.length&&<small>办理条件与对外报价需另外核实，表内差异不能直接解释为溢价。</small>}
      </section>}
      {admin&&a.state!=='out'&&!excludedConcept(a.title+a.description)&&<div className="idea-next wrap">
        <Button icon={FilePenLine} onClick={()=>actions.run(a,'营销改写')}>改写标题与正文</Button>
        {c.extendable!==false&&!expired(a,dayKey(s.now))&&<><Button icon={Waypoints} onClick={()=>actions.run(a,'创意延伸')}>延伸创意</Button>
        <Button icon={Combine} onClick={()=>actions.run(a,'创意融合')}>融合创意</Button></>}
      </div>}
      {c.brief&&<section className="idea-reading">
        <h3>创作思路</h3><p className="prose">{c.brief.plan}</p>
        {(c.audience||c.purpose)&&<div className="idea-customer"><UserRound size={15}/>{[c.audience,c.purpose].filter(Boolean).join(' · ')}</div>}
        <dl><div><dt>玩法</dt><dd>{c.brief.action}</dd></div>{c.hook&&<div><dt>吸引力</dt><dd>{c.hook}</dd></div>}
          {c.brief.difference&&<div><dt>新看点</dt><dd>{c.brief.difference}</dd></div>}
          {c.brief.match&&<div><dt>商品条件</dt><dd>{c.brief.match}</dd></div>}</dl>
      </section>}
      {c.brief&&<details className="idea-disclosure"><summary>原始构思与创作假设<ChevronDown size={15}/></summary>
        <p className="prose">{c.brief.concept}</p>{c.brief.assumption&&<p>{c.brief.assumption}</p>}
        {c.value&&<small>营销价值 · {c.value}</small>}
      </details>}
      {a.photo&&<a href={fileUrl(a.photo)} target="_blank" rel="noreferrer"><img className="idea-photo" src={fileUrl(a.photo)} alt="参考图片"/></a>}
      {c.note&&<p className="prose">{c.note}</p>}
      {c.link&&validHttpLink(c.link)&&<a href={c.link} target="_blank" rel="noreferrer">人工参考 · {new URL(c.link).hostname} <ArrowUpRight size={14}/></a>}
      {a.source&&a.source!==c.origin&&c.origin!=='AI 联网研究'&&<small>来源说明　{a.source}</small>}
      {!c.brief&&(c.hook||c.scene)&&<CustomerAnalysis c={c}/>}
      {!!(c.directions.length||a.topic)&&<details className="idea-disclosure"><summary>可延伸方向<ChevronDown size={15}/></summary><ul>{(c.jobId||c.directions.length>1?c.directions:[a.topic||c.directions[0]]).map(t=><li key={t}>{t}</li>)}</ul></details>}
      {!!c.sources.length&&<details className="idea-disclosure"><summary>参考案例与联网来源 · {c.sources.length}<ChevronDown size={15}/></summary>
      <section className="idea-reading">
        {c.finding&&<><h3>原始发现</h3><p className="prose">{c.finding}</p></>}
        {c.event?.dateQuote&&<div className="idea-source"><small>事件日期依据 · {c.event.date}</small><blockquote>{c.event.dateQuote}</blockquote></div>}
        <h3>引用来源</h3>
        {c.sources.map(p=><div className="idea-source" key={p.ref}><a href={p.url} target="_blank" rel="noreferrer">{p.ref} · {p.title} <ArrowUpRight size={14}/></a>
          <small>{new URL(p.url).hostname} · {p.published?.split('T')[0]||'发布日期未知'} · {stamp(p.accessed)} 阅读</small>
          {p.quote?<><blockquote>{p.quote}</blockquote><details><summary>查看上下文</summary><p>{p.excerpt}</p></details></>:<p>{p.excerpt}</p>}</div>)}
        <h3>美号网可以怎么借鉴</h3><p className="prose">{c.transfer}</p><small>可见做法仅供参考，尚未验证营销效果。</small>
      </section></details>}
      <CardAudit a={a}/>
      {!c.audit&&c.reason&&<div className="idea-reason"><Label tone={gradeTone(c.grade)}>{c.grade||'已编辑'}</Label><span>{c.reason}</span></div>}
      {c.scores&&<details className="idea-disclosure">
        <summary>质量评估 · {c.score} 分<ChevronDown size={15}/></summary>
        <div className="idea-score">{Object.entries(scoreWeights).map(([k,weight])=>{
          const score=c.scores![k as keyof typeof scoreWeights]
          return <div key={k}><span>{k}</span><small>权重 {weight}%</small><meter value={score} min={0} max={10} aria-label={k}/><b>{score} / 10</b></div>
        })}</div><small>AI 根据客户与创意类型评分，仅供筛选参考。</small>
      </details>}
      {admin&&c.jobId&&<button className="outline-row" onClick={()=>show({type:'ideaTask',id:c.jobId})}><ListChecks size={16}/><span className="grow">查看研究过程与过滤记录</span><ChevronRight size={15}/></button>}
      <IdeaHistory a={a}/>
      {admin&&a.state!=='out'&&<LibraryControl a={a}/>}
      {admin&&<section className="idea-reading"><h3>团队反馈</h3>
        {c.suggestion&&!categoriesFor(s.ideaConfig[0]?.custom).includes(c.suggestion)&&<Button variant="text" onClick={()=>show({type:'ideaCategories',title:c.suggestion})}>AI 建议新增「{c.suggestion}」分类</Button>}
        {a.state==='paused'&&<div className="choices idea-feedback-options">{['目标客户不感兴趣','话题缺少吸引力','与已有玩法重复','不符合品牌调性'].map(reason=>
          <button type="button" key={reason} disabled={feedback.includes(reason)||feedback.length+reason.length+1>400}
            onClick={()=>set(value=>value+(value?'。':'')+reason)}>{reason}</button>)}</div>}
        <textarea className="control" rows={3} maxLength={400} aria-label="团队反馈" value={feedback} placeholder="例如，近期猜价太多，希望多看中高端买家的真实取舍。" onChange={e=>set(e.target.value)}/>
        <ErrorText text={task.error}/>
        <div className="wrap"><Button variant="soft" busy={task.busy} disabled={!feedback.trim()} onClick={()=>record()}>记录反馈</Button>
          {a.state==='paused'&&<Button disabled={task.busy||!feedback.trim()} onClick={()=>record(true)}>不采纳并记录原因</Button>}</div>
        {a.state==='paused'&&<small>不采纳的创意会移到「已停用」，仍可查看和恢复。</small>}
        {c.feedback.map(f=><div className="idea-feedback" key={f.at}><small>{author(s,f.actor)} · {stamp(f.at)}</small><p>{f.text}</p></div>)}
      </section>}
    </div>
  </Drawer>
}

export function CategoryManager({suggestion=''}:{suggestion?:string}){
  const {state:s,act,toast}=useApp(),task=useBusy()
  const [name,set]=useState(suggestion)
  const config=s.ideaConfig[0]
  const change=(name:string,remove=false)=>task.run(async()=>{
    await act('ideaCategory',{name,remove,updatedAt:config?.updatedAt||0})
    if(!remove)set('')
    toast(remove?'分类已删除':'分类已添加')
  })
  return <Drawer title="分类管理" sub="一条创意可以归入多个分类" className="idea-modal" busy={task.busy}
    onSubmit={()=>change(name)} footer={<SubmitBar {...task} label="新增分类" disabled={!name.trim()}/>}>
    <div className="stack"><h3>初始分类 · {ideaCategories.length}</h3><div className="wrap">{ideaCategories.map(tag=><Label key={tag}>{tag}</Label>)}</div>
      <h3>自定义分类</h3><div className="wrap">{config?.custom.map(t=><div key={t} className="idea-custom">{t}<IconButton label={'删除'+t} icon={X} onClick={()=>change(t,true)}/></div>)}
      {!config?.custom.length&&<small>还没有自定义分类。</small>}</div>
      <Field label="分类名称" required><input className="control" aria-label="分类名称" placeholder="例如，开业礼赠" maxLength={32} value={name} onChange={e=>set(e.target.value)}/></Field>
    </div>
  </Drawer>
}
