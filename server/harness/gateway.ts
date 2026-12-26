import {randomBytes} from 'node:crypto'
import {createServer} from 'node:http'
import type {IncomingMessage,ServerResponse} from 'node:http'
import {once} from 'node:events'
import {ensure,Problem} from '../database.ts'
import {callTool} from './task.ts'
import type {Task} from './task.ts'
import {reserve} from './meter.ts'
import {runLimits} from '../../shared/harness.ts'

function send(res:ServerResponse,code:number,payload:unknown){
  if(res.headersSent||res.destroyed){res.destroy();return}
  res.writeHead(code,{'content-type':'application/json','cache-control':'no-store'})
  res.end(JSON.stringify(payload))
}
async function read(req:IncomingMessage,max:number){
  let n=0
  const data:Buffer[]=[]
  for await(const chunk of req){
    n+=chunk.length
    ensure(n<=max,'请求超出任务范围。',413)
    data.push(chunk)
  }
  const body=JSON.parse(Buffer.concat(data).toString('utf8'))
  ensure(body&&typeof body==='object'&&!Array.isArray(body),'请求格式错误。')
  return body as Record<string,unknown>
}

function remaining(t:Task){
  const {job}=t,run=job.run!,limits=runLimits[job.request.depth]
  const funds=Math.max(0,Math.floor((job.request.budget-job.estimate+1e-10)*10000)/10000)
  const tools=limits.tools-run.toolCalls
  const requests=t.provider.profile==='chatgpt'?'订阅按原生额度':('API 请求 '+(limits.calls-run.calls)+' 次')
  return '本轮剩余上限（含最终结论） · '+requests+' · 工具 '+tools+' 次 · '+(t.provider.profile==='chatgpt'?'付费工具 ':'')+'¥'+funds
}

// Streamable HTTP in stateless JSON mode. No resources, prompts or arbitrary
// file/URL access is exposed. Each endpoint lives for exactly one CLI process.
async function mcp(t:Task,req:IncomingMessage,res:ServerResponse){
  if(req.method!=='POST'){res.writeHead(405,{Allow:'POST'});res.end();return}
  const {method,params,id}=await read(req,256*1024)
  if(id==null){res.writeHead(202);res.end();return}
  const reply=(result:unknown)=>send(res,200,{jsonrpc:'2.0',id,result})
  if(method==='initialize'){
    const requested=String((params as {protocolVersion?:string})?.protocolVersion)
    const protocolVersion=['2025-03-26','2025-06-18','2025-11-25'].includes(requested)?requested:'2025-11-25'
    return reply({protocolVersion,capabilities:{tools:{}},serverInfo:{name:'workbench',version:'3.2.1'}})
  }
  if(method==='ping')return reply({})
  if(method==='tools/list')return reply({tools:t.tools.map(({name,description,inputSchema})=>({
    name,description,inputSchema,annotations:{readOnlyHint:true,destructiveHint:false,openWorldHint:name.startsWith('web_')||name==='browser_read'}
  }))})
  if(method!=='tools/call')return send(res,200,{jsonrpc:'2.0',id,error:{code:-32601,message:'Method not found'}})
  const input=params as {name:string;arguments:unknown}
  try{
    const data=await callTool(t,input.name,input.arguments??{})
    reply({content:[{type:'text',text:JSON.stringify(data)},{type:'text',text:remaining(t)}]})
  }catch(e){
    reply({isError:true,content:[{type:'text',text:e instanceof Problem?e.message+' '+remaining(t):'任务已中止。'}]})
  }
}

const terminal=new Set(['response.completed','response.incomplete','response.failed'])
// Observe only typed usage at the SSE boundary. Never persist request bodies,
// raw model output, intermediate reasoning, CLI logs or credentials.
const namespace='mcp__workbench'
const prefix=namespace+'__'
function restoreCall(item:{type:string;name:string;namespace?:string},namespaced:boolean,allowed:Set<string>){
  if(item?.type==='reasoning'||item?.type==='message')return
  // Apply the same allowlist to both wire formats, including aggregate output
  // in terminal events. Never forward a provider-selected built-in CLI tool.
  ensure(item?.type==='function_call'&&allowed.has(item.name)&&!item.namespace,'模型请求了未授权工具，已停止。',502)
  if(namespaced){
    item.name=item.name.slice(prefix.length)
    item.namespace=namespace
  }
}
async function stream(reply:Response,res:ServerResponse,lease:ReturnType<typeof reserve>,signal:AbortSignal,namespaced:boolean,allowed:Set<string>){
  if(!reply.body||!reply.headers.get('content-type')?.toLowerCase().includes('text/event-stream')){
    await reply.body?.cancel().catch(()=>{})
    throw new Problem('模型服务未返回 Responses 事件流。',502)
  }
  res.writeHead(200,{'content-type':'text/event-stream','cache-control':'no-store'})
  const reader=reply.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true})
  const stop=()=>{void reader.cancel().catch(()=>{})}
  signal.addEventListener('abort',stop,{once:true})
  let pending='',bytes=0
  try{
    signal.throwIfAborted()
    while(true){
      const {done,value:chunk}=await reader.read()
      signal.throwIfAborted()
      ensure(!done,'模型事件流在完成前中断，未写入候选。',502)
      bytes+=chunk.length
      ensure(bytes<=24*1024*1024,'模型事件流过大。',502)
      pending+=decoder.decode(chunk,{stream:true})
      const blocks=pending.split(/\r?\n\r?\n/)
      pending=blocks.pop()!
      for(const block of blocks){
        const data=block.split(/\r?\n/).filter(x=>x.startsWith('data:')).map(x=>x.slice(5).trimStart()).join('\n')
        if(!data)continue
        ensure(data.trim()!=='[DONE]','模型未返回完成事件，未写入候选。',502)
        let packet
        try{packet=JSON.parse(data)}catch{throw new Problem('模型事件格式无效，未写入候选。',502)}
        ensure(typeof packet?.type==='string'&&/^response\.[a-z_.]+$/.test(packet.type),'模型服务返回错误或无效事件。',502)
        const last=terminal.has(packet.type)
        if(last){
          const usage=packet.response?.usage
          lease.settle(usage)
          // Some compatible endpoints return just the two billed counters.
          // Codex requires total_tokens when usage is present.
          if(usage&&usage.total_tokens==null&&Number.isSafeInteger(usage.input_tokens)&&Number.isSafeInteger(usage.output_tokens))
            usage.total_tokens=usage.input_tokens+usage.output_tokens
        }
        if(packet.item!==undefined||packet.type.startsWith('response.output_item.'))restoreCall(packet.item,namespaced,allowed)
        for(const item of packet.response?.output||[])restoreCall(item,namespaced,allowed)
        if(last){
          ensure(packet.type==='response.completed'&&packet.response?.status==='completed',
            packet.type==='response.incomplete'?'模型输出未完成，请核对预算或减少本轮研究量。':'模型服务未完成研究，请检查连接和额度。',502)
        }
        const output='event: '+packet.type+'\ndata: '+JSON.stringify(packet)+'\n\n'
        if(!res.write(output))await once(res,'drain',{signal})
        if(last){res.end();return}
      }
    }
  }finally{
    signal.removeEventListener('abort',stop)
    stop()
    reader.releaseLock()
  }
}

async function forward(t:Task,req:IncomingMessage,res:ServerResponse,fetcher:typeof fetch){
  const p=t.provider
  ensure(p.profile!=='chatgpt'&&p.endpoint,'订阅模式仅允许 Codex 原生登录。',403)
  const body=await read(req,4*1024*1024)
  ensure(body.model===p.model&&body.stream===true&&Array.isArray(body.input),'模型或请求与任务不匹配。',400)
  // The CLI can describe built-in tools such as apply_patch even with shell
  // disabled. Only deliver this task's allowlisted MCP functions to the API.
  const tools=Array.isArray(body.tools)?body.tools:[]

  const allowed=new Set(t.tools.map(x=>prefix+x.name))
  const namespaced=tools.some(x=>x.type==='namespace'&&x.name===namespace)
  const flat=tools.flatMap(x=>x.type==='namespace'&&x.name==='mcp__workbench'?x.tools.map((tool:{name:string})=>({...tool,name:x.name+'__'+tool.name})):[x])
  const approved=flat.filter(x=>x.type==='function'&&allowed.has(x.name))
  ensure(approved.length>0,'Codex 未加载工作台工具，已停止本次研究。',502)
  const deep=p.profile==='flash'||p.profile==='pro'
  // Codex 0.180 uses MCP namespaces. Responses-compatible providers
  // accept flat names, including on previously sent tool calls.
  const input=body.input.filter(x=>!(x.type==='message'&&x.content?.[0]?.text?.startsWith('<environment_context>')))
    .map(x=>{
      // Pro interprets developer messages as user input. Keep project rules
      // in the system role for both DeepSeek models.
      if(deep&&x.type==='message'&&x.role==='developer')return {...x,role:'system'}
      if(x.type!=='function_call')return x
      const {namespace:scope,...call}=x
      const name=scope===namespace?prefix+x.name:x.name
      ensure((!scope||scope===namespace)&&allowed.has(name),'模型历史包含未授权工具。',502)
      return {...call,name}
    })
  const outgoing:Record<string,unknown>={
    model:p.model,stream:true,tools:approved,tool_choice:'auto',input,
    instructions:body.instructions,reasoning:body.reasoning,text:body.text,store:false,
    parallel_tool_calls:false
  }
  if(deep){
    const effort={快速:'low',标准:'high',深度:'max'}[t.job.request.depth]
    outgoing.reasoning={effort}
    delete outgoing.store
    delete outgoing.parallel_tool_calls
  }else if(body.include)outgoing.include=body.include
  const key=await p.load()
  ensure(key,'未找到研究模型密钥。',409)
  const lease=reserve(t,Buffer.byteLength(JSON.stringify(outgoing)))
  outgoing.max_output_tokens=lease.max
  const client=new AbortController()
  res.on('close',()=>{if(!res.writableEnded)client.abort()})
  const signal=AbortSignal.any([t.signal,client.signal,AbortSignal.timeout(240000)])
  try{
    const reply=await fetcher(p.endpoint,{
      method:'POST',headers:{'content-type':'application/json',accept:'text/event-stream',authorization:'Bearer '+key},
      body:JSON.stringify(outgoing),signal,redirect:'error'
    })
    if(!reply.ok){
      await reply.body?.cancel().catch(()=>{})
      const hint=[401,403].includes(reply.status)?'请核对授权。':reply.status===429?'请检查模型额度或限流。':'请检查 Responses API 兼容性。'
      throw new Problem('模型服务 HTTP '+reply.status+'，'+hint,502)
    }
    await stream(reply,res,lease,signal,namespaced,allowed)
  }finally{lease.settle()}
}

export async function startGateway(task:Task,fetcher:typeof fetch=fetch){
  const lifetime=new AbortController()
  const t={...task,signal:AbortSignal.any([task.signal,lifetime.signal])}
  const token=randomBytes(32).toString('hex')
  let failure:Problem|undefined
  const server=createServer(async(req,res)=>{
    if(req.headers.authorization!=='Bearer '+token||req.headers.origin||t.signal.aborted){
      return send(res,403,{error:'forbidden'})
    }
    try{
      if(req.url==='/mcp')await mcp(t,req,res)
      else if(req.url==='/v1/responses'&&req.method==='POST'){
        if(failure)throw failure
        await forward(t,req,res,fetcher)
      }else send(res,404,{error:'not found'})
    }catch(e){
      const issue=e instanceof Problem?e:new Problem('模型连接中断，请检查网络或服务设置。',502)
      if(req.url==='/v1/responses')failure=issue
      send(res,400,{error:{message:issue.message,type:'invalid_request_error'}})
    }
  })
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const address=server.address()
  ensure(address&&typeof address!=='string','执行服务未启动。',500)
  return {url:'http://127.0.0.1:'+address.port,token,get failure(){return failure},
    close:()=>{lifetime.abort();server.close();server.closeAllConnections()}}
}
