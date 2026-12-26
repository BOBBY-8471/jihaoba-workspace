// Real workbench, SQLite and loopback HTTP. No configured user keys or live network tools.
import assert from 'node:assert/strict'
import type {TestContext} from 'node:test'
import {once} from 'node:events'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join,resolve,dirname,basename} from 'node:path'
import {setTimeout as wait} from 'node:timers/promises'
import {createApp} from '../server/http.ts'
import {createKeyStore} from '../server/ideaWebKeys.ts'
import type {RuntimeOptions} from '../server/harness/runtime.ts'
import {blankAsset,dayKey} from '../shared/model.ts'
import {blankRequest,activeJob} from '../shared/creative.ts'
import {blankMarketRequest,emptyMarketFields} from '../shared/market.ts'
import type {Connection,HarnessStatus} from '../shared/harness.ts'

export const mockKey='sk-test-only-never-send'
export const mockEnv:NodeJS.ProcessEnv={
  OPENAI_API_KEY:mockKey,JHB_OPENAI_MODEL:'gpt-5.4',JHB_OPENAI_INPUT_CNY:'10',JHB_OPENAI_OUTPUT_CNY:'40',
  JHB_RELAY_MODEL:'compat-model',JHB_RELAY_API_KEY:mockKey,JHB_RELAY_BASE_URL:'https://mock.example.org/v1',
  JHB_RELAY_INPUT_CNY:'1',JHB_RELAY_OUTPUT_CNY:'5'
}
export const direct='我在商会发现同行不少人用连号，想买一个广东移动五连号当商务手机号，值得为这个形象加钱吗？'
export const link='https://questions.example.cn/number'
export const target={mode:'single',id:'one'} as const
export const sample={...blankAsset('product'),id:'one',title:'13001388888',category:'5A',carrierPending:true,
  region:'湖南长沙',price:8800000,rent:29900,rentKnown:true,createdAt:1,updatedAt:1,creator:'test',
  origin:{file:'库存内部.xlsx',sheet:'号码',category:'5A',row:3,cachedRegion:false}}
export const study={position:'关注数字结构与预算的取舍',audience:'准备更换业务号码的店主',motivation:'需要在意向号码之间作出选择',
  points:[{ref:'F1',title:'口头报号的节奏',audience:'需要留联系方式的店主',motivation:'希望对方能复述尾号',scene:'向新客户报号'}]}
export async function workbench(t:TestContext,execute:RuntimeOptions['execute'],env={...mockEnv},useKey=true,timeout?:RuntimeOptions['timeout']){
  const data=mkdtempSync(join(tmpdir(),'mh-harness-'))
  const searches:string[]=[],reads:string[]=[]
  const app=await createApp({data,keyFactory:()=>createKeyStore('',()=>useKey?{source:'environment',value:mockKey}:undefined),
    harness:{execute,env:()=>env,timeout},creativeTools:{
      model:'unused',ready:async()=>{},generate:async()=>{throw new Error('禁止回退到旧模型')},
      search:async q=>{searches.push(q);return [{title:'商会同行都在用靓号',url:link+'?utm_source=test',snippet:'仅在摘要出现的内容',publishedAt:dayKey(Date.now())}]},
      fetch:async url=>{reads.push(url);return direct}
    }})
  const server=app.app.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(async()=>{
    const closed=once(server,'close')
    server.close();server.closeAllConnections();await closed
    app.close()
    assert.equal(dirname(resolve(data)),resolve(tmpdir()))
    assert.ok(basename(data).startsWith('mh-harness-'))
    rmSync(data,{recursive:true,force:true,maxRetries:5})
  })
  const address=server.address()
  assert.ok(address&&typeof address==='object')
  const origin='http://127.0.0.1:'+address.port
  let cookie=''
  async function api(url:string,body?:unknown,status=200){
    const res=await fetch(origin+'/api/'+url,{method:body===undefined?'GET':'POST',
      headers:{cookie,'X-Workbench':'1','content-type':'application/json'},body:JSON.stringify(body)})
    cookie=res.headers.get('set-cookie')?.split(';')[0]||cookie
    const value=await res.json()
    assert.equal(res.status,status,url+' '+(value.error||''))
    return value
  }
  await api('setup',{name:'验收',account:'research',password:'test-password'})
  const db=app.company
  db.put('assets',sample)
  const status:HarnessStatus=await api('harness/status')
  const execution=(profile:Connection='flash')=>({profile,signature:status.profiles[profile].signature})
  const product=(profile:Connection='flash')=>({paid:true,target,execution:execution(profile),budget:2,depth:'标准'})
  const ideaRun=(profile:Connection='flash')=>({paid:true,request:{...blankRequest(),count:1,budget:2,execution:execution(profile)}})
  const marketRun=(profile:Connection='flash')=>({paid:true,request:{...blankMarketRequest(),includeHypotheses:false,budget:2,execution:execution(profile)}})
  async function done<C extends 'productJobs'|'ideaJobs'|'marketJobs'>(collection:C,id:string){
    const until=Date.now()+50000
    do{
      const j=db.need(collection,id)
      if(!activeJob(j))return j
      await wait(35)
    }while(Date.now()<until)
    throw new Error('任务超时 '+db.need(collection,id).step)
  }
  return {app,api,db,data,status,execution,done,searches,reads,product,ideaRun,marketRun}
}

export const idea={
  dependency:'无需商品',brief:{concept:'纪念年份',plan:'同场对照两类数字',action:'比较纪念年份',assumption:'',match:'',difference:'',contributions:[]},
  title:'春节开工，第一笔生意的年份会藏进手机号吗？',description:'新春开工，比较创业年份与一眼能认出的连号，哪一个更能代表自己？',
  categories:['商业节点'],audience:'企业主及创业者',purpose:'精准获客',mechanism:'情感选择',foundation:'自主构思',
  scene:'',motivation:'',concern:'',hook:'让创业者在个人里程碑和醒目程度之间表态',value:'让在意个性数字的企业主产生选号兴趣',
  directions:['合伙人更愿意纪念创业年份还是第一次盈利？','周年礼物的数字暗号'],products:[] as string[],suggestion:''
}
export const ideaReview={same:0,kind:'全新',retained:true,expression:'题文一致，能看出选择的对象。',
  valueScores:{吸引力:9,新颖度:9,业务相关:9,客群适配:8,制作可行:9},
  copyScores:{标题吸引力:8,标题清晰度:9,正文可读性:9,内容具体:9,题文一致:9},reject:false,reason:'对开业纪念和号码审美形成鲜明的选择。',scores:{业务关联:9,客户吸引力:9,趣味传播:9,商业价值:9,新颖程度:8,品牌调性:9,延伸空间:8}}
const ratings=(points:number)=>Array.from({length:6},(_,i)=>({points,reason:'维度 '+i+' 判断理由'}))
const fields=(title='身边同行都用连号，我也该换个商务手机号吗？')=>({
  ...emptyMarketFields('圈层与社会认同'),title,topic:'同行参照',audience:'企业经营者',
  need:'考虑是否为商务形象换一个容易辨识的手机靓号',scene:'商会聚餐时发现同行在用连号',pain:'不确定同行的选择是否值得效仿',
  voice:'大家一报号码就被记住了，我要不要也换个好记的？',decision:'同伴示范让原本无意换号的经营者开始考虑为商务形象付费。',
  cause:'希望自己的联系方式也容易被记住',fit:'与中高端商务手机号码购买有关',next:'核对促成购买与放弃购买的实际案例'
})
export const demand=(title?:string)=>({...fields(title),discovery:'直接发现',stage:'比较',region:'广东',levels:['5A'],carriers:['移动'],
  same:0,ratings:ratings(86),evidence:[{ref:'W1-1',channel:'公开问答',type:'直接需求',reason:'客户明确询问是否应在看到同行使用靓号之后换号。'}]})
export const lens={customer:'成熟企业经营者',capacity:'数万元',motive:'同行参照',phase:'比较',trigger:'商会活动',scene:'商务社交',method:'买家访谈'}
export const verdict=(code:string,refs:string[]=[])=>({code,kind:'新增核心需求',target:'',valid:true,novelty:85,usability:79,reason:'新的决策依据',
  evidence:refs.map(ref=>({ref,relation:'直接支持',fresh:true,reason:'买家描述具体选择和担忧'}))})
