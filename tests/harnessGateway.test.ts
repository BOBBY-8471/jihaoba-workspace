import assert from 'node:assert/strict'
import {test} from 'node:test'
import {executeCodex} from '../server/harness/cli.ts'
import {startGateway} from '../server/harness/gateway.ts'
import {skillFiles} from '../server/harness/skills.ts'
import {workbench} from './harnessSupport.ts'

const headers={'content-type':'text/event-stream'}
const sse=(...events:object[])=>events.map(e=>'data: '+JSON.stringify(e)+'\r\n\r\n').join('')
const incomplete={type:'response.incomplete',response:{id:'resp_1',status:'incomplete',usage:{input_tokens:320,output_tokens:62}}}
const unapproved={type:'response.output_item.added',output_index:0,item:{type:'custom_tool_call',name:'apply_patch'}}
const before={type:'response.created',response:{id:'resp_1',status:'in_progress',output:[]}}
const none={summary:'本轮无新增',selected:[]}

test('Responses 断流、超出输出限制和返回非授权工具均中断，已返回用量可结算且无成果入库',async t=>{
  const fixtures=[
    {body:sse(before),issue:/中断/},
    {body:sse(before,incomplete),issue:/输出未完成/},
    {body:sse(before,unapproved),issue:/未授权工具/}
  ]
  let index=0
  const {api,db,product,done}=await workbench(t,task=>executeCodex(task,async()=>new Response(fixtures[index++].body,{headers})))
  for(const [i,{issue}] of fixtures.entries()){
    const job=await done('productJobs',(await api('research/run',product())).id)
    assert.equal(job.status,'failed')
    assert.match(job.error,issue)
    assert.equal(job.run.calls,1)
    assert.equal(job.inputTokens,i===1?320:0)
    assert.equal(job.outputTokens,i===1?62:0)
    assert.equal(job.run.usageEstimated||false,i!==1)
    assert.equal(job.run.toolCalls,0)
  }
  assert.equal(index,fixtures.length)
  assert.equal(db.all('studies').length,0)
})

test('项目 CLI 只接收本部门技能目录和研究规则，拆分的中文事件可正常完成',async t=>{
  const requests:string[]=[]
  const {api,product,ideaRun,marketRun,done}=await workbench(t,task=>executeCodex(task,async(_url,init)=>{
    const body=JSON.parse(String(init?.body))
    requests.push(JSON.stringify([body.instructions,body.input]))
    const item={type:'message',id:'msg_1',status:'completed',role:'assistant',
      content:[{type:'output_text',text:JSON.stringify(none),annotations:[]}]}
    const data=Buffer.from(sse(before,{type:'response.output_item.added',output_index:0,item:{...item,status:'in_progress',content:[]}},
      {type:'response.output_item.done',output_index:0,item},
      {type:'response.completed',response:{id:'resp_1',status:'completed',output:[item],usage:{input_tokens:30,output_tokens:18}}}))
    const split=data.indexOf('本轮')+1
    return new Response(new ReadableStream({start(controller){
      controller.enqueue(data.subarray(0,split))
      controller.enqueue(data.subarray(split))
      controller.close()
    }}),{headers})
  }))
  const runs=[
    await done('productJobs',(await api('research/run',product())).id),
    await done('ideaJobs',(await api('ideas/run',ideaRun())).id),
    await done('marketJobs',(await api('market/run',marketRun())).id)
  ]
  assert.equal(requests.length,3)
  const departments=['product','idea','market'] as const
  for(const [i,job] of runs.entries()){
    assert.equal(job.status,'done',job.error)
    assert.equal(job.run!.summary,none.summary)
    assert.equal(job.inputTokens+job.outputTokens,48)
    assert.deepEqual(job.run!.skills,[])
    for(const dept of departments)for(const file of skillFiles(dept)){
      assert.equal(requests[i].includes(file.description),departments[i]===dept)
    }
  }
})

test('非命名空间的流式函数也要校验授权，关闭任务会终止挂起的流',async t=>{
  const {api,product,done}=await workbench(t,async task=>{
    const input={model:task.provider.model,input:[],stream:true,tools:[{type:'function',name:'mcp__workbench__history'}]}
    const post=(g:Awaited<ReturnType<typeof startGateway>>)=>fetch(g.url+'/v1/responses',{
      method:'POST',headers:{authorization:'Bearer '+g.token},body:JSON.stringify(input),signal:AbortSignal.timeout(4000)
    }).then(r=>r.text()).catch(()=>'')
    const invalid={type:'response.output_item.done',item:{type:'function_call',name:'mcp__workbench__review_demands'}}
    const g=await startGateway(task,async()=>new Response(sse(invalid),{headers}))
    try{
      await post(g)
      assert.match(g.failure?.message||'',/未授权工具/)
    }finally{g.close()}
    let opened!:()=>void
    const ready=new Promise<void>(resolve=>{opened=resolve})
    let cancelled=false
    const blocked=await startGateway(task,async()=>new Response(new ReadableStream({
      start(controller){controller.enqueue(Buffer.from(sse(before)));opened()},
      cancel(){cancelled=true}
    }),{headers}))
    const reading=post(blocked)
    try{
      await ready
    }finally{blocked.close()}
    await reading
    assert.ok(cancelled)
    return none
  })
  const job=await done('productJobs',(await api('research/run',product())).id)
  assert.equal(job.status,'done',job.error)
})
