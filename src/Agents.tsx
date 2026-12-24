import {useState} from 'react'
import { ArrowRight, Bot, Boxes, ChevronRight, Clapperboard, FilePenLine, Images, Layers, Pencil, Radio, ScanSearch, Settings2, Sparkles, UserRound } from 'lucide-react'
import type {Agent, Skill} from '../shared/model'
import {dayKey,deptName,relative,stamp} from '../shared/model'
import {useApp,useBusy} from './context'
import {depts,departmentIcons} from './Dashboard'
import {Button,Drawer,Empty,Field,Label,Note,PageTitle,SearchBox,SectionHead,Segmented,Select,SubmitBar,Toggle,kindTone,usePage} from './ui'
import {RelatedWorks} from './Assets'

const jobs={image:Images,video:Clapperboard,planner:FilePenLine,live:Radio}
function Portrait({a,large=false}:{a:Agent;large?:boolean}){
  const Icon=a.id==='insight-planner'?ScanSearch:jobs[a.job]
  return <span className={'portrait tone-'+kindTone[a.kind]+' '+(large?'big':'')}><img src="/head.webp" alt=""/><i><Icon size={large?16:12}/></i></span>
}
function AgentCard({a}:{a:Agent}){
  const {state:s,show}=useApp()
  const works=s.works.filter(w=>w.agentId===a.id)
  const today=works.filter(w=>w.generatedAt&&dayKey(w.generatedAt)===dayKey(s.now)).length
  const active=works.filter(w=>w.status==='making'||w.status==='editing').length
  const skills=s.skills.filter(sk=>a.skills.includes(sk.id)&&sk.enabled)
  return <button className="box agent-card" onClick={()=>show({type:'agent',id:a.id})}>
    <div className="agent-heading"><Portrait a={a}/><div className="grow"><h3>{a.title}</h3><small>{a.output}</small></div><Label tone={a.enabled?'green':'gray'} dot>{!a.enabled?'已停用':active?'排版中':'已启用'}</Label></div>
    <p>{a.goal}</p>
    <div className="agent-foot"><span><Layers size={14}/>{skills.length} 项技能</span><span>{a.job==='planner'?'关联方案 '+s.plans.filter(p=>p.kind===a.kind).length:a.kind==='live'?'已排场次 '+s.schedules.filter(a=>a.type==='live').length:'今日样稿 '+today}</span><ChevronRight size={15}/></div>
  </button>
}
export function Agents(){
  const {state:s,query,go,show}=useApp()
  const tab=query.get('tab')||'team'
  const [q,set]=useState('')
  const [dept,setDept]=useState(query.get('dept')||'')
  const [category,setCategory]=useState('')
  const list=s.agents.filter(a=>(!dept||dept===a.kind)&&[a.title,a.goal,deptName[a.kind]].join('').includes(q.trim())).reverse()
  const skills=s.skills.toReversed().filter(k=>(!category||k.category===category)&&[k.title,k.details,k.category].join('').includes(q.trim()))
  const history=s.works.filter(w=>w.agentId&&(!dept||dept===w.kind)&&w.title.includes(q.trim()))
  return <div className="page-stack">
    <PageTitle title="数字员工中心" description={'4 个部门 · '+s.agents.length+' 位数字员工 · '+s.skills.length+' 项专业技能'}/>
    <Segmented style="tabs" items={[['team','组织架构'],['skills','Skills 能力库'],['history','制作记录']]} value={tab} onChange={t=>go('agents',{tab:t})}/>
    <div className="row-between wrap">
      {tab!=='skills'?<div className="dept-pills"><Segmented style="pills" value={dept} items={[['','全部部门'],...depts.map(k=>[k,deptName[k]] as const)]} onChange={setDept}/></div>:<Select value={category} aria="技能分类" onChange={setCategory} options={[['','所有技能'],...new Set(s.skills.map(k=>k.category))]}/>}
      <SearchBox value={q} onChange={set} placeholder={tab==='skills'?'搜索技能或专业能力':tab==='history'?'搜索样稿标题':'搜索岗位或职责'}/>
    </div>
    {tab==='team'?<>
      {depts.map(k=>{
        const group=list.filter(a=>a.kind===k),Icon=departmentIcons[k]
        return !!group.length&&<section key={k} className="team-section">
          <div className="inline"><span className={'dept-icon tone-'+kindTone[k]}><Icon size={18}/></span><h2>{deptName[k]}</h2><span className="small">{group.length} 人</span></div>
          <div className="item-grid">{group.map(a=><AgentCard key={a.id} a={a}/>)}</div>
        </section>
      })}
      {!list.length&&<Empty icon={Bot} title="未找到岗位"/>}
    </>:tab==='skills'?<div className="item-grid">
      {skills.map(skill=><button className="box skill-card" key={skill.id} onClick={()=>show({type:'skill',id:skill.id})}>
        <div className="row-between"><div className="inline"><span className="dept-icon tone-green"><Boxes size={17}/></span><h3>{skill.title}</h3></div><Label tone={skill.enabled?'green':'gray'}>{skill.enabled?'启用':'停用'}</Label></div>
        <p>{skill.details}</p>
        <div className="agent-foot"><span>{skill.category}</span><span>{s.agents.filter(a=>a.skills.includes(skill.id)).length} 位员工配置</span><small>v{skill.version}</small></div>
      </button>)}
      {!skills.length&&<Empty title="暂无匹配的技能"/>}
    </div>:<div className="box padded stack"><SectionHead title="本地制作记录"><Label>{history.length} 件</Label></SectionHead><RelatedWorks works={history}/></div>}
    <p className="small">当前为岗位配置和本地样稿记录。AI 执行环境尚未接入，岗位与平台技能的开关已用于校验制作请求。</p>
  </div>
}
function assignedCategory(a:Agent){
  return a.job==='image'?'平台图文':a.job==='video'?'平台视频':a.kind==='product'?'商品策划':a.kind==='idea'?'创意策划':a.kind==='insight'?'市场研究':'直播运营'
}
export function AgentDetail({id}:{id:string}){
  const {state:s,act,toast,show,back}=useApp(),task=useBusy()
  const live=s.agents.find(a=>a.id===id)!
  const [old]=useState(live)
  const [enabled,toggle]=useState(old.enabled)
  const [skills,change]=useState(old.skills)
  const [instructions,set]=useState(old.instructions)
  const [tab,view]=useState('about')
  const allowed=s.skills.filter(k=>k.category===assignedCategory(live)&&(k.title!=='闲鱼商品图文'||live.kind==='product')).reverse()
  const works=s.works.filter(w=>w.agentId===id)
  const active=works.filter(w=>w.status==='making'||w.status==='editing')
  const today=works.filter(w=>w.generatedAt&&dayKey(w.generatedAt)===dayKey(s.now))
  const last=Math.max(0,...works.map(w=>w.generatedAt))
  const edit=tab==='edit'
  return <Drawer size="side" title="数字员工档案" busy={task.busy} onSubmit={()=>{if(edit)void task.run(async()=>{
    await act('agent',{id,enabled,skills,instructions,updatedAt:old.updatedAt});back();toast('岗位配置已保存')
  })}} footer={edit?<SubmitBar {...task} label="保存配置"/>:<><span className="small">AI 执行环境未接入</span><Button icon={Settings2} variant="primary" onClick={()=>view('edit')}>配置岗位</Button></>}>
    <div className="stack">
      <div className="agent-heading"><Portrait a={live} large/><div className="grow"><h2>{live.title}</h2><p className="small">{deptName[live.kind]} · {live.job==='planner'?'策划岗位':live.job==='live'?'直播岗位':'制作岗位'}</p></div><Label tone={live.enabled?'green':'gray'} dot>{live.enabled?'已启用':'已停用'}</Label></div>
      <Segmented style="tabs" value={tab} onChange={view} items={[['about','岗位资料'],['records','工作记录'],['edit','岗位配置']]}/>
      {tab==='about'?<>
        <dl className="detail-dl"><dt>岗位职责</dt><dd>{live.goal}</dd><dt>上游来源</dt><dd>{live.input}</dd><dt>工作成果</dt><dd>{live.output}</dd><dt>岗位要求</dt><dd>{live.instructions}</dd></dl>
        <h3>已配置技能 · {live.skills.length}</h3>
        {allowed.filter(k=>live.skills.includes(k.id)).map(skill=><button key={skill.id} type="button" className="outline-row" onClick={()=>show({type:'skill',id:skill.id})}><Layers size={16}/><b className="grow">{skill.title}</b><small>{skill.enabled?'v'+skill.version:'已停用'}</small><ChevronRight size={16}/></button>)}
        <h3>岗位工具清单</h3><div className="wrap">{live.tools.map(t=><Label key={t}>{t}</Label>)}{!live.tools.length&&<span className="small">暂无关联工具</span>}</div>
        <Note>已配置的技能和工具用于描述岗位能力。实际模型调用、运行监控和独立调试在第二阶段接入。</Note>
      </>:edit?<>
        <div className="row-between"><strong>启用岗位</strong><Toggle value={enabled} label="启用岗位" onChange={toggle}/></div>
        <Field label="岗位工作要求" required><textarea aria-label="岗位工作要求" required rows={5} value={instructions} maxLength={4000} onChange={e=>set(e.target.value)}/></Field>
        <h3>关联技能</h3>
        {allowed.map(k=><label key={k.id} className="check-line"><input type="checkbox" checked={skills.includes(k.id)} onChange={e=>change(e.target.checked?[...skills,k.id]:skills.filter(id=>id!==k.id))}/>{k.title}{!k.enabled&&<Label>已全局停用</Label>}</label>)}
        <Note tone="warn">停用岗位后，对应的新制作请求会被暂停。已入库作品与既有记录不受影响。</Note>
      </>:<>
        <div className="summary-line"><div><b>{today.length}</b><small>今日样稿</small></div><div><b>{active.length}</b><small>制作中</small></div><div><b>{works.filter(w=>w.status==='failed').length}</b><small>制作失败</small></div></div>
        <p className="small">最近完成样稿　{last?stamp(last):'暂无记录'}</p>
        {!!active.length&&<><h3>当前制作</h3><RelatedWorks works={active}/></>}
        <h3>历史作品 · {works.length}</h3><RelatedWorks works={works}/>
        <h3>自动化草案</h3>
        {s.schedules.some(r=>r.target===id)?s.schedules.filter(r=>r.target===id).map(r=><button type="button" className="outline-row" key={r.id} onClick={()=>show({type:'schedule',id:r.id})}>{r.title}</button>):<p className="small">暂无关联计划</p>}
      </>}
    </div>
  </Drawer>
}
export function SkillDetail({id}:{id:string}){
  const {state:s,show,act,back,toast}=useApp(),task=useBusy()
  const [skill]=useState(()=>s.skills.find(k=>k.id===id)!)
  const [enabled,toggle]=useState(skill.enabled),[details,set]=useState(skill.details)
  const people=s.agents.filter(a=>a.skills.includes(id))
  const versions=s.events.filter(e=>e.target===id&&e.action==='更新技能')
  return <Drawer title={skill.title+' Skill'} size="side" sub={skill.category+' · 版本 '+skill.version} busy={task.busy} footer={<SubmitBar {...task} label="保存新版本" disabled={enabled===skill.enabled&&details===skill.details}/>} onSubmit={()=>task.run(async()=>{
    await act('skill',{id,updatedAt:skill.updatedAt,enabled,details});back();toast('技能说明与配置已保存')
  })}><div className="stack">
    <div className="row-between"><h3>全局启用</h3><Toggle value={enabled} onChange={toggle} label="全局启用"/></div>
    <Field label="专业能力说明" required><textarea aria-label="专业能力说明" rows={5} required maxLength={2000} value={details} onChange={e=>set(e.target.value)}/></Field>
    <h3>依赖工具</h3><div className="wrap">{skill.tools.map(n=><Label key={n}>{n}</Label>)}</div>
    <h3>配置此技能的数字员工</h3>
    {people.map(a=><button className="outline-row" key={a.id} type="button" onClick={()=>show({type:'agent',id:a.id})}><Portrait a={a}/><span className="grow">{a.title}</span><small>{deptName[a.kind]}</small><ChevronRight size={15}/></button>)}
    {!people.length&&<span className="small">暂无配置此技能的岗位</span>}
    <h3>历史版本</h3>
    {versions.length?versions.map(e=><div className="version" key={e.id}><small>{stamp(e.at)}</small><p className="prose">{e.detail}</p></div>):<p className="small">初始版本，暂无变更</p>}
    <Note>这里维护技能说明和可用状态。模型执行与实际工具调用尚未接入。</Note>
  </div></Drawer>
}
