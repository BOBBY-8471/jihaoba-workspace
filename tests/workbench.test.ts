import {before, after, test} from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync,readFileSync,rmSync,existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import { setTimeout as wait } from 'node:timers/promises'
import { createApp } from '../server/http.ts'
import { Store } from '../server/database.ts'
import { seedDemo } from '../server/seed.ts'
import { blankAsset, DAY,dayKey, defaultGrants, stamp } from '../shared/model.ts'
import type { Member,State,Work,Kind,Asset } from '../shared/model.ts'
import { daily,execution } from '../src/stats.ts'

const root=mkdtempSync(path.join(tmpdir(),'jhb-test-'))
const app=await createApp({data:root,delay:120})
const server=app.app.listen(0,'127.0.0.1')
await once(server,'listening')
const address=server.address()
assert.ok(address&&typeof address==='object')
const base='http://127.0.0.1:'+address.port+'/api/'
type ResponseBody=Record<string,any>
class Client{
  cookie=''
  async call(route:string,input?:unknown,status=200):Promise<ResponseBody>{
    const binary=input instanceof Uint8Array
    const res=await fetch(base+route,{
      method:input===undefined?'GET':'POST',
      headers:{cookie:this.cookie,'X-Workbench':'1',...(input!==undefined?{'content-type':binary?'application/octet-stream':'application/json'}:{})},
      body:binary?Buffer.from(input):JSON.stringify(input)
    })
    if(res.headers.has('set-cookie'))this.cookie=res.headers.get('set-cookie')!.split(';')[0]
    if(status)assert.equal(res.status,status,route+' should return '+status+', got '+res.status+' '+(res.status!==status?(await res.text()).slice(0,320):''))
    if(res.status===204)return {}
    if(!res.headers.get('content-type')?.includes('json'))return {bytes:Buffer.from(await res.arrayBuffer())}
    return {...await res.json(),http:res.status}
  }
  act(name:string,input:unknown,status=200){return this.call('do/'+name,input,status)}
  async state():Promise<State>{return await this.call('state') as State}
  async work(id:string){return (await this.state()).works.find(w=>w.id===id)!}
  async login(account:string){return this.call('login',{space:'demo',account,quick:true})}
}
const admin=new Client(),staff=new Client(),ops=new Client(),anchor=new Client()
const workInput=(kind:Kind='product',sources=[kind+'-0'])=>({kind,sources,planId:'',angle:'商品展示',brief:'测试记录',outputs:[{platform:'小红书',format:'image'}],quantity:1,split:false})
const product=(n:string)=>({...blankAsset('product'),title:n,price:12900,rent:1900,carrier:'中国移动',region:'广州'})
async function complete(wid:string,expect='open',client=admin){
  for(let i=0;i<150;i++){
    const w=await client.work(wid)
    if(w?.status===expect)return w
    if(expect==='open'&&w?.status==='review'){
      await admin.act('approve',{id:wid,updatedAt:w.updatedAt})
      return client.work(wid)
    }
    if(w?.status==='failed')assert.fail('制作失败：'+w.reason)
    await wait(140)
  }
  assert.fail('等待作品完成超时')
}
before(async()=>{
  await admin.state()
  await staff.login('xiaoman');await ops.login('chenhao');await anchor.login('anran')
})
after(async()=>{
  server.close();server.closeIdleConnections()
  await once(server,'close')
  app.close()
  if(path.dirname(path.resolve(root))===path.resolve(tmpdir())&&path.basename(root).startsWith('jhb-test-'))rmSync(root,{force:true,recursive:true,maxRetries:3})
})
test('演示初始数据分属四个部门；每种作品有可预览文件，活动汇总正确',async()=>{
  const s=await admin.state()
  assert.equal(s.view,'admin');assert.equal(s.space,'demo')
  assert.equal(s.agents.length,10);assert.equal(s.skills.length,39)
  assert.deepEqual(s.skills.filter(x=>['营销表达','创意研究规划','创意融合'].includes(x.title)).length,3)
  for(const [k,n] of Object.entries({product:3,idea:3,insight:3,live:1}))assert.equal(s.agents.filter(a=>a.kind===k).length,n)
  for(const w of s.works)for(const file of [w.cover,...w.files])assert.ok(existsSync(path.join('public',file)),file)
  assert.ok(s.works.every(w=>w.sources.every(x=>x.startsWith(w.kind+'-'))))
  const totals=daily(s,14)
  assert.equal(totals.at(-1)!.open,s.works.filter(w=>w.status==='open').length)
  for(const d of totals){
    assert.equal(d.held,s.works.filter(w=>w.claimedAt&&dayKey(w.claimedAt)===d.key).length)
    assert.equal(d.published,s.works.filter(w=>w.publishedAt&&dayKey(w.publishedAt)===d.key).length)
    assert.equal(d.image+d.video,s.works.filter(w=>dayKey(w.generatedAt)===d.key).length)
  }
  assert.equal(execution(s).reduce((n,me)=>n+me.held,0),totals.at(-1)!.held)
})
test('员工看到公共作品和三库，经营数据和配置仅管理端可见',async()=>{
  const a=await admin.state(),b=await staff.state()
  assert.equal(b.view,'staff');assert.equal(b.assets.length,a.assets.length)
  assert.equal(b.works.length,a.works.length);assert.ok(b.plans.length)
  assert.equal(b.members.length+b.skills.length+b.agents.length+b.materials.length,0)
  assert.ok(b.events.every(e=>e.actor===b.me.id))
  assert.ok(b.works.filter(w=>w.assignee!==b.me.id).every(w=>!w.feedback&&!w.channelAccount))
  await staff.call('view',{view:'admin'},403)
  await staff.act('asset',{fields:product('189****5678')},403)
  await staff.act('member',{},403)
  await staff.act('stock',{ids:['product-0'],state:'out'},403)
  await staff.act('agent',{},403)
  assert.equal(b.schedules.length,0)
  const host=await anchor.state();assert.ok(host.schedules.length&&host.schedules.every(v=>v.hostId===host.me.id))
  await admin.call('view',{view:'staff'})
  const switched=await admin.state()
  assert.equal(switched.view,'staff');assert.equal(switched.members.length,0)
  await admin.act('member',{},403)
  await admin.call('view',{view:'admin'})
})
test('运营录入与更新商品，旧版表单不会覆盖新值，批量导入原子回滚',async()=>{
  const r=await ops.act('asset',{fields:product('186****2222')})
  const old=(await ops.state()).assets.find(a=>a.id===r.id)!
  const input={id:old.id,updatedAt:old.updatedAt,fields:{...old,price:17800}}
  await ops.act('asset',input)
  await ops.act('asset',input,409)
  await ops.act('import',{rows:[product('189****5656'),product(old.title)]},409)
  assert.ok(!(await ops.state()).assets.some(a=>a.title==='189****5656'))
  const importResult=await ops.act('import',{rows:[product('189****5656'),product('189****5665')]})
  assert.equal(importResult.count,2)
  await ops.act('asset',{fields:product('不合法')},400)
  await ops.act('asset',{fields:{...product('189****1111'),rent:-1}},400)
})
test('商品暂停和恢复生效，组合和分别制作不允许混库，失效资料被拦截',async()=>{
  await ops.act('stock',{ids:['product-3','product-2'],state:'paused'})
  await staff.act('produce',workInput('product',['product-3']),409)
  await ops.act('stock',{ids:['product-3','product-2'],state:'active'})
  await staff.act('produce',workInput('product',['idea-1','product-2']),400)
  await staff.act('produce',workInput('product',['product-7']),409)
  await staff.act('produce',{...workInput('idea'),planId:'plan-0'},400)
  await staff.act('produce',{...workInput('idea'),outputs:[{platform:'闲鱼',format:'image'}]},400)
  const merged=await staff.act('produce',workInput('product',['product-2','product-3']))
  const split=await staff.act('produce',{...workInput('product',['product-2','product-3']),split:true})
  assert.equal(merged.ids.length,1);assert.equal(split.ids.length,2)
  assert.equal((await complete(merged.ids[0])).sources.length,2)
  for(const id of split.ids)assert.equal((await complete(id)).sources.length,1)
})
test('创意和情报均可独立发起制作，其他成员可见制作进度和最终文件',async()=>{
  for(const kind of ['idea','insight'] as const){
    const r=await staff.act('asset',{fields:{...blankAsset(kind),title:'独立素材 '+kind,description:'来自客户的一个问题'}})
    const asset=(await staff.state()).assets.find(a=>a.id===r.id)!
    await anchor.act('asset',{id:r.id,updatedAt:asset.updatedAt,fields:{...asset,title:'编辑'}},403)
    const {ids}=await staff.act('produce',workInput(kind,[r.id]))
    const pending=await ops.work(ids[0])
    assert.equal(pending.status,'making');assert.equal(pending.assignee,'')
    const done=await complete(ids[0])
    assert.equal(done.assignee,'');assert.equal(done.creator,'demo-1')
    assert.equal(done.files.length,2);assert.equal(done.kind,kind)
    const img=await ops.call('file/'+done.files[1])
    assert.ok(img.bytes.length>10000)
  }
})
test('发起人与领取人相互独立，并发领取仅一人成功，归还后可再领',async()=>{
  const {ids}=await staff.act('produce',workInput()),id=ids[0]
  await complete(id)
  const results=await Promise.all([admin.act('claim',{id},0),ops.act('claim',{id},0)])
  assert.deepEqual(results.map(x=>x.http).sort(),[200,409])
  const w=await staff.work(id)
  assert.notEqual(w.creator,w.assignee);assert.equal(w.status,'held')
  const winner=w.assignee==='demo-0'?admin:ops
  await staff.act('release',{id},403)
  await staff.act('publish',{id,updatedAt:w.updatedAt,url:'',channelAccount:''},403)
  await winner.act('release',{id,updatedAt:w.updatedAt})
  const open=await staff.work(id)
  assert.equal(open.status,'open');assert.equal(open.assignee,'')
  await anchor.act('claim',{id})
  assert.equal((await anchor.work(id)).assignee,'demo-3')
  assert.equal((await admin.state()).events.filter(e=>e.target===id&&e.action==='领取').length,2)
})
test('领取人修改、重做、登记、反馈，已发布作品不重复领取',async()=>{
  const id=(await admin.act('produce',workInput())).ids[0]
  await complete(id);await staff.act('claim',{id})
  const orig=await staff.work(id)
  await staff.act('copyedit',{id,updatedAt:orig.updatedAt,title:'更新标题',body:'更新正文',tags:'#新话题'})
  const edited=await staff.work(id)
  await staff.act('revise',{id,updatedAt:edited.updatedAt,revision:'更换封面',body:'修改后的文字'})
  const revised=await complete(id,'held',staff)
  assert.notEqual(orig.cover,revised.cover);assert.equal(revised.assignee,orig.assignee)
  await staff.act('publish',{id,updatedAt:revised.updatedAt,url:'https://example.org/post/1',channelAccount:'测试账号'})
  const posted=await staff.work(id);assert.ok(posted.publishedAt);assert.equal(posted.publishedBy,'demo-1')
  const feedback={id,updatedAt:posted.updatedAt,views:120,likes:4,inquiries:3,deals:1,memo:'实际登记'}
  await ops.act('feedback',feedback,403)
  await staff.act('feedback',feedback)
  assert.equal((await admin.work(id)).feedback?.views,120)
  await staff.act('release',{id},403);await admin.act('claim',{id},409)
})
test('商品出库使所有未发布作品失效，保留既有发布并通知领取人，恢复不复活旧作',async()=>{
  const {ids}=await admin.act('produce',workInput('product',['product-3']))
  const id=ids[0];await complete(id);await anchor.act('claim',{id})
  const before=(await anchor.state()).notices.length
  const published=(await admin.state()).works.filter(w=>w.sources.includes('product-3')&&w.status==='published').length
  const res=await ops.act('stock',{state:'out',ids:['product-3']})
  assert.ok(res.affected>=1)
  const st=await anchor.state()
  assert.equal(st.works.find(w=>w.id===id)?.status,'invalid')
  assert.ok(st.notices.length>before)
  assert.equal(st.works.filter(w=>w.sources.includes('product-3')&&w.status==='published').length,published)
  await ops.act('stock',{state:'active',ids:['product-3']})
  assert.equal((await admin.work(id)).status,'invalid')
})


test('技能与岗位可单独停用，启用后恢复对应平台制作，保存版本记录',async()=>{
  const edit=async(enabled:boolean)=>{
    const s=await admin.state()
    const k=s.skills.find(a=>a.title==='小红书图文')!
    await admin.act('skill',{...k,enabled})
  }
  await edit(false);await staff.act('produce',workInput(),400)
  await edit(true)
  const s=await admin.state()
  const k=s.skills.find(a=>a.title==='小红书图文')!
  assert.equal(k.version,3);assert.equal(s.events.filter(e=>e.target===k.id).length,2)
  const a=s.agents.find(a=>a.id==='product-image')!
  await admin.act('agent',{...a,enabled:false})
  await staff.act('produce',workInput(),400)
  const saved=(await admin.state()).agents.find(b=>b.id===a.id)!
  await admin.act('agent',{...saved,enabled:true})
  await complete((await staff.act('produce',workInput())).ids[0])
})
test('跨平台图文与视频输出相互独立，可播放样稿支持分段读取',async()=>{
  const r=await ops.act('produce',{...workInput('idea'),outputs:[{format:'image',platform:'小红书'},{format:'video',platform:'抖音'}]})
  assert.equal(r.ids.length,2)
  const img=await complete(r.ids[0]),video=await complete(r.ids[1])
  assert.equal(img.format,'image');assert.equal(video.format,'video')
  const chunk=await fetch(base+'file/'+video.files[0],{headers:{cookie:staff.cookie,Range:'bytes=0-127'}})
  assert.equal(chunk.status,206)
  const part=Buffer.from(await chunk.arrayBuffer())
  assert.equal(part.length,128);assert.equal(part.subarray(4,8).toString(),'ftyp')
  assert.ok(video.files[0].endsWith('.mp4'))
})
test('失败与重试不会改变发起人，生成中出库不会让失效作品重新进入待领取',async()=>{
  const oldFF=process.env.JHB_FFMPEG
  let id=''
  try{
    process.env.JHB_FFMPEG=path.join(root,'missing-ffmpeg')
    id=(await ops.act('produce',{...workInput(),outputs:[{format:'video',platform:'视频号'}]})).ids[0]
    const original=console.error
    try{console.error=()=>{};await complete(id,'failed')}finally{console.error=original}
    await staff.act('retry',{id},403)
  }finally{
    if(oldFF===undefined)delete process.env.JHB_FFMPEG;else process.env.JHB_FFMPEG=oldFF
  }
  await ops.act('retry',{id})
  assert.equal((await complete(id)).creator,'demo-2')
  const a=(await ops.act('asset',{fields:product('133****1987')})).id
  const pending=(await ops.act('produce',workInput('product',[a]))).ids[0]
  await ops.act('stock',{ids:[a],state:'out'})
  await wait(620)
  assert.equal((await admin.work(pending)).status,'invalid')
})
test('管理员可上传真实图文和视频，素材与商品文件按空间和用途保存',async()=>{
  const jpg=readFileSync('public/sample/0.jpg')
  const mp4=readFileSync('public/sample/1.mp4')
  await staff.call('upload/work',jpg,403)
  const a=await ops.call('upload/asset',jpg)
  await ops.act('asset',{fields:{...product('133****0187'),photo:a.key}})
  const media=await admin.call('upload/material',jpg)
  await admin.act('material',{fields:{title:'素材测试',category:'图片素材',description:'测试',file:media.key,filename:'配图.jpg'}})
  await staff.call('file/'+media.key,undefined,403)
  assert.deepEqual((await admin.call('file/'+media.key)).bytes,jpg)
  const cover=await admin.call('upload/work',jpg),video=await admin.call('upload/work',mp4)
  const fields={kind:'product',sources:['product-0'],planId:'',title:'人工上传',body:'人工文案',tags:'',angle:'人工上传',cover:cover.key}
  const img=await admin.act('manual',{...fields,platform:'小红书',format:'image',files:[cover.key]})
  const vid=await admin.act('manual',{...fields,platform:'视频号',format:'video',files:[video.key]})
  assert.ok(!(await staff.work(img.id)).sample)
  assert.equal((await staff.work(vid.id)).status,'open')
  assert.deepEqual((await staff.call('file/'+video.key)).bytes,mp4)
})
test('新建正式空间为空、账号独立、可动态授予权限，登出、改密及停用有效',async()=>{
  const owner=new Client(),colleague=new Client()
  const password=randomUUID()
  const account='boss'
  await owner.call('setup',{name:'正式空间管理员',account,password})
  const s=await owner.state()
  assert.equal(s.space,'company');assert.equal(s.members.length,1);assert.equal(s.agents.length,10)
  assert.equal(s.assets.length+s.works.length+s.plans.length+s.materials.length,0)
  assert.equal((await admin.state()).space,'demo')
  assert.ok((await admin.state()).assets.length>1)
  await owner.call('setup',{name:'重复初始化',account,password},409)
  const entry={account:'member1',name:'市场同事',roles:['员工','销售'],grants:[],enabled:true}
  const mid=(await owner.act('member',{...entry,password})).id
  const login={space:'company',account:entry.account,password}
  await colleague.call('login',login)
  assert.equal((await colleague.state()).view,'staff')
  await colleague.act('asset',{fields:product('166****2015')},403)
  const member=async()=> (await owner.state()).members.find(m=>m.id===mid)!
  await owner.act('member',{...await member(),grants:['addProduct']})
  await colleague.act('asset',{fields:product('166****2015')})
  const newPassword=randomUUID()
  await colleague.call('password',{current:password,password:newPassword})
  await colleague.call('logout',{})
  await colleague.call('login',login,401)
  await colleague.call('login',{...login,password:newPassword})
  await owner.act('member',{...await member(),enabled:false})
  const payload=await colleague.call('state')
  assert.ok(payload.login);assert.equal(payload.assets,undefined)
  await owner.act('member',{...s.me,enabled:false},400)
  const reopened=new Store('company',root)
  try{assert.ok(reopened.all('assets').some(v=>v.title==='166****2015'));assert.equal(reopened.members().length,2)}finally{reopened.close()}
})
test('操作按北京时间分日，跨日领取与发布分别统计',()=>{
  const at=Date.parse('2026-12-20T23:55:00+08:00')
  const env=new Store('demo',path.join(root,'dates'))
  try{
    seedDemo(env,at)
    const work=env.all('works').find(w=>w.status==='open')!
    const issued=env.issue(env.member('demo-0'))
    const session=env.resolve(issued.split('.')[1])!
    const m=session.member.id
    env.log(m,'领取',work.id,work.title,'',at)
    env.log(m,'发布',work.id,work.title,'',at+600000)
    const state={now:at+600000,events:env.events(),works:env.all('works'),members:env.members()} as State
    assert.equal(dayKey(state.now),'2026-12-21')
    assert.equal(stamp(at),'2026-12-20 23:55')
    const today=execution(state,1).find(row=>row.member.id===m)!
    assert.equal(today.held,0);assert.equal(today.published,1)
  }finally{env.close()}
})

