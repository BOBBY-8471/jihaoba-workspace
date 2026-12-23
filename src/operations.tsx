import { useNavigate } from 'react-router-dom'
import {
  ArrowRight,
  ChartNoAxesCombined,
  ChevronRight,
  Users,
  CheckCheck,
  Clock,
  ShieldAlert,
} from 'lucide-react'
import { day, isLive, stamp, time } from './model.ts'
import { useData } from './store.ts'
import { Empty, PageTitle, PlatformTag, Profile, SectionTitle, More } from './ui.tsx'
import { Numbers } from './scheduler.tsx'
import { openItem } from './links.ts'

export function Operations() {
  const { people, tasks, policy, byId } = useData(),
    nav = useNavigate()
  const posts = tasks.filter((t) => !isLive(byId.get(t.mid)!))
  const published = posts.filter((t) => t.published && t.published >= day())
  const held = posts.filter((t) => t.owner && !t.published)
  const warned = posts.filter((t) => !t.published && (t.warned || t.issue || (t.due < Date.now() && t.owner)))
  const team = people
    .filter((p) => p.role === '发布人员')
    .map((p) => ({
      p,
      count: published.filter((t) => t.owner === p.id).length,
      held: held.filter((t) => t.owner === p.id).length,
      alerts: warned.filter((t) => t.owner === p.id).length,
    }))
    .sort((a, b) => b.alerts - a.alerts || a.count - b.count)
  return (
    <div className="s-main">
      <PageTitle title="运营管理部" meta="今日发布与跟进">
        <button className="btn" onClick={() => nav('/admin/results')}>
          <ChartNoAxesCombined />
          效果复盘
        </button>
        <button className="btn primary" onClick={() => nav('/admin/matrix')}>
          成品中心
          <ArrowRight />
        </button>
      </PageTitle>
      <div className="s-stack">
        <Numbers
          items={[
            {
              label: '达标人数',
              num: team.filter((r) => r.count >= policy.quota).length,
              unit: '/ ' + team.length,
              note: '每人每日 ' + policy.quota + ' 条',
              icon: Users,
              tone: 'blue',
            },
            {
              label: '今日已发布',
              num: published.length,
              unit: '次',
              note: '仅统计图文与视频登记',
              icon: CheckCheck,
              tone: 'green',
              go: () => nav('/admin/results?range=1'),
            },
            {
              label: '员工在手',
              num: held.length,
              unit: '份',
              note: '含核对、拍摄和待发布',
              icon: Clock,
              tone: 'purple',
              go: () => nav('/admin/matrix?source=all&filter=在手&view=cards'),
            },
            {
              label: '需跟进',
              num: warned.length,
              unit: '项',
              note: '占用超时、逾期或异常',
              icon: ShieldAlert,
              tone: 'orange',
            },
          ]}
        />
        <section className="panel item-pad">
          <SectionTitle title="员工今日进度">
            <More to="/admin/team" text="团队与账号" />
          </SectionTitle>
          {team.map((r) => (
            <div key={r.p.id} className="goal-line">
              <Profile member={r.p} />
              <b>{r.p.name}</b>
              <div className="s-bar">
                <i style={{ width: Math.min(100, (r.count / policy.quota) * 100) + '%' }} />
              </div>
              <strong>
                {r.count} / {policy.quota}
              </strong>
              <span className={r.alerts ? 'danger' : r.count >= policy.quota ? 'good' : ''}>
                {r.alerts
                  ? r.alerts + ' 项需处理'
                  : r.count >= policy.quota
                    ? '已达标'
                    : '在手 ' + r.held + ' 份'}
              </span>
            </div>
          ))}
        </section>
        <section className="panel item-pad">
          <SectionTitle title="需要跟进" detail={<span className="count">{warned.length}</span>} />
          {warned.map((t) => {
            const m = byId.get(t.mid)!
            return (
              <button key={t.id} className="intel-row" onClick={() => openItem(m.id)}>
                <PlatformTag p={m.platform} />
                <span>
                  <b>{m.title}</b>
                  <small>
                    {people.find((p) => p.id === t.owner)?.name || '未领取'} ·{' '}
                    {t.issue || (t.warned ? '领取超时' : '已逾期')} · {stamp(t.due)} 截止
                  </small>
                </span>
                <ChevronRight />
              </button>
            )
          })}
          {!warned.length && <Empty title="暂无待跟进事项" />}
        </section>
        <section className="panel item-pad">
          <SectionTitle title="今日发布记录">
            <More to="/admin/results?range=1" text="查看效果" />
          </SectionTitle>
          {published
            .sort((a, b) => b.published! - a.published!)
            .map((t) => {
              const m = byId.get(t.mid)!
              return (
                <button key={t.id} className="intel-row" onClick={() => openItem(m.id)}>
                  <PlatformTag p={m.platform} />
                  <span>
                    <b>{m.title}</b>
                    <small>
                      {t.accountName} · {people.find((p) => p.id === t.owner)?.name} · {time(t.published!)}
                    </small>
                  </span>
                  <small>{t.feedback ? '有效咨询 ' + t.feedback.valid : '待反馈'}</small>
                  <ChevronRight />
                </button>
              )
            })}
          {!published.length && <Empty title="今天还没有发布记录" />}
        </section>
      </div>
    </div>
  )
}
