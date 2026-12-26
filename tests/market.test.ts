import {test} from 'node:test'
import type {TestContext} from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join,resolve,basename,dirname} from 'node:path'
import {setTimeout as wait} from 'node:timers/promises'
import {blankMarketRequest,customerChecks,decisionCheck,emptyMarketFields,factors,marketBusiness,marketCheck,marketDirections,marketLimits,allowHypotheses,marketMode,marketPrompt,marketTitle,previousMarketPrompt,marketScore,marketTaxonomy,requestCheck,sourceCount} from '../shared/market.ts'
import {blankAsset,dayKey,DAY} from '../shared/model.ts'
import type {State} from '../shared/model.ts'
import {nextMarketRun} from '../shared/marketDaily.ts'
import type {MarketRequest,MarketSource} from '../shared/market.ts'
import {Store} from '../server/database.ts'
import type {IdeaTools} from '../server/ideaTools.ts'
import {cloudTools} from '../server/ideaTools.ts'
import {createCompany} from '../server/seed.ts'
import {act,snapshot} from '../server/service.ts'
import {marketRunner} from '../server/marketRunner.ts'
import {assess,combineSources,matchMarket,webChannel} from '../server/marketEvidence.ts'
import {marketConfig,marketExclusions,visibleMarketJob} from '../server/marketService.ts'
import {customerIssue,marketContentIssue} from '../shared/customerPolicy.ts'
import {defaultKnowledge} from '../shared/enterprise.ts'
import {marketBackground,marketExcerpt} from '../server/marketResearch.ts'
import {marketRecommendation} from '../shared/market.ts'
import {coverageMemory,recallIndex} from '../server/marketMemory.ts'
import {upgradeMarketLibrary} from '../server/marketUpgrade.ts'
import {researchPriorities,researchStep,serviceRequested,highValueBlocker,upgradeTopic} from '../server/marketStrategy.ts'
import {priorMarketDefault,upgradeMarketTeam} from '../server/organization.ts'
import {createApp} from '../server/http.ts'
import {createKeyStore} from '../server/ideaWebKeys.ts'

function scratch(){
  const dir=mkdtempSync(join(tmpdir(),'mh-market-'))
  return {dir,remove(){
    assert.equal(dirname(resolve(dir)),resolve(tmpdir()))
    assert.match(basename(dir),/^mh-market-/)
    rmSync(dir,{recursive:true,force:true,maxRetries:3})
  }}
}
const direct='我在商会发现同行不少人用连号，想买一个广东移动五连号当商务手机号，值得为这个形象加钱吗？'
const second='几位生意伙伴都用容易记的靓号，我也想给自己换个五连号，又担心别人觉得我刻意炫耀怎么办？'
const url='https://questions.example.cn/number'
const ratings=(points:number)=>Array.from({length:6},(_,i)=>({points,reason:'维度 '+i+' 判断理由'}))
const fields=(title='身边同行都用连号，我也该换个商务手机号吗？')=>({
  ...emptyMarketFields('圈层与社会认同'),title,topic:'同行参照',audience:'企业经营者',
  need:'考虑是否为商务形象换一个容易辨识的手机靓号',scene:'商会聚餐时发现同行在用连号',pain:'不确定同行的选择是否值得效仿',
  voice:'大家一报号码就被记住了，我要不要也换个好记的？',decision:'同伴示范让原本无意换号的经营者开始考虑为商务形象付费。',
  cause:'希望自己的联系方式也容易被记住',fit:'与中高端商务手机号码购买有关',next:'核对促成购买与放弃购买的实际案例'
})
const proposal=(title?:string)=>({...fields(title),discovery:'直接发现',stage:'比较',region:'广东',levels:['5A'],carriers:['移动'],
  same:0,ratings:ratings(86),evidence:[{ref:'W1-1',channel:'公开问答',type:'直接需求',reason:'客户明确询问是否应在看到同行使用靓号之后换号。'}]})
const answer=(result:unknown)=>({result,input:150,output:40})
const lens={customer:'成熟企业经营者',capacity:'数万元',motive:'同行参照',phase:'比较',trigger:'商会活动',scene:'商务社交',method:'买家访谈'}
const verdict=(code:string,refs:string[]=[])=>({code,kind:'新增核心需求',target:'',valid:true,novelty:85,usability:79,reason:'新的决策依据',
  evidence:refs.map(ref=>({ref,relation:'直接支持',fresh:true,reason:'买家描述具体选择和担忧'}))})
type Call=Parameters<IdeaTools['generate']>[0]
async function done(db:Store,id:string){
  for(let i=0;i<250;i++){
    const job=db.need('marketJobs',id)
    if(!['running','queued'].includes(job.status))return job
    await wait(8)
  }
  throw new Error('研究超时')
}
function mockReviews(call:Call){
  const {候选,历史}=call.input as {候选:{code:string;title:string;引文:{ref:string}[]}[];历史:{code:string;title:string}[]}
  return {reviews:候选.map((v,i)=>{
    const matched=[...历史,...候选.slice(0,i)].find(r=>marketTitle(r.title)===v.title)
    return {...verdict(v.code,v.引文.map(e=>e.ref)),...matched?{target:matched.code,kind:v.引文.length?'深化已有需求':'重复跳过'}:{}}
  })}
}
function fixture(t:TestContext){
  const {dir,remove}=scratch(),db=new Store('company',dir)
  const owner=createCompany(db,{account:'test-market',name:'市场研究测试',password:'temporary-test'})
  const admin={member:owner,view:'admin' as const,key:'test'}
  const staff={...admin,view:'staff' as const}
  const calls:Call[]=[],searched:string[]=[],fetched:string[]=[]
  const tools:IdeaTools={
    model:'测试研究模型',ready:async()=>{},
    generate:async call=>{
      calls.push(call)
      if(call.purpose==='plan')return answer({lens,angle:'圈层与社会认同',direction:'研究商会同行的号码选择会否影响购号意愿',query:'广东靓号圈层认同 '+calls.filter(c=>c.purpose==='plan').length})
      if(call.purpose==='select')return answer({picks:[1]})
      if(call.purpose==='review')return answer(mockReviews(call))
      if(call.purpose==='demand')return answer({demands:[proposal()],summary:'客户受同行影响考虑更换靓号。'})
      throw Error('错误的研究模式')
    },
    search:async query=>{
      searched.push(query)
      return [{title:'商会同行都在用靓号',url:url+'?utm_source=test',snippet:'仅在摘要出现的内容',publishedAt:dayKey(Date.now())}]
    },
    fetch:async link=>{fetched.push(link);return direct}
  }
  const runner=marketRunner([db],{hasWeb:()=>true,resolveTools:()=>tools})
  const action=(name:string,data:unknown,who:typeof admin|typeof staff=admin)=>db.write(()=>act(db,who,name,data)) as {id:string}
  // Most evidence cases opt out of hypotheses.
  const start=(patch:Partial<MarketRequest>={},previousId?:string)=>runner.start(db,admin,{request:{...blankMarketRequest(),depth:'快速',includeHypotheses:false,...patch},paid:true,previousId}).id
  const run=(patch:Partial<MarketRequest>={},previousId?:string)=>done(db,start(patch,previousId))
  t.after(()=>{runner.close();db.close();remove()})
  return {db,dir,tools,admin,staff,runner,calls,searched,fetched,action,run,start}
}
test('市场需求的六项权重、边界和待验证假设分开展示',()=>{
  assert.equal(marketTaxonomy.length,9)
  assert.deepEqual(marketDirections.map(d=>d.weight),[15,15,15,15,15,8,5,5,7])
  assert.deepEqual(marketDirections.map(d=>d.priority),[...'SSSSSAAAS'])
  assert.deepEqual(factors.map(f=>f[1]),[20,20,20,15,15,10])
  assert.equal(marketDirections.slice(0,5).reduce((sum,d)=>sum+d.weight,0),75)
  for(const [score,grade] of [[100,'S'],[90,'S'],[89,'A'],[80,'A'],[79,'B'],[70,'B'],[69,'C'],[60,'C'],[59,'D'],[0,'D']]){
    assert.deepEqual(marketScore(ratings(Number(score))),{score,grade})
  }
  const weighted=[100,80,50,20,60,30].map(points=>({points,reason:''}))
  assert.deepEqual(marketScore(weighted),{score:61,grade:'C'})
  assert.deepEqual(marketScore(weighted,true),{score:64,grade:'C'})
  assert.equal(marketScore([]),null)
  assert.deepEqual(assess([]),{confidence:'待验证',type:'潜在需求'})
})
test('六类自检跟随终端买家、预算与用途变化，商务圈里的同行不等于靓号渠道商',()=>{
  assert.equal(customerChecks.length,6)
  for(const [audience,question] of customerChecks)assert.deepEqual(marketCheck({audience}),{customer:audience,question})
  assert.deepEqual(requestCheck(blankMarketRequest()),{customer:'',question:decisionCheck})
  assert.match(marketCheck({audience:'创业者'}).question,/一两万元/)
  assert.match(marketCheck({focus:'中小企业主在商会看到同行用靓号，会不会跟着换？'}).question,/一两万元/)
  assert.match(marketCheck({audience:'创业者',focus:'同行代卖的靓号能买吗？'}).question,/一两万元/)
  assert.match(marketCheck({audience:'企业经营者',title:'现有五连号换六连号值得吗？'}).question,/追加预算/)
  assert.match(marketCheck({audience:'企业主',focus:'公司十周年想选一个有纪念意义的号码'}).question,/礼赠或纪念/)
  assert.equal(marketCheck({focus:'同行采购靓号时怎么判断代卖条件？'}).customer,'')
  assert.doesNotMatch(JSON.stringify(customerChecks),/渠道|采购|代卖/)
  assert.doesNotMatch(marketCheck({focus:'靓号商务名片让人印象更好吗？'}).question,/采购/)
  assert.match(marketCheck({audience:'成熟企业经营者',max:20000}).question,/给定预算/)
  assert.match(marketCheck({audience:'购号预算 8 万元的中小企业主'}).question,/给定预算/)
  assert.match(marketCheck({audience:'高端企业客户',focus:'预算为20000，哪些因素会影响换号？'}).question,/给定预算/)
  assert.match(marketCheck({audience:'创业者',focus:'在常住人口 3 万人的小镇开店，同行在用靓号'}).question,/一两万元/)
  assert.doesNotMatch(marketCheck({audience:'高端企业客户',focus:'只看预算 2 万元左右的换号'}).question,/几十万元/)
  assert.equal(marketCheck({min:500000}).customer,'')
  assert.equal(marketCheck({categories:['高端号码进阶与升级']}).customer,'已有靓号客户')
  assert.doesNotMatch(marketPrompt,/30\s*万元|高客单价消费研究员/)
})

test('不接受渠道商作为营销对象，代卖作为供货条件不影响终端客户入库',t=>{
  const {db,action,staff}=fixture(t)
  const f=fields('这个连号值得拿吗？')
  assert.throws(()=>action('marketSave',{fields:{...f,audience:'同行及渠道商'}}),/终端买家/)
  assert.throws(()=>action('marketSave',{fields:{...f,voice:'客户还在犹豫，我要先垫钱拿货吗？'}},staff),/终端买家/)
  const {id}=action('marketSave',{fields:{...f,fit:'可通过同行资源代卖承接这位买家的需求。'}})
  const old=db.need('marketPoints',id)
  assert.throws(()=>action('marketSave',{...old,fields:{...old,audience:'靓号经销商'}}),/终端买家/)
  assert.deepEqual(db.need('marketPoints',id),old)
})

test('升级原有研究员的默认口径，保留自定义设置和历史任务。编辑非评分内容不改变旧评分',async t=>{
  const {db,run,action}=fixture(t)
  const j=await run(),[p]=db.all('marketPoints')
  const agent=db.need('agents','insight-planner'),skill=db.all('skills').find(s=>s.title==='客户需求分析')!
  db.put('agents',{...agent,instructions:priorMarketDefault})
  db.put('skills',{...skill,enabled:false,version:2,details:'自定技能保留'})
  const old={...p}
  delete old.scoring
  delete old.decisionQuestion
  db.put('marketPoints',old)
  upgradeMarketTeam(db,Date.now())
  const revision=db.version
  upgradeMarketTeam(db,Date.now()+1)
  assert.equal(db.version,revision)
  assert.equal(db.need('agents',agent.id).instructions,marketPrompt)
  assert.equal(db.need('skills',skill.id).details,'自定技能保留')
  assert.equal(db.need('skills',skill.id).enabled,false)
  assert.deepEqual(db.need('marketJobs',j.id),j)
  assert.deepEqual(db.need('marketPoints',p.id),old)
  action('marketSave',{...old,fields:{...old,pain:'业务调整期间不方便换号'}})
  const edited=db.need('marketPoints',p.id)
  assert.equal(edited.scoring,undefined)
  assert.deepEqual(edited.ratings,old.ratings)
  action('marketSave',{...edited,fields:{...edited,ratings:ratings(84)}})
  assert.equal(db.need('marketPoints',p.id).scoring,'分客群')
})

test('原文中提取具体问题，电话号码、登录页、仅有无关内容不可作为依据',()=>{
  const text=marketExcerpt('<script>恶意内容不应出现</script>\n'+direct+'\n手机号 13912345678','广东靓号')
  assert.ok(text.includes('商会'))
  assert.doesNotMatch(text,/13912345678|恶意内容/)
  assert.equal(marketExcerpt('手机靓号\n请先登录处理二次验证，平台需要验证码','靓号'),'')
  assert.equal(marketExcerpt('企业负责人请问可以申请办理流量卡吗？我是想买流量卡。','靓号'),'')
  assert.equal(marketExcerpt('','靓号'),'')
  assert.equal(marketExcerpt('五连号可以过户吗？','过户'),'五连号可以过户吗？')
  assert.equal(marketExcerpt('<h2>手机靓号商城</h2><div>按预算筛选</div><li>1万以下</li><li>3至5万</li><div>号码类型</div><li>尾号五连</li>','价格'),
    '手机靓号商城 按预算筛选 1万以下 3至5万 号码类型 尾号五连')
})
test('单条咨询、多个独立客户、商家、转载和人工咨询的证据评级',()=>{
  const a:MarketSource={title:'问答原贴',url,channel:'公开问答',quote:direct,type:'直接需求',published:'',accessed:1,jobId:'j',reason:''}
  const b={...a,title:'外地换号顾虑',url:'https://other.example.net/1',quote:second}
  assert.equal(assess([a]).confidence,'中')
  assert.equal(assess([a,b]).confidence,'高')
  assert.equal(assess([a,{...b,quote:direct+'谢谢！'}]).confidence,'中')
  assert.equal(combineSources([a],[{...b,quote:direct}]).length,1)
  assert.equal(assess([{...a,type:'间接需求'}]).confidence,'低')
  assert.equal(assess([{...a,type:'间接需求'},{...b,type:'间接需求'}]).confidence,'中')
  assert.equal(assess([{...a,channel:'企业真实咨询',jobId:''}]).confidence,'高')
  assert.equal(assess([{...a,type:'潜在需求'}]).confidence,'待验证')
  assert.equal(assess([{...a,type:'事件驱动需求',quote:'近日法院在公开平台拍出尾号五连的手机靓号。'},
    {...b,type:'事件驱动需求',quote:'此次手机号码的拍卖吸引部分竞买人报名竞价。'}]).confidence,'低')
})
test('市场研究通过正式的 Flash 和 Harness 组件完成检索与阅读，网络层只使用测试响应',async t=>{
  const {db,admin}=fixture(t),requests:string[]=[]
  const fake='sk-'+'demo'.repeat(8),keys=createKeyStore(null)
  const automatic=marketRunner([db],{hasWeb:()=>keys.status().key,resolveTools:()=>cloudTools(keys)})
  t.after(()=>automatic.close())
  const replies=[{lens,angle:'圈层与社会认同',direction:'寻找受同行影响而换号的买家',query:'同行 靓号 购买意愿'},
    {picks:[1]},{demands:[proposal()],summary:'原文描述了同行示范对购买意愿的影响'},{reviews:[verdict('C1',['W1-1'])]}]
  t.mock.method(globalThis,'fetch',async(endpoint:string,init:RequestInit)=>{
    const path=new URL(endpoint).pathname
    assert.equal(new URL(endpoint).origin,'https://api.deepseek.com')
    assert.equal(init.redirect,'error')
    assert.equal(new Headers(init.headers).get('authorization'),'Bearer '+fake)
    requests.push(path)
    if(path==='/models')return Response.json({data:[{id:'deepseek-flash'}]})
    const raw=String(init.body),body=JSON.parse(raw)
    assert.ok(!raw.includes(fake))
    if(path==='/v1/tools/search'){
      assert.equal(body.query,'同行 靓号 购买意愿')
      assert.equal(body.need_content,false)
      return Response.json({results:[{title:'脱敏购号咨询',url,date:null,snippet:'仅为搜索摘要'}]})
    }
    if(path==='/v1/tools/fetch'){
      assert.equal(body.url,url)
      return Response.json({content:direct})
    }
    assert.equal(path,'/chat/completions')
    assert.equal(body.model,'deepseek-flash')
    if(replies.length<=2){
      assert.ok(raw.includes('W1-1')&&raw.includes(direct))
      assert.ok(!raw.includes('仅为搜索摘要'))
    }
    return Response.json({choices:[{message:{content:JSON.stringify(replies.shift())}}],usage:{prompt_tokens:345,completion_tokens:120}})
  })
  await keys.connect(fake,()=>{})
  const request={...blankMarketRequest(),depth:'快速',includeHypotheses:false}
  assert.throws(()=>automatic.start(db,admin,{request,paid:false}),/费用/)
  assert.deepEqual(requests,['/models'])
  const job=await done(db,automatic.start(db,admin,{request,paid:true}).id)
  assert.equal(job.status,'done',job.error)
  assert.equal(job.created,1)
  assert.equal(job.inputTokens,1380)
  assert.equal(job.outputTokens,480)
  assert.equal(job.trace?.pages[0].url,url)
  assert.equal(db.all('marketPoints')[0].sources[0].quote,direct)
  assert.equal(JSON.stringify(job).includes(fake),false)
  assert.deepEqual(requests,['/models','/chat/completions','/v1/tools/search','/chat/completions','/v1/tools/fetch','/chat/completions','/chat/completions'])
})
test('重新运行会复查原网址，正文变化后补充已有需求，未变的引文不重复写入',async t=>{
  const {db,run,tools,fetched}=fixture(t)
  const first=await run()
  const unchanged=await run({},first.id)
  assert.equal(unchanged.merged,0)
  assert.equal(unchanged.pages,1)
  tools.fetch=async link=>{fetched.push(link);return second}
  const changed=await run({},unchanged.id)
  assert.equal(changed.created,0)
  assert.equal(changed.merged,1)
  assert.deepEqual(fetched,[url,url,url])
  const [point]=db.all('marketPoints')
  assert.equal(point.sources.length,2)
  assert.equal(sourceCount(point),1)
  assert.equal(point.confidence,'中')
  assert.deepEqual(point.jobIds,[first.id,changed.id])
})
test('监管问答、运营商公告和媒体报道的法拍事件按实际发布者归类，旧记录也能显示正确来源',async t=>{
  const regulator='https://xzca.miit.gov.cn/zwgk/qa'
  assert.equal(webChannel(regulator,'运营商官网'),'监管部门官网')
  assert.equal(webChannel('https://www.10086.cn/info','公开问答'),'运营商官网')
  assert.equal(webChannel('https://news.ycwb.com/report','司法拍卖'),'新闻媒体')
  const {db,admin,run,tools}=fixture(t)
  tools.search=async()=>[{title:'关于最低消费的监管答复',url:regulator}]
  await run({channels:['监管部门官网'],focus:'核实靓号最低消费的监管答复'})
  const [p]=db.all('marketPoints')
  assert.equal(p.type,'潜在需求')
  assert.equal(p.sources[0].type,'间接需求')
  assert.equal(p.sources[0].channel,'监管部门官网')
  db.put('marketPoints',{...p,sources:[{...p.sources[0],channel:'运营商官网'}]})
  assert.equal(snapshot(db,admin,true).marketPoints[0].sources[0].channel,'监管部门官网')
  assert.equal(db.need('marketPoints',p.id).sources[0].channel,'运营商官网')
})
test('自主探索会参考近期真实检索词，包含未获得需求的方向',async t=>{
  const {tools,run,calls,db,searched}=fixture(t)
  tools.fetch=async()=> ''
  const first=await run()
  assert.equal(first.created,0)
  assert.deepEqual(marketBackground(db).context.recentSearches,[searched[0]])
  const next=await run()
  const lastPlan=calls.filter(c=>c.purpose==='plan').at(-1)!
  assert.ok(JSON.stringify(lastPlan.input).includes(searched[0]))
  assert.deepEqual(next.trace?.context?.recentSearches,[searched[0]])
})
test('商家筛选和月租预算不会被当成客户购号预算',async t=>{
  const {db,run,tools}=fixture(t)
  const generate=tools.generate
  tools.generate=(c,s)=>c.purpose==='demand'?Promise.resolve(answer({demands:[{...proposal(),band:'5–10 万元'}],summary:'提取预算'})):generate(c,s)
  tools.fetch=async()=> '手机靓号商城\n按预算筛选\n5万元\n10万元\n归属地\n广东\n号码等级\n5A'
  await run()
  assert.equal(db.all('marketPoints')[0].band,'')
  tools.fetch=async()=> '我想买手机靓号，月租预算300元，过户后能不能降档？'
  await run({focus:'对照靓号月租和客户购号预算'})
  assert.equal(db.all('marketPoints')[0].band,'')
  tools.fetch=async()=> '我想买手机靓号，购号预算8万元，能不能在过户之前查清低消？'
  await run({focus:'区分靓号低消与购号预算'})
  assert.equal(db.all('marketPoints')[0].band,'5–10 万元')
})
test('自主研究经由共用 Harness 规划、读原文、补查，经营信息脱敏，重启后可回看',async t=>{
  const {db,tools,run,calls,searched,fetched,dir,admin}=fixture(t)
  const item={...blankAsset('product'),title:'13912345678',carrier:'移动',category:'5A',region:'广东',description:'底价30000',price:9000000,rent:3100,
    id:'company-phone',creator:admin.member.id,createdAt:1,updatedAt:1}
  db.put('assets',item)
  db.put('assets',{...item,id:'inactive',title:'13999999999',price:10000,state:'paused'})
  const generate=tools.generate
  tools.generate=async(call,signal)=>{
    if(call.purpose!=='demand')return generate(call,signal)
    calls.push(call)
    const p=proposal()
    p.evidence.push({...p.evidence[0],ref:'W2-1'})
    return answer({demands:[p],summary:'两条独立提问中出现相似顾虑'})
  }
  tools.search=async q=>{
    searched.push(q)
    return searched.length===1?[{title:'生意伙伴都用五连号',url,html:'',snippet:'只见于摘要'}]:
      [{title:'老板为何选择容易记的电话号码',url:'https://buyers.example.net/help'}]
  }
  tools.fetch=async u=>{fetched.push(u);return u===url?direct:second}
  const job=await run({depth:'标准'})
  assert.equal(job.status,'done',job.error)
  assert.equal(job.created,1)
  assert.equal(job.pages,2)
  assert.equal(job.searches,2)
  assert.equal(job.inputTokens,900)
  assert.equal(job.outputTokens,240)
  assert.ok(job.estimate>0)
  assert.equal(fetched.length,2)
  assert.ok(calls.some(c=>c.purpose==='plan'&&JSON.stringify(c.input).includes('同行')))
  assert.doesNotMatch(JSON.stringify(calls),/13912345678|底价30000/)
  assert.match(job.trace!.context!.inventory,/在库手机号码 1 件.*90,000/)
  assert.doesNotMatch(JSON.stringify(calls.at(-1)?.input),/只见于摘要/)
  assert.ok(job.trace?.events.some(e=>e.step==='web_search'))
  assert.ok(job.trace?.events.some(e=>e.step==='web_fetch'))
  const point=db.all('marketPoints')[0]
  assert.deepEqual(point.sources.map(s=>s.quote),[direct,second])
  assert.equal(point.confidence,'高')
  assert.equal(point.type,'直接需求')
  assert.equal(point.band,'')
  assert.deepEqual(point.levels,['5A'])
  assert.equal(db.all('assets').length,2)
  assert.equal(db.all('plans').length,0)
  assert.equal(db.all('works').length,0)
  assert.equal(snapshot(db,admin,true).marketJobs[0].trace,undefined)
  const other=new Store('company',dir)
  try{
    assert.deepEqual(other.need('marketPoints',point.id),point)
    assert.deepEqual(other.need('marketJobs',job.id).trace,job.trace)
  }finally{other.close()}
})

test('指定条件参与规划，时间超限、无发布日期、普通电话卡和未选渠道均不作为依据',async t=>{
  const {db,tools,run,calls,fetched}=fixture(t)
  const base=tools.generate
  tools.generate=async(c,s)=>c.purpose==='demand'?answer({demands:[{...proposal(),category:'高价值交易安全与信任'}],summary:'审核来源'}):base(c,s)
  tools.search=async()=>[
    {url:url+'-old',title:'历史靓号咨询',publishedAt:dayKey(Date.now()-60*DAY)},
    {url:url+'-unknown',title:'无日期提问'},
    {url:url+'-card',title:'普通流量卡套餐办理',publishedAt:dayKey(Date.now())},
    {url,title:'广东合约提问',publishedAt:dayKey(Date.now())}]
  const job=await run({mode:'指定方向研究',categories:['高端号码进阶与升级','高价值交易安全与信任'],region:'广东',levels:['5A'],carriers:['移动'],audience:'企业经营者',
    min:30000,max:70000,channels:['消费者投诉'],range:'近7天',focus:'过户合约中的最低消费会影响高价成交吗？'})
  assert.equal(job.status,'done',job.error)
  assert.equal(job.created,0)
  assert.deepEqual(fetched,[url])
  assert.deepEqual(job.trace?.results.map(row=>row.status),['时间范围外','缺少发布日期','普通电话卡','已读 W1'])
  assert.equal(job.trace?.skipped.length,1)
  assert.match(JSON.stringify(calls[0].input),/企业经营者.*广东.*5A.*移动.*30000.*70000.*进阶与升级.*交易安全.*消费者投诉/)
  assert.equal(db.all('marketPoints').length,0)
})
test('商家陈述不作直接证据，同站的政策或报价不推断客户预算和地区',async t=>{
  const {db,tools,run}=fixture(t)
  tools.fetch=async()=> '手机靓号商城可以按尾号选择号码，点击购买后需要核实号码套餐的最低消费、过户规则与合约期限。'
  const job=await run({mode:'自定义研究',focus:'分析通信运营商如何描述手机号码的最低消费'})
  assert.equal(job.created,1,job.error)
  const p=db.all('marketPoints')[0]
  assert.equal(p.sources[0].channel,'行业网站')
  assert.equal(p.sources[0].type,'间接需求')
  assert.equal(p.discovery,'潜在推理')
  assert.equal(p.confidence,'待验证')
  assert.equal(p.band,'')
  assert.equal(p.region,'')
  assert.deepEqual(p.carriers,[])
  assert.deepEqual(p.levels,[])
  assert.equal(marketScore(p.ratings)?.grade,'A')
})
test('指定需求深入研究跳过原链接，合并补充证据，保留人工调整、收藏和忽略选择',async t=>{
  const {db,tools,run,action,admin}=fixture(t)
  const first=await run(),point=db.all('marketPoints')[0]
  const again=await run()
  assert.equal(again.created,0)
  assert.equal(again.merged,0)
  assert.equal(again.trace!.results[0].status,'上次研究已读')
  assert.equal(again.reads,0)
  action('marketFavorite',{id:point.id,wanted:true})
  action('marketSave',{id:point.id,updatedAt:point.updatedAt,fields:{...point,ratings:ratings(94),pain:'经营者核实过的具体顾虑'}})
  const next='https://feedback.example.net/second'
  tools.search=async()=>[{url,title:'已有网页'},{url:next,title:'另一个独立的靓号提问'}]
  tools.fetch=async()=>second
  const seed=await run({seedId:point.id,mode:'自定义研究',focus:'再找其他原始提问'},first.id)
  assert.equal(seed.previousId,first.id)
  assert.equal(seed.trace?.results[0].status,'上次研究已读')
  assert.equal(seed.created,0)
  assert.equal(seed.merged,1)
  const merged=db.need('marketPoints',point.id)
  assert.equal(merged.confidence,'高')
  assert.deepEqual(merged.sources.map(s=>s.url),[url,next])
  assert.deepEqual(merged.starredBy,[admin.member.id])
  assert.equal(merged.adjusted,true)
  assert.equal(marketScore(merged.ratings)?.score,94)
  assert.equal(merged.pain,'经营者核实过的具体顾虑')
  assert.deepEqual(merged.jobIds,[first.id,seed.id])
  action('marketIgnore',{...merged,ignored:true})
  const ignored=await run({},first.id)
  assert.match(ignored.trace!.skipped[0].reason,/忽略/)
  assert.equal(db.all('marketPoints').length,1)
  assert.equal(db.need('marketPoints',point.id).ignored,true)
  assert.equal(matchMarket([point],{...point,levels:['6A'],band:'5–10 万元',region:'北京',carriers:['电信']})?.id,point.id)
})
test('仅限原文时没有正文或模型返回零需求如实结束，网络失败和捏造来源单独报告',async t=>{
  const {db,run,tools,calls}=fixture(t)
  tools.fetch=async()=> ''
  const nothing=await run()
  assert.equal(nothing.status,'done')
  assert.equal(nothing.pages,0)
  assert.equal(nothing.created,0)
  assert.equal(calls.some(c=>c.purpose==='demand'),false)
  const generate=tools.generate
  tools.fetch=async()=>direct
  tools.generate=(call,s)=>call.purpose==='demand'?Promise.resolve(answer({demands:[],summary:'没有新的可核实购买问题。'})):generate(call,s)
  const empty=await run()
  assert.equal(empty.status,'done')
  assert.equal(empty.pages,1)
  assert.equal(empty.found,0)
  tools.generate=(call,s)=>call.purpose==='demand'?Promise.resolve(answer({demands:[{...proposal(),evidence:[{...proposal().evidence[0],ref:'W8-1'}]}],summary:''})):generate(call,s)
  const invented=await run()
  assert.equal(invented.status,'failed')
  assert.match(invented.error,/模型返回字段/)
  tools.generate=generate
  tools.fetch=async()=>{throw Error('HTTP 500')}
  const broken=await run()
  assert.equal(broken.status,'failed')
  assert.match(broken.error,/原文读取失败/)
  tools.search=async()=>{throw Error('HTTP 502')}
  const offline=await run()
  assert.equal(offline.status,'failed')
  assert.match(offline.error,/联网搜索失败/)
  assert.equal(db.all('marketPoints').length,0)
})
const leadIdeas=[
  ['公司要开分店，我要不要另办一个6A？','分店用号','成熟企业经营者','准备为新门店开通独立的商务电话'],
  ['新公司第一次印名片，值得换一个好记的手机号吗？','创业成立公司','初创公司负责人','第一次准备统一印制商务名片'],
  ['父亲退休，送一个有纪念意义的手机号合适吗？','家庭礼赠','礼赠客户','为父亲筹备退休礼物'],
  ['已有五连号，值得为喜欢的老号段再买一个手机号吗？','升级老号段','已有靓号客户','遇到喜欢的老号段'],
  ['客户习惯加微信，手机靓号还能帮我被记住吗？','价值认知','商务人士','在展会上主要靠微信认识新客户'],
  ['等不到心仪的手机号，我愿意接受什么替代组合？','替代选择','顶级号码爱好者','长期等待未找到理想排列']
].map(([title,topic,audience,scene])=>({...proposal(title),topic,audience,scene,need:title,
  decision:scene+'可能促使客户重新考虑手机号的价值。',next:'向该客群了解发生这一事件后是否开始询价，核实具体顾虑。'}))
test('线索标题离开列表也能说明是手机号，老记录显示补全，不改原文和手工标题',async t=>{
  const {db,admin,run,action}=fixture(t)
  const old=leadIdeas[0].title
  const full='公司要开分店，我要不要另办一个6A手机号？'
  assert.equal(marketTitle(old),full)
  for(const title of [full,'老号段的6A手机号值得买吗？','商务手机靓号有用吗？','换手机号码需要考虑什么？'])assert.equal(marketTitle(title),title)
  assert.equal(marketTitle('4A号升级到6A要多花多少钱？'),'4A号升级到6A手机号要多花多少钱？')
  assert.equal(marketTitle('买6a号还是留着原号？'),'买6A手机号还是留着原号？')
  assert.equal(marketTitle('本地五连号还是外地六连号？'),'手机靓号 · 本地五连号还是外地六连号？')
  const j=await run(),p=db.need('marketPoints',j.trace!.saved[0].id)
  db.put('marketPoints',{...p,title:old})
  const manual=action('marketSave',{fields:fields(old)})
  const view=snapshot(db,admin,true).marketPoints
  assert.equal(view.find(v=>v.id===manual.id)?.title,old)
  assert.equal(view.find(v=>v.id===p.id)?.title,full)
  assert.equal(db.need('marketPoints',p.id).title,old)
  assert.equal(db.need('marketPoints',p.id).sources[0].quote,direct)
  assert.equal(matchMarket([{...p,title:old}],{...p,title:full})?.id,p.id)
})
test('无原文也能提出六条深度假设，不能附上编造的原文、直接发现、地区、预算和可信度',async t=>{
  const {db,tools,run,admin,calls}=fixture(t),base=tools.generate
  tools.search=async()=>[]
  tools.generate=async(c,s)=>{
    if(c.purpose!=='hypothesis')return base(c,s)
    calls.push(c)
    return answer({hypotheses:leadIdeas.map(p=>({...p,confidence:'高',origin:'AI 联网研究',band:'100 万元以上',sources:[{url,quote:'假的'}]}))})
  }
  const j=await run({...blankMarketRequest(),depth:'深度'})
  assert.equal(j.status,'done',j.error)
  assert.deepEqual([j.created,j.found,j.hypotheses,j.merged,j.pending,j.pages,j.limit],[6,6,6,0,6,0,6])
  assert.equal(j.shortfall,undefined)
  assert.equal(calls.filter(c=>c.purpose==='hypothesis').length,1)
  assert.equal(calls.filter(c=>c.purpose==='demand').length,0)
  assert.ok(j.trace!.saved.every(v=>v.hypothesis&&!v.added&&!v.refs.length&&v.confidence==='待验证'&&v.title.includes('手机')))
  const points=db.all('marketPoints')
  assert.equal(points.length,6)
  for(const p of points){
    assert.equal(p.origin,'AI 假设')
    assert.equal(p.type,'潜在需求')
    assert.equal(p.discovery,'潜在推理')
    assert.equal(p.confidence,'待验证')
    assert.deepEqual(p.sources,[])
    assert.equal(p.band,'')
    assert.equal(p.region,'')
    assert.deepEqual(p.carriers,[])
    assert.ok(p.voice&&p.cause&&p.pain&&p.decision&&p.decisionQuestion&&p.next)
    assert.equal(p.ratings.length,6)
  }
  const branch=points.find(p=>p.title.includes('6A手机号'))!
  assert.deepEqual(branch.levels,['6A'])
  assert.match(branch.decisionQuestion!,/数万元/)
  assert.equal(snapshot(db,admin,true).marketJobs[0].hypotheses,6)
  assert.equal(db.all('works').length,0)
})
test('深度研究五条深化和一条新增时如实结束，不再次推演补齐',async t=>{
  const {db,tools,run,action}=fixture(t),base=tools.generate,asked:string[]=[]
  const old=['商务手机号能否代表公司形象？','老客户会不会因为换手机号而失联？','商务手机号在哪些场合能降低沟通成本？','常见手机号会不会影响我接待外宾？','刚签大单需要新手机号纪念吗？']
    .map(title=>({...proposal(title),need:title,topic:title}))
  for(const p of old)action('marketSave',{fields:{...p,ratings:[]}})
  const fresh=leadIdeas[5]
  tools.generate=async(c,s)=>{
    if(c.purpose==='demand')return answer({demands:[...old,fresh],summary:'六条候选'})
    if(c.purpose!=='hypothesis')return base(c,s)
    asked.push(c.purpose)
    return answer({hypotheses:[]})
  }
  const j=await run({depth:'深度',includeHypotheses:true})
  assert.equal(j.status,'done',j.error)
  assert.deepEqual(asked,[])
  assert.deepEqual([j.created,j.merged,j.hypotheses,j.core,j.scenarios],[1,5,0,1,0])
  assert.equal(j.trace!.saved.length,6)
  assert.equal(j.trace!.reviews?.length,6)
  assert.equal(j.trace!.skipped.length,0)
  assert.equal(db.all('marketPoints').length,6)
  assert.ok(j.trace!.saved.filter(x=>x.merged).every(x=>x.added===1&&x.refs[0]==='W1-1'))
})
test('显式限定原文、关闭补充或旧请求未传开关时，不会触发额外推演',async t=>{
  const {tools,run,calls}=fixture(t)
  tools.fetch=async()=>''
  assert.deepEqual((['快速','标准','深度'] as const).map(depth=>marketLimits[depth]),[2,4,6])
  for(const patch of [{includeHypotheses:true,focus:'只找真实买家访谈'},{includeHypotheses:true,focus:'只收录原文，不要 AI 假设'},{includeHypotheses:false},{includeHypotheses:undefined}]){
    const j=await run(patch)
    assert.equal(j.status,'done',j.error)
    assert.equal(j.created,0)
    assert.equal(j.limit,2)
    assert.equal(allowHypotheses(j.request),false)
  }
  assert.ok(!calls.some(c=>c.purpose==='hypothesis'))
})
test('推演不能只更换 6A 与 5A 或改写办号措辞，去重后保留一条也不再补齐',async t=>{
  const {db,tools,run,action}=fixture(t),base=tools.generate
  action('marketSave',{fields:{...leadIdeas[0],levels:['6A']}})
  tools.search=async()=>[]
  let passes=0
  tools.generate=async(c,s)=>{
    if(c.purpose!=='hypothesis')return base(c,s)
    passes++
    assert.ok(!JSON.stringify(c.input).includes('需新增'))
    return answer({hypotheses:[{...leadIdeas[0],title:'公司要开分店，我要不要再办一个5A手机号？',topic:'分店开业'},leadIdeas[3]]})
  }
  const j=await run({includeHypotheses:true})
  assert.equal(j.status,'done',j.error)
  assert.equal(passes,1)
  assert.match(j.trace!.skipped[0].reason,/重复/)
  assert.equal(j.created,1)
  assert.equal(db.all('marketPoints').filter(p=>p.title.includes('分店')).length,1)
})
test('文章转述“我碰到过一个创业者”不能当亲述，中文金额也须与本条引用原文一致',async t=>{
  const {db,tools,run}=fixture(t),base=tools.generate
  const quote='我还碰到过一个做传媒的创业者，跟客户口头报手机号时觉得别扭，想换个好记的。'
  tools.fetch=async()=>quote
  tools.generate=async(c,s)=>c.purpose==='demand'?answer({demands:[proposal('报手机号时总觉得别扭，要不要换号？'),
    proposal('花三万多买手机号，客户记住的是专业还是有钱？')],summary:'两条提问'}):base(c,s)
  const j=await run()
  assert.equal(j.status,'done',j.error)
  assert.equal(j.created,1)
  assert.match(j.trace!.skipped[0].reason,/原文未支持/)
  const [point]=db.all('marketPoints')
  assert.equal(point.discovery,'潜在推理')
  assert.equal(point.confidence,'待验证')
  assert.equal(point.sources[0].type,'间接需求')
  assert.equal(point.sources[0].quote,quote)
})
test('复核与推演均受预算、权限和停止控制。预算不足时保留原文记录，不写入未经复核的需求',async t=>{
  const {db,runner,tools,run,admin,start}=fixture(t),base=tools.generate
  let supplemental=0
  tools.generate=async(c,s)=>{
    if(c.purpose==='demand')return {...answer({demands:[proposal()],summary:'已取得一条原文'}),input:486000}
    if(c.purpose==='hypothesis')supplemental++
    return base(c,s)
  }
  const j=await run({includeHypotheses:true})
  assert.equal(j.status,'failed')
  assert.match(j.error,/预算/)
  assert.equal(j.trace?.pages[0].excerpt,direct)
  assert.equal(supplemental,0)
  assert.ok(j.estimate<j.request.budget)
  assert.equal(j.created,0)
  tools.fetch=async()=>''
  let enter!:()=>void,resume!:()=>void
  const waiting=new Promise<void>(resolve=>enter=resolve),barrier=new Promise<void>(resolve=>resume=resolve)
  tools.generate=async(c,s)=>{
    if(c.purpose==='hypothesis'){enter();await barrier;return answer({hypotheses:leadIdeas.slice(0,2)})}
    return base(c,s)
  }
  const id=start({includeHypotheses:true})
  await waiting
  runner.cancel(db,admin,id);resume()
  await wait(10)
  assert.equal(db.need('marketJobs',id).status,'cancelled')
  assert.equal(db.all('marketPoints').length,0)
})
test('推演不复活忽略项，不接受假引文和服务问题，过滤后如实结束',async t=>{
  const {db,tools,run,action}=fixture(t),base=tools.generate
  const saved=action('marketSave',{fields:leadIdeas[1]})
  const p=db.need('marketPoints',saved.id)
  action('marketIgnore',{id:p.id,updatedAt:p.updatedAt,ignored:true})
  tools.search=async()=>{throw Error('网络不可用')}
  let rounds=0
  tools.generate=async(c,s)=>{
    if(c.purpose!=='hypothesis')return base(c,s)
    rounds++
    return answer({hypotheses:[leadIdeas[1],{...leadIdeas[0],title:'6A手机号最低消费怎么抵扣？'},
      {...leadIdeas[1],decision:'据调查显示，98%的客户都想购买。'},leadIdeas[2]]})
  }
  const j=await run({depth:'标准',includeHypotheses:true})
  assert.equal(j.status,'done',j.error)
  assert.equal(rounds,1)
  assert.deepEqual([j.created,j.hypotheses,j.pending,j.trace!.skipped.length],[1,1,1,3])
  assert.equal(j.shortfall,undefined)
  assert.equal(db.need('marketPoints',p.id).ignored,true)
  assert.equal(db.all('marketPoints').length,2)
})
test('已有原文时不单独调用补充。再次找到真实依据可以验证已有 AI 假设',async t=>{
  const {db,tools,run}=fixture(t),base=tools.generate
  tools.generate=async(c,s)=>{
    if(c.purpose==='hypothesis')throw Error('测试服务暂时不可用')
    return base(c,s)
  }
  const first=await run({includeHypotheses:true})
  assert.equal(first.status,'done',first.error)
  assert.equal(first.created,1)
  assert.equal(first.hypotheses,0)
  assert.equal(first.shortfall,undefined)
  tools.fetch=async()=>''
  tools.generate=async(c,s)=>c.purpose==='hypothesis'?answer({hypotheses:leadIdeas.slice(0,2)}):base(c,s)
  const second=await run({includeHypotheses:true})
  assert.equal(second.created,2)
  const id=second.trace!.saved.find(x=>x.title.includes('6A'))!.id
  tools.generate=async(c,s)=>c.purpose==='demand'?answer({demands:[{...leadIdeas[0],levels:['6A']}],summary:'原文补充'}):base(c,s)
  tools.search=async()=>[{url:url+'/new',title:'连锁店用号经历'}]
  tools.fetch=async()=>'我公司要开分店，我要不要另办一个6A手机号？方便客户记住新店的联系方式。'
  const later=await run()
  assert.equal(later.merged,1)
  const updated=db.need('marketPoints',id)
  assert.equal(updated.sources.length,1)
  assert.equal(updated.discovery,'直接发现')
  assert.equal(updated.confidence,'中')
  assert.equal(db.need('marketJobs',second.id).trace!.saved[0].confidence,'待验证')
})
test('同一页可得不同问题，预算和趋势不得编造，无法直接验证的需求保留待验证',async t=>{
  const {db,run,tools}=fixture(t)
  const base=tools.generate
  tools.generate=async(c,s)=>{
    if(c.purpose!=='demand')return base(c,s)
    const p=proposal()
    return answer({demands:[p,{...proposal('企业老板想换低调而容易记的手机号码'),topic:'低调表达',
      need:'换号时想兼顾辨识度和低调审美',evidence:[{...p.evidence[0],type:'潜在需求'}]},
      {...proposal('手机靓号搜索增长300%'),need:'手机号码的询价涨幅为300%'}],summary:'筛选后保留不同场景'})
  }
  const job=await run({depth:'标准'})
  assert.equal(job.found,3)
  assert.equal(job.created,2)
  assert.equal(job.pending,1)
  assert.equal(job.trace!.skipped.length,1)
  assert.equal(db.all('marketPoints').filter(p=>p.confidence==='待验证').length,1)
})
test('运行时可取消，不重复执行，晚到的结果和过期背景不入库，预算不足不调用模型',async t=>{
  const {db,runner,admin,action,start,run,tools,calls}=fixture(t)
  const small=await run({budget:.01})
  assert.equal(small.status,'failed')
  assert.match(small.error,/预算/)
  assert.equal(calls.length,0)
  const gen=tools.generate
  let resume!:()=>void,entered!:()=>void
  const barrier=new Promise<void>(resolve=>resume=resolve),waiting=new Promise<void>(resolve=>entered=resolve)
  tools.generate=async(c,s)=>{if(c.purpose==='demand'){entered();await barrier}return gen(c,s)}
  const id=start()
  await waiting
  assert.throws(()=>start(),/已有市场研究/)
  runner.cancel(db,admin,id)
  resume()
  await wait(20)
  const stopped=db.need('marketJobs',id)
  assert.equal(stopped.status,'cancelled')
  assert.equal(stopped.trace?.pages.length,1)
  assert.equal(db.all('marketPoints').length,0)
  tools.generate=(c,s)=>{
    if(c.purpose==='demand')action('knowledge',{updatedAt:0,brand:'美号网',business:'调整后的手机靓号业务',customers:'企业经营者',principles:'核对原文'})
    return gen(c,s)
  }
  const outdated=await run()
  assert.equal(outdated.status,'failed')
  assert.match(outdated.error,/已变化/)
  assert.equal(db.all('marketPoints').length,0)
})

test('人工新增、来源、个人收藏、分类改名与合并、历史资料、删除彼此独立',t=>{
  const {db,admin,action,staff}=fixture(t)
  const {id}=action('marketSave',{fields:{...fields(),jobIds:['forged'],confidence:'高',origin:'AI 联网研究',aliases:['不会写入']}})
  const first=db.need('marketPoints',id)
  assert.equal(first.confidence,'待验证')
  assert.deepEqual(first.jobIds,[])
  assert.equal(first.origin,'人工录入')
  assert.deepEqual(first.aliases,[])
  const saved=action('marketSave',{fields:{...fields('同行在用的号码是否适合我的身份'),ratings:ratings(75)},source:{
    channel:'企业真实咨询',type:'直接需求',url:'',quote:'看同行朋友都用靓号，我也想换一个。',title:'咨询记录'
  }})
  const other=db.need('marketPoints',saved.id)
  assert.equal(other.confidence,'高')
  assert.equal(snapshot(db,staff,true).marketPoints.find(p=>p.id===other.id)?.sources.length,0)
  assert.throws(()=>action('marketDelete',other,staff),/管理端/)
  action('marketFavorite',{id:other.id,wanted:true})
  const who={...admin,member:{...admin.member,id:'different-user'}}
  assert.equal(snapshot(db,who,true).marketPoints.find(p=>p.id===other.id)?.starredBy.length,0)
  action('marketMerge',{...other,target:first})
  const result=db.need('marketPoints',id)
  assert.equal(result.sources.length,1)
  assert.equal(marketScore(result.ratings)?.score,75)
  assert.deepEqual(result.starredBy,[admin.member.id])
  assert.deepEqual(result.aliases,[other.title])
  assert.equal(db.find('marketPoints',other.id),undefined)
  assert.throws(()=>action('marketSave',{fields:fields('旧操作'),...first}),/更新/)
  const cat=(mode:string,from:string,to:string)=>action('marketCategory',{mode,from,to,updatedAt:marketConfig(db).updatedAt})
  cat('新增','','补充研究')
  cat('改名','圈层与社会认同','同行影响')
  assert.equal(db.need('marketPoints',id).category,'同行影响')
  cat('合并','同行影响','补充研究')
  assert.ok(marketConfig(db).groups.find(g=>g.name==='补充研究')!.topics.includes('同行参照'))
  assert.equal(db.need('marketPoints',id).category,'补充研究')
  action('marketDelete',db.need('marketPoints',id))
  assert.equal(db.all('marketPoints').length,0)
})
test('岗位升级可重复执行，保留禁用和自定义，任务实际读取设置、企业背景与提示词',async t=>{
  const {db,action,run,start,calls}=fixture(t)
  const agent=db.need('agents','insight-planner')
  db.put('agents',{...agent,output:'需求营销方案',instructions:'保留企业指定的研究偏好。',enabled:false})
  upgradeMarketTeam(db,Date.now())
  const rev=db.version
  upgradeMarketTeam(db,Date.now())
  assert.equal(db.version,rev)
  const a=db.need('agents',agent.id)
  assert.equal(a.output,'市场需求点')
  assert.equal(a.instructions,'保留企业指定的研究偏好。')
  assert.equal(a.enabled,false)
  assert.throws(()=>start(),/启用市场需求研究员/)
  const config=marketConfig(db)
  action('marketSettings',{agentAt:a.updatedAt,updatedAt:config.updatedAt,instructions:'研究时关注商务场景。',enabled:true,settings:{...config.settings,depth:'快速'}})
  assert.equal(marketConfig(db).settings.depth,'快速')
  assert.equal(marketBackground(db).context.instructions,'研究时关注商务场景。')
  const j=await run()
  assert.equal(j.created,1)
  assert.match(JSON.stringify(calls[0].input),/研究时关注商务场景/)
  const skill=db.all('skills').find(sk=>sk.title==='客户需求分析')!
  action('skill',{...skill,enabled:false})
  assert.throws(()=>start(),/客户需求分析/)
  const current=marketConfig(db),p=db.need('agents',agent.id)
  action('marketSettings',{agentAt:p.updatedAt,updatedAt:current.updatedAt,instructions:p.instructions,enabled:true,settings:{...current.settings,webEnabled:false}})
  assert.throws(()=>start(),/联网研究/)
})
test('默认不使用外部服务，无效范围或未连接时不会发起任何检索',t=>{
  const {db,admin,runner,start,calls}=fixture(t)
  const noWeb=marketRunner([db],{hasWeb:()=>false,resolveTools:()=>{throw new Error('不应调用')}})
  assert.throws(()=>noWeb.start(db,admin,{request:blankMarketRequest(),paid:true}),/DeepSeek/)
  noWeb.close()
  assert.throws(()=>runner.start(db,admin,{request:blankMarketRequest()}),/费用/)
  assert.throws(()=>start({focus:'客户电话13900001234'}),/完整电话/)
  assert.throws(()=>start({mode:'自定义研究'}),/研究问题/)
  assert.throws(()=>start({range:'自定义',from:'2026-01-03',to:'2026-01-01'}),/日期/)
  assert.throws(()=>start({min:100,max:90}),/下限/)
  assert.throws(()=>start({provider:'local'}),/DeepSeek/)
  assert.throws(()=>start({categories:['未定义']}),/分类/)
  assert.equal(db.all('marketJobs').length,0)
  assert.equal(calls.length,0)
})
const dailyForm={enabled:true,paid:true,time:'08:30',updatedAt:0,limits:{provider:'deepseek',depth:'深度',budget:.5,searchRate:.005,fetchRate:.005}}
const due=Date.parse(dayKey(Date.now()+DAY)+'T08:30:00+08:00')
test('定时研究默认关闭，管理员须单独确认费用、时间和正数预算。改计划后原确认失效',t=>{
  const {runner,admin,staff,db,calls}=fixture(t)
  runner.tick(due)
  assert.deepEqual(db.all('marketSchedules'),[])
  const save=(patch:object)=>runner.configureDaily(db,admin,{...dailyForm,...patch},due-1)
  assert.throws(()=>runner.configureDaily(db,staff,dailyForm),/管理端/)
  assert.throws(()=>save({paid:false}),/付费/)
  assert.throws(()=>save({time:'24:00'}),/北京时间/)
  for(const change of [{provider:'local'},{budget:0},{budget:.001},{searchRate:.0001}]){
    assert.throws(()=>save({limits:{...dailyForm.limits,...change}}))
  }
  assert.deepEqual(db.all('marketSchedules'),[])
  save({})
  const plan=db.need('marketSchedules','daily')
  assert.equal(plan.paidAt,due-1)
  assert.equal(plan.creator,admin.member.id)
  assert.deepEqual(snapshot(db,staff,true).marketSchedules,[])
  assert.throws(()=>save({time:'09:00'}),/已更新/)
  assert.throws(()=>save({updatedAt:plan.updatedAt,paid:undefined}),/付费/)
  assert.equal(calls.length,0)
})
test('北京时间到点启动一次全新探索。零原文也能新增 6 条待验证假设并通知授权人',async t=>{
  const {runner,admin,db,tools}=fixture(t),base=tools.generate
  tools.search=async()=>[]
  tools.generate=async(c,s)=>c.purpose==='hypothesis'?answer({hypotheses:leadIdeas}):base(c,s)
  runner.configureDaily(db,admin,{...dailyForm,request:{focus:'旧任务不应继承',provider:'local'}},due-60000)
  runner.tick(due-1)
  assert.equal(db.all('marketJobs').length,0)
  runner.tick(due);runner.tick(due)
  const plan=db.need('marketSchedules','daily')
  assert.equal(plan.lastAt,due)
  const j=await done(db,plan.lastJob)
  assert.equal(j.status,'done',j.error)
  assert.equal(j.scheduledDay,dayKey(due))
  assert.equal(j.request.mode,'AI 自主探索')
  assert.equal(j.request.focus,'')
  assert.equal(j.request.budget,.5)
  assert.equal(j.request.provider,'deepseek')
  assert.deepEqual([j.created,j.hypotheses,j.pending,j.limit],[6,6,6,6])
  assert.ok(j.estimate<=j.request.budget)
  const [notice]=db.notices(admin.member.id)
  assert.equal(notice.target,j.id)
  assert.match(notice.title,/新增 6 条/)
  assert.match(notice.content,/AI 假设 6 条.*手机号/)
  runner.tick(due+60000)
  runner.configureDaily(db,admin,{enabled:false,updatedAt:plan.updatedAt},due+60001)
  const off=db.need('marketSchedules','daily')
  assert.equal(off.paidAt,0)
  runner.configureDaily(db,admin,{...dailyForm,time:'10:00',updatedAt:off.updatedAt},due+60002)
  runner.tick(due+2*3600000)
  assert.equal(db.all('marketJobs').length,1)
  assert.equal(nextMarketRun('10:00',due,due),due+DAY+90*60000)
  runner.tick(due+DAY+90*60000)
  const next=await done(db,db.need('marketSchedules','daily').lastJob)
  assert.equal(next.status,'done',next.error)
  assert.equal(next.created,0)
  assert.ok(next.trace?.followUp?.id)
  assert.ok(next.trace?.followUp?.question)
  assert.match(db.notices(admin.member.id)[0].content,/回访问题（不计新增）/)
  assert.equal(db.all('marketPoints').length,6)
  assert.equal(db.all('marketJobs').length,2)
  assert.equal(db.notices(admin.member.id).filter(n=>n.target===next.id).length,1)
})
test('工作台晚启动仅补今天，遇到手动任务顺延。重启后不重跑已领取的日期',async t=>{
  const {runner,admin,db,tools,start}=fixture(t)
  runner.configureDaily(db,admin,dailyForm,due-1)
  const late=due+4*DAY
  runner.tick(late-1)
  assert.equal(db.all('marketJobs').length,0)
  const id=start()
  runner.tick(late)
  assert.equal(db.all('marketJobs').length,1)
  assert.equal(db.need('marketSchedules','daily').lastJob,'')
  await done(db,id)
  runner.tick(late+3600000)
  const scheduled=db.need('marketSchedules','daily').lastJob
  assert.equal(db.need('marketJobs',scheduled).scheduledDay,dayKey(late))
  runner.close()
  assert.equal(db.need('marketJobs',scheduled).status,'cancelled')
  const reopened=marketRunner([db],{hasWeb:()=>true,resolveTools:()=>tools})
  try{
    reopened.tick(late+3600001)
    assert.equal(db.all('marketJobs').length,2)
    reopened.tick(late+DAY)
    assert.equal(db.all('marketJobs').length,3)
  }finally{reopened.close()}
})
test('没有浏览器会话时，服务启动自动补跑当天的空白探索，再次启动不重复',async t=>{
  const {runner,admin,db,tools}=fixture(t),base=tools.generate
  tools.search=async()=>[]
  tools.generate=async(c,s)=>c.purpose==='hypothesis'?answer({hypotheses:leadIdeas}):base(c,s)
  runner.configureDaily(db,admin,{...dailyForm,time:'00:00'})
  runner.close()
  const restart=()=>marketRunner([db],{hasWeb:()=>true,resolveTools:()=>tools})
  const runtime=restart()
  try{
    await new Promise<void>(resolve=>setImmediate(resolve))
    const plan=db.need('marketSchedules','daily')
    assert.ok(plan.lastJob)
    const j=await done(db,plan.lastJob)
    assert.equal(j.created,6)
    assert.equal(j.scheduledDay,dayKey(j.startedAt))
    assert.equal(db.notices(admin.member.id)[0].target,j.id)
  }finally{runtime.close()}
  const again=restart()
  try{
    await new Promise<void>(resolve=>setImmediate(resolve))
    assert.equal(db.all('marketJobs').length,1)
  }finally{again.close()}
})
test('暂停时终止本轮定时研究，保留手动研究，次日不会自行恢复',async t=>{
  const {db,runner,admin,calls,start}=fixture(t)
  const change=(enabled:boolean,now:number)=>runner.configureDaily(db,admin,{...dailyForm,enabled,updatedAt:db.find('marketSchedules','daily')?.updatedAt||0},now)
  change(true,due-1)
  runner.tick(due)
  const plan=db.need('marketSchedules','daily')
  assert.throws(()=>change(true,due+1),/正在执行/)
  change(false,due+2)
  assert.equal((await done(db,plan.lastJob)).status,'cancelled')
  assert.equal(calls.length,0)
  change(true,due+3)
  const manual=start()
  change(false,due+4)
  assert.equal((await done(db,manual)).status,'done')
  runner.tick(due+DAY)
  assert.equal(db.all('marketJobs').length,2)
})
test('每日执行前复核计划授权、账号、技能和预算，失效时自动暂停并通知，旧任务不自动转付费',t=>{
  const {db,runner,admin,calls}=fixture(t)
  runner.configureDaily(db,admin,dailyForm,due-1)
  const plan=db.need('marketSchedules','daily')
  for(const bad of [{paidAt:0},{limits:{...plan.limits,provider:'local'}},{limits:{...plan.limits,budget:0}}]){
    db.put('marketSchedules',{...plan,...bad} as typeof plan)
    runner.tick(due)
    assert.equal(db.need('marketSchedules','daily').enabled,false)
    assert.match(db.need('marketSchedules','daily').pausedReason,/确认/)
  }
  db.put('marketSchedules',plan)
  db.saveMember({...admin.member,enabled:false})
  runner.tick(due)
  assert.match(db.need('marketSchedules','daily').pausedReason,/管理权限/)
  db.saveMember(admin.member)
  db.put('marketSchedules',plan)
  const skill=db.all('skills').find(k=>k.title==='全网市场研究')!
  db.put('skills',{...skill,enabled:false})
  runner.tick(due)
  assert.match(db.need('marketSchedules','daily').pausedReason,/技能/)
  assert.equal(db.notices(admin.member.id)[0].target,'market-daily')
  assert.equal(db.all('marketJobs').length,0)
  assert.equal(calls.length,0)
})
test('每日预算不够时不发起超额调用，当天失败只通知一次',async t=>{
  const {runner,admin,db,calls}=fixture(t)
  runner.configureDaily(db,admin,{...dailyForm,limits:{...dailyForm.limits,budget:.01}},due-1)
  runner.tick(due)
  const job=await done(db,db.need('marketSchedules','daily').lastJob)
  assert.equal(job.status,'failed')
  assert.match(job.error,/预算/)
  assert.equal(job.trace?.followUp?.id,'')
  assert.ok(job.trace?.followUp?.question)
  runner.tick(due+1000)
  assert.equal(calls.length,0)
  assert.equal(db.notices(admin.member.id).filter(n=>n.target===job.id).length,1)
  assert.equal(db.all('marketJobs').length,1)
})
test('定时任务执行前单价变化或 DeepSeek 不可用会暂停，不能自行提高预算或转用其他服务',t=>{
  const {runner,admin,db,tools,calls,action}=fixture(t)
  runner.configureDaily(db,admin,dailyForm,due-1)
  const agent=db.need('agents','insight-planner'),config=marketConfig(db)
  const plan=db.need('marketSchedules','daily')
  action('marketSettings',{updatedAt:config.updatedAt,agentAt:agent.updatedAt,instructions:agent.instructions,enabled:true,settings:{...config.settings,searchRate:.02}})
  runner.tick(due)
  const paused=db.need('marketSchedules','daily')
  assert.match(paused.pausedReason,/单价/)
  assert.equal(paused.enabled,false)
  assert.deepEqual(paused.limits,plan.limits)
  runner.configureDaily(db,admin,{...dailyForm,updatedAt:paused.updatedAt,limits:{...plan.limits,searchRate:.02}},due)
  runner.close()
  const offline=marketRunner([db],{hasWeb:()=>false,resolveTools:()=>tools})
  try{
    offline.tick(due+1)
    assert.equal(db.need('marketSchedules','daily').enabled,false)
    assert.match(db.need('marketSchedules','daily').pausedReason,/DeepSeek/)
    assert.equal(db.all('marketJobs').length,0)
    assert.equal(calls.length,0)
  }finally{offline.close()}
})
test('HTTP 研究详情仅在管理端可读，演示示例不充当依据，不带入正式空间',async t=>{
  const {dir,remove}=scratch(),{tools}=fixture(t)
  const service=await createApp({harness:false,data:dir,marketPreview:true,creativeTools:tools,keyFactory:()=>createKeyStore(null)})
  const server=service.app.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(async()=>{
    server.close();server.closeIdleConnections()
    await once(server,'close')
    service.close();remove()
  })
  const address=server.address()
  assert.ok(address&&typeof address==='object')
  const url='http://127.0.0.1:'+address.port+'/api/'
  const call=(route:string,cookie='',body?:object)=>fetch(url+route,{method:body?'POST':'GET',headers:{cookie,'X-Workbench':'1','Content-Type':'application/json'},body:body?JSON.stringify(body):undefined})
  const first=await call('state'),initial=await first.json() as State
  const cookie=first.headers.get('set-cookie')!.split(';')[0]
  assert.ok(initial.marketPoints.length>=5)
  assert.ok(initial.marketPoints.every(p=>p.origin==='演示示例'&&!p.sources.length&&!p.ratings.length))
  assert.ok(initial.marketPoints.every(p=>/手机(?:靓号|号)/.test(p.title)))
  assert.equal(initial.marketJobs.length,0)
  const ctx=await (await call('market/context',cookie)).json() as {recent:string[]}
  assert.equal(ctx.recent.length,0)
  const submission={request:{...blankMarketRequest(),depth:'快速'},paid:true}
  assert.equal((await call('market/run','',submission)).status,401)
  const staff=(await call('login','',{account:'xiaoman',quick:true,space:'demo'})).headers.get('set-cookie')!.split(';')[0]
  assert.equal((await call('market/daily','',dailyForm)).status,401)
  assert.equal((await call('market/daily',staff,dailyForm)).status,403)
  assert.equal((await call('market/daily',cookie,{...dailyForm,paid:false})).status,400)
  assert.equal((await call('market/run',staff,submission)).status,403)
  assert.equal((await call('market/context',staff)).status,403)
  assert.equal((await call('market/run',cookie,{...submission,paid:false})).status,400)
  const post=await call('market/run',cookie,submission),{id}=await post.json() as {id:string}
  assert.equal(post.status,200)
  assert.equal((await done(service.demo,id)).status,'done')
  const record=await (await call('market/tasks/'+id,cookie)).json() as State['marketJobs'][number]
  assert.equal(record.trace?.pages[0].excerpt,direct)
  assert.equal((await call('market/tasks/'+id,staff)).status,403)
  const viewer=await (await call('state',staff)).json() as State
  assert.deepEqual(viewer.marketJobs,[])
  assert.equal(viewer.marketPoints.length,initial.marketPoints.length+1)
  const source=viewer.marketPoints.find(p=>p.origin==='AI 联网研究')!.sources[0]
  assert.equal(source.fromResearch,true)
  assert.equal(source.jobId,'')
  assert.equal(viewer.assets.filter(a=>a.kind==='insight').length,initial.assets.filter(a=>a.kind==='insight').length)
  assert.equal((await call('market/daily',cookie,dailyForm)).status,200)
  assert.deepEqual(((await (await call('state',staff)).json()) as State).marketSchedules,[])
  const setup=await call('setup',cookie,{name:'另一个空间',account:'admin-market',password:'test-pass-only'})
  const formal=setup.headers.get('set-cookie')!.split(';')[0]
  const company=await (await call('state',formal)).json() as State
  assert.equal(company.space,'company')
  assert.equal(service.demo.need('marketSchedules','daily').enabled,false)
  assert.deepEqual(company.marketSchedules,[])
  assert.deepEqual(company.marketPoints,[])
  assert.equal((await call('market/tasks/'+id,formal)).status,404)
})

test('自主研究按近百次开题缺口排序，指定范围、旧版补充要求和深入研究均不占配额',async t=>{
  const simulated:string[]=[]
  for(let i=0;i<100;i++)simulated.unshift(researchPriorities(simulated,[])[0].name)
  for(const d of marketDirections)assert.equal(simulated.filter(n=>n===d.name).length,d.weight)
  assert.notEqual(researchPriorities([],[{name:marketDirections[0].name,count:8}])[0].name,marketDirections[0].name)
  const {db,run,calls}=fixture(t)
  const a=await run()
  assert.equal(a.request.focus,'')
  assert.equal(a.direction,'圈层与社会认同')
  assert.ok(a.plan?.includes('商会'))
  assert.equal(a.trace?.context?.priorities?.length,9)
  assert.equal(a.trace!.saved[0].decision,fields().decision)
  assert.ok(a.trace?.events.some(e=>e.step==='购买决策自检'))
  assert.doesNotMatch(JSON.stringify(calls[0].input),/合账副卡|预存话费|停机保号|宽带抵扣|最低消费/)
  assert.match(JSON.stringify(calls[0].input),/企业经营者.*高端腕表/)
  const after=marketBackground(db).context
  assert.notEqual(after.priorities?.[0].name,a.direction)
  assert.equal(after.priorities?.find(p=>p.name===a.direction)?.runs,1)
  const guided=await run({region:'广东',categories:['高端号码进阶与升级']})
  assert.equal(guided.request.mode,'指定方向研究')
  assert.equal(guided.trace?.context?.priorities,undefined)
  const manual=await run({focus:'已经有五连号的企业老板为什么会再加价？'})
  assert.equal(manual.request.mode,'自定义研究')
  assert.doesNotMatch(JSON.stringify(calls.filter(c=>c.purpose==='plan').at(-1)?.input),/自主方向按缺口排序/)
  assert.equal(marketMode({...blankMarketRequest(),seedId:'seed'}),'自定义研究')
  assert.deepEqual(marketBackground(db).context.priorities,after.priorities)
  assert.deepEqual(marketBackground(db).context.recentSearches,after.recentSearches)
})

test('同一轮自主研究按每条需求自检。日常成交与顶级资源按六项评分，不使用标价加减分',async t=>{
  const {db,calls,run,tools}=fixture(t)
  const daily='我刚开公司，预算2万元，想换一个方便新客户记住的商务手机号。'
  const rare='我喜欢这一组数字，预算120万元，但还想继续等一个更满意的手机靓号。'
  const gift='父亲即将退休，我想送给他一个有纪念意义的本地手机号，该怎么选？'
  tools.fetch=async()=>[daily,rare,gift].join('\n')
  const base=tools.generate
  const proposalAt=(i:number,title:string,audience:string,points:number[])=>{
    const p=proposal(title)
    return {...p,audience,need:title,decision:title,topic:audience,category:'重大选购决策',
      evidence:[{...p.evidence[0],ref:'W1-'+i}],ratings:points.map((n,j)=>({points:n,reason:factors[j][0]+'的模拟判断'}))}
  }
  const dailyRatings=[95,92,96,93,73,91],rareRatings=[70,65,40,65,97,55]
  tools.generate=async(c,s)=>{
    if(c.purpose!=='demand')return base(c,s)
    calls.push(c)
    return answer({demands:[
      {...proposalAt(1,'新公司要用好记的商务手机号吗？','创业者',dailyRatings),band:'1–3 万元'},
      {...proposalAt(2,'值得继续等心仪的手机靓号吗？','顶级靓号爱好者',rareRatings),band:'100 万元以上'},
      proposalAt(3,'父亲退休，送一个有纪念意义的本地手机号合适吗？','礼赠客户',dailyRatings)
    ],summary:'不同客户采取不同决策标准'})
  }
  const j=await run({depth:'标准'})
  assert.equal(j.status,'done',j.error)
  assert.equal(j.created,3)
  const captured=j.trace!.saved
  assert.deepEqual(captured.map(s=>s.score),[91,65,91])
  assert.match(captured[0].question!,/给定预算/)
  assert.match(captured[1].question!,/等待特定号码/)
  assert.match(captured[2].question!,/礼赠或纪念/)
  assert.ok(db.all('marketPoints').every(p=>p.scoring==='分客群'))
  const planning=calls.find(c=>c.purpose==='plan')!,demand=calls.find(c=>c.purpose==='demand')!
  for(const c of [planning,demand]){
    assert.ok(JSON.stringify(c.input).includes(marketBusiness))
    assert.doesNotMatch(JSON.stringify(c.input),/有能力花 30 万元|高客单价决策影响/)
    for(const [name,question] of customerChecks)assert.match(JSON.stringify(c.input),new RegExp(name+'.*'+question))
  }
  assert.match(demand.system,/不能因价格较低而扣分.*不能因标价极高而加分/)
  for(const key of ['潜在客户规模','实际成交可能性','自营库存消化价值','同行资源承接能力','单笔利润潜力','激发购买意愿'])assert.ok(JSON.stringify(demand.input).includes(key))
  const next=marketBackground(db).context
  assert.ok(next.customerCoverage?.includes('创业者、中小企业主 1 条'))
  assert.ok(next.customerCoverage?.includes('礼赠及纪念客户 1 条'))
  assert.doesNotMatch(JSON.stringify(next.customerCoverage),/渠道商/)
  assert.match(next.inventory,/暂无在库/)
})

test('明确指定客群时使用该客群的问题。深入研究继承原对象，切回自主时清空',async t=>{
  const {db,action,calls,run}=fixture(t)
  const p=action('marketSave',{fields:{...fields('什么样的靓号值得长期等待？'),audience:'顶级靓号爱好者'}})
  const seed=db.need('marketPoints',p.id)
  const seeded={...blankMarketRequest(),seedId:p.id,focus:'核对等待条件'}
  assert.match(requestCheck(seeded,seed).question,/等待/)
  assert.deepEqual(requestCheck(blankMarketRequest(),seed),{customer:'',question:decisionCheck})
  const task=await run({audience:'创业者',min:15000,max:25000})
  assert.equal(task.status,'done',task.error)
  assert.equal(task.trace?.context?.check?.customer,'创业者、中小企业主')
  assert.equal(task.trace?.context?.customerCoverage,undefined)
  assert.match(task.trace!.saved[0].question!,/给定预算/)
  for(const c of calls.filter(c=>c.purpose==='plan'||c.purpose==='demand')){
    assert.ok(JSON.stringify(c.input).includes('15000 元至 25000 元'))
    assert.doesNotMatch(JSON.stringify(c.input),/为什么愿意花几十万元购买一个号码/)
  }
  assert.equal(researchStep(['商会同行 手机靓号 换号'],[])?.label,'跨行业对照')
})

test('不适当的客群和选题在收费、搜索和创建任务前拦截',t=>{
  const {calls,start,searched,db}=fixture(t)
  for(const audience of ['全国手机靓号同行及渠道商','靓号经销商','同行','代客找号的同行','企业主与渠道商','靓号中间商','代理销售手机靓号的商家'])assert.throws(()=>start({audience}),/终端买家/)
  for(const focus of ['同行采购靓号时怎么判断代卖条件？','报手机号时，客户听到尾号250就笑，我该换号吗？','我该先垫钱拿下这个5A手机号吗？'])assert.throws(()=>start({focus}),/终端买家|尊重客户/)
  assert.deepEqual([calls.length,searched.length,db.all('marketJobs').length],[0,0,0])
})

test('检查卡片整段表达、引用、旧别名和评分，保留买家异议、供货能力、商会参照及金额',t=>{
  const {action}=fixture(t)
  const f=fields('号码的读音是否会影响我选商务手机号？')
  for(const bad of ['报手机号时，客户听到尾号250就笑，我该换号吗？','尾号是２ ５ ０','听到号码大家都憋着笑','手机号谐音成了别人调侃我的理由',
    '普通手机号拿不出手','打工仔凭什么买好号','买手机靓号的人傻钱多','用普通号太寒酸','花钱买号纯属交智商税']){
    assert.equal(customerIssue(bad),'不当表达',bad)
  }
  const voice='一报尾号，客户却笑了。'
  for(const k of ['title','topic','voice','audience','scene','cause','fit','next','pain','decision','need','region']){
    assert.throws(()=>action('marketSave',{fields:{...f,[k]:voice}}),/尊重客户/,k)
  }
  const reasons=ratings(93)
  reasons[2].reason='低价号会让客户看不起我。'
  assert.throws(()=>action('marketSave',{fields:{...f,ratings:reasons}}),/尊重客户/)
  assert.throws(()=>action('marketSave',{fields:f,source:{title:'访谈',quote:voice,channel:'人物访谈',url:'',type:'直接需求'}}),/尊重客户/)
  assert.equal(marketContentIssue({...f,aliases:[voice]}),'不当表达')
  for(const text of ['客户看中这个5A手机号，我要先垫钱拿下吗？','我手里有客户要6A，应该采购还是代卖？','帮客户找号要不要先拿货？','靓号渠道商找号需求','代卖靓号赚差价']){
    assert.equal(customerIssue(text),'非目标客群',text)
  }
  for(const text of ['研究同行参照和圈层认同','研究同行对企业主选购手机号的影响','研究同行老板换手机号的原因','研究同行在商会用靓号对购买意愿的影响','商会里同行的手机号很好记，我也想换号',
    '预算250万元，我愿意等特定的手机号吗？','二百五十万元的靓号值得买吗？','尾号2500符合纪念日期','不喜欢这个谐音，能换个读起来顺的手机号吗？',
    '普通号码也能用，换号值得吗？','用微信以后还需要商务号吗？','通过渠道商代卖的手机号如何保障过户？','从同行资源中匹配替代号码',
    '买家担心渠道商不配合过户','企业集体采购工作手机号','我在展会上接触同行后，开始考虑给自己升级靓号'])assert.equal(customerIssue(text),undefined,text)
  assert.equal(customerIssue('','通过渠道商购买手机号的中小企业主'),undefined)
  assert.equal(customerIssue('','担心渠道商不配合过户的买家'),undefined)
  assert.equal(customerIssue('','需要靓号商务名片的创业者'),undefined)
})

test('混合原文、提炼和推演假设逐条过滤，拦截后不把原话传给复核',async t=>{
  const {db,tools,run,calls,searched}=fixture(t),base=tools.generate
  const insult='报手机号时，客户听到尾号250就笑，我该换号吗？'
  const middle='客户只问了价，我要不要先垫钱拿下这个5A手机号？'
  const source='我在商会看到身边人换手机号，想找个更方便记住的号码。'
  tools.search=async q=>{
    searched.push(q)
    return [{title:insult,url:url+'/skip'},{title:'商会选号',url,summary:source}]
  }
  tools.fetch=async()=>[insult,source,middle].join('\n')
  tools.generate=async(c,s)=>{
    if(c.purpose==='demand'){
      calls.push(c)
      return answer({demands:[{...proposal(),voice:insult},{...proposal(middle),audience:'全国手机靓号同行及渠道商'}],
        hypotheses:[{...leadIdeas[0],next:middle},leadIdeas[1],leadIdeas[2]],summary:insult})
    }
    return base(c,s)
  }
  const job=await run({depth:'深度',includeHypotheses:true})
  assert.equal(job.status,'done',job.error)
  assert.deepEqual([job.created,job.hypotheses,job.trace!.skipped.length],[2,2,3])
  assert.ok(job.trace!.skipped.every(s=>s.title==='已拦截'))
  assert.deepEqual(job.trace!.pages.map(p=>p.excerpt),[source])
  assert.ok(db.all('marketPoints').every(p=>!marketContentIssue(p,p.sources)&&p.confidence==='待验证'))
  assert.doesNotMatch(JSON.stringify([calls.map(c=>c.input),job.trace]),/尾号250|先垫钱拿下|全国手机靓号同行及渠道商/)
  assert.ok(calls.filter(c=>['plan','select','demand','hypothesis'].includes(c.purpose)).every(c=>c.system.includes('尊重客户')&&c.system.includes('终端买家')))
})

test('自动选题过滤不合适的检索词，下一轮可以搜索终端需求',async t=>{
  const {run,tools,searched}=fixture(t),base=tools.generate
  let count=0
  tools.generate=async(c,s)=>{
    if(c.purpose==='plan'&&!count++)return answer({lens,angle:'圈层与社会认同',direction:'研究商会活动',query:'靓号渠道商 采购 代卖 意愿'})
    return base(c,s)
  }
  const j=await run({depth:'标准'})
  assert.equal(j.status,'done',j.error)
  assert.equal(j.created,1)
  assert.ok(searched.length>0)
  assert.doesNotMatch(searched.join(' '),/代卖|渠道商/)
  assert.equal(j.trace?.events.filter(e=>e.step==='跳过搜索').length,1)
})

test('已有库更新企业模板，保留自定义段落、证据和原任务，拦截线索不回流到搜索、日志或后续研究',async t=>{
  const {db,start,run,admin,staff,action}=fixture(t)
  const job=await run(),[p]=db.all('marketPoints')
  const insult='报手机号时，客户听到尾号250就笑，我该换号吗？'
  const audience='全国手机靓号同行及渠道商'
  const partners='全国靓号同行及渠道商可能需要为客户匹配资源、寻找替代号码或核实合作条件。区分自营与代卖、同行销售与终端零售，分别分析需求。'
  db.put('knowledge',{...defaultKnowledge,business:'企业自定义经营策略',customers:'创业者选购商务号码。\n'+partners+'\n保留我写的客户偏好。'})
  db.put('marketPoints',{...p,voice:insult,aliases:['上次提问原题'],starredBy:[admin.member.id]})
  db.put('marketPoints',{...p,id:'reseller',audience,origin:'AI 假设',sources:[],title:'客户只问了价，我要不要先垫钱拿下这个5A手机号？'})
  job.trace!.context!.recent.push(p.title,'上次提问原题')
  job.trace!.events.push({step:'提炼依据',detail:p.title+' · 相关信息',at:1})
  job.trace!.pages[0].excerpt+='\n'+insult
  db.put('marketJobs',job)
  db.db.exec("INSERT OR IGNORE INTO meta VALUES('marketPsychology',1)")
  upgradeMarketLibrary(db,Date.now())
  const version=db.version
  upgradeMarketLibrary(db,Date.now()+1)
  assert.equal(db.version,version)
  assert.equal(db.need('knowledge','research').business,'企业自定义经营策略')
  assert.match(db.need('knowledge','research').customers,/创业者选购商务号码。.*保留我写的客户偏好。/s)
  assert.doesNotMatch(db.need('knowledge','research').customers,/同行|渠道商/)
  assert.throws(()=>action('knowledge',{...db.need('knowledge','research'),customers:audience}),/终端买家/)
  assert.equal(db.need('marketPoints','reseller').archived,'非目标客群')
  const archived=db.need('marketPoints',p.id)
  assert.equal(archived.archived,'不当表达')
  assert.deepEqual(archived.sources,p.sources)
  assert.deepEqual(archived.starredBy,[admin.member.id])
  assert.deepEqual(db.need('marketJobs',job.id),job)
  for(const who of [admin,staff]){
    const view=snapshot(db,who,true)
    assert.equal(view.marketPoints.length,0)
    assert.ok(!view.events.some(e=>e.label===p.title))
  }
  assert.equal(marketBackground(db).points.length,0)
  const shown=visibleMarketJob(db.need('marketJobs',job.id),marketExclusions(db.all('marketPoints')))
  assert.deepEqual([shown.created,shown.trace?.withdrawn,shown.trace?.saved.length],[1,1,0])
  assert.ok(!JSON.stringify(shown).includes(p.title))
  assert.doesNotMatch(JSON.stringify(shown),/尾号250|上次提问原题/)
  assert.throws(()=>start({seedId:p.id,focus:'核对原有研究依据'}),/已拦截/)
  assert.throws(()=>action('marketFavorite',{id:p.id,wanted:true}),/已拦截/)
  assert.throws(()=>action('marketSave',{...archived,fields:fields()}),/已拦截/)
  assert.deepEqual(db.need('marketJobs',job.id),job)
})

test('号码升级子类以实际升级路径为准，保留非等级取舍',()=>{
  assert.equal(upgradeTopic('已经有4A号了，要不要再升级到6A？','4A升级5A'),'4A升级6A')
  assert.equal(upgradeTopic('从5a换成7A的意义是什么？','5A升级6A'),'5A升级7A')
  assert.equal(upgradeTopic('6A和7A哪个更适合长期使用？','号段与连号等级'),'号段与连号等级')
  assert.equal(upgradeTopic('6A换成老号段的5A，值得吗？','升级老号段'),'升级老号段')
})

test('没拍到能说明预算限制，不能直接证明下次会加价，补到买家表达后才改变结论',async t=>{
  const {tools,run,db}=fixture(t)
  const first='我之前也竞拍过一个手机靓号，最后价格超出了预算就没拍到。'
  const second='我上次没拍到合适的手机靓号，这次再遇到类似的我愿意加价。'
  const title='之前没拍到的号，现在遇到类似的要不要加价拿下？'
  const p={...proposal(title),category:'稀缺性与高端消费',topic:'等待与错过',need:'想买到之前错过的同类号码',decision:'买家可能会提高预算。'}
  const base=tools.generate
  tools.generate=async(c,s)=>c.purpose!=='demand'?base(c,s):answer({demands:[p],summary:'错失后是否会再次考虑加价'})
  tools.fetch=async()=>first
  const a=await run()
  assert.equal(a.status,'done',a.error)
  assert.equal(a.pending,1)
  const [point]=db.all('marketPoints')
  assert.equal(point.sources[0].type,'直接需求')
  assert.equal(point.discovery,'潜在推理')
  assert.equal(point.confidence,'待验证')
  tools.search=async()=>[{url:'https://another.example.org/interview',title:'再次竞拍手机靓号的原因'}]
  tools.fetch=async()=>second
  const b=await run()
  assert.equal(b.merged,1)
  assert.equal(b.pending,0)
  const updated=db.need('marketPoints',point.id)
  assert.equal(updated.discovery,'直接发现')
  assert.equal(updated.confidence,'中')
  assert.equal(a.trace!.saved[0].confidence,'待验证')
  assert.deepEqual(updated.ratings,point.ratings)
})

test('只有腕表资料也能提炼手机靓号假设，跨行业原话、价格及地区不变成靓号客户事实',async t=>{
  const {db,tools,run,calls}=fixture(t)
  const ref='广东的企业家谈及我第一次购买高端腕表时预算8万元，身边的生意伙伴都喜欢低调的设计。'
  tools.search=async()=>[{title:'企业家腕表消费动机访谈',url}]
  tools.fetch=async()=>ref
  const base=tools.generate
  tools.generate=async(c,s)=>{
    if(c.purpose==='plan')return answer({lens,angle:'商务身份与个人形象',direction:'企业主是否会为低调表达选购手机靓号',query:'高端腕表 商务社交 低调表达'})
    if(c.purpose!=='demand')return base(c,s)
    calls.push(c)
    return answer({demands:[{...proposal(),band:'5–10 万元',ratings:ratings(96)},
      {...proposal('企业家花8万元买手机靓号是为了认同吗？'),topic:'商务身份'}],summary:'仅有跨行业参考'})
  }
  const j=await run()
  assert.equal(j.status,'done',j.error)
  assert.equal(j.created,1)
  assert.equal(j.pending,1)
  assert.equal(j.trace?.skipped.length,1)
  assert.deepEqual(j.trace?.crossIndustryRefs,['W1-1'])
  assert.match(JSON.stringify(calls.find(c=>c.purpose==='demand')?.input),/跨行业参考/)
  const [p]=db.all('marketPoints')
  assert.equal(p.sources[0].crossIndustry,true)
  assert.equal(p.sources[0].type,'潜在需求')
  assert.equal(p.sources[0].quote,ref)
  assert.notEqual(p.voice,p.sources[0].quote)
  assert.equal(p.discovery,'潜在推理')
  assert.equal(p.confidence,'待验证')
  assert.equal(p.band,'')
  assert.equal(p.region,'')
  assert.deepEqual(p.levels,[])
  assert.deepEqual(p.carriers,[])
  assert.deepEqual(marketScore(p.ratings),{grade:'S',score:96})
  for(const text of [
    '高端白酒消费研究发现，商务礼赠和个人收藏可能体现不同的偏好。',
    '豪华汽车消费升级过程中，部分企业主会考虑接待客户的商务形象。',
    '商会中的企业家在扩张企业时，往往会重新考虑个人品牌建设与商务社交。',
    '消费心理学对高净值人群的自我奖励和参照群体影响进行了研究。'
  ])assert.ok(marketExcerpt(text,'消费动机'))
})

test('自主多轮补查按缺少的材料转换领域，关键词由模型决定，指定任务不受影响',async t=>{
  const {db,tools,run,searched,calls}=fixture(t)
  const plans=['企业家 商务手机号 面子 换号','私人定制西装 商务社交 认同 访谈','创业者 靓号 反对 换号成本']
  const comparison='高净值创业者购买定制西装时会考虑进入商务场合的着装方式和自我认同，部分人也担心显得太刻意。'
  const title='高端西装商务消费访谈'
  assert.equal(researchStep([],[]),undefined)
  assert.equal(researchStep([plans[1]],[{title,excerpt:comparison}])?.label,'补查靓号买家')
  assert.equal(researchStep([plans[0]],[],marketDirections[8].name)?.label,'核对大额交易')
  const base=tools.generate
  tools.generate=async(c,s)=>{
    if(c.purpose==='select'||c.purpose==='review')return base(c,s)
    calls.push(c)
    if(c.purpose==='plan')return answer({lens,angle:'商务身份与个人形象',direction:'客户初次见面是否愿意为形象而换号码？',query:plans[searched.length]})
    const p=proposal()
    p.evidence.push({...p.evidence[0],ref:'W2-1',channel:'人物访谈'})
    return answer({demands:[{...p,discovery:'潜在推理'}],summary:'以外部消费案例对照'})
  }
  tools.search=async query=>{
    searched.push(query)
    return [{url:url+searched.length,title:searched.length===2?title:'手机靓号买家故事'}]
  }
  tools.fetch=async u=>u.endsWith('2')?comparison:u.endsWith('1')?direct:second
  const j=await run({depth:'深度'})
  assert.equal(j.status,'done',j.error)
  assert.deepEqual(searched,plans)
  assert.deepEqual(j.trace?.events.filter(e=>e.step==='补查策略').map(e=>e.detail.split(' · ')[0]),['跨行业对照','核对购买异议'])
  const planCalls=calls.filter(c=>c.purpose==='plan')
  assert.match(planCalls[1].system,/只查跨行业消费行为/)
  assert.match(JSON.stringify(planCalls[2].input),/定制西装/)
  assert.match(calls.filter(c=>c.purpose==='select')[1].system,/跨行业原文/)
  assert.equal(j.direction,'商务身份与个人形象')
  assert.equal(j.pending,1)
  const [p]=db.all('marketPoints')
  assert.equal(p.sources[1].crossIndustry,true)
  assert.deepEqual(j.trace?.crossIndustryRefs,['W2-1'])
  searched.length=0
  const specified=await run({depth:'标准',mode:'自定义研究',focus:'只找清晰的手机靓号买家访谈'})
  assert.equal(specified.status,'done',specified.error)
  assert.ok(!specified.trace?.events.some(e=>e.step==='补查策略'))
})

test('过户投诉不能单独证明大额购号的信任障碍，提及月租的真实换号经历仍能保留',async t=>{
  const {tools,run}=fixture(t)
  const base=tools.generate
  tools.generate=async(c,s)=>c.purpose!=='demand'?base(c,s):answer({demands:[{...proposal('花几十万买个号，如何确认过户可靠？'),
    need:'希望提前核对交易手续的真实性',decision:'实际卖家是否有转让权决定我是否付款。'}],summary:'交易'})
  tools.fetch=async()=> '我把手机靓号过户给孩子时才发现有最低消费和违约金，当初都没有人提醒我。'
  const ignored=await run()
  assert.equal(ignored.created,0)
  assert.match(ignored.trace!.skipped[0].reason,/未见其直接阻碍高价交易/)
  tools.generate=base
  tools.fetch=async()=> '我的新手机靓号虽然月租贵一点，商会同行只听了一遍就记住了，所以我觉得换得值。'
  const personal=await run()
  assert.equal(personal.created,1)
  assert.equal(personal.trace?.saved[0].discovery,'直接发现')
})

test('外文消费访谈可作为跨行业依据，保持原文，排除网页底部推荐和无关导航',async t=>{
  const {tools,db,run}=fixture(t)
  const english='Private collectors may buy a watch for personal pleasure instead of social recognition.'
  const other='推荐阅读\n无意碰倒自行车要赔3万8，厂家表示不补漆只换车，这是碰瓷吗？'
  for(const line of [english,'Unternehmer kaufen Luxusuhren auch als Anerkennung für persönliche Erfolge.',
    'Les motivations d’achat de montres de luxe incluent la reconnaissance sociale.']){
    assert.equal(marketExcerpt(line+'\n'+other,'高端消费'),line)
  }
  assert.equal(marketExcerpt('Luxury watches\nStore locator\nSign up for our newsletter','购买动机'),'')
  assert.equal(marketExcerpt(direct+'(责任编辑：编辑)\n'+other,'靓号'),direct)
  tools.fetch=async()=>english+'\n'+other
  tools.search=async()=>[{title:'High-end watch collectors',url}]
  const j=await run()
  assert.equal(j.status,'done',j.error)
  assert.deepEqual(j.trace?.crossIndustryRefs,['W1-1'])
  const [p]=db.all('marketPoints')
  assert.equal(p.discovery,'潜在推理')
  assert.equal(p.sources[0].quote,english)
  assert.equal(p.sources[0].crossIndustry,true)
})

test('转网赔偿金额不算购号价，投诉页面和文末热点都不给购买动机作证',async t=>{
  const {tools,run,fetched}=fixture(t)
  const title='六连号转网要赔41万？后续来了'
  const quote='我的手机靓号转网要赔41万，最后放弃了转网。'
  const s:MarketSource={title,quote,channel:'公开问答',url,reason:'',accessed:1,jobId:'j',published:'',type:'直接需求'}
  assert.equal(highValueBlocker([s]),false)
  tools.search=async()=>[{title,url,snippet:quote},{title:'企业携号转网被迫签署靓号协议',url:url+'-2'}]
  const j=await run()
  assert.equal(j.created,0)
  assert.equal(j.status,'done',j.error)
  assert.deepEqual(j.trace?.results.map(r=>r.status),['日常通信服务','日常通信服务'])
  assert.deepEqual(fetched,[])
  tools.search=async()=>[{title:'买手机靓号时因最低消费放弃30万元交易',url}]
  const valid=await run()
  assert.equal(valid.pages,1)
})

test('靓号买家访谈与外部参照可共同引用，只有明确的客户表达计入可信度',async t=>{
  const {db,run,tools}=fixture(t)
  const personal='我当时也没想到自己会在意同行的选择，直到有一回商会的朋友提醒了我。'
  const cross='高净值企业家购买腕表时可能在意同行评价和身份表达。'
  tools.search=async()=>[{url,title:'企业经营者谈第一次换手机靓号'},{url:url+'-watch',title:'高端腕表心理研究'}]
  tools.fetch=async u=>u===url?'我刚买了一个商务手机靓号。\n'+personal:cross
  const base=tools.generate
  tools.generate=async(c,s)=>{
    if(c.purpose==='select')return answer({picks:[1,2]})
    if(c.purpose!=='demand')return base(c,s)
    const p=proposal()
    const evidence=[{...p.evidence[0],ref:'W1-2',channel:'人物访谈'},{...p.evidence[0],ref:'W2-1',channel:'消费研究'}]
    return answer({demands:[{...p,evidence},{...p,title:'对低调的手机号审美，会让我加价吗？',topic:'审美',evidence,discovery:'潜在推理'}],summary:'原文与假设分开判断'})
  }
  const job=await run()
  assert.equal(job.status,'done',job.error)
  assert.equal(job.created,2)
  assert.equal(job.pending,1)
  const p=db.all('marketPoints').find(p=>p.discovery==='直接发现')!
  assert.deepEqual(p.sources.map(s=>s.crossIndustry),[false,true])
  assert.equal(p.sources[0].quote,personal)
  assert.equal(p.confidence,'中')
  const inference=db.all('marketPoints').find(p=>p.discovery==='潜在推理')!
  assert.equal(inference.confidence,'待验证')
  assert.equal(inference.sources[0].type,'直接需求')
  assert.equal(marketScore(inference.ratings)?.score,marketScore(p.ratings)?.score)
})

test('自动探索不以普通资费开题，指定服务问题和确实阻碍大额交易的情况有不同处理',async t=>{
  const {db,run,tools,searched}=fixture(t)
  const base=tools.generate
  const service={...proposal('靓号副卡的话费能否抵扣最低消费？'),topic:'套餐组合',need:'想确认副卡账单是否计入手机靓号的最低消费',ratings:ratings(13),
    decision:'每月支出有疑问，尚不能说明会影响高价交易。'}
  tools.fetch=async()=> '我有一个手机靓号，合账副卡每个月的话费能否抵扣最低消费？'
  tools.generate=async(c,s)=>c.purpose==='demand'?answer({demands:[service],summary:'普通通信问题'}):base(c,s)
  const auto=await run()
  assert.equal(auto.created,0)
  assert.match(auto.trace!.skipped[0].reason,/普通通信服务/)
  const chosen=await run({focus:'请了解用户的靓号最低消费和副卡问题'})
  assert.equal(chosen.request.mode,'自定义研究')
  assert.equal(chosen.created,1)
  assert.ok(serviceRequested(chosen.request))
  assert.ok(!serviceRequested({...chosen.request,focus:'不要研究最低消费和套餐，关注企业主为何决定买靓号'}))
  const [manual]=db.all('marketPoints')
  assert.equal(manual.discovery,'直接发现')
  assert.equal(marketScore(manual.ratings)?.score,13)
  assert.ok(!marketBackground(db).context.recent.includes(manual.title))
  const blocker='我本来想花三十万元买手机靓号，听说还要长期承担最低消费，最终放弃了这笔交易。'
  tools.fetch=async()=>blocker
  tools.generate=async(c,s)=>c.purpose==='demand'?answer({demands:[{...service,title:'靓号的最低消费为什么让我放弃一笔大额购买？',topic:'高价交易中止',
    decision:'合同的长期约束促使客户明确放弃原本打算购买的高价号码。'}],summary:'已发现交易中止案例'}):base(c,s)
  const deal=await run()
  assert.equal(deal.created,1)
  const p=db.all('marketPoints').find(p=>p.jobIds.includes(deal.id))!
  assert.equal(highValueBlocker(p.sources),true)
  assert.equal(highValueBlocker([{...p.sources[0],quote:blocker.replace('三十万元','30万元')}]),true)
  assert.equal(highValueBlocker([{...p.sources[0],quote:blocker.replace('三十万元','500元')}]),false)
  assert.equal(highValueBlocker([{...p.sources[0],crossIndustry:true}]),false)
  assert.equal(highValueBlocker([{...p.sources[0],type:'间接需求'}]),false)
  tools.generate=async(c,s)=>c.purpose==='plan'?answer({lens,angle:'重大选购决策',direction:'资费问题',query:'手机靓号 停机保号 最低消费'}):base(c,s)
  const n=searched.length,ignored=await run()
  assert.equal(searched.length,n)
  assert.equal(ignored.created,0)
  assert.ok(ignored.trace?.events.some(e=>e.step==='跳过搜索'))
})

test('自检无结论、偏离手机号码、保证升值和无依据的买家金额均不收录',async t=>{
  const {db,tools,run}=fixture(t)
  const base=tools.generate
  tools.generate=async(c,s)=>c.purpose!=='demand'?base(c,s):answer({demands:[
    {...proposal(),decision:'无法回答'},
    {...proposal('汽车和车牌怎么搭配？'),decision:'颜色组合影响了购车的最终判断。'},
    {...proposal('手机靓号保证升值吗？'),cause:'保证升值'},
    {...proposal('准备好30万元买手机靓号，哪个值？'),band:'30–100 万元'},
    {...proposal('换一个手机号值得吗？'),voice:'我愿意拿出30万给自己换靓号。'},
    {...proposal('如何购买合适的腕表？'),need:'希望买表',decision:'生日时想买表'}
  ],summary:'与购买决策无关或没有依据'})
  const j=await run({depth:'深度'})
  assert.equal(j.status,'done',j.error)
  assert.equal(j.trace?.skipped.length,6)
  assert.equal(db.all('marketPoints').length,0)
})

test('人工录入独白与跨行业证据，后续新增真实咨询可以改变证据可信度而不影响商业分',t=>{
  const {db,action}=fixture(t)
  const f={...fields(),ratings:ratings(93)}
  const {id}=action('marketSave',{fields:f,source:{channel:'消费研究',title:'参照群体',url:'',type:'直接需求',quote:'企业家购买高端腕表可能重视身份表达。',crossIndustry:true}})
  const one=db.need('marketPoints',id)
  assert.equal(one.discovery,'潜在推理')
  assert.equal(one.confidence,'待验证')
  assert.equal(one.sources[0].type,'潜在需求')
  assert.equal(one.voice,f.voice)
  assert.equal(one.decision,f.decision)
  action('marketSave',{fields:f,id,updatedAt:one.updatedAt,source:{channel:'企业真实咨询',title:'实际咨询',url:'',type:'直接需求',quote:direct}})
  const two=db.need('marketPoints',id)
  assert.equal(two.discovery,'直接发现')
  assert.equal(two.confidence,'高')
  assert.equal(two.voice,one.voice)
  assert.equal(marketScore(two.ratings)?.score,93)
  assert.equal(two.sources[1].quote,direct)
})

test('存量库升级只执行一次，原任务、引文、历史评分、收藏和自定义分类完整保留',async t=>{
  const {db,admin,staff,run,action}=fixture(t)
  const j=await run(),[original]=db.all('marketPoints')
  const historical={...original,category:'使用与服务',title:'合账副卡抵扣手机靓号最低消费',topic:'最低消费',
    adjusted:true,starredBy:[admin.member.id],ratings:ratings(99)}
  const old={...historical}
  for(const key of ['discovery','voice','decision'] as const)Reflect.deleteProperty(old,key)
  db.put('marketPoints',old)
  db.put('marketPoints',{...old,id:'manual-point',category:'企业细分',title:'为什么换号',origin:'人工录入',jobIds:[]})
  db.put('marketPoints',{...old,id:'valuable',category:'交易安全',title:'大额付款前怎么确认靓号过户资格？',topic:'实名过户'})
  db.put('marketPoints',{...old,id:'market-sample-1',origin:'演示示例',jobIds:[],sources:[]})
  db.put('marketConfig',{...marketConfig(db),groups:[{name:'使用与服务',topics:['最低消费']},{name:'企业细分',topics:['自定义二级类']}]})
  const agent=db.need('agents','insight-planner')
  db.put('agents',{...agent,instructions:previousMarketPrompt})
  const now=Date.now()+1
  upgradeMarketTeam(db,now)
  assert.equal(db.need('agents','insight-planner').instructions,marketPrompt)
  upgradeMarketLibrary(db,now)
  const revision=db.version
  upgradeMarketLibrary(db,now+1)
  assert.equal(db.version,revision)
  const updated=db.need('marketPoints',old.id)
  assert.equal(updated.archived,'历史服务问题')
  assert.deepEqual(updated.sources,old.sources)
  assert.deepEqual(updated.starredBy,old.starredBy)
  assert.deepEqual(updated.previousRatings,old.ratings)
  assert.equal(updated.previousAdjusted,true)
  assert.equal(marketScore(updated.ratings),null)
  assert.deepEqual(db.need('marketJobs',j.id),j)
  assert.equal(db.need('marketPoints','market-sample-1').archived,'旧版示例')
  assert.equal(db.need('marketPoints','manual-point').category,'企业细分')
  assert.equal(db.need('marketPoints','valuable').category,'高价值交易安全与信任')
  assert.equal(marketConfig(db).groups.length,10)
  assert.deepEqual(marketConfig(db).groups.at(-1)?.topics,['自定义二级类'])
  assert.ok(snapshot(db,staff,true).marketPoints.every(p=>!p.archived))
  assert.equal(marketBackground(db).context.recent.includes(old.title),false)
  assert.throws(()=>action('marketMerge',{...updated,target:db.need('marketPoints','valuable')}),/历史条目/)
  const value=db.need('marketPoints','valuable')
  action('marketSave',{...value,fields:{...value,ratings:ratings(85)}})
  assert.deepEqual(db.need('marketPoints',value.id).previousRatings,old.ratings)
  assert.equal(marketScore(db.need('marketPoints',value.id).ratings)?.score,85)
})

test('历史召回在千条库中能找到旧问题，未因预算、地域、号型不同排除，传给模型的历史有界',async t=>{
  const {db,action,run,tools,calls}=fixture(t)
  const old=action('marketSave',{fields:{...fields('公司刚成立时要花两万元购置商务手机号吗？'),category:'事业发展与消费升级',topic:'创业成立公司',
    audience:'初创企业主',band:'1–3 万元',region:'深圳',carriers:['移动'],levels:['4A'],scene:'新公司注册',decision:'首次对外选购',need:'第一张商务名片'}})
  const seed=db.need('marketPoints',old.id)
  db.write(()=>{
    for(let i=0;i<1000;i++)db.put('marketPoints',{...seed,...emptyMarketFields('数字偏好与情感价值'),id:'filler-'+i,updatedAt:seed.updatedAt+i+1,
      title:'给亲友的生日纪念手机号 '+i,scene:'家人生日',audience:'家庭礼赠客户',cause:'生日纪念',decision:'收礼人是否喜欢纪念数字'})
  })
  const ctx=marketBackground(db)
  assert.equal(ctx.context.recent.includes(seed.title),false)
  assert.match(ctx.context.distribution!.join(' '),/已收录 1001 条/)
  const candidate={...leadIdeas[1],title:'创业初期，要为第一张数字名片购置5A手机号吗？',stage:'认知' as const,audience:'创业者',scene:'第一次印名片',levels:['5A'],carriers:['电信'],region:'成都'}
  assert.equal(recallIndex(ctx.points)(candidate,8)[0].id,seed.id)
  const base=tools.generate
  tools.generate=async(c,s)=>{
    if(c.purpose==='plan')return answer({lens:{...lens,customer:'创业者'},angle:'商务身份与个人形象',direction:'创业者的第一张数字名片',query:'新公司 商务靓号 购买'})
    if(c.purpose==='demand')return answer({demands:[],hypotheses:[candidate],summary:'新公司用号'})
    if(c.purpose==='review'){
      calls.push(c)
      return answer({reviews:[{...verdict('C1'),target:'H1',kind:'重复跳过',novelty:9,reason:'创业期首次购置商务用号的决策没有改变'}]})
    }
    return base(c,s)
  }
  const j=await run({includeHypotheses:true})
  assert.equal(j.status,'done',j.error)
  assert.equal(j.duplicates,1)
  assert.equal(j.created,0)
  assert.ok(j.trace!.recalled!.some(v=>v.id===seed.id))
  const review=calls.find(c=>c.purpose==='review')!.input as {历史:{title:string}[]}
  assert.ok(review.历史.length<=8)
  assert.equal(review.历史[0].title,seed.title)
  assert.ok(j.trace!.recalled!.length<=16)
  assert.equal(db.all('marketPoints').length,1001)
})

test('历史规划兼容旧任务，连续命中相同客群时提示缺口，空研究也记入，不强制客户配额',()=>{
  const historical=Array.from({length:7},(_,i)=>({direction:marketDirections[i].name,plan:'创业者第一次对外换商务手机号'}))
  const c=coverageMemory([],historical)
  assert.ok(!c.opportunities.includes(customerChecks[0][0]))
  assert.equal(c.recentPlans.length,7)
  assert.match(c.distribution.join(' '),/创业者、中小企业主 7/)
  assert.ok(!c.opportunities.some(s=>s.includes('渠道商')))
})

test('自主检索去除近期关键词的换序重复，支持转向未覆盖的客群与主动提前结束',async t=>{
  const {run,tools,searched,calls}=fixture(t)
  const base=tools.generate
  tools.fetch=async()=>''
  const first=await run()
  const q=first.trace!.events.find(e=>e.step==='web_search')!.detail.split(' · ')[1]
  const queries=[q.split(' ').reverse().join(' '),'个人品牌 手机靓号 访谈','纪念礼赠 号码 接受意愿']
  let i=0
  tools.generate=async(c,s)=>{
    if(c.purpose!=='plan')return base(c,s)
    const query=queries[i++]
    if(i===3)return answer({query,direction:'转向礼赠用号',switchTo:{angle:'数字偏好与情感价值',lens:{...lens,customer:'礼赠客户'}}})
    return answer({query,direction:'个人品牌研究',lens,angle:'商务身份与个人形象'})
  }
  const next=await run({depth:'深度'})
  assert.equal(next.status,'done',next.error)
  assert.deepEqual(searched,[q,...queries.slice(1)])
  assert.equal(next.lens?.customer,'礼赠客户')
  assert.ok(next.trace!.events.some(e=>e.step==='切换研究对象'))
  tools.generate=async(c,s)=>c.purpose==='plan'?answer({query:'结束',lens,direction:'现有选题已充分覆盖',angle:'圈层与社会认同'}):base(c,s)
  const stopped=await run({includeHypotheses:true})
  assert.equal(stopped.status,'done')
  assert.deepEqual([stopped.created,stopped.searches,stopped.found],[0,0,0])
  assert.ok(!calls.some(c=>c.purpose==='hypothesis'))
})

test('无原文推演可主动返回空数组，没有补齐循环，也没有不必要的复核',async t=>{
  const {run,tools,calls}=fixture(t),base=tools.generate
  tools.search=async()=>[]
  tools.generate=async(c,s)=>{
    if(c.purpose!=='hypothesis')return base(c,s)
    calls.push(c)
    return answer({hypotheses:[]})
  }
  const j=await run({depth:'深度',includeHypotheses:true})
  assert.equal(j.status,'done',j.error)
  assert.deepEqual([j.created,j.found,j.shortfall],[0,0,undefined])
  assert.equal(calls.filter(c=>c.purpose==='hypothesis').length,1)
  assert.ok(!calls.some(c=>c.purpose==='review'))
})

test('联网与独立假设共同复核，换说法重复跳过，确有不同决策的细分场景单独保存',async t=>{
  const {db,run,tools,calls}=fixture(t),base=tools.generate
  const distinct={...leadIdeas[3],title:'已有商务手机号，收到同行推荐后，要不要另加私人号分开使用？'}
  tools.generate=async(c,s)=>{
    if(c.purpose==='demand')return answer({demands:[proposal()],hypotheses:[{...leadIdeas[1],title:'朋友聚会上大家用连号，我的普通手机号需要跟着换吗？'},distinct],summary:'三个候选'})
    if(c.purpose!=='review')return base(c,s)
    calls.push(c)
    return answer({reviews:[verdict('C1',['W1-1']),{...verdict('C2'),kind:'重复跳过',target:'C1',novelty:14,reason:'同伴示范引发的换号问题相同'},
      {...verdict('C3'),kind:'新增细分场景',target:'C1',novelty:67,usability:92,reason:'同样由同行触发，但需要决定公私分离与双号持有'}]})
  }
  const job=await run({depth:'深度',includeHypotheses:true})
  assert.equal(job.status,'done',job.error)
  assert.deepEqual([job.core,job.scenarios,job.created,job.duplicates,job.hypotheses],[1,1,2,1,1])
  assert.equal(calls.filter(c=>c.purpose==='review').length,1)
  const [first,second]=job.trace!.saved.map(v=>db.need('marketPoints',v.id))
  assert.equal(second.review?.relatedId,first.id)
  assert.equal(second.review?.kind,'新增细分场景')
  assert.equal(second.review?.novelty,67)
  assert.equal(second.confidence,'待验证')
  assert.equal(marketScore(second.ratings)?.score,86)
  assert.equal(marketRecommendation(second),83.4)
  assert.equal(marketRecommendation({...second,review:undefined}),86)
  assert.equal(job.trace!.reviews?.[1].target,first.title)
})

test('复核剔除错误引用，部分支持不升级可信度，纯假设不能复用无关腕表原文和预算',async t=>{
  const {db,run,tools}=fixture(t),base=tools.generate
  const watch='购买二手高端腕表时，受访者想确认保卡和购买凭证是否齐全。'
  tools.search=async()=>[{url,title:'经营者换号访谈'},{url:url+'-watch',title:'二手腕表消费访谈'}]
  tools.fetch=async u=>u===url?direct:watch
  tools.generate=async(c,s)=>{
    if(c.purpose==='select')return answer({picks:[1,2]})
    if(c.purpose==='demand'){
      const p=proposal(),ref={...p.evidence[0],ref:'W2-1'}
      return answer({demands:[{...p,evidence:[...p.evidence,ref]},{...p,title:'换商务手机号担心老客户失联，该保留旧号吗？',need:'旧号码如何维持老客联络',band:'5–10 万元',evidence:[ref]}],summary:'需要检查类比边界'})
    }
    if(c.purpose!=='review')return base(c,s)
    const removed={ref:'W2-1',relation:'无关',fresh:false,reason:'保卡与老客户转移没有共同决策机制'}
    return answer({reviews:[{...verdict('C1'),evidence:[{ref:'W1-1',relation:'部分支持',fresh:true,reason:'只能说明同行可见性'},removed]},
      {...verdict('C2'),evidence:[removed]}]})
  }
  const j=await run({includeHypotheses:true})
  assert.equal(j.status,'done',j.error)
  assert.deepEqual([j.created,j.pending,j.hypotheses],[2,2,1])
  const [a,b]=j.trace!.saved.map(v=>db.need('marketPoints',v.id))
  assert.equal(a.sources.length,1)
  assert.deepEqual(j.trace!.saved[0].refs,['W1-1'])
  assert.equal(a.sources[0].relation,'部分支持')
  assert.equal(a.confidence,'待验证')
  assert.deepEqual([b.sources,b.region,b.band,b.carriers,b.levels,b.origin],[[],'','',[],[],'AI 假设'])
  assert.ok(!JSON.stringify(b).includes('腕表'))
  const specified=await run({focus:'只要原文',includeHypotheses:true})
  assert.equal(specified.created,0)
  assert.ok(specified.trace?.skipped.some(s=>s.reason.includes('缺少相关原文')))
})

test('标题和错引不作证，跨卡交换引用、错认竞价主体时不能入库',async t=>{
  const {db,run,tools}=fixture(t),base=tools.generate
  const headline='手机靓号一场拍卖引来十七位竞买人'
  tools.search=async()=>[{url,title:headline}]
  tools.fetch=async()=>headline+'\n17人合计出价47轮，最后一位竞买人拍下了这个手机靓号。'
  tools.generate=async(c,s)=>{
    if(c.purpose==='demand')return answer({demands:[proposal(),{...proposal('买家竞拍手机号一人出价47轮，为什么？'),evidence:[{...proposal().evidence[0],ref:'W1-2'}]}],summary:'候选需要核验'})
    if(c.purpose==='review')return answer({reviews:[verdict('C1',['W1-1']),{...verdict('C2',['W1-1']),valid:false,reason:'合计轮次不等于单个买家的出价次数'}]})
    return base(c,s)
  }
  const j=await run()
  assert.equal(j.status,'done',j.error)
  assert.equal(db.all('marketPoints').length,0)
  assert.match(j.trace!.reviews![0].evidence[0].reason,/只有网页标题/)
  assert.equal(j.trace!.reviews![1].evidence[0].relation,'无关')
  assert.equal(j.trace!.skipped.length,2)
})

test('高价竞得后因协议条件反悔可研究。欠费、赔偿或普通套餐不算高价购号',async t=>{
  const {tools,run,db}=fixture(t),base=tools.generate
  const quote='男子以37460元的价格竞得手机靓号，拍下后才发现靓号过户有协议条件，需要每月最低消费600元、预存话费7200元，于是反悔了。'
  tools.fetch=async()=>quote
  tools.generate=async(c,s)=>c.purpose==='demand'?answer({demands:[{...proposal('拍下手机靓号才看到最低消费条件，我会放弃付款吗？'),
    topic:'履约条件',need:'高价购号之前核实成交条件',decision:'竞买人发现过户条件后反悔。',evidence:[{...proposal().evidence[0],channel:'新闻媒体',type:'事件驱动需求'}]}],summary:'确认拒付原因'}):base(c,s)
  const j=await run()
  assert.equal(j.created,1,j.error)
  const [source]=db.all('marketPoints')[0].sources
  assert.ok(highValueBlocker([source]))
  assert.ok(highValueBlocker([{...source,quote:quote.replace('37460','37,460')}]))
  assert.ok(!highValueBlocker([{...source,quote:'我的手机靓号转网被要求赔偿37460元，最后放弃了转网。'}]))
  assert.ok(!highValueBlocker([{...source,quote:'我办理了手机靓号，合约违约金37460元，放弃了转网。'}]))
  assert.ok(!highValueBlocker([{...source,relation:'部分支持'}]))
})

test('跨网址的旧事件转载没有新的信息，不作深化。有效补证保留旧卡原分和作者',async t=>{
  const {db,run,tools}=fixture(t),base=tools.generate
  const first=await run(),seed=db.need('marketPoints',first.trace!.saved[0].id)
  tools.search=async()=>[{url:url+'/b',title:'新页面'}]
  tools.fetch=async()=>second
  let fresh=false
  tools.generate=async(c,s)=>{
    if(c.purpose==='demand')return answer({demands:[{...proposal('商会活动能不能促使我更换手机号？'),ratings:ratings(54)}],summary:'新来源'})
    if(c.purpose==='review')return answer({reviews:[{...verdict('C1'),kind:'深化已有需求',target:'H1',novelty:20,
      evidence:[{ref:'W1-1',relation:'直接支持',fresh,reason:fresh?'另一位买家亲述':'同一事件的转载'}]}]})
    return base(c,s)
  }
  const duplicate=await run({seedId:seed.id,focus:'再核对材料'})
  assert.deepEqual([duplicate.merged,duplicate.duplicates,duplicate.created],[0,1,0])
  assert.deepEqual(db.need('marketPoints',seed.id),seed)
  fresh=true
  const more=await run({seedId:seed.id,focus:'补充新案例'})
  assert.equal(more.merged,1,more.error)
  const p=db.need('marketPoints',seed.id)
  assert.equal(p.sources.length,2)
  assert.deepEqual(p.review,seed.review)
  assert.deepEqual(p.ratings,seed.ratings)
  assert.equal(p.creator,seed.creator)
  assert.equal(more.trace!.saved[0].review?.kind,'深化已有需求')
  assert.deepEqual(more.trace!.saved[0].refs,['W1-1'])
})

test('复核期间关联对象修改或同期新增同一题，都不能越过事务复查',async t=>{
  const {db,tools,run,action}=fixture(t),base=tools.generate
  const p=action('marketSave',{fields:fields()})
  const seed=db.need('marketPoints',p.id)
  tools.generate=async(c,s)=>{
    if(c.purpose==='review'){
      action('marketSave',{...seed,fields:{...seed,scene:'负责人已经更换，改为接班人择号'}})
      return answer(mockReviews(c))
    }
    return base(c,s)
  }
  const j=await run()
  assert.equal(j.status,'done',j.error)
  assert.deepEqual([j.created,j.merged],[0,0])
  assert.match(j.trace!.skipped[0].reason,/编辑/)
  assert.equal(db.need('marketPoints',seed.id).sources.length,0)
  const candidate=leadIdeas[2]
  tools.generate=async(c,s)=>{
    if(c.purpose==='demand')return answer({demands:[],hypotheses:[candidate],summary:'新题'})
    if(c.purpose==='review')action('marketSave',{fields:candidate})
    return base(c,s)
  }
  const newer=await run({includeHypotheses:true})
  assert.equal(newer.status,'done',newer.error)
  assert.equal(newer.created,0)
  assert.equal(newer.duplicates,1)
  assert.equal(db.all('marketPoints').length,2)
})

test('同一轮审核时，无法核实目标和极低新颖性均不入库，同批补证只计一张卡',async t=>{
  const {db,run,tools}=fixture(t),base=tools.generate
  tools.fetch=async()=>direct+'\n'+second
  tools.generate=async(c,s)=>{
    if(c.purpose==='demand')return answer({demands:[proposal(),{...proposal('是否值得为了和生意伙伴保持相同商务形象换手机号？'),evidence:[{...proposal().evidence[0],ref:'W1-2'}]}],
      hypotheses:leadIdeas.slice(2,4),summary:'同批补证'})
    if(c.purpose==='review')return answer({reviews:[verdict('C1',['W1-1']),{...verdict('C2',['W1-2']),kind:'深化已有需求',target:'C1'},
      {...verdict('C3'),kind:'新增细分场景',target:'H999'},{...verdict('C4'),novelty:5}]})
    return base(c,s)
  }
  const j=await run({depth:'标准',includeHypotheses:true})
  assert.equal(j.status,'done',j.error)
  assert.deepEqual([j.created,j.merged,j.duplicates,j.trace!.skipped.length],[1,0,1,2])
  assert.deepEqual(j.trace!.saved[0].refs,['W1-1','W1-2'])
  assert.equal(db.all('marketPoints')[0].sources.length,2)
})
