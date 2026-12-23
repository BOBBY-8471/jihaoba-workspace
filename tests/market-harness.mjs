// Optional offline integration check. The real pinned Harness talks only to a loopback
// Messages/Search/Fetch fixture. No saved key, persistent DB or public website is used.
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import childProcess from 'node:child_process'
import { syncBuiltinESMExports } from 'node:module'
import { mock } from 'node:test'
import { chromium } from 'playwright'
import { searchPlan } from '../tools/market/sales.ts'
import { initialTask } from '../tools/market/types.ts'
import { createMarketService } from '../tools/market/service.ts'

const url = 'https://example.org/mobile/contract.html'
const reply = {
  hotspots: [{ id: 'H1', relation: '报道提到手机靓号合约，换号用户应先确认原套餐的限制。' }],
  ideas: [
    {
      title: '手机靓号过户前要核对哪些合约条件？',
      topic: '过户条件',
      audience: '准备办理过户的人',
      angle: '对照双方办理条件逐项核实',
      reason: '涉及过户时的具体决策',
      inquiry: '您打算在哪个城市使用这个号码？',
      caution: '以当地运营商要求为准',
      refs: ['E1'],
    },
  ],
}
let turns = 0
const sellerTask = { ...initialTask, direction: 'business', sources: ['web'], limit: 3 }
const sellerUrl = 'https://example.org/mobile/business.html'
const sellerReply = {
  hotspots: [{ id: 'H1', relation: '原文建议生意人先看手机号码是否好记，门店对外展示时可做复述测试。' }],
  ideas: [
    {
      title: '门店选手机号，先试试客户能否复述',
      topic: '商务用号',
      audience: '需要对外接单的店主',
      angle: '把名片上的号码读一遍，请对方复述',
      reason: '原文提到口头报号和客户记忆',
      caution: '客户的记忆偏好因人而异',
      inquiry: '您更常在电话里报号，还是印在门头上？',
      refs: ['E1'],
    },
  ],
}
let seller = false
const webCalls = []
const platformCalls = ['douyin_search', 'douyin_detail', 'xiaohongshu_search', 'xiaohongshu_detail']
const platformReply = {
  hotspots: [
    { id: 'H1', relation: '视频提到买家和卖家的过户要求，需要分别确认。' },
    { id: 'H2', relation: '笔记关注合约期内能否过户，涉及换号决策。' },
  ],
  ideas: [
    { ...reply.ideas[0], title: '手机靓号过户要核对哪些资料？', refs: ['E1', 'E3'] },
    { ...reply.ideas[0], title: '手机靓号过户双方如何核对身份？', refs: ['E1', 'E2'] },
  ],
}
const requests = []
const exchanges = []
const server = createServer(async (req, res) => {
  let data = ''
  for await (const part of req) data += part
  const input = JSON.parse(data || '{}')
  requests.push(req.url)
  if (seller && req.url.endsWith('/search')) {
    webCalls.push(input.query)
    return res.end(
      JSON.stringify({
        results: [
          { title: '手机靓号过户遭投诉', url, snippet: '法院审理靓号纠纷', date: null },
          { title: '门店手机号怎么选才好记', url: sellerUrl, snippet: '客户记忆与口头报号', date: null },
        ],
      }),
    )
  }
  if (seller && req.url.endsWith('/fetch')) {
    webCalls.push(input.url)
    return res.end(
      JSON.stringify({ content: '做生意选手机靓号，可以把名片上的号码读给客户听，看对方能否轻松复述。' }),
    )
  }
  if (req.url.endsWith('/search'))
    return res.end(
      JSON.stringify({
        results: [{ title: '手机靓号过户提醒', url, snippet: '手机靓号过户注意事项', date: '2026-10-01' }],
      }),
    )
  if (req.url.endsWith('/fetch'))
    return res.end(JSON.stringify({ content: '手机靓号办理过户之前，需先核对过入方是否符合办理条件。' }))
  if (!req.url.endsWith('/messages')) {
    res.statusCode = 404
    res.end()
    return
  }
  const step = turns++
  exchanges.push({
    tools: input.tools?.map((t) => t.name).sort() ?? [],
    last: JSON.stringify(input.messages.at(-1)),
  })
  const tool = step === 0 ? 'web_search' : step === 1 ? 'web_fetch' : platformCalls[step - 4]
  const call = !!tool
  res.writeHead(200, { 'Content-Type': 'text/event-stream' })
  const emit = (type, content) =>
    res.write('event: ' + type + '\ndata: ' + JSON.stringify({ type, ...content }) + '\n\n')
  emit('message_start', {
    message: {
      id: 'msg_' + step,
      type: 'message',
      role: 'assistant',
      model: input.model,
      content: [],
      stop_reason: null,
      stop_sequence: null,
      usage: { input_tokens: 40, output_tokens: 0 },
    },
  })
  emit('content_block_start', {
    index: 0,
    content_block: call
      ? { type: 'tool_use', id: 'tool_' + step, name: tool, input: {} }
      : { type: 'text', text: '' },
  })
  emit('content_block_delta', {
    index: 0,
    delta: call
      ? {
          type: 'input_json_delta',
          partial_json: JSON.stringify(
            step === 0
              ? { queries: seller ? searchPlan(sellerTask).queries : ['手机靓号过户'] }
              : step === 1
                ? { url: seller ? sellerUrl : url }
                : {},
          ),
        }
      : {
          type: 'text_delta',
          text: JSON.stringify(seller ? sellerReply : step >= 4 ? platformReply : reply),
        },
  })
  emit('content_block_stop', { index: 0 })
  emit('message_delta', {
    delta: { stop_reason: call ? 'tool_use' : 'end_turn', stop_sequence: null },
    usage: { output_tokens: 25 },
  })
  emit('message_stop', {})
  res.end()
})
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const endpoint = 'http://127.0.0.1:' + server.address().port
process.env.JHB_DEEPSEEK_API_KEY = 'fixture-local-only'
const spawn = childProcess.spawn
mock.method(childProcess, 'spawn', (file, args, options) => {
  return spawn(file, args, { ...options, env: { ...options.env, DEEPSEEK_BASE_URL: endpoint } })
})
syncBuiltinESMExports()
const service = createMarketService({ file: ':memory:', deadline: 20000 })
try {
  const id = service.start({ ...initialTask, query: '手机靓号过户', sources: ['web'] })
  await service.idle()
  const run = service.get(id)
  assert.deepEqual(exchanges[0]?.tools, ['web_fetch', 'web_search'], run.error)
  assert.match(exchanges[1].last, /手机靓号过户提醒/)
  assert.match(exchanges[2].last, /E1/)
  assert.doesNotMatch(JSON.stringify(run), /fixture-local-only/)
  assert.equal(run.state, 'done')
  assert.equal(run.hotspots.length, 1)
  assert.equal(run.ideas.length, 1)
  assert.deepEqual(run.ideas[0].hotIds, ['H1'])
  assert.equal(run.evidence.length, 1)
  assert.equal(run.model.input, 120)
  const second = service.start(run.task, run.id)
  await service.idle()
  const replay = service.get(second)
  assert.equal(replay.state, 'done')
  assert.equal(replay.ideas.length, 1)
  assert.equal(requests.filter((s) => s.endsWith('/search')).length, 1)
  assert.equal(requests.filter((s) => s.endsWith('/fetch')).length, 1)
  assert.deepEqual(exchanges[3]?.tools, [])
  if (process.argv.includes('--ui')) {
    const { checkMarketPage } = await import('./market-page.mjs')
    await checkMarketPage(service, id)
  }
  // Only controlled HTML fixtures: no real platform request or persistent browser state.
  const launch = chromium.launch.bind(chromium)
  const pages = []
  mock.method(chromium, 'launch', async (opts) => {
    const browser = await launch(opts)
    const create = browser.newContext.bind(browser)
    browser.newContext = async (args) => {
      const context = await create(args)
      const open = context.newPage.bind(context)
      context.newPage = async () => {
        const page = await open()
        await page.route('**/*', (route) => {
          const u = new URL(route.request().url())
          const douyin = u.hostname === 'www.douyin.com'
          pages.push(u.pathname)
          const body = u.pathname.startsWith('/search')
            ? douyin
              ? '<li><a href="/video/7778888888888888888">手机靓号过户手续</a></li>'
              : '<section class="note-item"><a href="/explore/aa00bb11cc22dd33ee44ff55?xsec_token=discard">手机靓号过户条件</a></section>'
            : douyin
              ? '<h1 data-e2e="video-desc">手机靓号过户双方需要核实身份信息。</h1><span data-e2e="video-player-digg">108</span><div data-e2e="comment-content">可以委托他人办理过户吗？</div>'
              : '<div id="detail-desc">手机靓号过户之前要了解合约期内的限制。</div><div class="engage-bar"><div class="collect-wrapper"><span class="count">32</span></div></div><div class="comment-item"><div class="content">异地过户需要什么资料？</div></div>'
          return route.fulfill({ contentType: 'text/html; charset=utf-8', body })
        })
        return page
      }
      return context
    }
    return browser
  })
  const third = service.start({
    ...initialTask,
    query: '手机靓号过户',
    sources: ['douyin', 'xiaohongshu'],
    limit: 1,
  })
  await service.idle()
  const platformRun = service.get(third)
  assert.equal(
    platformRun.state,
    'done',
    JSON.stringify([platformRun.error, platformRun.events, platformRun.held]),
  )
  assert.deepEqual(exchanges[4].tools, [...platformCalls].sort())
  assert.equal(pages.length, 4)
  assert.equal(platformRun.hotspots.length, 2)
  assert.equal(platformRun.evidence.length, 4)
  assert.equal(platformRun.ideas.length, 2)
  assert.ok(platformRun.ideas.some((i) => i.hotIds.length === 2))
  assert.equal(platformRun.hotspots[0].metrics.点赞, '108')
  assert.equal(platformRun.hotspots[1].metrics.收藏, '32')
  assert.equal(platformRun.evidence[1].kind, '公开评论')
  assert.doesNotMatch(JSON.stringify(platformRun), /xsec_token|fixture-local-only/)
  assert.deepEqual(
    requests.filter((s) => s.endsWith('/search') || s.endsWith('/fetch')),
    ['/v1/tools/search', '/v1/tools/fetch'],
  )
  seller = true
  turns = 0
  const sellerId = service.start(sellerTask)
  await service.idle()
  const sales = service.get(sellerId)
  assert.equal(sales.state, 'done', JSON.stringify([sales.error, sales.events, sales.held]))
  assert.deepEqual(webCalls, [...searchPlan(sellerTask).queries, sellerUrl])
  assert.doesNotMatch(exchanges.at(-2).last, /法院审理|过户遭投诉/)
  assert.match(exchanges.at(-2).last, /门店手机号/)
  assert.match(exchanges.at(-1).last, /商务场景/)
  assert.equal(sales.ideas[0]?.inquiry, sellerReply.ideas[0].inquiry)
  assert.equal(sales.hits[0].selection, 'excluded')
  assert.throws(() => service.start({ ...sellerTask, direction: 'personal' }, sellerId), /复用原文/)
  const captured = service.capture({
    query: '手机靓号',
    source: 'douyin',
    title: '手机靓号办理',
    url: 'https://www.douyin.com/video/7778888888888888888',
    body: '办理手机靓号过户前，双方应当确认过户要求。',
  })
  await service.idle()
  const stored = service.get(captured)
  const count = requests.length
  assert.throws(() => service.start({ ...stored.task, analysis: 'deepseek' }, captured), /具体正文/)
  assert.equal(requests.length, count)
  console.log('Verified native search/fetch, both platform tool pairs, multiple topics and offline replay.')
} finally {
  await service.close()
  mock.restoreAll()
  syncBuiltinESMExports()
  server.close()
  server.closeAllConnections()
}
