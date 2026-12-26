import assert from 'node:assert/strict'
import {test} from 'node:test'
import {DAY} from '../shared/model.ts'
import {defaultSupply} from '../shared/creative.ts'
import {callTool} from '../server/harness/task.ts'
import {memoryTools} from '../server/harness/memory.ts'
import {browserAccess} from '../server/harness/browser.ts'
import {productRunner} from '../server/harness/product.ts'
import {ideaRunner} from '../server/ideaRunner.ts'
import {marketRunner} from '../server/marketRunner.ts'
import {nextMarketRun} from '../shared/marketDaily.ts'
import {workbench,demand,direct,idea,ideaReview,link,mockEnv,mockKey,sample,study,verdict} from './harnessSupport.ts'

const none={summary:'没有新发现',selected:[]}
test('商品计划须显式确认，每天只触发一次，次日原商品调价自动暂停',async t=>{
  const {api,app,db,done,product}=await workbench(t,async()=>none)
  const fields={...product('pro'),paid:true,enabled:true,time:'23:59',updatedAt:0}
  await api('research/daily',{...fields,paid:false},400)
  await api('research/daily',fields)
  const plan=db.need('productSchedules','daily')
  assert.equal(plan.enabled,true)
  assert.equal(plan.lastAt,0)
  const due=nextMarketRun(plan.time,Date.now())+DAY
  app.products!.tick(due)
  const id=db.need('productSchedules','daily').lastJob
  const job=await done('productJobs',id)
  assert.ok(job.scheduledDay)
  assert.equal(job.run.profile,'pro')
  assert.equal(job.status,'done',job.error)
  app.products!.tick(due+1000)
  assert.equal(db.all('productJobs').length,1)
  db.put('assets',{...sample,price:9000000,updatedAt:2})
  app.products!.tick(due+DAY)
  assert.equal(db.all('productJobs').length,1)
  assert.match(db.need('productSchedules','daily').pausedReason,/变更/)
  assert.equal(db.need('productSchedules','daily').enabled,false)
  await api('research/daily',fields,409)
})

test('旧版未授权创意计划及更改模型单价的定时任务会暂停，有效的每日市场计划复用已确认连接',async t=>{
  const env={...mockEnv}
  const {api,app,db,ideaRun,marketRun,done}=await workbench(t,async()=>none,env)
  const request=ideaRun('openai').request
  const fields={title:'节日灵感',enabled:true,review:true,weekdays:[1,2,3,4,5],time:'15:00',request}
  await api('do/ideaSchedule',{fields:{...fields,request:{...request,execution:undefined}},paid:true},409)
  const {id}=await api('do/ideaSchedule',{fields,paid:true})
  const initial=db.need('ideaSchedules',id)
  db.put('ideaSchedules',{...initial,id:'old',request:{...request,execution:undefined}})
  app.ideas.tick()
  assert.equal(db.need('ideaSchedules','old').enabled,false)
  const daily={enabled:true,paid:true,time:'18:30',updatedAt:0,limits:marketRun('openai').request}
  await api('market/daily',daily)
  const due=nextMarketRun(daily.time,Date.now())+DAY
  app.market.tick(due)
  const last=db.need('marketSchedules','daily').lastJob
  const j=await done('marketJobs',last)
  assert.equal(j.status,'done',j.error)
  assert.equal(j.model,env.JHB_OPENAI_MODEL)
  assert.ok(j.scheduledDay)
  app.market.tick(due+1000)
  assert.equal(db.all('marketJobs').length,1)
  env.JHB_OPENAI_INPUT_CNY='15'
  app.ideas.tick(due+DAY)
  app.market.tick(due+DAY)
  assert.equal(db.need('ideaSchedules',id).enabled,false)
  assert.equal(db.need('marketSchedules','daily').enabled,false)
  assert.equal(db.all('ideaJobs').length,0)
  assert.equal(db.all('marketJobs').length,1)
})

test('服务恢复将上次三个部门未结束的任务标记中断，不重放已授权的模型请求',async t=>{
  let runs=0
  const {app,db,done,api,product,marketRun,ideaRun}=await workbench(t,async()=>{runs++;return none})
  const p=await done('productJobs',(await api('research/run',product())).id)
  const i=await done('ideaJobs',(await api('ideas/run',ideaRun())).id)
  const m=await done('marketJobs',(await api('market/run',marketRun())).id)
  db.put('productJobs',{...p,status:'queued',endedAt:0})
  db.put('ideaJobs',{...i,status:'running',endedAt:0})
  db.put('marketJobs',{...m,status:'running',endedAt:0})
  const products=productRunner([db],app.runtime!)
  const ideas=ideaRunner([db],undefined,false,undefined,app.runtime!)
  const market=marketRunner([db],ideas,app.runtime!)
  try{
    for(const j of [db.need('productJobs',p.id),db.need('ideaJobs',i.id),db.need('marketJobs',m.id)]){
      assert.equal(j.status,'failed')
      assert.match(j.error,/中断/)
    }
    assert.equal(runs,3)
  }finally{products.close();market.close();ideas.close()}
})

test('联网创意按逐字正文核验，继续研究拒绝重复使用上次已读网页',async t=>{
  let step=0
  const {api,db,ideaRun,done,reads}=await workbench(t,async task=>{
    const page=await callTool(task,'web_search',{query:'广东商会手机靓号圈层选择'}) as {results:{status:string}[]}
    if(step++===1){
      assert.equal(page.results[0].status,'上次研究已读')
      await assert.rejects(callTool(task,'web_fetch',{id:'R1'}),/来源/)
      return none
    }
    await callTool(task,'web_fetch',{id:'R1'})
    const proposal={...idea,foundation:'公开资料',references:['W1'],finding:'商会里有买家在考虑是否选连号。',transfer:'把买家的同伴参照转成周年数字与连号的选择。'}
    const next=await callTool(task,'propose_idea',proposal) as {code:string}
    assert.equal(next.code,'I1')
    await callTool(task,'review_idea',{...ideaReview,code:'I1',proof:{
      supported:true,reason:'页面有关',quotes:[{ref:'W1',quote:'只有搜索摘要里面有，正文没有'}],eventDate:''}})
    return none
  })
  const input=ideaRun()
  const request={...input.request,channel:'web',mode:'自主研究'}
  const j=await done('ideaJobs',(await api('ideas/run',{request,paid:true})).id)
  assert.equal(j.status,'done',j.error+' '+JSON.stringify(j.trace?.events.slice(-4)))
  assert.match(j.trace!.skipped[0].reason,/逐字/)
  const k=await done('ideaJobs',(await api('ideas/run',{request,paid:true,previousId:j.id})).id)
  assert.equal(k.status,'done',k.error)
  assert.equal(reads.length,1)
  assert.equal(db.all('assets').filter(a=>a.kind==='idea').length,0)
})

test('市场历史可分页，定向补证跳过已用来源，独立假设与联网发现分别保存',async t=>{
  let round=0
  const {api,db,done,marketRun,reads}=await workbench(t,async task=>{
    round++
    if(round===1){
      await callTool(task,'web_search',{query:'广东靓号圈层认同'})
      await callTool(task,'web_fetch',{id:'R1'})
      await callTool(task,'propose_demand',demand())
      await callTool(task,'review_demands',{reviews:[verdict('C1',['W1-1'])]})
      return {summary:'商会里对靓号的购买考虑',selected:['C1']}
    }
    if(round===2){
      const res=await callTool(task,'web_search',{query:'商会选择手机靓号'}) as {results:{status:string;previouslyRead:boolean}[]}
      assert.equal(res.results[0].previouslyRead,true)
      assert.equal(res.results[0].status,'上次研究已读')
      await assert.rejects(callTool(task,'web_fetch',{id:'R1'}),/来源/)
      return none
    }
    const candidate={...demand('创业者会为了纪念第一份合同而购买靓号吗？'),discovery:'潜在推理',evidence:[],
      scene:'创业满周年时想纪念刚签约的时刻',cause:'让创业里程碑变成每日可见的私人纪念',decision:'有纪念意义的号码会促使企业经营者为此换号。',
      need:'想把第一笔订单的纪念日变成自己的手机号码',pain:'纪念日与连号哪个更值得优先选择',topic:'纪念里程碑',next:'询问创业者是否会为纪念日放弃相近的连号'}
    await callTool(task,'propose_demand',candidate)
    await callTool(task,'review_demands',{reviews:[verdict('C1')]})
    return {summary:'独立假设有待验证',selected:['C1']}
  })
  const run=marketRun()
  const first=await done('marketJobs',(await api('market/run',run)).id)
  assert.equal(first.created,1,first.error)
  const seed=db.all('marketPoints')[0]
  const follow={...run,request:{...run.request,mode:'自定义研究',focus:'寻找相关购号决定的独立证据',seedId:seed.id}}
  const second=await done('marketJobs',(await api('market/run',follow)).id)
  assert.equal(second.status,'done',second.error)
  assert.deepEqual(reads,[link])
  const third=await done('marketJobs',(await api('market/run',{...run,request:{...run.request,includeHypotheses:true}})).id)
  assert.equal(third.status,'done',third.error+' '+JSON.stringify(third.trace?.skipped))
  assert.equal(third.hypotheses,1)
  const point=db.all('marketPoints').find(p=>p.origin==='AI 假设')
  assert.equal(point?.confidence,'待验证')
  assert.equal(point?.sources.length,0)
  const memory=memoryTools(db,'market')
  const query=async(name:string,args:object)=>await memory.tools.find(tool=>tool.name===name)!.call(args) as
    {total:number;nextOffset:number|null;items:{title:string;excerpt?:string}[]}
  const page1=await query('history',{limit:1}),page2=await query('history',{limit:1,offset:page1.nextOffset})
  assert.equal(page1.total,2)
  assert.notEqual(page1.items[0].title,page2.items[0].title)
  assert.equal(page2.nextOffset,null)
  assert.ok((await query('source_history',{query:'商会'})).items.some(s=>s.excerpt===direct))
  assert.equal((await query('research_log',{})).total,3)
  assert.equal((await query('feedback',{})).total,2)
})

test('工具只读当前活跃库存，历史资料脱敏，查询过的对照商品变化后不再接受旧结果',async t=>{
  const {db}=await workbench(t,async()=>none)
  db.put('assets',{...sample,id:'out',state:'out',title:'13988888888'})
  db.put('assets',{...sample,id:'two',title:'13655555555'})
  const agent=db.need('agents','product-planner')
  db.put('agents',{...agent,instructions:'请勿提供 '+sample.title+' '+mockKey+' test@example.org'})
  const reader=memoryTools(db,'product')
  const run=(name:string)=>reader.tools.find(x=>x.name===name)!.call({})
  assert.ok(!reader.tools.some(x=>x.name==='source_history'))
  const rows=await run('inventory') as {total:number}
  assert.equal(rows.total,2)
  const content=JSON.stringify([await run('knowledge'),rows,await run('coverage')])
  for(const v of [sample.title,'13655555555',mockKey,'test@example.org'])assert.ok(!content.includes(v))
  reader.verify()
  db.put('assets',{...db.need('assets','two'),state:'out',updatedAt:5})
  assert.throws(reader.verify,/出库/)
})

test('商品部按五维分组浏览、关联单品历史并识别对照组新增成员',async t=>{
  const {api,db,product,done}=await workbench(t,async task=>{
    await callTool(task,'submit_study',study)
    return {summary:'已核对商品',selected:['S1']}
  })
  const job=await done('productJobs',(await api('research/run',product())).id)
  assert.equal(job.status,'done',job.error)
  const other={...sample,id:'two',title:'13966666666',price:7200000}
  db.put('assets',other)
  const memory=memoryTools(db,'product')
  const call=(name:string,args:object={})=>memory.tools.find(v=>v.name===name)!.call(args)
  await assert.rejects(call('inventory',{group:'G99'}),/分组/)
  const groups=await call('inventory_groups',{limit:12}) as {items:{kind:string;name:string;code:string;count:number;unstudied:number;priceYuan:{median:number}}[]}
  assert.equal(new Set(groups.items.map(x=>x.kind)).size,5)
  const g=groups.items.find(x=>x.name==='5A')!
  assert.deepEqual([g.count,g.unstudied,g.priceYuan.median],[2,1,80000])
  const stocks=await call('inventory',{group:g.code,leastStudied:true}) as {items:{ref:string;historyCount:number}[]}
  assert.deepEqual(stocks.items.map(v=>v.historyCount),[0,1])
  const [cold,used]=stocks.items
  assert.equal((await call('history',{stock:cold.ref}) as {total:number}).total,0)
  assert.equal((await call('history',{stock:used.ref}) as {total:number}).total,1)
  for(const value of [sample.title,other.title,sample.origin.file])assert.ok(!JSON.stringify([groups,stocks]).includes(value))
  assert.ok(!memoryTools(db,'market').tools.some(x=>x.name==='inventory_groups'))
  memory.verify()
  db.put('assets',{...other,id:'three',title:'13977777777'})
  assert.throws(memory.verify,/对照分组/)
})

test('授权浏览器默认关闭，启用后只向联网研究提供名单内本轮来源',async t=>{
  const env={...mockEnv,JHB_BROWSER_HOSTS:'public.example.cn',JHB_BROWSER_PATH:process.execPath}
  assert.equal(browserAccess({}).enabled,false)
  const browser=browserAccess(env)
  assert.ok(browser.enabled)
  assert.ok(browser.accepts('https://public.example.cn/story'))
  for(const url of ['http://public.example.cn/story','https://public.example.cn:8443/story','https://other.example.cn/',
    'https://u@public.example.cn/','https://sub.public.example.cn/','https://127.0.0.1/'])assert.equal(browser.accepts(url),false)
  const {api,product,ideaRun,marketRun,done,status}=await workbench(t,async task=>{
    const present=task.tools.some(t=>t.name==='browser_read')
    assert.equal(present,task.department==='market')
    if(present){
      await assert.rejects(callTool(task,'browser_read',{id:'R1'}),/来源/)
      await callTool(task,'web_search',{query:'靓号购买建议'})
      await assert.rejects(callTool(task,'browser_read',{id:'R1'}),/未授权/)
      assert.equal(task.job.reads,0)
      assert.equal(task.job.estimate,.005)
    }
    return none
  },env)
  assert.ok(status.browser)
  const rows=[await done('productJobs',(await api('research/run',product())).id),
    await done('ideaJobs',(await api('ideas/run',ideaRun())).id),await done('marketJobs',(await api('market/run',marketRun())).id)]
  for(const job of rows)assert.equal(job.status,'done',job.error)
})

test('市场部从独立来源深化旧题，保留原卡、人工评分和收藏，重复原文不再次入库',async t=>{
  let phase=0
  const {api,db,marketRun,done}=await workbench(t,async task=>{
    await callTool(task,'web_search',{query:'靓号购买故事'})
    await callTool(task,'web_fetch',{id:'R1'})
    const draft=await callTool(task,'propose_demand',demand()) as {prior:{code:string}[]}
    const row=verdict('C1',['W1-1'])
    if(phase++){
      assert.equal(draft.prior[0].code,'H1')
      Object.assign(row,{kind:'深化已有需求',target:'H1',reason:'同一顾虑取得新的独立买家表达'})
    }
    const result=await callTool(task,'review_demands',{reviews:[row]}) as {accepted:string[]}
    return {summary:'按实际正文进行复核',selected:result.accepted}
  })
  const blank=marketRun()
  const first=await done('marketJobs',(await api('market/run',blank)).id)
  assert.equal(first.created,1,first.error)
  const [original]=db.all('marketPoints')
  const source={...original.sources[0],url:'https://other.example.cn/p',title:'买家案例',
    quote:'企业客户说，他一直想换个更容易记住的商务手机号，过去只用随机分配的号码。'}
  const ratings=original.ratings.map(r=>({...r,points:68,reason:'保留此前的人工判断'}))
  const initial={...original,ratings,adjusted:true,starredBy:[first.creator],sources:[source],updatedAt:original.updatedAt+1}
  db.put('marketPoints',initial)
  const run={...blank,request:{...blank.request,mode:'自定义研究',seedId:initial.id,focus:'查找同一问题的不同买家经历'}}
  const second=await done('marketJobs',(await api('market/run',run)).id)
  assert.equal(second.status,'done',second.error)
  assert.deepEqual([second.created,second.merged],[0,1])
  const updated=db.need('marketPoints',initial.id)
  assert.equal(updated.sources.length,2)
  assert.deepEqual(updated.ratings,ratings)
  assert.deepEqual(updated.starredBy,initial.starredBy)
  const repeated={...run,previousId:second.id,request:{...run.request,seedId:''}}
  const third=await done('marketJobs',(await api('market/run',repeated)).id)
  assert.equal(third.status,'done',third.error)
  assert.deepEqual([third.created,third.merged,third.duplicates],[0,0,1])
  assert.equal(db.all('marketPoints').length,1)
  assert.deepEqual(db.need('marketPoints',initial.id),updated)
})

test('市场自主研究拦截近期换序检索且不收费，手动重试可以重新查证',async t=>{
  let phase=0
  const original='广东 靓号 商会 选择',reordered='商会 选择 广东 靓号'
  const {api,done,searches,marketRun}=await workbench(t,async task=>{
    phase++
    if(phase===2){
      await assert.rejects(callTool(task,'web_search',{query:reordered}),/近期自主研究/)
      return none
    }
    await callTool(task,'web_search',{query:phase===1?original:reordered})
    await assert.rejects(callTool(task,'web_search',{query:'靓号 广东 商会 选择'}),/本轮已查过/)
    return none
  })
  const run=marketRun()
  const start=async(previousId?:string)=>done('marketJobs',(await api('market/run',{...run,previousId})).id)
  const one=await start(),two=await start(),retry=await start(one.id)
  for(const job of [one,two,retry])assert.equal(job.status,'done',job.error)
  assert.deepEqual(searches,[original,reordered])
  assert.deepEqual([one.searches,two.searches,retry.searches],[1,0,1])
  assert.deepEqual([one.estimate,two.estimate,retry.estimate],[.005,0,.005])
})

test('外部灵感供给在选定模式后才开放检索，带回写作方法并过滤近期同方向来源',async t=>{
  let round=0
  const {api,ideaRun,done,reads}=await workbench(t,async task=>{
    round++
    await assert.rejects(callTool(task,'web_search',{query:'靓号同行研究'}),/不授权联网/)
    const brief=await callTool(task,'choose_strategy',{strategy:'外部灵感研究',picks:[],web:'同行研究',
      focus:'分析选号平台上的商务用号分类',reason:'分析同类选品的独特玩法'}) as {检索建议:string;规则:string}
    assert.match(brief.检索建议,/选号平台/)
    assert.match(brief.规则,/迁移|转化/)
    const page=await callTool(task,'web_search',{query:'广东商会手机靓号圈层选择'}) as {results:{status:string}[]}
    if(round===1)await callTool(task,'web_fetch',{id:'R1'})
    else{
      assert.equal(page.results[0].status,'上次研究已读')
      await assert.rejects(callTool(task,'web_fetch',{id:'R1'}),/来源/)
    }
    return none
  })
  const run={...ideaRun(),supply:{...defaultSupply(),refill:false,strategies:['外部灵感研究']}}
  for(let n=0;n<2;n++){
    const job=await done('ideaJobs',(await api('ideas/run',run)).id)
    assert.equal(job.status,'done',job.error)
    assert.equal(job.request.mode,'同行研究')
    assert.equal(job.supply?.round,n+1)
  }
  assert.deepEqual(reads,[link])
})

test('创意正文仅在选定并通过事务复查后保存，未选和失败记录不留候选正文',async t=>{
  let phase=0
  const {api,db,ideaRun,done}=await workbench(t,async task=>{
    phase++
    const proposal=await callTool(task,'propose_idea',idea) as {code:string}
    await callTool(task,'review_idea',{...ideaReview,code:proposal.code})
    const running=db.all('ideaJobs')[0]
    assert.equal(running.status,'running')
    assert.equal(running.trace?.candidates,undefined)
    assert.ok(!JSON.stringify(running).includes(idea.description))
    return {summary:'审核已完成',selected:phase===1?[]:[phase===2?'I8':proposal.code]}
  })
  const run=async()=>done('ideaJobs',(await api('ideas/run',ideaRun())).id)
  const skipped=await run(),failed=await run(),saved=await run()
  assert.equal(skipped.status,'done',skipped.error)
  assert.equal(failed.status,'failed')
  for(const job of [skipped,failed])assert.ok(!JSON.stringify(job).includes(idea.description))
  assert.ok(skipped.trace?.skipped.length)
  assert.equal(saved.status,'done',saved.error)
  assert.equal(saved.trace?.candidates?.[0].description,idea.description)
  assert.equal(saved.resultIds.length,1)
  assert.equal(db.all('assets').filter(a=>a.kind==='idea').length,1)
})

test('商品重复营销点按零新增结束，不再创建空档案',async t=>{
  const {api,db,product,done}=await workbench(t,async task=>{
    await callTool(task,'submit_study',study)
    return {summary:'本轮已核对',selected:['S1']}
  })
  const run=async()=>done('productJobs',(await api('research/run',product())).id)
  const first=await run(),same=await run()
  assert.equal(first.status,'done',first.error)
  assert.equal(same.status,'done',same.error)
  assert.deepEqual([first.count,same.count],[1,0])
  assert.equal(same.studyId,undefined)
  assert.equal(db.all('studies').length,1)
})

test('分组和手选对比沿用 F 事实及独立档案，反向对比不重复保存',async t=>{
  const {api,db,product,done}=await workbench(t,async task=>{
    const answer={...study,points:[{...study.points[0],ref:'F2'}]}
    await assert.rejects(callTool(task,'submit_study',{...answer,points:[{...study.points[0],ref:'F99'}]}),/可核验/)
    await callTool(task,'submit_study',answer)
    return {summary:'已核对结构与等级',selected:['S1']}
  })
  db.put('assets',{...sample,id:'two',title:'13001366666',price:7900000})
  const start=async(target:object)=>done('productJobs',(await api('research/run',{...product(),target})).id)
  const group=await start({mode:'group',id:'area/湖南/长沙'})
  const compare=await start({mode:'compare',ids:['one','two']})
  const reverse=await start({mode:'compare',ids:['two','one']})
  for(const job of [group,compare,reverse])assert.equal(job.status,'done',job.error)
  assert.deepEqual([group.count,compare.count,reverse.count],[1,1,0])
  assert.deepEqual(db.all('studies').map(v=>v.target.mode).sort(),['compare','group'])
  for(const x of db.all('studies')){
    assert.equal(x.points[0].ref,'F2')
    assert.deepEqual(x.members.slice().sort(),['one','two'])
  }
})

test('同一原稿多份改写按 I 编号选择，仅标题不动正文，人工采用后才更新并保留旧版',async t=>{
  const titles=['开业那年，值得你为它换个手机号吗？','选手机号，创业年份还是醒目的连号？']
  let first=true
  const {api,db,ideaRun,done}=await workbench(t,async task=>{
    if(first){
      first=false
      await callTool(task,'propose_idea',idea)
      await callTool(task,'review_idea',{...ideaReview,code:'I1'})
      return {summary:'已核验原文',selected:['I1']}
    }
    for(const [i,title] of titles.entries()){
      const row=await callTool(task,'propose_revision',{title,description:'本次仅要求修改标题，不应采用这段正文。',brief:idea.brief}) as {code:string}
      assert.equal(row.code,'I'+(i+1))
      await callTool(task,'review_idea',{...ideaReview,code:row.code})
    }
    return {summary:'保留第二份标题',selected:['I2']}
  })
  const run=ideaRun()
  const source=await done('ideaJobs',(await api('ideas/run',run)).id)
  const item=db.need('assets',source.resultIds[0])
  const request={...run.request,mode:'营销改写',part:'仅标题',seedId:item.id}
  const job=await done('ideaJobs',(await api('ideas/run',{paid:true,request})).id)
  assert.equal(job.status,'done',job.error)
  assert.equal(job.revision?.title,titles[1])
  assert.equal(job.revision?.description,item.description)
  assert.deepEqual(job.trace?.candidates?.map(r=>r.title),[titles[1]])
  assert.equal(job.resultIds.length,0)
  assert.deepEqual(db.need('assets',item.id),item)
  await api('do/applyIdeaRevision',{id:item.id,updatedAt:item.updatedAt,jobId:job.id})
  const selected=db.need('assets',item.id)
  assert.equal(selected.title,titles[1])
  assert.equal(selected.description,item.description)
  assert.equal(selected.creative?.versions?.[0].title,item.title)
  assert.equal(db.all('assets').filter(a=>a.kind==='idea').length,1)
})

test('同批先提假设再以原文补证，最终选择顺序颠倒仍正确合并',async t=>{
  const {api,db,marketRun,done}=await workbench(t,async task=>{
    await callTool(task,'propose_demand',{...demand(),discovery:'潜在推理',evidence:[]})
    await callTool(task,'web_search',{query:'买家 靓号 商会 认同'})
    await callTool(task,'web_fetch',{id:'R1'})
    await callTool(task,'propose_demand',demand())
    const review={...verdict('C2',['W1-1']),kind:'深化已有需求',target:'C1',reason:'为同批假设补充直接买家原文'}
    const result=await callTool(task,'review_demands',{reviews:[verdict('C1'),review]}) as {accepted:string[]}
    assert.deepEqual(result.accepted,['C1','C2'])
    return {summary:'同一选择取得了买家表达',selected:['C2','C1']}
  })
  const run=marketRun()
  const row=await done('marketJobs',(await api('market/run',{...run,request:{...run.request,includeHypotheses:true}})).id)
  assert.equal(row.status,'done',row.error+' '+JSON.stringify(row.trace?.skipped))
  assert.equal(row.created,1)
  assert.equal(db.all('marketPoints').length,1)
  const point=db.all('marketPoints')[0]
  assert.equal(point.sources[0]?.quote,direct)
  assert.equal(point.origin,'AI 联网研究')
  assert.equal(row.hypotheses,0)
  assert.equal(row.trace?.saved[0].hypothesis,false)
  assert.deepEqual(row.trace?.saved[0].refs,['W1-1'])
  assert.equal(row.trace?.saved[0].confidence,point.confidence)
})
