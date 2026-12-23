import assert from 'node:assert/strict'
import test from 'node:test'
import { addEvidence, queryHistory, review, validate, extract, relevant } from '../tools/market/analysis.ts'
import { searchPlan } from '../tools/market/sales.ts'
import { profilePatch, evidencePayload } from '../tools/market/agent.ts'
import { collection, publicArticle, readArticle, searchResults } from '../tools/market/collection.ts'
import { initialTask } from '../tools/market/types.ts'

function sample() {
  const report = {
    id: 'current',
    asOf: Date.now(),
    task: { ...initialTask, sources: ['web'] },
    hotspots: [],
    evidence: [],
    held: [],
    ideas: [],
  }
  const hit = { source: 'web', url: 'https://example.org/number', title: '商务用号与尾号 6666' }
  addEvidence(report, hit, '做生意的人选择手机靓号时，有人觉得尾号 8888 方便客户记住。', '网页正文')
  addEvidence(report, hit, '做生意选择尾号 9999 合适吗？', '公开评论')
  return report
}
const hotspots = [{ id: 'H1', relation: '原文提到尾号 8888 的记忆特点，适合讨论商务用号。' }]
const idea = {
  title: '为什么做生意的人喜欢尾号 8888？',
  topic: '商务用号',
  audience: '需要对外联系客户的经营者',
  angle: '结合客户记忆场景讨论选号',
  inquiry: '您的号码主要给客户口头报，还是用在店招上？',
  reason: '用户关心号码是否好记',
  caution: '个人偏好不能代表实际经营效果',
  refs: ['E1'],
}

test('only the cited original may support a short number ending', () => {
  const report = sample()
  const ideas = ['8888', '6666', '9999', '7777', '8888元', '8888123', '13800000000'].map((ending) => ({
    ...idea,
    title: idea.title.replace('8888', ending),
    refs: ['E1', 'E2'],
  }))
  review(report, { hotspots, ideas })
  assert.deepEqual(
    report.ideas.map((i) => i.title),
    [idea.title],
  )
  assert.equal(report.held.length, ideas.length - 1)
  assert.deepEqual(report.ideas[0].hotIds, ['H1'])
})

test('unknown evidence and comments alone cannot produce an idea', () => {
  const report = sample()
  const ideas = [['E2'], ['E1', 'E9'], ['H1'], []].map((refs) => ({
    ...idea,
    title: '做生意的人如何选择手机靓号？',
    refs,
  }))
  review(report, { hotspots, ideas })
  assert.equal(report.ideas.length, 0)
  assert.equal(report.held.length, ideas.length)
})

test('previous URLs are marked and duplicate titles are allowed for snapshot comparisons only', () => {
  const prior = { ...sample(), id: 'prior' }
  review(prior, { hotspots, ideas: [idea] })
  const report = sample()
  review(report, { hotspots, ideas: [idea] }, queryHistory(report, [prior]))
  assert.equal(report.hotspots[0].previous, prior.id)
  assert.equal(report.ideas.length, 0)
  const replay = { ...sample(), from: prior.id }
  review(replay, { hotspots, ideas: [idea, idea] }, queryHistory(replay, [prior]))
  assert.equal(replay.ideas.length, 1)
  assert.equal(replay.held.length, 1)
})

test('collection respects channel selection and replay never opens a collection tool', async () => {
  assert.throws(() => validate({ ...initialTask, analysis: 'collect' }), /全网搜索/)
  assert.equal(publicArticle('https://www.douyin.com/video/7778888888888888888'), undefined)
  assert.equal(publicArticle('https://www.xiaohongshu.com/explore/aa00bb11cc22dd33ee44ff55'), undefined)
  for (const [report, tool] of [
    [sample(), 'douyin_search'],
    [{ ...sample(), from: 'prior' }, 'web_search.start'],
  ]) {
    const c = collection(report, {}, new AbortController().signal)
    await assert.rejects(c.request(tool, {}), /本轮未选择/)
    await c.close()
  }
})
const sellerTask = { ...initialTask, sources: ['web'], direction: 'business', limit: 3 }
const fixture = (task = sellerTask) => ({
  task,
  asOf: Date.parse('2026-12-23'),
  id: 'test',
  hits: [],
  hotspots: [],
  evidence: [],
  ideas: [],
  events: [],
  held: [],
})
const article = (title, n, snippet = '') => ({
  url: 'https://site' + n + '.example.com/post',
  title,
  snippet,
})

test('获客检索在页面预览、任务参数和 Harness 限额间保持一致', () => {
  const all = searchPlan(initialTask)
  assert.equal(all.queries.length, 3)
  assert.doesNotMatch(all.queries.join(' '), /过户|维权|投诉|二次放号|合约/)
  assert.deepEqual(searchPlan(sellerTask).queries, ['手机靓号 做生意 怎么选 客户好记 尾号'])
  for (const direction of ['business', 'compare', 'personal', 'peers']) {
    const task = { ...sellerTask, direction }
    assert.equal(validate(task).direction, direction)
    const patch = JSON.parse(profilePatch('fixture', fixture(task)))
    assert.equal(patch.find((p) => p.id === 'tool-web').config.searchMaxQueries, 1)
    assert.deepEqual(patch.at(-1).insert[0].config.plan, searchPlan(task).queries)
  }
  assert.equal(validate({ ...initialTask, direction: undefined }).direction, 'mixed')
  assert.throws(() => validate({ ...initialTask, direction: 'toString' }), /方向/)
  assert.equal(searchPlan({ ...initialTask, query: '手机靓号过户' }).explicit, true)
  assert(relevant('商务靓号如何让客户记住', '做生意手机号怎么选'))
  assert(relevant('上海手机靓号的月租', '上海手机靓号'))
  assert(!relevant('北京手机靓号的月租', '上海手机靓号'))
})

test('公域线索先排除纠纷、迷信、车牌和转载，再按用途与阅读预算选读', () => {
  const r = fixture({ ...sellerTask, limit: 2 })
  const title = '做生意用哪种手机靓号才能让客户好记又方便复述'
  const picks = searchResults(r, [
    article('手机靓号保底消费争议被法院驳回', 0, '涉及尾号及费用'),
    article('手机号码二次放号隐私风险', 1),
    article('车牌靓号选号技巧', 2),
    article('手机号码数字能量旺财', 3),
    article('手机靓号过户给家人，原机主的尾号能否保留', 4),
    article('生日号按纪念日怎么选', 5),
    article(title, 6),
    article('本地资讯网 - ' + title, 7),
    article('门店工作号怎么选', 8, '客户记住尾号有助于口头报号'),
  ])
  assert.deepEqual(picks.map((h) => h.url).sort(), [r.hits[6].url, r.hits[8].url])
  assert.equal(r.hits.filter((h) => h.selection === 'excluded').length, 6)
  assert.equal(r.hits[5].selection, 'reserve')
  assert.match(r.hits[7].outcome, /去重/)
  assert(picks.every((h) => h.signals.includes('商务场景')))
})

test('正文只引用具体选号依据，不把页尾、业务办理、无关金融新闻或搜索摘要当成需求', () => {
  const r = fixture()
  const [hit] = searchResults(r, [article('门店工作号怎么选', 1, '商家推荐生日号')])
  readArticle(
    r,
    hit,
    [
      hit.title,
      '手机靓号印在名片上之前，可以先读给客户听，检查对方能否记住。',
      '市民计划把尾号为“22”的手机靓号过户给母亲。',
      '信用卡诈骗事件涉及多起盗刷。',
      '相关推荐',
      '车牌靓号怎么选',
      '生日号更适合作为纪念礼物送给亲友。',
    ].join('\n'),
  )
  assert.equal(r.evidence.length, 1)
  assert.equal(r.evidence[0].topic, '商务用号')
  assert(!r.hotspots[0].signals.includes('生日纪念'))
  assert.deepEqual(extract('手机号码尾号过户至本人名下，须承诺满足每月最低消费。', sellerTask), [])
  assert.equal(extract('选择手机靓号时，先按每月预算比较月租和最低消费。', sellerTask)[0].topic, '价格与选购')
})
test('陈述式标题可保留，销售追问要具体，不索取个人资料或承诺升值', () => {
  const r = sample()
  const good = { ...idea, title: '做生意选手机号，试试让客户当场复述' }
  review(r, {
    hotspots,
    ideas: [
      { ...idea, inquiry: '你的手机号是多少？' },
      { ...idea, inquiry: undefined },
      { ...idea, title: '做生意选手机靓号保证升值' },
      good,
    ],
  })
  assert.equal(r.ideas.length, 1)
  assert.equal(r.ideas[0].inquiry, good.inquiry)
  assert.equal(r.ideas[0].title, good.title)
  assert.equal(r.ideas[0].recent, false)
  assert.equal(r.held.length, 3)
})
test('本轮只能搜索预览的单个词组，禁止补搜或读取候补项', async () => {
  const r = fixture({ ...sellerTask, limit: 1 })
  const c = collection(
    r,
    {
      start: () => ({ state: 'running' }),
      finish: (e) => {
        e.state = 'done'
      },
    },
    new AbortController().signal,
  )
  const queries = searchPlan(r.task).queries
  for (const bad of [['手机靓号 过户 规则'], [...queries, ...queries], []])
    await assert.rejects(c.request('web_search.start', { queries: bad }), /搜索词/)
  await c.request('web_search.start', { queries })
  const list = await c.request('web_search.finish', {
    sources: [
      article('商务手机号怎么选，方便客户记住', 1),
      article('生日号选号攻略', 2),
      article('靓号协议纠纷', 3),
    ],
  })
  assert.equal(list.hits.length, 1)
  await assert.rejects(c.request('web_search.start', { queries }), /越序/)
  await assert.rejects(c.request('web_fetch.start', { url: r.hits[1].url }), /未见于/)
  await c.close()
})
test('同一场景的短列表保留上下文，空标题和导语不会冒充证据', () => {
  const r = fixture()
  const [hit] = searchResults(r, [article('门店手机靓号选号指南', 1)])
  const intro = [
    '5. 最简单的选号总结（记住这句就行）',
    '以下是较受欢迎的手机号码号段：',
    '我给你整理一套手机靓号挑选方法，普通人一看就会。',
  ]
  const rows = ['商务 / 做生意', '豹子号：AAA', '顺子号：ABCD', '特点：读起来好记，便于客户复述。']
  readArticle(r, hit, [...intro, ...rows].join('\n'))
  assert.equal(r.evidence.length, 1)
  assert.equal(r.evidence[0].excerpt, rows.join(' '))
  const weak = sample()
  weak.evidence[0].excerpt = intro[1]
  assert.deepEqual(evidencePayload(weak).hotspots, [])
  review(weak, { hotspots: [{ id: 'H1', relation: '网站建议先挑手机号段。' }], ideas: [idea] })
  assert.equal(weak.ideas.length, 0)
  assert.equal(weak.hotspots.length, 0)
})

test('有明确用途的公开提问可以从正文取证，单独的标题不能作为买家证据', () => {
  const r = fixture({ ...sellerTask, limit: 2 })
  const picks = searchResults(r, [
    article('门店用手机靓号怎么选才好记', 1),
    article('生意人名片选号攻略', 2),
    article('选号讨论', 3, '大家觉得哪个尾号好记，方便客户复述'),
  ])
  const h = picks.find((h) => h.signals.includes('询问选号'))
  assert(h)
  readArticle(r, h, h.title)
  assert.equal(r.evidence.length, 0)
  readArticle(r, h, '我想换个门店接单的手机号，大家觉得顺子号和对称号哪个更好记？')
  assert.equal(r.evidence.length, 1)
  assert.equal(r.evidence[0].kind, '网页正文')
  assert(!r.evidence[0].excerpt.includes('方便客户复述'))
})
test('指定号型须由原文支持，不能凭空增加对比对象', () => {
  assert.equal(validate({ ...initialTask, query: 'AABB' }).query, 'AABB')
  assert.equal(relevant('怎么选手机号尾号ABAB', '手机靓号AABB'), false)
  const r = sample()
  review(r, { hotspots, ideas: [{ ...idea, title: '做生意选AABB还是ABAB更好记' }] })
  assert.equal(r.ideas.length, 0)
  assert.match(r.held[0], /具体号型/)
})
