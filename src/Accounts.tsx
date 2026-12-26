import {HarnessConfig} from './Harness'
import {activityLabels} from '../shared/research'
import { useEffect, useState } from 'react'
import { ArrowLeft, ArrowRight, ArrowRightLeft, Building2, Check, ChevronRight, Eye, EyeOff, KeyRound, LogOut, Monitor, Pencil, Plus, Search, Settings, ShieldCheck, UserRound, Users } from 'lucide-react'
import type { App,DemoProfile, SignIn, Panel } from './context'
import { api,useApp,useBusy } from './context'
import {Brand} from './Shell'
import {Avatar,Button,Choose,Drawer,Empty,ErrorText,Field,Label,Note,PageTitle,SearchBox,SectionHead,Segmented,Select,SubmitBar,Toggle,usePage} from './ui'
import { author, can, defaultGrants, isAdmin, rights, roles, stamp } from '../shared/model'
import type { Grant, Role,Member } from '../shared/model'
import {WorkGrid} from './Works'

function Password({value,change,auto='current-password',optional=false}:{value:string;change:(v:string)=>void;auto?:string;optional?:boolean}){
  const [reveal,set]=useState(false)
  return <div className="password-box"><input className="control" aria-label={auto==='new-password'?'新密码':'密码'} autoComplete={auto} type={reveal?'text':'password'} required={!optional} minLength={8} maxLength={128} value={value} onChange={e=>change(e.target.value)} placeholder={optional?'留空则保留原密码':auto==='new-password'?'至少 8 位':'请输入密码'}/><button className="icon-btn" aria-label={reveal?'隐藏密码':'查看密码'} type="button" onClick={()=>set(!reveal)}>{reveal?<EyeOff size={16}/>:<Eye size={16}/>}</button></div>
}
function Credentials({setup,auth}:{setup:boolean;auth:App['auth']}){
  const [name,setName]=useState(''),[account,setAccount]=useState(''),[password,change]=useState(''),[confirm,setConfirm]=useState('')
  const task=useBusy()
  return <form className="stack" onSubmit={e=>{e.preventDefault();void task.run(async()=>{
    if(setup&&password!==confirm)throw new Error('两次密码输入不一致')
    if(setup)await auth('setup',{name,account,password})
    else await auth('login',{space:'company',account,password})
  })}}>
    {setup&&<><Note>正式空间使用单独的本地数据库。演示中的商品、作品、账号和操作记录不会导入。请妥善保存首位管理员的密码。</Note><Field label="管理员姓名" required><input aria-label="管理员姓名" className="control" autoFocus value={name} onChange={e=>setName(e.target.value)} required maxLength={24} placeholder="填写显示名称"/></Field></>}
    <Field label="登录账号" required><input aria-label="登录账号" className="control" autoComplete="username" autoFocus={!setup} value={account} onChange={e=>setAccount(e.target.value)} required maxLength={48} placeholder={setup?'使用至少 3 位字母或数字':'输入登录账号'}/></Field>
    <Field label={setup?'设置密码':'密码'} required><Password value={password} change={change} auto={setup?'new-password':'current-password'}/></Field>
    {setup&&<Field label="确认密码" required><input aria-label="确认密码" type="password" className="control" autoComplete="new-password" required value={confirm} onChange={e=>setConfirm(e.target.value)} placeholder="再次输入密码"/></Field>}
    <ErrorText text={task.error}/><Button variant="primary" type="submit" className="full" busy={task.busy}>{setup?'创建并进入正式空间':'登录工作台'}<ArrowRight size={16}/></Button>
  </form>
}
function Demos({list,auth,current}:{list:DemoProfile[];auth:App['auth'];current?:string}){
  const task=useBusy()
  const [another,setAnother]=useState(false),[name,setName]=useState(''),[password,change]=useState('')
  return <div className="stack">
    {another?<form className="stack" onSubmit={e=>{e.preventDefault();void task.run(()=>auth('login',{space:'demo',account:name,password}))}}>
      <Field label="演示空间账号"><input className="control" aria-label="登录账号" autoComplete="username" value={name} onChange={e=>setName(e.target.value)} required/></Field>
      <Field label="密码"><Password value={password} change={change}/></Field>
      <Button type="submit" variant="primary" busy={task.busy}>登录演示空间</Button>
    </form>:<div className="demo-list">{list.map(p=><button key={p.account} type="button" disabled={task.busy||p.account===current} onClick={()=>task.run(()=>auth('login',{space:'demo',account:p.account,quick:true}))}>
      <Avatar person={p} size={35}/><div className="grow"><b>{p.name}</b><small>{p.roles.join(' · ')}</small></div>{p.account===current?<Check size={15}/>:<ChevronRight size={16}/>}
    </button>)}</div>}
    <ErrorText text={task.error}/>
    <Button variant="text" onClick={()=>setAnother(!another)}>{another?'返回示例账号':'使用自建演示账号登录'}</Button>
  </div>
}
export function Login({data,auth}:{data:SignIn;auth:App['auth']}){
  const [demo,set]=useState(!data.companyExists)
  return <div className="auth-page">
    <div className="auth-layout">
      <aside><Brand/><div className="auth-illustration"><div className="orbit-art"/><img src="/robot.webp" alt=""/><i className="tiny-star a"/><i className="tiny-star b"/></div>
        <div><h1>AI 数字员工工作台</h1><p>管理企业营销资产，与团队共享图文和视频作品。</p></div></aside>
      <div className="auth-card stack"><h1>{demo?'体验演示空间':data.companyExists?'欢迎回来':'创建正式空间'}</h1>
        <p className="light">{demo?'选择一个示例账号体验不同岗位。':data.companyExists?'使用团队分配的账号登录。':'在这台电脑上初始化管理员账号。'}</p>
        {demo?<Demos list={data.demos} auth={auth}/>:<Credentials setup={!data.companyExists} auth={auth}/>}
        <div className="divider"/>
        <Button variant="text" icon={ArrowRightLeft} onClick={()=>set(!demo)}>{demo?(data.companyExists?'登录正式空间':'启用正式空间'):'切换到演示空间'}</Button>
      </div>
    </div>
  </div>
}
export function AccountSwitch({setup=false}:{setup?:boolean}){
  const {auth,state:s,show}=useApp()
  const [data,set]=useState<SignIn>()
  useEffect(()=>{if(!setup)void api<SignIn>('accounts').then(set).catch(()=>{})},[])
  return <Drawer size="small" title={setup?'创建正式空间':'演示空间'} sub={setup?'将创建首位管理员':'以下账号使用示例数据，可直接切换角色体验。'}>
    {setup?<Credentials setup auth={auth}/>:<div className="stack">
      {data?<Demos list={data.demos} auth={auth} current={s.me.account}/>:<small>正在获取演示账号…</small>}
      <div className="divider"/>
      {s.companyExists||data?.companyExists?<Button icon={Building2} variant="soft" onClick={()=>void auth('logout')}>登录正式空间</Button>:isAdmin(s.me)?<Button icon={Building2} variant="soft" onClick={()=>show({type:'setup'})}>启用正式空间</Button>:<Note>可切换到管理员账号，创建独立的正式空间。</Note>}
    </div>}
  </Drawer>
}
export function Profile(){
  const {state:s,act,back,toast,auth}=useApp(),task=useBusy()
  const [name,set]=useState(s.me.name)
  const [old,setOld]=useState(''),[pwd,setPwd]=useState(''),[confirm,setConfirm]=useState('')
  const [edit,setEdit]=useState(false)
  const quick=s.space==='demo'&&s.me.id.startsWith('demo-')
  return <Drawer size="small" busy={task.busy} title="个人设置" footer={<SubmitBar {...task}/>} onSubmit={()=>task.run(async()=>{
    if(edit){
      if(pwd!==confirm)throw new Error('两次密码输入不一致')
      await auth('password',{current:old,password:pwd})
    }else await act('profile',{name})
    toast(edit?'登录密码已更新':'个人信息已保存');back()
  })}>
    <div className="stack"><div className="inline"><Avatar person={s.me} size={50}/><div><strong>{s.me.name}</strong><p className="small">{s.me.roles.join(' · ')}　{quick?'演示账号':s.me.account}</p></div></div>
      {!quick&&<Segmented items={[['info','基本信息'],['password','修改密码']]} value={edit?'password':'info'} onChange={tab=>setEdit(tab==='password')}/>}
      {edit?<><Field label="原密码"><Password value={old} change={setOld}/></Field><Field label="新密码"><Password value={pwd} change={setPwd} auto="new-password"/></Field><Field label="确认密码"><input type="password" required autoComplete="new-password" className="control" aria-label="确认密码" value={confirm} onChange={e=>setConfirm(e.target.value)}/></Field></>:<>
        <Field label="显示名称" required><input className="control" value={name} aria-label="显示名称" onChange={e=>set(e.target.value)} required maxLength={24}/></Field>
        <div className="wrap">{isAdmin(s.me)?<Label tone="green">全部管理权限</Label>:<><Label>基础员工权限</Label>{s.me.grants.map(g=><Label key={g} tone="green">{rights[g]}</Label>)}</>}</div>
        {quick&&<Note>示例账号可在演示空间内直接切换。要保存真实业务资料，请使用正式空间。</Note>}
      </>}
    </div>
  </Drawer>
}
export function MemberForm({id}:{id?:string}){
  const {state:s,act,toast,back}=useApp(),task=useBusy()
  const [old]=useState(()=>s.members.find(m=>m.id===id))
  const [name,setName]=useState(old?.name||''),[account,setAccount]=useState(old?.account||'')
  const [enabled,toggleEnabled]=useState(old?.enabled??true)
  const [assigned,setRoles]=useState<Role[]>(old?.roles||['员工'])
  const [grants,setGrants]=useState<Grant[]>(old?.grants||[])
  const [password,change]=useState('')
  const admin=assigned.includes('管理员'),self=old?.id===s.me.id,quick=s.space==='demo'&&old?.id.startsWith('demo-')
  const applyRoles=(list:string[])=>{
    const roles=list as Role[];setRoles(roles);setGrants([...new Set(roles.flatMap(r=>defaultGrants[r]))])
  }
  return <Drawer title={old?'编辑成员与权限':'添加成员'} busy={task.busy} footer={<SubmitBar {...task} disabled={!assigned.length} label={old?'保存修改':'创建账号'}/>} onSubmit={()=>task.run(async()=>{
    await act('member',{id,updatedAt:old?.updatedAt,name,account,roles:assigned,grants,enabled,password:password||undefined})
    back();toast(old?'账号与权限已更新':'已创建成员账号')
  })}><div className="stack">
    <div className="form-grid"><Field label="姓名" required><input aria-label="姓名" className="control" required maxLength={24} value={name} onChange={e=>setName(e.target.value)}/></Field>
      <Field label="登录账号" required><input aria-label="登录账号" className="control" placeholder="至少 3 位字母或数字" disabled={!!old} required maxLength={48} value={account} onChange={e=>setAccount(e.target.value)} autoComplete="off"/></Field></div>
    {!quick&&!self&&<Field label={old?'重置密码':'初始密码'} required={!old}><Password value={password} change={change} auto="new-password" optional={!!old}/></Field>}
    <Field label="角色（可多选）" required hint="选择角色时会应用默认权限，下方可逐项调整。"><Choose items={roles} selected={assigned} onChange={applyRoles} disabled={self||id==='demo-0'?['管理员']:[]}/></Field>
    {admin?<Note tone="green">管理员拥有全部业务权限，可管理成员、数字员工、技能和系统设置。</Note>:<>
      <Note>基础权限包含查看三个库和方案、添加创意和情报、发起制作、浏览与领取作品、登记自己的发布与反馈。</Note>
      <div className="permission-grid">{(Object.keys(rights) as Grant[]).map(g=><div key={g}><span>{rights[g]}</span><Toggle label={rights[g]} value={grants.includes(g)} onChange={v=>setGrants(list=>v?[...list,g]:list.filter(k=>k!==g))}/></div>)}</div>
    </>}
    <div className="divider"/><div className="row-between"><div><b>允许登录</b><p className="small">停用后立即注销该成员所有会话，保留历史记录。</p></div>
      <Toggle label="允许登录" value={enabled} disabled={self||id==='demo-0'} onChange={toggleEnabled}/></div>
  </div></Drawer>
}


export function SettingsPage(){
  const {state:s,query,show,go,auth}=useApp()
  const tab=query.get('tab')||'members'
  const [q,setQ]=useState('')
  const [role,choose]=useState('')
  const members=s.members.filter(m=>(!role||m.roles.some(r=>r===role))&&(m.name+m.account).toLowerCase().includes(q.trim().toLowerCase()))
  const {rows,pager}=usePage(members,12,q+role)
  return <div className="page-stack">
    <PageTitle title="系统设置">{tab==='members'&&<Button variant="primary" icon={Plus} onClick={()=>show({type:'member'})}>添加成员</Button>}</PageTitle>
    <Segmented style="tabs" items={[['members','成员与权限'],['log','操作记录'],['ai','AI 执行设置'],['system','工作空间']]} value={tab} onChange={v=>go('settings',{tab:v})}/>
    {tab==='members'?<section className="box data-box">
      <div className="toolbar"><SearchBox value={q} onChange={setQ} placeholder="搜索成员或账号"/><Select options={[['','全部角色'],...roles]} aria="成员角色" value={role} onChange={choose}/><span className="grow"/><small>共 {members.length} 位成员</small></div>
      {rows.length?<div className="member-list">{rows.map(m=><div className="member-row" key={m.id}>
        <div className="inline member-name"><Avatar person={m} size={37}/><div><strong>{m.name}{s.me.id===m.id&&'（我）'}</strong><small>{m.account}</small></div></div>
        <div className="wrap member-roles">{m.roles.map(role=><Label key={role} tone={role==='管理员'?'green':'gray'}>{role}</Label>)}</div>
        <span className="member-access">{isAdmin(m)?'全部管理权限':m.grants.map(g=>rights[g]).join('、')||'基础员工权限'}</span>
        <div className="row-between"><Label tone={m.enabled?'green':'gray'} dot>{m.enabled?'正常':'已停用'}</Label><Button variant="text" onClick={()=>show({type:'member',id:m.id})}>编辑</Button></div>
      </div>)}</div>:<Empty title="未找到匹配的成员"/>}
      {pager}</section>:tab==='log'?<Log/>:tab==='ai'?<HarnessConfig/>:<section className="box padded stack">
        <SectionHead title="本地工作空间"><Label tone={s.space==='demo'?'orange':'green'}>{s.space==='demo'?'演示空间':'正式空间'}</Label></SectionHead>
        <dl className="detail-dl"><dt>工作台</dt><dd>美号网 AI 数字员工工作台 · V3.2 Harness</dd><dt>访问范围</dt><dd>本机浏览器 · 127.0.0.1</dd><dt>数据存储</dt><dd>本地 SQLite · Harness 独立空间 / {s.space}</dd><dt>日期口径</dt><dd>北京时间（UTC+8），按实际操作时间统计</dd><dt>内容制作</dt><dd>本地模板样稿与人工上传。AI 研究由项目 Codex CLI 执行。</dd><dt>发布方式</dt><dd>员工手动发布，再在作品详情内登记。</dd></dl>
        <Note>{s.space==='demo'?'当前为演示空间，示例账号可直接切换。正式空间单独管理登录密码与资料，请将真实业务数据录入正式空间。':'正式空间与演示空间相互独立。请定期备份数据库和上传文件，备份操作见项目使用说明。'}</Note>
        <div className="wrap">{s.space==='demo'&&!s.companyExists?<Button variant="primary" icon={Building2} onClick={()=>show({type:'setup'})}>启用正式空间</Button>:<Button icon={ArrowRightLeft} onClick={()=>void auth('logout')}>退出并切换空间</Button>}<Button icon={UserRound} onClick={()=>show({type:'profile'})}>个人设置</Button></div>
      </section>}
  </div>
}
function Log(){
  const {state:s,show}=useApp()
  const [q,setQ]=useState(''),[who,setUser]=useState('')
  const label=activityLabels(s)
  const list=s.events.filter(e=>(!who||e.actor===who)&&(e.action+e.label+label(e)+e.detail+author(s,e.actor)).toLowerCase().includes(q.trim().toLowerCase()))
  const {rows,pager}=usePage(list,20,q+who)
  return <section className="box data-box">
    <div className="toolbar"><SearchBox value={q} onChange={setQ} placeholder="搜索操作、内容或成员"/><Select value={who} aria="操作人" options={[['','全部成员'],['system','系统'],...s.people.map(m=>[m.id,m.name] as const)]} onChange={setUser}/></div>
    <div className="scroll-table"><table><thead><tr><th>操作时间</th><th>操作人</th><th>操作</th><th>关联内容</th><th>说明</th></tr></thead><tbody>
    {rows.map(e=>{
      const work=s.works.find(w=>w.id===e.target)
      const asset=s.assets.find(a=>a.id===e.target)
      return <tr key={e.id}><td>{stamp(e.at)}</td><td>{author(s,e.actor)}</td><td>{e.action}</td><td>{work||asset?<button className="link ellipsis" onClick={()=>show({type:work?'work':'asset',id:e.target})}>{label(e)}</button>:label(e)}</td><td><div className="ellipsis" title={e.detail}>{e.detail||'—'}</div></td></tr>
    })}
    </tbody></table></div>
    {!rows.length&&<Empty title="未找到操作记录"/>}{pager}
  </section>
}
export function Mine(){
  const {state:s,auth,show,query,go}=useApp()
  const tab=query.get('tab')||'claim'
  const [q,set]=useState('')
  const pending=s.works.filter(w=>w.assignee===s.me.id&&['held','editing','failed'].includes(w.status)).sort((a,b)=>b.claimedAt-a.claimedAt)
  const list=s.events.filter(e=>e.actor===s.me.id&&(tab==='claim'?['领取','归还'].includes(e.action):tab==='published'?e.action==='发布':e.action==='发起制作'))
    .map(e=>({e,w:s.works.find(w=>w.id===e.target)})).filter(({e,w})=>w&&[w.title,e.label,w.platform].join('').toLowerCase().includes(q.trim().toLowerCase()))
  const {rows,pager}=usePage(list,10,tab+q)
  return <div className="page-stack">
    <div className="box padded stack profile-card">
      <div className="row-between"><div className="inline"><Avatar person={s.me} size={53}/><div><h2>{s.me.name}</h2><p className="small">{s.me.roles.join(' · ')}　{ s.space==='demo'?'演示空间':'正式空间' }</p></div></div><Button icon={Settings} onClick={()=>show({type:'profile'})}>个人设置</Button></div>
      <div className="wrap">{isAdmin(s.me)&&<Button variant="soft" icon={Monitor} onClick={()=>void auth('view',{view:'admin'})}>返回管理端</Button>}{s.space==='demo'&&<Button onClick={()=>show({type:'loginAs'})}>切换演示账号</Button>}<Button variant="ghost" icon={LogOut} onClick={()=>void auth('logout')}>退出登录</Button></div>
    </div>
    <Segmented style="tabs" items={[['claim','领取记录'],['pending',<>待处理 <b>{pending.length}</b></>],['published','发布记录'],['started','生产记录']]} value={tab} onChange={t=>go('mine',{tab:t})}/>
    {tab==='pending'?(pending.length?<WorkGrid list={pending} personal/>:<div className="box"><Empty title="没有待处理作品"/></div>):<section className="box data-box">
      <div className="toolbar"><SearchBox value={q} onChange={set} placeholder="搜索作品标题或平台"/><span className="grow"/><small>共 {list.length} 条</small></div>
      <div className="related mine-rows">{rows.map(({e,w})=>w&&<button key={e.id} onClick={()=>show({type:'work',id:w.id})}>
        <Label tone={e.action==='归还'?'gray':e.action==='发布'?'blue':'green'}>{e.action}</Label><div className="grow"><strong className="ellipsis">{e.label}</strong><small>{w.platform} · {stamp(e.at)}</small></div><ChevronRight size={16}/>
      </button>)}</div>{pager}{!rows.length&&<Empty title="暂无相关记录"/>}
    </section>}
  </div>
}
