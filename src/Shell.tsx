import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { Palette, ArrowLeftRight, ArrowUpRight, Bell, Bot, Boxes, Building2, ChartNoAxesCombined, ChevronDown, ChevronRight, CircleHelp, Clapperboard, FolderOpen, GalleryHorizontalEnd, House, LayoutDashboard, Lightbulb, LogOut, Menu, Package, PanelLeft, Radar, Radio, Search, Settings, Sparkles, UserRound, Users, Workflow, X, Images, Smartphone, Monitor, BookOpen } from 'lucide-react'
import type {LucideIcon} from 'lucide-react'
import { can,isAdmin } from '../shared/model'
import { titles,useApp } from './context'
import type {Page} from './context'
import { Avatar, Dropdown, IconButton } from './ui'

const groups:{title:string;pages:Page[]}[]=[
  {title:'经营管理',pages:['home','analytics']},
  {title:'营销业务',pages:['product','idea','insight']},
  {title:'视觉设计',pages:['studio']},
  {title:'内容运营',pages:['images','videos','live']},
  {title:'企业能力',pages:['agents','materials','auto']},
]
const staffPages:Page[]=['home','library','marketing','live','mine']
export const icons:Record<Page,LucideIcon>={
  studio:Palette,home:LayoutDashboard,analytics:ChartNoAxesCombined,product:Package,idea:Lightbulb,insight:Radar,images:Images,videos:Clapperboard,live:Radio,agents:Bot,materials:FolderOpen,auto:Workflow,settings:Settings,library:GalleryHorizontalEnd,marketing:Boxes,mine:UserRound,
}
export function Brand({label}:{label?:string}){
  return <div className="brand"><img src="/brand.svg" alt="" width={34} height={34}/><strong>美号网</strong>{label&&<span>{label}</span>}</div>
}
function UserMenu(){
  const {state:s,auth,show,go}=useApp()
  return <Dropdown className="user-menu" trigger={<button className="profile-button" type="button" aria-label="账号菜单"><Avatar person={s.me} size={32}/><strong>{s.me.name}</strong><ChevronDown size={15}/></button>}>
    {close=><div className="menu">
      <div className="menu-title"><Avatar person={s.me} size={36}/><div><strong>{s.me.name}</strong><small>{s.me.roles.join(' · ')} · {s.space==='demo'?'演示空间':'正式空间'}</small></div></div>
      <div className="menu-line"/>
      <button onClick={()=>{close();show({type:'profile'})}}><UserRound/>个人设置</button>
      {s.view==='admin'&&<button onClick={()=>{close();go('settings')}}><Users/>成员与权限</button>}
      {isAdmin(s.me)&&<button onClick={()=>{close();void auth('view',{view:s.view==='admin'?'staff':'admin'})}}><ArrowLeftRight/>切换到{s.view==='admin'?'员工':'管理'}端</button>}
      {s.space==='demo'&&<button onClick={()=>{close();show({type:'loginAs'})}}><Users/>切换演示账号</button>}
      <button onClick={()=>{close();show({type:'help'})}}><CircleHelp/>使用帮助</button>
      <div className="menu-line"/>
      <button onClick={()=>{close();void auth('logout')}}><LogOut/>退出登录</button>
    </div>}
  </Dropdown>
}
export function Shell({children}:{children:ReactNode}){
  const {state:s,page,go,auth,show}=useApp()
  const [collapsed,set]=useState(()=>localStorage.getItem('jhb.nav')==='1'||(!localStorage.getItem('jhb.nav')&&innerWidth>900&&innerWidth<1121))
  const [mobileOpen,setOpen]=useState(false)
  const admin=s.view==='admin',hasAdmin=isAdmin(s.me)
  const visible=staffPages.filter(p=>p!=='live'||can(s.me,'live'))
  const group=admin?groups.find(g=>g.pages.includes(page))?.title||'系统管理':'员工端'
  const unread=s.notices.filter(n=>!n.read).length
  const adminLabel=admin?'管理端':'员工端'
  const navigate=(dest:Page)=>{setOpen(false);go(dest)}
  function link(dest:Page){
    const Icon=!admin&&dest==='home'?House:icons[dest]
    const label=!admin&&dest==='home'?'首页':titles[dest]
    return <button type="button" key={dest} title={label} aria-current={dest===page?'page':undefined} className={'nav-link '+(dest===page?'active':'')} onClick={()=>navigate(dest)}><Icon size={19}/><span>{label}</span></button>
  }
  useEffect(()=>{const close=(e:KeyboardEvent)=>{if(e.key==='Escape')setOpen(false)};window.addEventListener('keydown',close);return()=>window.removeEventListener('keydown',close)},[])
  return <div className={`layout ${collapsed?'collapsed':''} ${admin?'admin':'staff'} ${mobileOpen?'mobile-open':''}`}>
    {mobileOpen&&<div className="nav-shade" onClick={()=>setOpen(false)}/>}
    <aside className="sidebar">
      <div className="brand-row"><button type="button" aria-label="美号网首页" onClick={()=>navigate('home')}><Brand label={adminLabel}/></button><IconButton className="close-nav" label="收起" icon={X} onClick={()=>setOpen(false)}/></div>
      <nav className="sidebar-nav" aria-label="主导航">
        {admin?groups.map(g=><div className="nav-section" key={g.title}><h3>{g.title}</h3>{g.pages.map(link)}</div>):<div className="nav-section staff-links">{visible.map(link)}</div>}
      </nav>
      <div className="nav-foot">
        {admin&&link('settings')}
        {hasAdmin&&<button type="button" className="switch-view" title={'切换到'+(admin?'员工端':'管理端')} onClick={()=>{setOpen(false);void auth('view',{view:admin?'staff':'admin'})}}>{admin?<Smartphone size={18}/>:<Monitor size={18}/>}<span>切换到{admin?'员工':'管理'}端</span><ArrowUpRight size={15}/></button>}
      </div>
    </aside>
    <div className="workspace">
      <header className="topbar">
        <div className="breadcrumbs">
          <IconButton className="desktop-collapse" icon={PanelLeft} label={collapsed?'展开侧栏':'收起侧栏'} onClick={()=>{localStorage.setItem('jhb.nav',collapsed?'0':'1');set(!collapsed)}}/>
          {admin?<IconButton className="mobile-nav" label="打开导航" icon={Menu} onClick={()=>setOpen(true)}/>:<button className="staff-brand" onClick={()=>go('home')}><Brand/></button>}
          <i/><span>{group}</span><ChevronRight size={14}/><strong>{!admin&&page==='home'?'首页':titles[page]}</strong>
          <span className="harness-badge">Harness</span>
          {s.space==='demo'&&<button className="demo-badge" type="button" title="演示空间 · 切换账号或启用正式空间" onClick={()=>show({type:'loginAs'})}>演示空间</button>}
        </div>
        <div className="tools">
          <button type="button" className="global-search" onClick={()=>show({type:'search'})} aria-label="全局搜索"><Search size={16}/><span>搜索工作台</span><kbd>Ctrl K</kbd></button>
          <IconButton label="使用帮助" icon={CircleHelp} onClick={()=>show({type:'help'})}/>
          <IconButton label={'通知'+(unread?'，'+unread+' 条未读':'')} icon={Bell} onClick={()=>show({type:'notifications'})}>{!!unread&&<span className="red-dot"/>}</IconButton>
          <i/><UserMenu/>
        </div>
      </header>
      <main>{children}</main>
    </div>
    {!admin&&<nav className="bottom-tabs" aria-label="员工端导航">{visible.map(link)}</nav>}
  </div>
}

