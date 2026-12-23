import { useState, useEffect, Component } from 'react'
import {
  Star,
  MessagesSquare,
  CalendarClock,
  Grid2x2,
  Image,
  Film,
  Radio,
  Lightbulb,
  Home,
  Radar,
  Package,
  ClipboardList,
} from 'lucide-react'
import type { ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import {
  BrowserRouter,
  HashRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
  NavLink,
} from 'react-router-dom'
import {
  BookOpenText,
  UserRound,
  GalleryVerticalEnd,
  LayoutGrid,
  FolderOpen,
  Bot,
  Users,
  ChartNoAxesCombined,
  ChevronDown,
  Moon,
  Sun,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Bell,
  Settings2,
  CircleHelp,
  BriefcaseBusiness,
  History,
  Menu,
  X,
  ArrowLeftRight,
  HardDrive,
  ShieldCheck,
  FilePenLine,
} from 'lucide-react'
import { tick, hosted, init, useApp, openPanel, useData, close } from './store.ts'
import { Brand, Profile, SectorSelect, Toast, Empty } from './ui.tsx'
import type { Icon } from './ui.tsx'
import { Overview } from './overview.tsx'
import { Schedule } from './scheduler.tsx'
import { Pool, Matrix } from './planning.tsx'
import { Live, Worker } from './worker.tsx'
import { Library, Results } from './lists.tsx'
import { Create } from './create.tsx'
import { Operations } from './operations.tsx'
import { ProductPage } from './product.tsx'
import { Agents } from './agents.tsx'
import { Sources, Team } from './manage.tsx'
import { Panels, alertItems } from './panels.tsx'
import { BriefPage } from './manuscript.tsx'
import './style.css'
import './editorial.css'

const admins: [string, string, Icon][] = [
  ['overview', '经营总览', LayoutGrid],
  ['schedule', '任务调度', CalendarClock],
  ['ideas', '市场情报部', Radar],
  ['briefs', '营销策划部', BookOpenText],
  ['matrix', '成品中心', Grid2x2],
  ['live', '直播中心', Radio],
  ['operations', '运营管理部', ClipboardList],
  ['results', '效果复盘', ChartNoAxesCombined],
  ['assets', '素材中心', FolderOpen],
  ['sources', '企业知识库', FilePenLine],
  ['products', '商品与号源', Package],
  ['agents', '数字员工', Bot],
  ['team', '团队与账号', Users],
]
const staff: [string, string, Icon][] = [
  ['today', '我的工作', Home],
  ['image', '图文', Image],
  ['video', '视频', Film],
  ['ideas', '创作', Lightbulb],
  ['history', '我的记录', History],
]
const hosts: [string, string, Icon][] = [
  ['today', '我的工作', BriefcaseBusiness],
  ['live', '直播中心', Radio],
  staff[3],
  staff[4],
]
const sales: [string, string, Icon][] = [
  staff[0],
  ['tasks', '业务问答', MessagesSquare],
  ['assets', '素材库', GalleryVerticalEnd],
  ['history', '我的收藏', Star],
]
function RolesSwitch({ work }: { work: boolean }) {
  const nav = useNavigate()
  return (
    <div className="switcher">
      {(['管理端', '用户端'] as const).map((s, i) => (
        <button
          key={s}
          aria-pressed={work === !!i}
          onClick={() => {
            if (work !== !!i) {
              close()
              nav(i ? '/work/today' : '/admin/schedule')
            }
          }}
        >
          {i ? <UserRound /> : <ShieldCheck />}
          {s}
        </button>
      ))}
    </div>
  )
}
function Frame() {
  const location = useLocation(),
    work = location.pathname.startsWith('/work'),
    nav = useNavigate()
  const [drawer, setDrawer] = useState(false)
  const [, setMinute] = useState(0)
  useEffect(() => {
    const tick = () => setMinute(Math.floor(Date.now() / 60000))
    const timer = window.setInterval(tick, 30000)
    window.addEventListener('focus', tick)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', tick)
    }
  }, [])
  const model = useData(),
    { person, sector } = model
  const theme = useApp((s) => s.theme),
    toggle = useApp((s) => s.toggleTheme),
    compact = useApp((s) => s.compact),
    collapse = useApp((s) => s.collapse)
  const unread = alertItems(model, work).filter((x) => !model.db.read.includes(x.key)).length
  const count = model.jobs.filter((j) => j.error && !j.schedule?.cancelled).length
  const error = useApp((s) => s.error)
  const actual = work
    ? person.role === '销售顾问'
      ? sales
      : (person.role === '合作主播' ? hosts : staff).filter(
          ([path]) => path !== 'ideas' || model.policy.employee,
        )
    : admins
  const product = location.pathname.includes('/item/')
  const page = product
    ? '成品详情'
    : location.pathname.includes('/briefs/')
      ? '母稿详情'
      : actual.find(([path]) => location.pathname.endsWith('/' + path))?.[1] || '工作台'
  useEffect(() => {
    setDrawer(false)
    document.title = page + ' · 吉号吧工作台'
    window.scrollTo({ top: 0, behavior: 'instant' })
  }, [location.pathname, sector, page])
  useEffect(() => {
    const onkey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawer(false)
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        if (!useApp.getState().panel) openPanel({ kind: 'search' })
      }
    }
    const back = () => {
      setDrawer(false)
      close()
    }
    window.addEventListener('popstate', back)
    window.addEventListener('keydown', onkey)
    return () => {
      window.removeEventListener('keydown', onkey)
      window.removeEventListener('popstate', back)
    }
  }, [])
  const link = ([path, label, Icon]: [string, string, Icon]) => (
    <NavLink
      key={path}
      title={label}
      className={({ isActive }) =>
        'nav-item' + (isActive || (product && path === 'matrix') ? ' selected' : '')
      }
      to={(work ? '/work/' : '/admin/') + path}
      onClick={() => setDrawer(false)}
    >
      <Icon />
      <span>{label}</span>
      {path === 'schedule' && count > 0 && <em>{count}</em>}
    </NavLink>
  )
  return (
    <div
      className={
        'app ' +
        (work ? 'user-mode' : 'admin-mode') +
        (compact && !work ? ' mini' : '') +
        (drawer ? ' opened' : '')
      }
    >
      {!work && (
        <>
          <div className="nav-veil" onClick={() => setDrawer(false)} />
          <aside className="rail">
            <div className="rail-brand">
              <Brand />
              <button
                className="iconbtn mobile-button"
                onClick={() => setDrawer(false)}
                aria-label="关闭导航"
              >
                <X />
              </button>
            </div>
            <div className="rail-scroll">
              <SectorSelect />
              <nav aria-label="管理导航">
                <div className="nav-section nav-top">{link(admins[0])}</div>
                {[
                  ['营销生产', 1, 5],
                  ['运营管理', 6, 8],
                  ['直播业务', 5, 6],
                  ['企业资产', 8, 11],
                  ['企业管理', 11, 13],
                ].map(([name, a, b]) => (
                  <div className="nav-section" key={name}>
                    <div className="nav-title">{name}</div>
                    {admins.slice(+a, +b).map(link)}
                  </div>
                ))}
              </nav>
            </div>
            <div className="rail-bottom" onClick={() => setDrawer(false)}>
              <button className="nav-item" onClick={() => openPanel({ kind: 'settings' })} title="工作台设置">
                <Settings2 />
                <span>工作台设置</span>
              </button>
              <button className="nav-item" onClick={() => openPanel({ kind: 'help' })} title="使用帮助">
                <CircleHelp />
                <span>使用帮助</span>
              </button>
              <button
                className="local-mode"
                onClick={() => openPanel({ kind: 'settings' })}
                title="本机演示，查看数据与备份"
              >
                <HardDrive />
                <span>{hosted ? '本机服务' : '离线演示'}</span>
                <span className="tiny-dot" />
              </button>
            </div>
          </aside>
        </>
      )}
      <div className="app-page">
        <header className="topbar">
          <div className="top-inner">
            {!work && (
              <>
                <button
                  className="iconbtn desktop-button"
                  aria-label={compact ? '展开导航' : '收起导航'}
                  title={compact ? '展开导航' : '收起导航'}
                  onClick={collapse}
                >
                  {compact ? <PanelLeftOpen /> : <PanelLeftClose />}
                </button>
                <button
                  className="iconbtn mobile-button menu-btn"
                  aria-label="打开导航"
                  onClick={() => setDrawer(true)}
                >
                  <Menu />
                </button>
                <span className="bar-sep" />
                <div className="mobile-sector">
                  <SectorSelect />
                </div>
              </>
            )}
            {work && (
              <>
                <Brand />
                <div className="work-sector">
                  <SectorSelect />
                </div>
              </>
            )}
            <RolesSwitch work={work} />
            <div className="top-actions">
              <button
                className="quick-search"
                onClick={() => openPanel({ kind: 'search' })}
                aria-label="全局搜索"
              >
                <Search />
                <span>{work ? '搜索任务、素材' : '搜索素材、任务、资料'}</span>
                <kbd>Ctrl K</kbd>
              </button>
              <button
                className="iconbtn theme-btn"
                onClick={toggle}
                aria-label={theme === 'dark' ? '切换到日间模式' : '切换到夜间模式'}
                title={theme === 'dark' ? '日间模式' : '夜间模式'}
              >
                {theme === 'dark' ? <Moon /> : <Sun />}
              </button>
              <button
                className="iconbtn bell-btn"
                onClick={() => openPanel({ kind: 'notifications' })}
                aria-label={'通知，' + unread + ' 条未读'}
                title="通知"
              >
                {unread > 0 && <i />}
                <Bell />
              </button>
              <span className="bar-sep" />
              <button
                className="profile"
                aria-label="个人菜单"
                onClick={() => openPanel({ kind: 'profile' })}
              >
                <Profile admin={!work} member={person} />
                <span>{work ? person.name : '管理员'}</span>
                <ChevronDown />
              </button>
            </div>
          </div>
        </header>
        {work && (
          <div className="work-row">
            <div className="work-row-inner">
              <nav aria-label="用户导航">{actual.map(link)}</nav>
              <button className="text-btn as-user" onClick={() => openPanel({ kind: 'roles' })}>
                <ArrowLeftRight />
                {person.name} · {person.role}
              </button>
            </div>
          </div>
        )}
        <main className="workspace" key={sector}>
          <div className="mobile-utility">
            {work ? (
              <>
                <SectorSelect />
                <button className="text-btn" onClick={() => openPanel({ kind: 'roles' })}>
                  <ArrowLeftRight />
                  {person.role} · {person.name}
                </button>
              </>
            ) : (
              <>
                <button onClick={() => nav('/work/today')}>
                  <ArrowLeftRight />
                  用户端
                </button>
                <span>{hosted ? '本机服务' : '离线演示'}</span>
              </>
            )}
          </div>
          {error && (
            <div className="note warn" role="alert">
              {error}
            </div>
          )}
          <Routes>
            <Route path="/admin/overview" element={<Overview />} />
            <Route path="/admin/create" element={<Create />} />
            <Route path="/admin/schedule" element={<Schedule />} />
            <Route path="/admin/dispatch" element={<Navigate to="/admin/matrix" replace />} />
            <Route path="/admin/ideas" element={<Pool />} />
            <Route path="/admin/briefs/:id" element={<BriefPage />} />
            <Route path="/admin/briefs" element={<Pool strategy />} />
            <Route path="/admin/products" element={<Sources products />} />
            <Route path="/admin/operations" element={<Operations />} />
            <Route path="/admin/item/:id" element={<ProductPage work={false} />} />
            <Route path="/work/item/:id" element={<ProductPage work />} />
            <Route path="/admin/matrix" element={<Matrix />} />
            <Route path="/admin/live" element={<Live />} />
            <Route path="/work/ideas/briefs/:id" element={<BriefPage work />} />
            <Route path="/work/ideas" element={<Pool work />} />
            <Route path="/work/live" element={<Live work />} />
            <Route path="/work/image" element={<Worker page="image" />} />
            <Route path="/work/video" element={<Worker page="video" />} />
            <Route path="/admin/assets" element={<Library />} />
            <Route path="/admin/sources" element={<Sources />} />
            <Route path="/admin/agents" element={<Agents />} />
            <Route path="/admin/team" element={<Team />} />
            <Route path="/admin/results" element={<Results />} />
            <Route path="/work/today" element={<Worker page="today" />} />
            <Route path="/work/tasks" element={<Worker page="tasks" />} />
            <Route path="/work/assets" element={<Library staff />} />
            <Route path="/work/history" element={<Worker page="history" />} />
            <Route path="/work/*" element={<Navigate to="/work/today" replace />} />
            <Route path="*" element={<Navigate to="/admin/schedule" replace />} />
          </Routes>
          <footer className="workspace-note">
            <span>吉号吧 AI 工作台</span>
            <span>
              {hosted
                ? '本机服务 · 数据保存在本机 SQLite'
                : import.meta.env.MODE === 'review'
                  ? '前端预览 · 示例数据保存在当前浏览器'
                  : '离线演示 · 数据保存在当前浏览器'}
            </span>
          </footer>
        </main>
      </div>
      <Panels work={work} />
      <Toast />
    </div>
  )
}
function App() {
  const ok = useApp((s) => !!s.db),
    error = useApp((s) => s.error)
  useEffect(() => {
    void init().then(tick)
    const timer = window.setInterval(tick, 1100)
    document.addEventListener('visibilitychange', tick)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [])
  if (!ok)
    return (
      <div className="splash">
        <Brand />
        {error ? (
          <Empty title="工作区暂时无法打开" sub={error}>
            <button className="btn primary" onClick={() => location.reload()}>
              重新加载
            </button>
          </Empty>
        ) : (
          <div className="loadbar" />
        )}
      </div>
    )
  return <Frame />
}
class Guard extends Component<{ children: ReactNode }, { bad: boolean }> {
  state = { bad: false }
  static getDerivedStateFromError() {
    return { bad: true }
  }
  render() {
    return this.state.bad ? (
      <div className="splash">
        <Brand />
        <Empty title="这个页面没有正常加载" sub="已保存的工作记录仍留在本机。">
          <button
            className="btn primary"
            onClick={() => (location.href = location.protocol === 'file:' ? location.pathname : '/')}
          >
            回到首页
          </button>
        </Empty>
      </div>
    ) : (
      this.props.children
    )
  }
}
const Router = location.protocol === 'file:' ? HashRouter : BrowserRouter
createRoot(document.getElementById('root')!).render(
  <Guard>
    <Router future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <App />
    </Router>
  </Guard>,
)
