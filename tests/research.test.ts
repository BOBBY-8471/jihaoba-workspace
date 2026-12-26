import {test} from 'node:test'
import type {TestContext} from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {mkdtempSync,rmSync} from 'node:fs'
import {Store} from '../server/database.ts'
import type {Session} from '../server/database.ts'
import {createApp} from '../server/http.ts'
import {createCompany} from '../server/seed.ts'
import {act,snapshot} from '../server/service.ts'
import {validateDesign} from '../server/studioService.ts'
import {buildFacts,redact} from '../server/researchFacts.ts'
import {parseStudy,studyGenerator} from '../server/productResearch.ts'
import {createKeyStore} from '../server/ideaWebKeys.ts'
import {researchSkill,rotationSkill,upgradeProductDefaults} from '../server/productDefaults.ts'
import type {Generator,Input} from '../server/productResearch.ts'
import {runStudy} from '../server/research.ts'
import {blankAsset,mask} from '../shared/model.ts'
import type {Asset,State} from '../shared/model.ts'
import {catalog,bandNames,priceBand} from '../shared/catalog.ts'
import {buyerReference,previousBuyerFit,researchPriceLabel} from '../shared/buyerFit.ts'
import {buildDesign,multipleCarriers} from '../shared/studio.ts'
import {activityLabels,defaultKnowledge,indexStudies,studyLabel,targetKey} from '../shared/research.ts'
import type {ResearchTarget} from '../shared/research.ts'

const single={mode:'single',id:'one'} as const
const group={mode:'group',id:'area/湖南/长沙'} as const
const compare:ResearchTarget={mode:'compare',ids:['one','two']}
const example:Asset={...blankAsset('product'),id:'one',title:'13001388888',category:'5A',carrierPending:true,
  region:'湖南长沙',price:8800000,rent:29900,rentKnown:true,createdAt:1,updatedAt:1,creator:'test',
  origin:{file:'库存内部.xlsx',sheet:'号码',category:'5A',row:3,cachedRegion:false}}
const pair=[example,{...example,id:'two',title:'13002488888',rent:2900}]
const proposal={ref:'F1',title:'口头报号的节奏',audience:'需要留联系方式的店主',motivation:'希望对方能复述尾号',scene:'向新客户报号'}
const hypothesis={position:'关注数字结构与预算的取舍',audience:'准备更换业务号码的店主',motivation:'需要在意向号码之间作出选择'}
const fake:Generator=async input=>{
  const ref=input.facts.find(f=>f.topic==='结构与等级')?.code||'F1'
  const data=parseStudy(JSON.stringify({...hypothesis,points:[{...proposal,ref}]}),input)
  return {...data,model:'测试模型',inputTokens:10,outputTokens:6}
}
function temp(){
  const folder=mkdtempSync(path.join(tmpdir(),'jhb-research-'))
  return {folder,remove:()=>rmSync(folder,{recursive:true,force:true,maxRetries:3})}
}
function setup(t:TestContext){
  const {folder,remove}=temp()
  const db=new Store('company',folder)
  t.after(()=>{db.close();remove()})
  const member=createCompany(db,{name:'验收',account:'admin',password:'test-admin'})
  const s:Session={key:'current',view:'admin',member}
  const staff:Session={key:'staff',view:'staff',member:{...member,id:'staff',roles:['员工'],grants:[]}}
  for(const a of pair)db.put('assets',a)
  const change=(action:string,data:unknown,session=s)=>db.write(()=>act(db,session,action,data))
  const run=(target:unknown=single,generate=fake,session=s,signal=new AbortController().signal,check=()=>session)=>
    runStudy(db,session,target,generate,signal,check)
  const state=()=>snapshot(db,s,true)
  const summary=(target:ResearchTarget)=>{const value=state();return indexStudies(value,catalog(value.assets)).get(targetKey(target))!}
  return {db,s,staff,change,run,state,summary}
}

test('研究仅提供核实过的结构线索，同价、跨城、月租差额由程序计算，文字套餐不当作免费',()=>{
  const result=buildFacts(compare,pair)
  assert.equal(result.name,'长沙 · 五连8 · 2 件对比')
  assert.match(result.facts[0].detail,/标价均为 88,000 元/)
  const difference=result.facts.find(f=>f.topic==='同价不同套餐')!
  assert.match(difference.question!,/相差 270 元/)
  assert.deepEqual(new Set(difference.productIds),new Set(['one','two']))
  assert.ok(!JSON.stringify(result).includes(example.title))
  assert.ok(!JSON.stringify(result).includes(example.origin!.file))
  assert.ok(!JSON.stringify(result.clues).includes('88,000'))
  assert.ok(!redact('结算价1000。号码 130 0000 1234').includes('1000'))
  assert.ok(!redact('结算价1000。号码 130 0000 1234').includes('1234'))
  const text=buildFacts(compare,[example,{...pair[1],rent:0,rentKnown:false,tariffText:'按合约'}])
  assert.ok(!text.facts.some(f=>f.topic==='同价不同套餐'))
  assert.ok(text.facts.some(f=>f.detail.includes('按合约')))
  const hidden=buildFacts(single,[{...example,title:mask(example.title),regionPending:true}])
  assert.ok(hidden.facts.some(f=>f.detail.includes('仅按可见数字')))
  assert.ok(!hidden.clues.join('').includes('长沙'))
  assert.match(hidden.facts[0].detail,/至少四连8/)
})

test('拒绝编造金额、虚构运营商、等级理解错误、错误地域和无依据营销点，允许不同城市',()=>{
  const facts=buildFacts(single,[example,{...pair[1],region:'广东广州'}])
  const input:Input={...facts,target:single,knowledge:defaultKnowledge,skill:'测试',history:[]}
  const parse=(patch:object)=>parseStudy(JSON.stringify({...hypothesis,points:[proposal],...patch}),input)
  assert.throws(()=>parseStudy('{',input),/未返回完整/)
  assert.throws(()=>parse({audience:''}),/字段不完整/)
  for(const position of ['月租仅29元','节省两千元','联通品牌号码','号码由数字五和A组成','同城同价对比','八连8可保值','低月租方案能减少年度通信总成本','稳定套餐有助于保障靓号持续可用性','可显示完整号码 130 0000 1234']){
    assert.throws(()=>parse({position}),/未经证实/,position)
  }
  assert.equal(parse({position:'对比不同城市的同类号码'}).points.length,1)
  assert.equal(parse({points:[proposal,proposal,{...proposal,ref:'F2',title:'口头报号的节奏！'}]}).points.length,1)
  assert.throws(()=>parse({points:[{...proposal,ref:'F99'}]}),/可核验/)
  assert.throws(()=>parse({position:'两组号码标价不同'}),/未经证实/)
  assert.throws(()=>parse({position:'无需长期合约'}),/未经证实/)
  assert.throws(()=>parse({position:'对称号适合日常联络'}),/未经证实/)
  assert.throws(()=>parse({points:[{...proposal,ref:'F2',scene:'核对名片上的资费说明'}]}),/可核验/)
  assert.throws(()=>parse({points:[{...proposal,motivation:'投资回报明显'}]}),/可核验/)
  assert.throws(()=>parse({points:[]}),/可核验/)
})

test('三种档案独立归档，反向选择对比对象仍属同一研究，重复角度不新增，手动停启有版本保护',async t=>{
  const {db,run,change,summary}=setup(t)
  for(const target of [single,group,compare])assert.equal((await run(target)).count,1)
  const next=await run({mode:'compare',ids:['two','one']})
  assert.equal(next.count,0)
  assert.equal(summary(compare).records.length,2)
  assert.equal(summary(compare).ready,1)
  assert.equal(summary(single).ready,1)
  assert.equal(summary(group).ready,1)
  const r=summary(single).records[0]
  const toggle={id:r.id,updatedAt:r.updatedAt,pointId:r.points[0].id,disabled:true}
  change('togglePoint',toggle)
  assert.equal(summary(single).ready,0)
  assert.equal(summary(single).disabled,1)
  assert.throws(()=>change('togglePoint',{...toggle,disabled:false}),/已被更新/)
  change('togglePoint',{...toggle,updatedAt:db.need('studies',r.id).updatedAt,disabled:false})
  assert.equal(summary(single).ready,1)
  assert.equal(db.all('studies').length,4)
})

test('暂停、出库、调价、组内新增、知识及技能更新后保留旧档案，并移除其待用营销点',async t=>{
  const {db,run,change,summary}=setup(t)
  for(const target of [single,group,compare])await run(target)
  db.put('assets',{...example,id:'third',title:'13003477777',region:'湖南长沙'})
  assert.equal(summary(group).review,true)
  assert.equal(summary(compare).review,false)
  const record=summary(single).records[0]
  change('asset',{id:example.id,updatedAt:1,fields:{...example,price:8810000}})
  assert.equal(summary(single).review,true)
  assert.equal(summary(compare).ready,0)
  assert.match(summary(single).records[0].facts[1].detail,/88,000/)
  assert.throws(()=>change('togglePoint',{...record,pointId:record.points[0].id,disabled:true}),/依据已变化/)
  change('stock',{ids:['one'],state:'paused'})
  assert.equal(catalog(db.all('assets')).get(group.id)!.items.length,2)
  await assert.rejects(run(single),/在库/)
  change('stock',{ids:['one'],state:'out'})
  await assert.rejects(run(compare),/在库/)
  change('stock',{ids:['one'],state:'active'})
  assert.equal(summary(single).review,true)
  await run(group)
  assert.equal(summary(group).review,false)
  assert.equal(summary(group).ready,1)
  change('knowledge',{...defaultKnowledge,brand:'本地测试'})
  assert.throws(()=>change('knowledge',defaultKnowledge),/知识已更新/)
  assert.equal(summary(group).review,true)
  await run(group)
  const skill=db.all('skills').find(k=>k.title==='商品研究')!
  change('skill',{...skill,details:'新研究方法'})
  assert.equal(summary(group).review,true)
  assert.equal(summary(group).records.length,3)
})

test('研究必须由管理端发起，检查技能与数字员工、选择上限、重复及无库存对象',async t=>{
  const {db,s,staff,run,change}=setup(t)
  for(const who of [staff,{...s,view:'staff' as const}]){
    await assert.rejects(run(single,fake,who),/管理员/)
    assert.throws(()=>change('knowledge',defaultKnowledge,who),/管理员/)
    assert.throws(()=>change('togglePoint',{},who),/管理员/)
  }
  for(const ids of [['one'],['one','one'],Array.from({length:7},(_,i)=>String(i))]){
    await assert.rejects(run({mode:'compare',ids}))
  }
  await assert.rejects(run({mode:'group',id:'area/空'}),/已无/)
  const skill=db.all('skills').find(k=>k.title==='商品研究')!
  db.put('skills',{...skill,enabled:false})
  await assert.rejects(run(),/启用/)
  db.put('skills',skill)
  const agent=db.need('agents','product-planner')
  db.put('agents',{...agent,skills:[]})
  await assert.rejects(run(),/启用/)
  db.put('agents',{...agent,enabled:false})
  await assert.rejects(run(),/启用/)
  assert.equal(db.all('studies').length,0)
})

test('模型等待期间不锁库，同空间限制并发，取消、切换账号及数据变化均不得写入',async t=>{
  const {db,s,run,change}=setup(t)
  let release!:()=>void
  const gate=new Promise<void>(resolve=>{release=resolve})
  const waiting=run(single,async(i,sig)=>{await gate;return fake(i,sig)})
  await assert.rejects(run(group),/已有研究/)
  change('asset',{id:example.id,updatedAt:1,fields:{...example,price:9000000}})
  release()
  await assert.rejects(waiting,/发生变化/)
  const ctrl=new AbortController()
  await assert.rejects(run(single,async(i,sig)=>{ctrl.abort();return fake(i,sig)},s,ctrl.signal),/已取消/)
  await assert.rejects(run(single,fake,s,undefined,()=>({...s,key:'new'})),/账号已切换/)
  await assert.rejects(run(single,async(i,sig)=>{
    change('knowledge',{...defaultKnowledge,brand:'更新测试'})
    return fake(i,sig)
  }),/发生变化/)
  await assert.rejects(run(single,async()=>{throw new Error('生成失败')}),/生成失败/)
  assert.equal(db.all('studies').length,0)
  assert.equal((await run()).count,1)
})

test('库存按编号显示完整号码，研究记录和操作日志保持原始脱敏值，受限账号只见已授权内容',async t=>{
  const {db,run,state,staff}=setup(t)
  await run(single)
  await run({mode:'single',id:'two'})
  await run(compare)
  const s=state(),view=snapshot(db,staff,true)
  const products=new Map(s.assets.map(a=>[a.id,a]))
  const limited=new Map(view.assets.map(a=>[a.id,a]))
  for(const a of pair){
    const record=s.studies.find(r=>r.key==='single:'+a.id)!
    const event=s.events.find(e=>e.target===record.id)!
    assert.ok(record.name.startsWith(mask(a.title)))
    assert.ok(studyLabel(record,products).startsWith(a.title+' · '))
    assert.equal(studyLabel(record,limited),record.name)
    assert.equal(studyLabel(record,new Map()),record.name)
    assert.equal(activityLabels(s)(event),studyLabel(record,products))
    assert.equal(activityLabels(s)({target:a.id,label:mask(a.title)}),a.title)
    assert.equal(activityLabels(view)({target:a.id,label:mask(a.title)}),mask(a.title))
    assert.ok(!JSON.stringify([record,event]).includes(a.title))
  }
  const comparison=s.studies.find(r=>r.target.mode==='compare')!
  assert.equal(studyLabel(comparison,products),comparison.name)
})
test('员工只读的库存与作品快照脱敏，不能通过预览选择完整号码，未核实运营商不能计为多品牌',async t=>{
  const {db,s,staff,run,change}=setup(t)
  change('knowledge',defaultKnowledge)
  await run(single)
  change('produce',{kind:'product',sources:['one'],planId:'',outputs:[{format:'image',platform:'小红书'}],angle:'商品展示',brief:'',quantity:1,split:false})
  const full=snapshot(db,s,true),view=snapshot(db,staff,true)
  assert.equal(full.works[0].productFacts![0].title,example.title)
  assert.equal(view.works[0].productFacts![0].title,mask(example.title))
  assert.ok(view.assets.every(a=>!a.origin))
  assert.ok(!JSON.stringify(view).includes(example.title))
  assert.equal(view.knowledge.length+view.studies.length,0)
  assert.equal(full.knowledge.length+full.studies.length,2)
  const d=buildDesign(example,undefined,[example])
  assert.throws(()=>validateDesign(db,staff,{...d,number:'完整号码'},[example]),/无权/)
  assert.doesNotThrow(()=>validateDesign(db,s,{...d,number:'完整号码'},[example]))
  assert.equal(multipleCarriers([example,{...example,carrier:'中国移动'}]),false)
  assert.equal(multipleCarriers([{...example,carrier:'中国联通'},{...example,carrier:'中国移动'}]),true)
})

test('研究 API 按当前登录空间写入，管理员切至员工端后隐藏研究内容，演示空间与正式空间隔离',async t=>{
  const {folder,remove}=temp()
  const app=await createApp({harness:false,data:folder,researchGenerator:fake})
  const server=app.app.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(async()=>{
    const closed=once(server,'close')
    server.close();server.closeAllConnections();await closed
    app.close();remove()
  })
  const address=server.address()
  assert.ok(address&&typeof address==='object')
  const urlBase='http://127.0.0.1:'+address.port+'/api/'
  let cookie=''
  async function api(url:string,body?:unknown,status=200){
    const res=await fetch(urlBase+url,{method:body===undefined?'GET':'POST',
      headers:{cookie,'X-Workbench':'1','content-type':'application/json'},body:JSON.stringify(body)})
    cookie=res.headers.get('set-cookie')?.split(';')[0]||cookie
    const value=await res.json()
    assert.equal(res.status,status,url+' '+(value.error||''))
    return value
  }
  await api('research/run',single,401)
  await api('setup',{name:'验收',account:'research',password:'test-password'})
  for(const a of pair)app.company.put('assets',a)
  await api('research/run',compare,400)
  const result=await api('research/run',{...compare,paid:true})
  const state:State=await api('state')
  assert.equal(state.studies[0].id,result.id)
  assert.equal(app.demo.all('studies').length,0)
  await api('view',{view:'staff'})
  await api('research/run',group,403)
  await api('research/model',undefined,403)
  assert.equal((await api('state')).studies.length,0)
  await api('login',{space:'demo',account:'admin',quick:true})
  assert.equal((await api('state')).studies.length,0)
  assert.equal(app.company.all('studies').length,1)
})

test('当前价段只作为研究背景，跨区间按实际标价描述，不给商品分配渠道或权重',()=>{
  const sampleAt=(yuan:number)=>({...example,price:yuan*100})
  for(const price of [0,9999.99,10000,30000,30001,49999.99,50000,99999,100000,499999,500000,999999,1000000,1234567,5180000]){
    const expected=price?bandNames[priceBand(price*100)]:'标价待核'
    const item=sampleAt(price),original=structuredClone(item)
    const {clues}=buildFacts(single,[item])
    assert.ok(clues.some(c=>c.includes(expected)))
    assert.doesNotMatch(clues.join(''),/1234567|1,234,567|自营|代卖|主销款|优先推广|权重/)
    assert.deepEqual(item,original)
  }
  const mixed=buildFacts(compare,[sampleAt(16800),{...pair[1],price:8000000}])
  assert.match(mixed.clues.join(''),/1 万至不足 5 万、5 万至不足 10 万/)
  assert.doesNotMatch(mixed.clues.join(''),/16800|16,800|80,000/)
  assert.match(defaultKnowledge.business,/全国号码资源/)
  assert.match(defaultKnowledge.business,/3 万至 5 万元.*待确认/)
  assert.doesNotMatch(defaultKnowledge.customers,/同行|渠道商/)
  assert.match(defaultKnowledge.business,/靓号同行及渠道商.*经营策略.*不属于营销目标客户/)
  assert.match(defaultKnowledge.principles,/不设固定营销比例/)
  assert.doesNotMatch(JSON.stringify(defaultKnowledge),/200万|固定占比|60%|60％/)
})

test('主号码资产层级不使用对照号、职业或 A 数，历史档案不借用调价后的商品资料',async t=>{
  const high={...example,title:'13088888888',price:5180000*100,category:'8A'}
  const lower={...high,id:'low',price:20000*100}
  const facts=buildFacts(single,[high,lower])
  assert.equal(facts.reference.tier,'高净值及超高净值客群')
  assert.match(facts.reference.basis,/八连8.*数百万元/)
  assert.equal(buildFacts({mode:'single',id:'low'},[high,lower]).reference.tier,'不限定资产层级')
  assert.deepEqual(buyerReference([high]),buyerReference([{...high,category:'4A'} as Asset]))
  assert.equal(buyerReference([{...high,price:0}]).tier,'资料不足')
  assert.equal(buyerReference([{...high,title:mask(high.title)}]).tier,'不限定资产层级')
  assert.equal(buyerReference([high,lower]).tier,'跨层级客群')
  const topGroup=buyerReference([high,{...high,price:1_200_000*100}])
  assert.equal(topGroup.tier,'高净值及超高净值客群')
  assert.match(topGroup.basis,/百万元级或以上/)
  assert.equal(previousBuyerFit(facts,[high,lower])?.tier,facts.reference.tier)
  assert.equal(previousBuyerFit(facts,[lower]),undefined)
  assert.equal(previousBuyerFit(facts,[{...high,price:1,updatedAt:2},lower]),undefined)
  const {db,run,summary}=setup(t)
  db.put('assets',high)
  await run()
  const initial=summary(single).records[0]
  assert.equal(initial.profile.assetFit?.tier,facts.reference.tier)
  db.put('assets',{...high,price:2000000,updatedAt:2})
  assert.equal(summary(single).review,true)
  assert.deepEqual(summary(single).records[0].profile.assetFit,initial.profile.assetFit)
})

test('六档标价用于单品、分组和对比，补充百万以上量级，模型不接收原号或精确标价',async t=>{
  const high={...example,title:'13088888888',price:5180000*100,category:'8A'}
  const base={...pair[1],price:50000*100}
  const list=[high,base]
  const sent:string[]=[]
  const service=createKeyStore('',()=>({source:'dotenv',value:'sk-'+'mock-fit'.repeat(4)}))
  t.mock.method(globalThis,'fetch',async(url:string,opts:RequestInit)=>{
    assert.equal(url,'https://api.deepseek.com/chat/completions')
    const req=JSON.parse(String(opts.body))
    assert.match(req.messages[0].content,/assetTier.*assetBasis/)
    const data=JSON.parse(req.messages[1].content)
    const text=data.事实.join(' ')
    sent.push(text)
    assert.doesNotMatch(JSON.stringify(data),/5180000|5,180,000|518 万|13088888888|13002488888|商品原价|库存内部/)
    const result={...hypothesis,assetTier:'高净值及超高净值客群',assetBasis:'愿为长连号单独安排升级预算，具体支出仍需核实',points:[{...proposal,ref:text.split(' ')[0]}]}
    return Response.json({choices:[{message:{content:JSON.stringify(result)}}],usage:{prompt_tokens:70,completion_tokens:55}})
  })
  const targets:ResearchTarget[]=[single,{mode:'single',id:base.id},{mode:'group',id:'price/5'},group,compare]
  for(const target of targets){
    const input={...buildFacts(target,list),target,knowledge:defaultKnowledge,skill:researchSkill,history:[]}
    const {profile}=await studyGenerator(service)(input,new AbortController().signal)
    if(target===single){
      assert.equal(profile.assetFit?.source,'research')
      assert.equal(profile.assetFit?.tier,'高净值及超高净值客群')
    }
    if(target.mode==='single'&&target.id===base.id)assert.equal(profile.assetFit?.tier,'富裕客群')
    if(target===group||target===compare)assert.equal(profile.assetFit?.tier,'跨层级客群')
  }
  assert.equal(sent.length,5)
  assert.match(sent[0],/100 万及以上（数百万元级）/)
  assert.doesNotMatch(sent[0],/5 万至不足 10 万/)
  assert.match(sent[1],/5 万至不足 10 万/)
  assert.doesNotMatch(sent[1],/数百万元级/)
  assert.match(sent[2],/100 万及以上（数百万元级）/)
  for(const text of sent.slice(3))assert.match(text,/5 万至不足 10 万、100 万及以上（数百万元级）/)
  assert.match(researchPriceLabel(1_200_000*100),/百万元级/)
})

test('资产依据有具体身家、询价身份或硬性门槛时，采用明确标注的本地参考',()=>{
  const facts=buildFacts(single,[example])
  const input:Input={...facts,target:single,knowledge:defaultKnowledge,skill:researchSkill,history:[]}
  const parse=(extra:object)=>parseStudy(JSON.stringify({...hypothesis,points:[proposal],...extra}),input)
  for(const assetBasis of ['客户净资产过亿且有购号预算','同行代询时应有换号预算','购号预算至少五十万元','只有企业主才能升级','号码标价说明客户身家丰厚','']){
    assert.deepEqual(parse({assetTier:'高净值客群',assetBasis}).profile.assetFit,facts.reference)
  }
  assert.deepEqual(parse({assetTier:'身家过亿',assetBasis:'已有专项换号预算'}).profile.assetFit,facts.reference)
  const peers=buildFacts(single,[example,{...pair[1],title:'13002448888'}])
  assert.ok(peers.clues.some(clue=>clue.includes('对照号为四连8')))
  const mismatch=parseStudy(JSON.stringify({...hypothesis,assetTier:'高净值客群',assetBasis:'偏爱四连8并有升级预算',points:[proposal]}),{...input,...peers})
  assert.equal(mismatch.profile.assetFit?.source,'reference')
  assert.match(mismatch.profile.assetFit!.basis,/五连8/)
  assert.throws(()=>parse({audience:'净资产过亿的企业主'}),/未经证实/)
  assert.throws(()=>parse({position:'客户年收入千万，愿意升级'}),/未经证实/)
  assert.equal(parse({}).points.length,1)
})

test('商品研究只为终端客户比较号码，保留资费事实但不默认用月租开场',async t=>{
  const prompts:string[]=[]
  const key='sk-'+'unit-mock'.repeat(3)
  const service=createKeyStore('',()=>({source:'dotenv',value:key}))
  t.mock.method(globalThis,'fetch',async(url:string,opts:RequestInit)=>{
    assert.equal(url,'https://api.deepseek.com/chat/completions')
    const body=String(opts.body)
    const request=JSON.parse(body)
    const context=JSON.parse(request.messages[1].content)
    prompts.push(body)
    const ref=context.事实[0].split(' ')[0]
    const result={...hypothesis,points:[{...proposal,ref}]}
    return Response.json({choices:[{message:{content:JSON.stringify(result)}}],usage:{prompt_tokens:250,completion_tokens:64}})
  })
  const knowledge={...defaultKnowledge,business:defaultKnowledge.business+'\n某货源回收成本可能超过两百万元。渠道价 51234。'}
  for(const target of [single,group,compare]){
    const facts=buildFacts(target,pair)
    const input:Input={...facts,target,knowledge,skill:researchSkill,history:[]}
    const result=await studyGenerator(service)(input,new AbortController().signal)
    assert.doesNotMatch(result.profile.comparison,/套餐|月租|月费/)
    assert.match(result.profile.limits,/转让资格.*过户/)
    assert.ok(facts.facts.find(f=>f.code===result.points[0].ref)?.topic=== (target.mode==='single'?'号码结构':'结构与等级'))
    const body=prompts.at(-1)!
    assert.match(body,/资源匹配/)
    assert.match(body,/商务社交辨识/)
    assert.match(body,/自营、代卖/)
    assert.match(body,/靓号同行和渠道商仅是供货合作方/)
    assert.doesNotMatch(body,/同行代客选购|同行代客找号|渠道匹配/)
    assert.doesNotMatch(body,/13001388888|13002488888|88,000|原始库存|库存内部|回收成本|两百万元|51234|sk-unit-mock|同价.*聚焦长期使用需求/)
    const match=facts.facts.find(f=>f.topic==='资源匹配')!
    const point={ref:match.code,title:'保留喜欢的尾号读法',audience:'准备换号的企业主',motivation:'希望在同类资源中找到替代选择',scene:'比较相近号码是否符合个人数字偏好'}
    for(const audience of ['代客找号的同行','全国手机靓号同行及渠道商']){
      assert.throws(()=>parseStudy(JSON.stringify({...hypothesis,points:[{...point,audience}]}),input),/未找到可核验/)
      assert.throws(()=>parseStudy(JSON.stringify({...hypothesis,audience,points:[point]}),input),/未经证实/)
    }
    assert.equal(parseStudy(JSON.stringify({...hypothesis,points:[point]}),input).points.length,1)
    const inspect={...point,motivation:'先核实稀缺性，再比较替代选择'}
    assert.equal(parseStudy(JSON.stringify({...hypothesis,points:[inspect]}),input).points.length,1)
    const rent=facts.facts.find(f=>f.topic==='同价不同套餐')
    if(rent){
      const fee={...proposal,ref:rent.code,title:'月租差异',motivation:'对比每月收费',scene:'查看套餐'}
      const parsed=parseStudy(JSON.stringify({...hypothesis,points:[fee,point]}),input)
      assert.deepEqual(parsed.points.map(p=>p.ref),[match.code])
    }
    for(const position of ['此号码只适合高净值客户','本号为自营资源','此批均为同行代卖','该号码是独家稀缺资源','保证过户安全','5A代表财富','普通号码没面子']){
      assert.throws(()=>parseStudy(JSON.stringify({...hypothesis,position,points:[point]}),input),/未经证实/)
    }
  }
  assert.equal(prompts.length,3)
})

test('只升级原装商品技能，保留手工知识、停用开关、商品及旧研究快照，重复启动不重复升级',async t=>{
  const {db,change,run,summary}=setup(t)
  const rotation=db.need('skills','skill-2')
  db.put('skills',{...rotation,enabled:false,details:'读取推广指数，核对近 21 天的尾号、城市、运营商覆盖及待发布情况。',version:1})
  const old='梳理号码的排列特点、套餐和办理条件，标记需要人工确认的信息。'
  change('knowledge',{...defaultKnowledge,business:'手动保存的企业定位'})
  const skill=db.need('skills','skill-1')
  db.put('skills',{...skill,details:old,version:1})
  await run()
  const saved=db.all('studies'),assets=db.all('assets')
  db.put('skills',{...db.need('skills','skill-1'),enabled:false})
  upgradeProductDefaults(db,Date.now())
  assert.equal(db.need('skills','skill-2').details,rotationSkill)
  assert.equal(db.need('skills','skill-2').enabled,false)
  const upgraded=db.need('skills','skill-1')
  assert.equal(upgraded.version,2)
  assert.equal(upgraded.details,researchSkill)
  assert.equal(upgraded.enabled,false)
  assert.deepEqual(db.all('studies'),saved)
  assert.deepEqual(db.all('assets'),assets)
  assert.equal(summary(single).review,true)
  assert.equal(db.need('knowledge','research').business,'手动保存的企业定位')
  const version=db.version
  upgradeProductDefaults(db,Date.now())
  assert.equal(db.version,version)
  db.put('skills',{...skill,details:'按客户指定条件研究'})
  upgradeProductDefaults(db,Date.now())
  assert.equal(db.need('skills','skill-1').details,'按客户指定条件研究')
})
