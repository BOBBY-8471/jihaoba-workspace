import {test} from 'node:test'
import assert from 'node:assert/strict'
import {executeCodex} from '../server/harness/cli.ts'
import {skillFiles} from '../server/harness/skills.ts'
import type {Task} from '../server/harness/task.ts'
import {connections} from '../shared/harness.ts'
import {workbench,demand,idea,ideaReview,lens,link,direct,mockKey,sample,study,verdict} from './harnessSupport.ts'

type Action=[string,object]
type Payload={model:string;tools:{name:string;type:string}[];input:{type:string;output?:unknown}[];max_output_tokens:number}
function response(i:number,action:Action|undefined,selected:string[]){
  const id='resp_'+i
  const output=action?{type:'function_call',name:'mcp__workbench__'+action[0],arguments:JSON.stringify(action[1]),call_id:'call_'+i,id:'fc_'+i,status:'completed'}:
    {type:'message',role:'assistant',id:'msg_'+i,status:'completed',content:[{type:'output_text',text:JSON.stringify({summary:'本轮离线功能验证完成',selected}),annotations:[]}]}
  const events=[
    {type:'response.created',response:{id,status:'in_progress'}},
    {type:'response.output_item.added',output_index:0,item:{...output,status:'in_progress',...action?{arguments:''}:{content:[]}}},
    {type:'response.output_item.done',output_index:0,item:output},
    {type:'response.completed',response:{id,status:'completed',output:[output],usage:{input_tokens:200,output_tokens:30,total_tokens:230,input_tokens_details:{cached_tokens:0},output_tokens_details:{reasoning_tokens:0}}}}
  ]
  return new Response(events.map(x=>'event: '+x.type+'\ndata: '+JSON.stringify(x)+'\n\n').join(''),{headers:{'content-type':'text/event-stream'}})
}

// One real, isolated project CLI process for each task, with model turns supplied
// by this file. No upstream fetch implementation or live web provider is used.
function replay(t:Task,actions:Action[],selected:string[],errors:unknown[]){
  let n=0
  const fetcher:typeof fetch=async(url,input)=>{
    try{
      const raw=String(input?.body),body=JSON.parse(raw) as Payload
      assert.equal(url,t.provider.endpoint)
      assert.equal(new Headers(input?.headers).get('authorization'),'Bearer '+mockKey)
      assert.equal(body.model,t.provider.model)
      assert.ok(body.tools.length>=7)
      assert.ok(body.tools.every(tool=>tool.type==='function'&&tool.name.startsWith('mcp__workbench__')))
      assert.ok(body.max_output_tokens>=256)
      for(const secret of [sample.title,sample.origin.file,mockKey,'USERPROFILE','<environment_context>','C:\\\\Users\\\\','/.codex/','<skills_instructions>']){
        assert.ok(!raw.includes(secret),'模型上下文包含非授权数据 '+(secret===mockKey?'KEY':secret))
      }
      assert.ok(!raw.includes('mcp__workbench__web_search')||t.department==='market')
      const action=actions[n]
      if(action)assert.ok(body.tools.some(tool=>tool.name==='mcp__workbench__'+action[0]),'缺少工具 '+action[0])
      assert.equal(body.input.filter(i=>i.type==='function_call_output').length,n)
      return response(++n,action,selected)
    }catch(e){errors.push(e);return new Response('',{status:400})}
  }
  return executeCodex(t,fetcher)
}
test('创意部 Flash 标准档保持高推理，单次输出上限 30000 且受剩余预算约束',async t=>{
  const requests:{max_output_tokens:number;reasoning:{effort:string}}[]=[]
  const {api,done,ideaRun}=await workbench(t,task=>executeCodex(task,async(_url,input)=>{
    const {max_output_tokens,reasoning}=JSON.parse(String(input?.body))
    requests.push({max_output_tokens,reasoning})
    return response(1,undefined,[])
  }))
  for(const budget of [1,.2]){
    const body=ideaRun()
    body.request.budget=budget
    const job=await done('ideaJobs',(await api('ideas/run',body)).id)
    assert.equal(job.status,'done',job.error)
    assert.ok(job.estimate>0&&job.estimate<=budget)
  }
  assert.deepEqual(requests.map(r=>r.reasoning.effort),['high','high'])
  assert.equal(requests[0].max_output_tokens,30_000)
  assert.ok(requests[1].max_output_tokens>=256&&requests[1].max_output_tokens<25_000)
})
test('三部门分别使用一次项目 CLI，模型经 Responses 回放，自选技能、读取受限工具、提交并事务入库',async t=>{
  const errors:unknown[]=[],sessions:string[]=[]
  const {api,db,done,product,ideaRun,marketRun,reads,searches}=await workbench(t,async task=>{
    const d=task.department
    sessions.push(d)
    const actions:Action[]=[['read_skill',{name:skillFiles(d)[0].name}],['history',{}]]
    if(d==='product')return replay(task,[...actions,['inventory',{leastStudied:true}],['submit_study',study]],['S1'],errors)
    if(d==='idea')return replay(task,[...actions,['propose_idea',idea],['review_idea',{...ideaReview,code:'I1'}]],['I1'],errors)
    return replay(task,[...actions,['coverage',{}],['source_history',{}],
      ['research_direction',{lens,angle:'圈层与社会认同',direction:'研究商会同行的号码选择会否影响购号意愿'}],
      ['web_search',{query:'广东靓号圈层认同'}],['web_fetch',{id:'R1'}],['propose_demand',demand()],
      ['review_demands',{reviews:[verdict('C1',['W1-1'])]}]],['C1'],errors)
  })
  function verify(job:{status:string;error:string;trace?:{events:unknown[]};run?:{calls:number;skills:string[];toolCalls:number};inputTokens:number;outputTokens:number;estimate:number},calls:number){
    if(errors.length)throw errors[0]
    assert.equal(job.status,'done',job.error+' '+JSON.stringify(job.trace?.events.slice(-10)))
    assert.equal(job.run?.skills.length,1)
    assert.equal(job.run?.toolCalls,calls-1)
    assert.equal(job.run?.calls,calls)
    assert.equal(job.inputTokens,calls*200)
    assert.equal(job.outputTokens,calls*30)
    assert.ok(job.estimate>0&&job.estimate<2)
  }
  const pj=await done('productJobs',(await api('research/run',product())).id)
  verify(pj,5)
  assert.equal(pj.count,1)
  assert.equal(db.all('studies')[0].id,pj.studyId)
  const ij=await done('ideaJobs',(await api('ideas/run',ideaRun('pro'))).id)
  verify(ij,5)
  assert.equal(ij.resultIds.length,1)
  assert.equal(db.need('assets',ij.resultIds[0]).state,'paused')
  const mj=await done('marketJobs',(await api('market/run',marketRun())).id)
  verify(mj,10)
  assert.equal(mj.created,1)
  assert.equal(mj.pages,1)
  assert.equal(searches.length,1)
  assert.deepEqual(reads,[link])
  const source=db.all('marketPoints')[0].sources[0]
  assert.equal(source.url,link)
  assert.equal(source.quote,direct)
  assert.deepEqual(sessions,['product','idea','market'])
  const state=await api('state')
  assert.ok(!JSON.stringify(state).includes(mockKey))
  assert.ok(!state.productJobs[0].trace)
  assert.equal((await api('research/tasks/'+pj.id)).trace.events.length,pj.trace.events.length)
})
test('OpenAI 官方 API 与兼容中转使用同一 CLI，按配置切换模型并允许零新增',async t=>{
  const errors:unknown[]=[]
  const {api,done,db,product}=await workbench(t,task=>replay(task,[['knowledge',{}]],[],errors))
  for(const profile of ['openai','relay'] as const){
    const j=await done('productJobs',(await api('research/run',product(profile))).id)
    if(errors.length)throw errors[0]
    assert.equal(j.status,'done',connections[profile]+' '+j.error)
    assert.equal(j.run.profile,profile)
    assert.equal(j.run.calls,2)
    assert.equal(j.count,0)
    assert.equal(j.model,profile==='openai'?'gpt-5.4':'compat-model')
  }
  assert.equal(db.all('studies').length,0)
})
