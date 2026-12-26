import {test} from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {mkdirSync,mkdtempSync,rmSync,unlinkSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {chatJSON,chatMessages,modelStatus} from '../server/deepSeek.ts'
import {configuredKey,workspaceKey} from '../server/deepSeekConfig.ts'
import {createKeyStore} from '../server/ideaWebKeys.ts'
import {createApp} from '../server/http.ts'
import {blankAsset} from '../shared/model.ts'
import {blankRequest} from '../shared/creative.ts'
import {blankMarketRequest,marketDefaults} from '../shared/market.ts'
import {requestSchema} from '../server/ideaService.ts'
import {marketSubmission} from '../server/marketService.ts'

const first='sk-'+'first'.repeat(5),second='sk-'+'second'.repeat(5)
const models='https://api.deepseek.com/models',chat='https://api.deepseek.com/chat/completions'
function fixture(){
  const dir=mkdtempSync(join(tmpdir(),'workbench-deepseek-')),file=join(dir,'.env')
  const dispose=()=>rmSync(dir,{recursive:true,force:true,maxRetries:3})
  const save=(value:string)=>writeFileSync(file,'\uFEFF# 工作台配置\r\nDEEPSEEK_API_KEY = "'+value+'" # test\r\n')
  const keyFactory=()=>createKeyStore('',()=>configuredKey(dir,{}))
  return {dir,file,save,keyFactory,dispose}
}
function noSecret(text:string){
  assert.ok(!text.includes(first)&&!text.includes(second)&&!text.includes('upstream-private'))
}

test('服务端即时重读根目录配置，兼容环境变量和别名，状态不含密钥',async t=>{
  const {dir,file,save,keyFactory,dispose}=fixture()
  t.after(dispose)
  const keys=keyFactory()
  assert.equal(modelStatus(keys).ok,false)
  writeFileSync(join(dir,'.env.local'),'JHB_DEEPSEEK_API_KEY='+first)
  assert.equal(await keys.load(),first)
  assert.equal(workspaceKey(dir),undefined)
  save(second)
  assert.equal(await keys.load(),second)
  assert.equal(workspaceKey(dir)?.value,second)
  assert.equal(configuredKey(dir,{DEEPSEEK_API_KEY:first})?.value,first)
  assert.equal(configuredKey(dir,{JHB_DEEPSEEK_API_KEY:first})?.source,'environment')
  assert.equal(modelStatus(keys).source,'项目根目录 .env')
  noSecret(JSON.stringify(modelStatus(keys)))
  save('Bearer '+first)
  assert.equal(keys.status().key,false)
  noSecret(JSON.stringify(keys.status()))
  await assert.rejects(keys.load(),/格式/)
  save('')
  assert.equal(await keys.load(),first)
  unlinkSync(file)
  mkdirSync(file)
  assert.equal(modelStatus(keys).ok,false)
  await assert.rejects(keys.load(),/读取/)
  assert.equal(await createKeyStore(null,()=>({source:'dotenv',value:first})).load(),undefined)
})

test('研究消息的指令、输入与附加要求清理联系方式和私有字段',()=>{
  const messages=chatMessages({system:'内部要求 138-0000-0000',format:{},instruction:'sample@example.org '+first,
    input:{资料:['结算价 12345','110100199912310000','正常的结构线索',second]}})
  const text=JSON.stringify(messages)
  noSecret(text)
  assert.doesNotMatch(text,/138-|example\.org|12345|19991231/)
  assert.match(text,/正常的结构线索/)
})

test('创意和市场的默认配置以及旧计划编辑只能提交 DeepSeek',()=>{
  const idea=blankRequest(),market=blankMarketRequest({...marketDefaults,provider:'local'})
  assert.equal(idea.provider,'deepseek')
  assert.equal(market.provider,'deepseek')
  assert.ok(requestSchema.safeParse(idea).success)
  assert.ok(!requestSchema.safeParse({...idea,provider:'local'}).success)
  assert.ok(marketSubmission.safeParse({request:market,paid:true}).success)
  assert.ok(!marketSubmission.safeParse({request:{...market,provider:'local'},paid:true}).success)
  assert.ok(!marketSubmission.safeParse({request:market}).success)
})

test('未配置、缺少授权或权限不足时不联网，验证只读模型列表，商品研究去除私有数据后才发送',async t=>{
  const {dir,file,save,keyFactory,dispose}=fixture()
  const realFetch=globalThis.fetch
  const requests:{url:string;auth:string|null;body:string;redirect:RequestRedirect|undefined}[]=[]
  let reply=()=>new Response('upstream-private '+first,{status:401})
  t.mock.method(globalThis,'fetch',async(url:string,init:RequestInit={})=>{
    requests.push({url,auth:new Headers(init.headers).get('authorization'),body:String(init.body||''),redirect:init.redirect})
    return reply()
  })
  const service=await createApp({harness:false,data:dir,keyFactory})
  const server=service.app.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(async()=>{
    const closed=once(server,'close')
    server.close();server.closeAllConnections();await closed
    service.close();dispose()
  })
  const addr=server.address()
  assert.ok(addr&&typeof addr==='object')
  let cookie=''
  const api=async(route:string,body?:object,status=200)=>{
    const result=await realFetch('http://127.0.0.1:'+addr.port+'/api/'+route,{method:body?'POST':'GET',
      headers:{cookie,'X-Workbench':'1','content-type':'application/json'},body:JSON.stringify(body)})
    cookie=result.headers.get('set-cookie')?.split(';')[0]||cookie
    const text=await result.text()
    noSecret(text)
    const value=JSON.parse(text)
    assert.equal(result.status,status,route+' '+(value.error||''))
    return value
  }
  const item={...blankAsset('product'),id:'private-asset',title:'13001388888',category:'5A',carrierPending:true,
    region:'湖南长沙',price:8800000,rent:29900,rentKnown:true,createdAt:1,updatedAt:1,creator:'system',description:'内部结算价 51337，client@example.org'}
  const target={mode:'single',id:item.id,provider:'deepseek'}
  const paid={...target,paid:true}
  await api('deepseek/status',undefined,401)
  await api('deepseek/verify',{},401)
  await api('setup',{name:'测试',account:'spec-user',password:'test-password'})
  service.company.write(()=>service.company.put('assets',item))
  for(const route of ['deepseek/status','research/model','ideas/tools'])assert.equal((await api(route)).ok,false)
  await api('deepseek/verify',{},409)
  await api('research/run',paid,409)
  await api('ideas/run',{request:blankRequest(),paid:true},409)
  await api('market/run',{request:blankMarketRequest(),paid:true},409)
  save(first)
  assert.equal((await api('deepseek/status')).ok,true)
  assert.equal(service.ideas.hasWeb(service.company),true)
  await api('research/run',target,400)
  await api('research/run',{...paid,provider:'local'},400)
  assert.equal(requests.length,0)
  assert.equal(service.company.all('studies').length,0)
  await api('deepseek/verify',{},400)
  reply=()=>Response.json({data:[{id:'unsupported'}]})
  await api('deepseek/verify',{},400)
  reply=()=>Response.json({data:[{id:'deepseek-flash'}]})
  assert.equal((await api('deepseek/verify',{})).verified,true)
  assert.deepEqual(requests.map(r=>r.url),[models,models,models])
  assert.ok(requests.every(r=>!r.body&&r.auth==='Bearer '+first))
  save(second)
  const answer={position:'关注数字结构与预算的取舍',audience:'准备更换业务号码的店主',motivation:'需要在意向号码之间作出选择',
    points:[{ref:'F1',title:'口头报号的节奏',audience:'需要留联系方式的店主',motivation:'希望对方能复述尾号',scene:'向新客户报号'}]}
  let count=0
  reply=()=>Response.json({choices:[{message:{content:count++?JSON.stringify(answer):'{}'}}],usage:{prompt_tokens:111,completion_tokens:55}})
  const result=await api('research/run',paid)
  const study=service.company.need('studies',result.id)
  assert.equal(study.model,'deepseek-flash')
  assert.equal(study.inputTokens,222)
  assert.equal(study.outputTokens,110)
  assert.equal(study.points.length,1)
  assert.equal(requests.length,5)
  assert.ok(requests.every(r=>r.redirect==='error'))
  for(const r of requests.slice(3)){
    assert.equal(r.url,chat)
    assert.ok(r.auth==='Bearer '+second)
    noSecret(r.body)
    assert.doesNotMatch(r.body,/13001388888|private-asset|88,000|88000|51337|client@example|内部结算/)
    assert.match(r.body,/五连8/)
    assert.equal(JSON.parse(r.body).model,'deepseek-flash')
    assert.equal(JSON.parse(r.body).response_format.type,'json_object')
  }
  await api('state')
  unlinkSync(file)
  assert.equal((await api('deepseek/status')).ok,false)
  assert.equal(service.ideas.hasWeb(service.company),false)
  await api('research/run',paid,409)
  assert.equal(service.company.all('studies').length,1)
  save(second)
  await api('view',{view:'staff'})
  await api('deepseek/status',undefined,403)
  await api('deepseek/verify',{},403)
  await api('research/run',paid,403)
  await api('login',{space:'demo',account:'admin',quick:true})
  assert.equal((await api('deepseek/status')).ok,false)
  await api('deepseek/verify',{},403)
  await api('research/run',paid,403)
  assert.equal(requests.length,5)
})

test('取消、上游异常、用量缺失和配置变更均安全终止，不回显上游内容',async t=>{
  const keys=createKeyStore('',()=>({source:'dotenv',value:first}))
  const call={system:'system',input:'一段内容',format:{},tokens:20,temperature:.1}
  const controller=new AbortController()
  const send=()=>chatJSON(keys,call,controller.signal)
  const mock=t.mock.method(globalThis,'fetch',async()=>{throw new Error('upstream-private '+first)})
  await assert.rejects(send(),/连接失败或超时/)
  mock.mock.mockImplementation(async()=>new Response('upstream-private '+first,{status:402}))
  await assert.rejects(send(),/账户余额/)
  mock.mock.mockImplementation(async()=>Response.json({choices:[{message:{content:'{}'}}]}))
  await assert.rejects(send(),/用量/)
  mock.mock.mockImplementation(async()=>Response.json({choices:[{message:{content:first}}],usage:{prompt_tokens:1,completion_tokens:2}}))
  await assert.rejects(send(),/返回异常/)
  controller.abort()
  await assert.rejects(send(),{name:'AbortError'})
  assert.equal(mock.mock.callCount(),4)
  let value=first
  const changing=createKeyStore('',()=>({source:'dotenv',value}))
  mock.mock.mockImplementation(async()=>{value=second;return Response.json({data:[{id:'deepseek-flash'}]})})
  await assert.rejects(changing.verify(),/配置已变更/)
})
