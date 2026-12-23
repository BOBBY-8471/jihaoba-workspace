import { useEffect, useRef, useState } from 'react'
import { Link, Navigate, Route, Routes, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import {
  LayoutDashboard,
  Boxes,
  SquareTerminal,
  ScrollText,
  ChevronRight,
  PanelLeftClose,
  PanelLeftOpen,
  Menu,
  Moon,
  Sun,
  X,
  Search,
  CircleHelp,
  ShieldCheck,
  LoaderCircle,
  HardDrive,
  Bot,
  Workflow as FlowIcon,
  Braces,
  Database,
  Activity,
  FlaskConical,
} from 'lucide-react'
import logo from '../logo.svg'
import { agents } from './catalog.ts'
import { inspect, matchesRun } from './engine.ts'
import { maxRuns, Sandbox, useDev } from './state.tsx'
import { debugUrl, Dialog, Face, runUrl, stamp } from './ui.tsx'
import Overview from './Overview.tsx'
import Models from './Models.tsx'
import Debug from './Debug.tsx'
import Market from './Market.tsx'
import { marketPage } from '../../tools/market/types.ts'
import { Logs, LogDetail } from './Logs.tsx'
import Workflow from './Workflow.tsx'
import { AgentManager, Prompts } from './Library.tsx'
import Lab from './Lab.tsx'
import Queue from './Queue.tsx'
import DataBrowser from './DataBrowser.tsx'
import Monitor from './Monitor.tsx'
import './dev.css'
import './dashboard.css'
import './workbench.css'
import './compact.css'
import './studio.css'
import './tools.css'
import './market.css'

const sections = [
  { title: '系统总览', path: '/dev', Icon: LayoutDashboard, group: '' },
  { title: 'Agent 管理', path: '/dev/agents', Icon: Bot, group: 'Agent 开发' },
  { title: 'Agent 调试台', path: '/dev/debug', Icon: SquareTerminal, group: 'Agent 开发' },
  { title: 'A/B 对比实验', path: '/dev/lab', Icon: FlaskConical, group: 'Agent 开发' },
  { title: '工作流编排', path: '/dev/workflows', Icon: FlowIcon, group: '工作流' },
  { title: '执行记录', path: '/dev/logs', Icon: ScrollText, group: '工作流' },
  { title: '模型配置', path: '/dev/models', Icon: Boxes, group: '模型与数据' },
  { title: 'Prompt 管理', path: '/dev/prompts', Icon: Braces, group: '模型与数据' },
  { title: '调试数据', path: '/dev/data', Icon: Database, group: '模型与数据' },
  { title: '调用与监控', path: '/dev/monitor', Icon: Activity, group: '工作流' },
]
const groups = [...new Set(sections.map((s) => s.group))]
function Guide() {
  const { showHelp } = useDev()
  return (
    <Dialog title="开发者后台说明" close={() => showHelp(false)}>
      <article className="dv-guide">
        <h3>在这里能调试什么？</h3>
        <p>
          六个 Agent
          使用本地规则生成选题、母稿或平台文案。你可以调整资料、模拟模型和提示词，再对比两次结果。模拟运行不会发送请求或产生账单。
        </p>
        <h3>市场情报实跑</h3>
        <p>
          DeepSeek Harness 使用 Web Search 与 Web Fetch 查找全网资料，Playwright 只读取抖音、小红书公开作品。
          完整运行可能产生模型和联网工具费用。热点、选题和最近 30 条实跑记录仅保存在本机调试库。
        </p>
        <h3>如何逐步排查？</h3>
        <p>
          在编排页选择节点并勾选「执行后暂停」，也可以从调试台直接单步运行。点击执行过程里的节点查看输入、过滤原因、模型返回和输出。复用上游快照可单独重跑下游节点。
        </p>
        <h3>数据保存在哪里？</h3>
        <p>
          模拟模型配置、提示词和最近 {maxRuns}{' '}
          条调试记录仅保存在当前浏览器的这个站点。记录含输入原文，请使用脱敏资料。需要留存的记录可在执行详情导出
          JSON。
        </p>
        <h3>如何查看自己的结果？</h3>
        <p>
          在总览或日志中取消勾选「包含示例数据」。以 EX- 开头的是示例，DBG-
          开头的是你的调试。Token、费用和各步骤用时都是模拟估算。
        </p>
        <h3>会影响其他工作区吗？</h3>
        <p>开发者后台独立运行，不读写业务工作区、选题池和发布任务。当前没有服务端权限控制，仅供本机调试。</p>
      </article>
    </Dialog>
  )
}

function Shell() {
  const { pathname, search } = useLocation()
  const [params] = useSearchParams()
  const real = pathname === marketPage || pathname === marketPage + '/'
  const mixed = pathname === '/dev/models' || pathname === '/dev/agents'
  const scope = real ? '本机实跑' : mixed ? '开发环境' : '模拟环境'
  const { data, update, runs, visible, now, running, warning, notice, help, showHelp } = useDev()
  const [compact, collapse] = useState(false)
  const [drawer, openDrawer] = useState(false)
  const [searching, toggleSearch] = useState(false)
  const [query, setQuery] = useState('')
  const searchField = useRef<HTMLInputElement>(null)
  const navigate = useNavigate()
  const section =
    pathname === '/dev/queue'
      ? sections.find((s) => s.path === '/dev/logs')!
      : sections.find((s, i) => i > 0 && (pathname === s.path || pathname.startsWith(s.path + '/'))) ||
        sections[0]
  const selection =
    section.path === '/dev/debug'
      ? runs.find((r) => r.id === (params.get('run') || params.get('from')))?.params.agent ||
        params.get('agent') ||
        agents[0]
      : ''
  const detail = pathname.startsWith('/dev/logs/') && pathname !== '/dev/logs/'
  useEffect(() => {
    document.title = (real ? '市场情报实跑' : detail ? '执行详情' : section.title) + ' · 吉号吧开发者后台'
    openDrawer(false)
    toggleSearch(false)
    setQuery('')
    window.scrollTo({ top: 0, behavior: 'instant' })
  }, [pathname, section, detail, real])
  useEffect(() => {
    openDrawer(false)
  }, [search])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.key === 'Escape') openDrawer(false)
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        if (!document.querySelector('dialog[open]')) toggleSearch(true)
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])
  useEffect(() => {
    if (searching) searchField.current?.focus()
  }, [searching])
  useEffect(() => {
    if (!drawer) return
    const old = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = old
    }
  }, [drawer])
  const errors = data.history.filter(
    (r) => r.error && !data.resolved.includes(r.id) && inspect(r, now).status === '失败',
  ).length
  const matches = searching ? visible.filter((r) => matchesRun(r, query, now)).slice(0, 6) : []
  return (
    <div
      className={'dv' + (compact ? ' dv-compact' : '') + (drawer ? ' dv-open' : '')}
      data-mode={data.dark ? 'dark' : 'light'}
    >
      {drawer && <button className="dv-veil" onClick={() => openDrawer(false)} aria-label="收起侧边栏" />}
      <aside className="dv-rail">
        <div className="dv-brandrow">
          <Link
            to="/dev"
            className="dv-brand"
            aria-label="吉号吧开发者后台首页"
            onClick={() => openDrawer(false)}
          >
            <img src={logo} alt="" />
            <strong>吉号吧</strong>
            <span>DEV</span>
          </Link>
          <button className="dv-icon dv-mobile" aria-label="关闭导航" onClick={() => openDrawer(false)}>
            <X />
          </button>
        </div>
        <nav aria-label="开发者导航" className="dv-nav">
          {groups.map((group) => (
            <div className="dv-group" key={group}>
              {group && <small>{group}</small>}
              {sections
                .filter((s) => s.group === group)
                .map(({ title, path, Icon }) => {
                  const count =
                    path === '/dev/monitor' ? errors : path === '/dev/logs' ? data.queue.length : 0
                  return (
                    <Link
                      key={path}
                      className="dv-nav-link"
                      title={title}
                      aria-label={title}
                      aria-current={section.path === path ? 'page' : undefined}
                      onClick={() => openDrawer(false)}
                      to={path}
                    >
                      <Icon />
                      <span>{title}</span>
                      {count > 0 && (
                        <b
                          title={path === '/dev/monitor' ? '我的待处理异常' : '排队任务'}
                          className={path === '/dev/monitor' ? 'dv-nav-error' : ''}
                        >
                          {count}
                        </b>
                      )}
                    </Link>
                  )
                })}
            </div>
          ))}
          <div className="dv-fast">
            <small>快捷调试</small>
            <div>
              {agents.map((agent) => (
                <Link
                  key={agent}
                  title={agent + ' Agent'}
                  aria-label={agent + ' Agent'}
                  onClick={() => openDrawer(false)}
                  to={debugUrl(agent)}
                  className={selection === agent ? 'dv-active' : ''}
                >
                  <Face agent={agent} />
                </Link>
              ))}
            </div>
          </div>
        </nav>
        <div className="dv-base">
          <button
            className="dv-nav-link"
            onClick={() => {
              openDrawer(false)
              showHelp(true)
            }}
            title="沙盒使用说明"
          >
            <HardDrive />
            <span>
              {real ? '本机任务库' : mixed ? '开发者环境' : '本地沙盒'}
              <small>{real ? '实跑记录保存在本机' : mixed ? '实跑记录单独保存' : '仅保存在当前浏览器'}</small>
            </span>
            <i className="dv-dot" />
          </button>
        </div>
      </aside>
      <div className="dv-body">
        <header className="dv-bar">
          <div className="dv-line">
            <button
              className="dv-icon dv-desktop"
              aria-label={compact ? '展开导航' : '收起导航'}
              title={compact ? '展开导航' : '收起导航'}
              onClick={() => collapse(!compact)}
            >
              {compact ? <PanelLeftOpen /> : <PanelLeftClose />}
            </button>
            <button className="dv-icon dv-mobile" aria-label="打开导航" onClick={() => openDrawer(true)}>
              <Menu />
            </button>
            <i className="dv-rule" />
            <Link className="dv-home" to="/dev">
              开发者后台
            </Link>
            <ChevronRight className="dv-crumb" />
            <span className="dv-current">{real ? '市场情报实跑' : detail ? '执行详情' : section.title}</span>
          </div>
          <div className="dv-tools">
            {running && (
              <Link className="dv-current-run" title="查看本次调试" to={'/dev/debug?run=' + running.id}>
                <LoaderCircle className="dv-spin" />
                <span>调试中</span>
              </Link>
            )}
            <button className="dv-search-btn" aria-label="搜索执行记录" onClick={() => toggleSearch(true)}>
              <Search />
              <span>搜索执行记录</span>
              <kbd>Ctrl K</kbd>
            </button>
            <i className="dv-rule" />
            <button
              className="dv-icon"
              title={data.dark ? '切换到日间模式' : '切换到夜间模式'}
              aria-label={data.dark ? '切换到日间模式' : '切换到夜间模式'}
              onClick={() => update({ dark: !data.dark })}
            >
              {data.dark ? <Sun /> : <Moon />}
            </button>
            <button className="dv-icon" aria-label="使用说明" title="使用说明" onClick={() => showHelp(true)}>
              <CircleHelp />
            </button>
            <button
              className="dv-mode"
              onClick={() => showHelp(true)}
              title={
                real ? '全网检索与平台采集' : mixed ? '区分实跑和本地模拟' : '当前为模拟调试'
              }
            >
              <ShieldCheck />
              {scope}
            </button>
          </div>
        </header>
        <main className="dv-main">
          {warning && (
            <div role="alert" className="dv-alert">
              {warning}
            </div>
          )}
          <Routes>
            <Route path="/dev" element={<Overview />} />
            <Route path="/dev/agents" element={<AgentManager key={search} />} />
            <Route path="/dev/workflows" element={<Workflow key={search} />} />
            <Route path="/dev/prompts" element={<Prompts key={search} />} />
            <Route path="/dev/lab" element={<Lab key={search} />} />
            <Route path="/dev/queue" element={<Queue />} />
            <Route path="/dev/data" element={<DataBrowser />} />
            <Route path="/dev/monitor" element={<Monitor key={search} />} />
            <Route path="/dev/models" element={<Models />} />
            <Route path="/dev/debug" element={<Debug key={search} />} />
            <Route path={marketPage} element={<Market />} />
            <Route path="/dev/logs" element={<Logs />} />
            <Route path="/dev/logs/:id" element={<LogDetail key={pathname} />} />
            <Route path="*" element={<Navigate to="/dev" replace />} />
          </Routes>
        </main>
      </div>
      {notice && (
        <div role="status" className="dv-toast">
          {notice}
        </div>
      )}
      {help && <Guide />}
      {searching && (
        <Dialog title="搜索执行记录" close={() => toggleSearch(false)}>
          <form
            className="dv-command"
            onSubmit={(e) => {
              e.preventDefault()
              toggleSearch(false)
              navigate('/dev/logs?q=' + encodeURIComponent(query.trim()))
            }}
          >
            <div className="dv-input">
              <Search />
              <input
                ref={searchField}
                aria-label="搜索记录"
                placeholder="任务 ID、Agent、模型或输入资料"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
            <Link to={marketPage + '?history=1'} onClick={() => toggleSearch(false)}>
              <HardDrive />
              <span>
                市场情报实跑记录<small>本机任务库</small>
              </span>
              <ChevronRight />
            </Link>
            <small>{query.trim() ? '匹配的记录' : '最近执行'}</small>
            {matches.map((r) => (
              <Link key={r.id} to={runUrl(r.id)} onClick={() => toggleSearch(false)}>
                <Face agent={r.params.agent} />
                <span>
                  {r.params.agent} Agent
                  <small>
                    {r.id} · {r.params.model.name}
                  </small>
                </span>
                <small>{stamp(r.start)}</small>
                <ChevronRight />
              </Link>
            ))}
            {!matches.length && <p className="dv-muted">没有匹配的执行记录</p>}
            <button type="submit" className="dv-link">
              查看全部搜索结果 <ChevronRight />
            </button>
          </form>
        </Dialog>
      )}
    </div>
  )
}

export default function Developer() {
  return (
    <Sandbox>
      <Shell />
    </Sandbox>
  )
}
