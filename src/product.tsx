import { useEffect } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, CopyPlus, GitFork } from 'lucide-react'
import { TaskDetail } from './details.tsx'
import { useData, openPanel, mutate, useApp } from './store.ts'
import { canTake, formatName, isLive, sectors } from './model.ts'
import { Empty, PlatformTag } from './ui.tsx'
import { duplicate } from './flow.ts'
export function ProductPage({ work }: { work: boolean }) {
  const { id } = useParams()
  const { sector, byId, taskMap, person, db } = useData()
  const m = id ? byId.get(id) : undefined,
    t = m && taskMap.get(m.id),
    nav = useNavigate()
  const dest = work ? '/work/today' : '/admin/matrix'
  useEffect(() => {
    if (!id) return
    const actual = db.media.find((v) => v.id === id)
    if (actual && actual.sector !== sector) useApp.setState({ sector: actual.sector })
  }, [id])
  useEffect(() => {
    if (m) document.title = m.platform + ' · ' + m.title + ' · 吉号吧'
  }, [m?.title, m?.platform])
  if (!t || !m || isLive(m) || (work && !(t.owner ? t.owner === person.id : canTake(m, person))))
    return (
      <div className="panel">
        <Empty
          title={work ? '当前成员无法处理这份素材' : '当前业务线没有这份成品'}
          sub={work ? '可能已被同事领取，或当前岗位不匹配。' : '请检查业务线或返回成品中心。'}
        >
          <button className="btn" onClick={() => nav(dest)}>
            返回{work ? '我的工作' : '成品中心'}
          </button>
          {work && (
            <button className="btn" onClick={() => openPanel({ kind: 'roles' })}>
              切换成员
            </button>
          )}
        </Empty>
      </div>
    )
  return (
    <div className="item-page">
      <div className="product-breadcrumb">
        <button className="text-btn" onClick={() => nav(dest)}>
          <ArrowLeft />
          {work ? '我的工作' : '成品中心'}
        </button>
        <span>/</span>
        <span>{sectors[sector]}</span>
        <span>/</span>
        <PlatformTag p={m.platform} />
        <span>
          {formatName(m)} · V{m.version}
        </span>
        {!work && (
          <div className="actions">
            <button className="btn small" onClick={() => nav('/admin/agents?batch=' + m.batch)}>
              <GitFork />
              协作链路
            </button>
            <button
              className="btn small"
              onClick={async () => {
                let next = ''
                if (
                  await mutate((d) => {
                    next = duplicate(d, m)
                  }, '已另存为草稿')
                )
                  openPanel({ kind: 'media', id: next })
              }}
            >
              <CopyPlus />
              复用为新稿
            </button>
          </div>
        )}
      </div>
      <TaskDetail key={t.id + '-' + work} id={t.id} work={work} page />
    </div>
  )
}
