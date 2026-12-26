import assert from 'node:assert/strict'
import {test} from 'node:test'
import {mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {setTimeout as wait} from 'node:timers/promises'
import {activeJob,blankRequest,defaultSupply} from '../shared/creative.ts'
import {defaultSettings} from '../shared/harness.ts'
import {callTool} from '../server/harness/task.ts'
import type {Task} from '../server/harness/task.ts'
import {authArgs,authHome,loginEnv} from '../server/harness/config.ts'
import {cliArgs,executeCodex} from '../server/harness/cli.ts'
import {startGateway} from '../server/harness/gateway.ts'
import {reserve} from '../server/harness/meter.ts'
import {workbench,mockEnv,mockKey,study,sample,idea,ideaReview,demand,verdict} from './harnessSupport.ts'

const none={summary:'本轮没有可独立核对的增量',selected:[]}
const result={summary:'商品报告已核对',selected:['S1']}
async function expectStep(condition:()=>boolean){
  for(let i=0;i<200;i++){
    if(condition())return
    await wait(10)
  }
  assert.fail('未到达预期任务状态')
}
test('管理端读取连接状态、按部门设置默认值，任务确认与当前单价绑定，员工端不可调用',async t=>{
  const env={...mockEnv}
  let started=0
  const {api,db,status,product,marketRun,ideaRun}=await workbench(t,async()=>{started++;return none},env)
  assert.equal(status.available,true)
  assert.equal(status.profiles.flash.model,'deepseek-flash')
  assert.equal(status.profiles.pro.ready,true)
  assert.equal(status.profiles.chatgpt.ready,false)
  assert.equal(status.profiles.relay.ready,true)
  assert.equal(status.skills.idea.length,2)
  assert.ok(!JSON.stringify(status).includes(mockKey))
  assert.ok(!JSON.stringify(status).includes('mock.example.org'))
  await api('harness/settings',{...defaultSettings,concurrency:4},400)
  const settings={...defaultSettings,concurrency:2,defaults:{...defaultSettings.defaults,idea:{profile:'pro',depth:'深度',budget:2.1}}}
  const saved=await api('harness/settings',settings)
  assert.equal(saved.updatedAt>0,true)
  assert.equal((await api('state')).harnessSettings[0].defaults.idea.profile,'pro')
  await api('harness/settings',settings,409)
  await api('research/run',{...product(),paid:false},400)
  await api('research/run',{...product(),budget:0},400)
  await api('research/run',{...product(),execution:undefined},400)
  await api('ideas/run',{paid:true,request:{...blankRequest(),budget:1}},409)
  const m=marketRun()
  await api('market/run',{...m,request:{...m.request,searchRate:.0001}},409)
  await api('research/run',product('chatgpt'),409)
  env.JHB_OPENAI_OUTPUT_CNY='41'
  await api('research/run',product('openai'),409)
  env.JHB_RELAY_BASE_URL='http://not-valid.example.org'
  assert.equal((await api('harness/status')).profiles.relay.ready,false)
  await api('ideas/run',ideaRun('relay'),409)
  await api('view',{view:'staff'})
  await api('harness/status',undefined,403)
  await api('harness/settings',saved,403)
  await api('research/run',product(),403)
  await api('ideas/run',ideaRun(),403)
  await api('market/run',marketRun(),403)
  assert.deepEqual((await api('state')).harnessSettings,[])
  assert.equal(db.all('productJobs').length,0)
  assert.equal(started,0)
})

test('GPT 订阅使用本空间登录，无效凭据不算就绪，CLI 禁用个人配置、Shell 和内置联网工具',async t=>{
  let checked=false
  const {api,db,done,product,app}=await workbench(t,async task=>{
    const p={...task.provider,profile:'chatgpt' as const,model:'gpt-5.4',endpoint:''}
    const gateway=await startGateway({...task,provider:p},async()=>{throw Error('订阅不能走 API')})
    try{
      const args=cliArgs({...task,provider:p},authHome(db),gateway)
      assert.ok(args.includes('--ignore-user-config')&&args.includes('read-only'))
      assert.ok(args.includes('--no-subagents')&&args.includes('shell_tool'))
      assert.ok(args.includes('forced_login_method="chatgpt"')&&args.includes('model_provider="openai"'))
      assert.ok(!args.join(' ').includes('workbench.base_url'))
      assert.ok(!args.join(' ').includes(gateway.token))
      checked=true
    }finally{gateway.close()}
    return none
  })
  const home=authHome(db)
  assert.notEqual(home,authHome(app.demo))
  const env=loginEnv(home)
  assert.equal(env.CODEX_HOME,home)
  assert.equal(env.OPENAI_API_KEY,undefined)
  assert.equal(env.CODEX_ACCESS_TOKEN,undefined)
  assert.ok(authArgs('login',true).includes('--device-auth'))
  mkdirSync(home,{recursive:true})
  writeFileSync(join(home,'auth.json'),'{}')
  assert.equal((await api('harness/status')).profiles.chatgpt.ready,false)
  const j=await done('productJobs',(await api('research/run',product())).id)
  assert.equal(j.status,'done',j.error)
  assert.ok(checked)
})

test('OpenAI 自主构思不依赖 DeepSeek，涉及联网的任务和计划需单独授权检索能力',async t=>{
  let count=0
  const {api,done,db,marketRun,ideaRun}=await workbench(t,async task=>{
    count++
    assert.equal(task.tools.some(x=>x.name==='web_search'),false)
    return none
  },mockEnv,false)
  const run=ideaRun('openai')
  const j=await done('ideaJobs',(await api('ideas/run',run)).id)
  assert.equal(j.status,'done',j.error)
  await api('market/run',marketRun('openai'),409)
  await api('ideas/run',{...run,supply:defaultSupply()},409)
  const plan={title:'每日检查',enabled:true,review:true,weekdays:[1],time:'08:00',request:run.request,supply:defaultSupply()}
  await api('do/ideaSchedule',{fields:plan,paid:true},409)
  assert.equal(db.all('ideaSchedules').length,0)
  assert.equal(count,1)
})

test('跨部门排队、取消等待中的任务、释放名额和终止执行中的任务均不写入草稿',async t=>{
  const entered:string[]=[]
  const {api,db,done,product,marketRun,ideaRun}=await workbench(t,async task=>{
    entered.push(task.department)
    if(task.department==='product'){
      await callTool(task,'submit_study',study)
      await new Promise<void>(resolve=>task.signal.addEventListener('abort',()=>resolve(),{once:true}))
      return result
    }
    return none
  })
  const p=await api('research/run',product())
  await expectStep(()=>db.need('productJobs',p.id).step==='工具完成')
  const i=await api('ideas/run',ideaRun()),m=await api('market/run',marketRun())
  assert.equal(db.need('ideaJobs',i.id).status,'queued')
  assert.equal(db.need('marketJobs',m.id).status,'queued')
  assert.equal(db.need('marketJobs',m.id).startedAt,0)
  await api('ideas/stop',i)
  await api('research/stop',p)
  assert.equal((await done('productJobs',p.id)).status,'cancelled')
  assert.equal((await done('ideaJobs',i.id)).status,'cancelled')
  assert.equal((await done('marketJobs',m.id)).status,'done')
  assert.deepEqual(entered,['product','market'])
  assert.equal(db.all('studies').length,0)
  await api('research/stop',p,409)
})

test('库存变更、无效候选编号、失败后手动重试和最终保存互相隔离',async t=>{
  let mode='change'
  const {api,db,done,product}=await workbench(t,async task=>{
    await callTool(task,'submit_study',study)
    if(mode==='change')task.db.put('assets',{...sample,price:9000000,updatedAt:2})
    return mode==='fake'?{...result,selected:['S9']}:result
  })
  const first=await done('productJobs',(await api('research/run',product())).id)
  assert.equal(first.status,'failed')
  assert.match(first.error,/变化/)
  assert.equal(db.all('studies').length,0)
  mode='fake'
  const retry={...product(),previousId:first.id}
  await api('research/run',{...retry,paid:false},400)
  const duplicate=await done('productJobs',(await api('research/run',retry)).id)
  assert.equal(duplicate.status,'failed')
  assert.match(duplicate.error,/编号/)
  assert.equal(db.all('studies').length,0)
  mode='save'
  const last=await done('productJobs',(await api('research/run',retry)).id)
  assert.equal(last.status,'done',last.error)
  assert.equal(last.previousId,first.id)
  assert.equal(db.all('studies').length,1)
})

test('超时停止三个部门，阻止迟到的候选入库',async t=>{
  const {api,db,done,product,ideaRun,marketRun}=await workbench(t,async task=>{
    if(task.department==='product')await callTool(task,'submit_study',study)
    if(!task.signal.aborted)await new Promise<void>(resolve=>task.signal.addEventListener('abort',()=>resolve(),{once:true}))
    return task.department==='product'?result:none
  },mockEnv,true,()=>AbortSignal.timeout(60))
  const p=await done('productJobs',(await api('research/run',product())).id)
  const i=await done('ideaJobs',(await api('ideas/run',ideaRun())).id)
  const m=await done('marketJobs',(await api('market/run',marketRun())).id)
  for(const job of [p,i,m]){
    assert.equal(job.status,'failed')
    assert.match(job.error,/超时/)
    assert.ok(!activeJob(job))
  }
  assert.equal(db.all('studies').length,0)
  assert.equal(db.all('marketPoints').length,0)
})

test('模型请求先预留费用。额度不足时不请求，缺少用量和模型异常时保留估算',async t=>{
  let attempts=0
  const {api,product,done}=await workbench(t,task=>executeCodex(task,async()=>{
    attempts++
    return new Response(mockKey,{status:429})
  }))
  const small=await done('productJobs',(await api('research/run',{...product(),budget:.0001})).id)
  assert.equal(small.status,'failed')
  assert.match(small.error,/预算不足/)
  assert.equal(attempts,0)
  const failed=await done('productJobs',(await api('research/run',product())).id)
  assert.equal(failed.status,'failed')
  assert.match(failed.error,/429/)
  assert.equal(attempts,1)
  assert.ok(failed.estimate>0&&failed.estimate<=2)
  assert.equal(failed.run.usageEstimated,true)
  assert.ok(!JSON.stringify(failed).includes(mockKey))
})

test('任务网关要求独立授权，只接受当前部门的工具，费用结算不能重复',async t=>{
  let ok=false
  const {api,product,done}=await workbench(t,async(task:Task)=>{
    const gateway=await startGateway(task,async()=>{throw Error('不应发起外部请求')})
    try{
      const call=(token:string,name:string)=>fetch(gateway.url+'/mcp',{method:'POST',headers:{authorization:'Bearer '+token},
        body:JSON.stringify({id:1,jsonrpc:'2.0',method:'tools/call',params:{name,arguments:{}}})})
      assert.equal((await call('wrong','history')).status,403)
      assert.equal((await (await call(gateway.token,'review_demands')).json()).result.isError,true)
      const lease=reserve(task,800)
      lease.settle({input_tokens:100,output_tokens:30})
      lease.settle({input_tokens:100,output_tokens:30})
      assert.equal(task.job.inputTokens,100)
      assert.equal(task.job.outputTokens,30)
      assert.equal(task.job.run?.reserved,0)
      ok=true
    }finally{gateway.close()}
    return none
  })
  const j=await done('productJobs',(await api('research/run',product())).id)
  assert.equal(j.status,'done',j.error)
  assert.equal(ok,true)
})

test('同一 CLI 内完成供给策略和自评，下一轮费用不足不回滚已收录创意',async t=>{
  const {api,db,done,ideaRun}=await workbench(t,async task=>{
    await callTool(task,'choose_strategy',{strategy:'自主创新',picks:[],web:'自主研究',focus:'春节周年纪念年份',reason:'结合创业经历'})
    await callTool(task,'propose_idea',idea)
    await callTool(task,'review_idea',{...ideaReview,code:'I1'})
    task.job.estimate=task.job.request.budget
    return {summary:'仅保留一条',selected:['I1']}
  })
  const j=await done('ideaJobs',(await api('ideas/run',{...ideaRun(),supply:{...defaultSupply(),goal:2,maxRounds:2}})).id)
  assert.equal(j.status,'done',j.error)
  assert.equal(j.resultIds.length,1)
  assert.equal(j.supply?.strategy,'自主创新')
  assert.match(j.supply?.stop||'',/费用/)
  assert.equal(db.all('ideaJobs').length,1)
})

test('市场研究拒绝假引文、遗漏复核和未经授权的假设，允许原文不足时零新增',async t=>{
  let checks=0
  const {api,db,marketRun,done}=await workbench(t,async task=>{
    await assert.rejects(callTool(task,'propose_demand',demand()),/引文/)
    await assert.rejects(callTool(task,'propose_demand',{...demand(),discovery:'潜在推理',evidence:[]}),/依据/)
    await assert.rejects(callTool(task,'web_fetch',{id:'R99'}),/来源/)
    await callTool(task,'web_search',{query:'广东靓号圈层认同'})
    await callTool(task,'web_fetch',{id:'R1'})
    await callTool(task,'propose_demand',demand())
    await assert.rejects(callTool(task,'review_demands',{reviews:[verdict('C1')]}),/逐段/)
    const review={...verdict('C1',['W1-1']),kind:'重复跳过'}
    await callTool(task,'review_demands',{reviews:[review]})
    checks++
    return none
  })
  const j=await done('marketJobs',(await api('market/run',marketRun())).id)
  assert.equal(j.status,'done',j.error+' '+JSON.stringify(j.trace?.events.slice(-5)))
  assert.equal(checks,1)
  assert.equal(j.created,0)
  assert.equal(j.duplicates,1)
  assert.equal(j.estimate,.01)
  assert.equal(db.all('marketPoints').length,0)
})

test('停用或删除创意计划立即中止在途研究，保存被拒时不会中止原计划',async t=>{
  const signals:AbortSignal[]=[]
  const {app,api,db,ideaRun}=await workbench(t,async task=>{
    signals.push(task.signal)
    await new Promise<void>(resolve=>task.signal.addEventListener('abort',()=>resolve(),{once:true}))
    return none
  })
  const fields={title:'计划中止验收',enabled:true,review:true,weekdays:[0,1,2,3,4,5,6],time:'16:00',
    request:ideaRun('openai').request,supply:{...defaultSupply(),strategies:['自主创新']}}
  const {id}=await api('do/ideaSchedule',{fields,paid:true})
  const fire=async(n:number)=>{
    db.put('ideaSchedules',{...db.need('ideaSchedules',id),nextAt:Date.now()-1})
    app.ideas.tick()
    await expectStep(()=>signals.length===n)
    const plan=db.need('ideaSchedules',id)
    assert.equal(db.need('ideaJobs',plan.lastJob).status,'running')
    return plan
  }
  const first=await fire(1)
  const ref={id,updatedAt:first.updatedAt}
  await api('do/ideaSchedule',{...ref,fields,paid:false},400)
  assert.equal(signals[0].aborted,false)
  await api('do/ideaSchedule',{...ref,fields:{...fields,enabled:false}})
  assert.equal(signals[0].aborted,true)
  const stopped=db.need('ideaJobs',first.lastJob)
  assert.equal(stopped.status,'cancelled')
  assert.match(stopped.supply?.stop||'',/已停用/)
  assert.equal(stopped.supply?.next,undefined)
  await api('do/ideaSchedule',{id,updatedAt:db.need('ideaSchedules',id).updatedAt,fields,paid:true})
  const second=await fire(2)
  await api('do/deleteIdeaSchedule',{id,updatedAt:second.updatedAt})
  assert.ok(signals[1].aborted)
  assert.equal(db.need('ideaJobs',second.lastJob).status,'cancelled')
  assert.equal(db.all('ideaJobs').length,2)
})

test('断开临时 DeepSeek 只中止依赖它的研究和计划，其他模型的商品及纯构思仍可完成',async t=>{
  const signals=new Map<string,AbortSignal>()
  let release!:()=>void
  const hold=new Promise<void>(resolve=>{release=resolve})
  const {api,db,done,product,ideaRun,marketRun}=await workbench(t,async task=>{
    signals.set(task.department,task.signal)
    await Promise.race([hold,new Promise<void>(resolve=>task.signal.addEventListener('abort',()=>resolve(),{once:true}))])
    return none
  },mockEnv,false)
  const http=globalThis.fetch
  t.mock.method(globalThis,'fetch',(url:string,init:RequestInit)=>{
    if(url==='https://api.deepseek.com/models')return Response.json({data:[{id:'deepseek-flash'}]})
    assert.match(url,/^http:\/\/127\.0\.0\.1:/)
    return http(url,init)
  })
  await api('ideas/connection',{action:'connect',key:mockKey})
  await api('harness/settings',{...defaultSettings,concurrency:3})
  await api('research/daily',{...product(),enabled:true,time:'23:59',updatedAt:0})
  const fields={title:'保留独立计划',enabled:true,review:true,weekdays:[1,2],time:'09:00',request:ideaRun('relay').request}
  const {id}=await api('do/ideaSchedule',{fields,paid:true})
  const p=await api('research/run',product('openai'))
  const i=await api('ideas/run',ideaRun('relay'))
  const m=await api('market/run',marketRun('openai'))
  const queue=await api('ideas/run',ideaRun('pro'))
  await expectStep(()=>signals.size===3)
  await api('ideas/connection',{action:'disconnect'})
  assert.equal(signals.get('market')?.aborted,true)
  assert.equal(signals.get('product')?.aborted,false)
  assert.equal(signals.get('idea')?.aborted,false)
  assert.equal(db.need('productSchedules','daily').enabled,false)
  assert.equal(db.need('ideaSchedules',id).enabled,true)
  release()
  assert.equal((await done('productJobs',p.id)).status,'done')
  assert.equal((await done('ideaJobs',i.id)).status,'done')
  assert.equal((await done('marketJobs',m.id)).status,'cancelled')
  assert.equal((await done('ideaJobs',queue.id)).status,'cancelled')
})
