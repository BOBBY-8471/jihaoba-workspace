import {before,after,test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync,readFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {once} from 'node:events'
import {setTimeout as wait} from 'node:timers/promises'
import {loadImage} from '@napi-rs/canvas'
import {createApp} from '../server/http.ts'
import {upgradeStudio} from '../server/styles.ts'
import {blankAsset,DAY} from '../shared/model.ts'
import type {State,Work,Asset} from '../shared/model.ts'
import {timeScore,promotionIndex,city,features,daysSince} from '../shared/promotion.ts'
import {buildDesign,recommend,emptyStyle,factConflict,matchStyle} from '../shared/studio.ts'
import {poster} from '../server/poster.ts'

const folder=mkdtempSync(path.join(tmpdir(),'jhb-studio-'))
const app=await createApp({data:folder,delay:10})
const server=app.app.listen(0,'127.0.0.1')
await once(server,'listening')
const address=server.address()
assert.ok(address&&typeof address==='object')
const root='http://127.0.0.1:'+address.port+'/api/'
function createClient(){
  let cookie=''
  async function call(url:string,body?:unknown,status=200){
    const data=body instanceof Uint8Array
    const r=await fetch(root+url,{method:body===undefined?'GET':'POST',
      headers:{cookie,'X-Workbench':'1','content-type':data?'application/octet-stream':'application/json'},
      body:data?Buffer.from(body):JSON.stringify(body)})
    if(r.headers.get('set-cookie'))cookie=r.headers.get('set-cookie')!.split(';')[0]
    const result=await r.json()
    assert.equal(r.status,status,url+' '+(result.error||''))
    return result
  }
  const act=(name:string,params:unknown,code?:number)=>call('do/'+name,params,code)
  return {act,call,state:async()=>await call('state') as State}
}
const admin=createClient(),staff=createClient()
const db=app.demo
const asset=(id:string)=>db.need('assets',id)
const work=(id:string)=>db.need('works',id)
async function complete(id:string){
  for(let i=0;i<100;i++){
    const w=work(id)
    if(w.status==='review')return w
    if(w.status==='failed')assert.fail(w.reason)
    await wait(100)
  }
  assert.fail('等待制作超时')
}
before(async()=>{
  await admin.state();await staff.call('login',{account:'xiaoman',space:'demo',quick:true})
})
after(async()=>{
  server.close();server.closeIdleConnections()
  await once(server,'close')
  app.close()
  if(path.dirname(path.resolve(folder))===path.resolve(tmpdir())&&path.basename(folder).startsWith('jhb-studio-'))rmSync(folder,{recursive:true,force:true,maxRetries:3})
})
test('北京时间自然日分档，21 天边界与 45% 时间权重',()=>{
  assert.deepEqual([0,2,3,6,7,13,14,20,21,29,30,Infinity].map(timeScore),[5,5,20,20,40,40,65,65,90,90,100,100])
  assert.equal(daysSince(Date.parse('2026-12-03T23:58:00+08:00'),Date.parse('2026-12-24T00:12:00+08:00')),21)
  assert.equal(city('广东省广州市'),'广州');assert.equal(city('广东 · 广州'),'广州')
  assert.ok(features('188****0520').includes('纪念'))
  const a=asset('product-0'),b=asset('product-v31-0'),c={...a,id:'other-city',region:'湖南长沙'}
  const now=Date.now(),example=work('sample-1')
  const published={...example,sources:[a.id],status:'published',publishedAt:now-DAY} as Work
  const results=promotionIndex([a,b,c],[published],now)
  assert.equal(results.get(b.id)!.national,1)
  assert.equal(results.get(c.id)!.local,0)
  assert.equal(results.get(b.id)!.coverage,0)
  assert.equal(results.get(a.id)!.coverage,.5)
  assert.ok(results.get(b.id)!.score!>results.get(a.id)!.score!)
  assert.ok(results.get(c.id)!.score!>results.get(b.id)!.score!)
  const old=promotionIndex([a],[{...published,publishedAt:now-21*DAY}],now).get(a.id)!
  assert.equal(old.national,0);assert.equal(old.points[0],40.5)
  const pending=promotionIndex([a],[{...published,status:'held',publishedAt:0}],now).get(a.id)!
  assert.equal(pending.last,0);assert.equal(pending.pending,1)
  assert.equal(promotionIndex([{...a,state:'out'}],[],now).get(a.id)!.score,null)
})
test('升级幂等、默认风格及差异化推荐，发布频次降低匹配指数',()=>{
  const n=db.version;upgradeStudio(db);assert.equal(n,db.version)
  const a=asset('product-0'),other=asset('product-v31-0')
  const styles=db.all('styles')
  const first=recommend(styles,a,[],Date.now()),second=recommend(styles,other,[],Date.now())
  assert.equal(first.length,5)
  assert.ok(first.some(m=>m.style.carrier==='中国移动'))
  assert.ok(second.some(m=>m.style.carrier==='中国联通'))
  assert.ok(!first.some(m=>m.style.carrier==='中国联通'||m.style.region==='长沙'))
  const cities=[3,6,7,9].map(i=>recommend(styles,asset('product-v31-'+i),[],Date.now()).map(m=>m.style.id).join())
  assert.equal(new Set(cities).size,4)
  const sample=work('history-bay'),p=asset(sample.sources[0]),style=db.need('styles',sample.design!.styleId)
  assert.ok(matchStyle(style,p,[{...sample,publishedAt:Date.now()}],Date.now()).score<matchStyle(style,p,[],Date.now()).score)
})
test('导入使用企业指定的运营商与分类，不凭号段判断，套餐空值与零元可区分',async()=>{
  const item={...blankAsset('product'),title:'188****8367',region:'广东 · 广州',category:'7A',carrier:'联通',price:73500,rentKnown:false}
  await admin.act('import',{rows:[{...item,carrier:''}]},400)
  await admin.act('import',{rows:[{...item,category:'三连号'}]},400)
  await admin.act('import',{rows:[item]})
  const a=db.all('assets').find(x=>x.title===item.title)!
  assert.equal(a.carrier,'中国联通');assert.equal(a.category,'7A');assert.equal(a.rentKnown,false)
  assert.ok(!db.find('recommendations',a.id))
  const size=db.all('works').length
  await admin.act('recommend',{id:a.id})
  const old=db.need('recommendations',a.id)
  await admin.act('recommend',{id:a.id})
  assert.notDeepEqual(db.need('recommendations',a.id).styleIds,old.styleIds)
  assert.equal(db.all('works').length,size)
})
test('上传、收藏、草稿隔离、真实品牌校验及未确认不生成',async()=>{
  const a=asset('product-0'),d=buildDesign(a,db.need('styles','style-mobile'),[a])
  const file=(await admin.call('upload/studio',readFileSync('public/sample/0.jpg'))).key
  const fields={...emptyStyle(),type:'resource',category:'品牌素材',file,title:'品牌参考',carrier:a.carrier}
  await staff.act('style',{fields},403)
  const {id}=await admin.act('style',{fields})
  await admin.act('favorite',{id})
  assert.deepEqual(db.need('styles',id).favorites,['demo-0'])
  const n=db.all('works').length
  const design={...d,brandMode:'Logo 展示',logo:file,ratio:'9:16',prompt:'仅角落展示运营商'}
  const image=(await admin.call('preview',{ids:[a.id],design})).image
  const img=await loadImage(Buffer.from(image.split(',')[1],'base64'))
  assert.equal(img.width,540);assert.equal(img.height,960)
  await admin.call('preview',{ids:[a.id],design:{...design,logo:''}},400)
  await admin.call('preview',{ids:[a.id],design:{...design,prompt:'把运营商改成中国电信'}},400)
  assert.ok(factConflict({...d,prompt:'改为中国联通'},[a]))
  assert.ok(factConflict({...d,prompt:'归属地改为长沙'},[a]))
  assert.equal(factConflict({...d,prompt:'突出归属地和运营商，归属地为广州'},[a]),'')
  assert.ok(factConflict({...d,prompt:'套餐资费 69 元'},[a]))
  assert.equal(factConflict({...d,prompt:'不使用中国电信的宣传图'},[a]),'')
  const draft=await admin.act('draft',{kind:a.kind,sourceIds:[a.id],productIds:[],design,outputs:[],planId:''})
  assert.ok(!(await staff.state()).drafts.some(v=>v.id===draft.id))
  await staff.act('dropDraft',{id:draft.id},403)
  await admin.act('dropDraft',{id:draft.id})
  assert.equal(db.all('works').length,n)
})
test('制作、重复拦截、退回重审、领取、发布、脚本与封面交付',async()=>{
  const a=asset('product-v31-1')
  const design={...buildDesign(a,db.need('styles','style-telecom'),[a]),quantity:2}
  const payload={kind:'product',sources:[a.id],planId:'',design,versions:{[a.id]:a.updatedAt},angle:'运营商精选',brief:'',quantity:1,split:false,outputs:[{format:'image',platform:'小红书'},{format:'video',platform:'视频号'}]}
  await admin.act('produce',{...payload,versions:{}},409)
  const {ids}=await admin.act('produce',payload)
  await admin.act('produce',payload,409)
  const [image,video]=await Promise.all([complete(ids[0]),complete(ids[1])])
  assert.equal(image.files.length,2);assert.ok(image.body.includes('中国电信'));assert.ok(image.body.includes('499'));assert.ok(image.body.includes('39/月'))
  assert.equal(video.shooting?.shots.length,4);assert.ok(video.shooting?.speech);assert.ok(video.cover.endsWith('.jpg'))
  await staff.act('claim',{id:image.id},409)
  await staff.act('approve',{id:image.id,updatedAt:image.updatedAt},403)
  await admin.act('returnReview',{id:image.id,updatedAt:image.updatedAt,reason:'调整文案'})
  const ret=work(image.id);assert.equal(ret.status,'returned')
  await admin.act('resubmit',{id:ret.id,updatedAt:ret.updatedAt,title:ret.title,tags:ret.tags,body:ret.body+' 欢迎咨询'})
  const id=ret.id
  await admin.act('approve',{id,updatedAt:work(id).updatedAt})
  await staff.act('claim',{id})
  await staff.act('publish',{id,updatedAt:work(id).updatedAt,url:'https://example.org/posted',channelAccount:'测试'})
  await staff.act('claim',{id},409)
  const result=promotionIndex(db.all('assets'),db.all('works'),Date.now()).get(a.id)!
  assert.equal(result.last,work(id).publishedAt)
  assert.equal(result.days,0)
  await admin.act('produce',payload,409)
  assert.equal(work(id).status,'published')
})
test('多商品出库后重新检查，创意关联商品出库后单品失效，发布历史保留',async()=>{
  const a=asset('product-v31-1'),b=asset('product-v31-0'),idea=asset('idea-2')
  const payload={kind:'product',sources:[a.id,b.id],planId:'',design:buildDesign(a,undefined,[a,b]),versions:{[a.id]:a.updatedAt,[b.id]:b.updatedAt,[idea.id]:idea.updatedAt},
    angle:'组合对比',brief:'',quantity:1,split:false,outputs:[{format:'image',platform:'抖音'}]}
  const id=(await admin.act('produce',payload)).ids[0]
  const solo=(await admin.act('produce',{...payload,kind:'idea',sources:[idea.id],productIds:[a.id],design:buildDesign(idea,undefined,[a])})).ids[0]
  await complete(id);await complete(solo)
  await admin.act('approve',{id,updatedAt:work(id).updatedAt})
  await staff.act('claim',{id})
  await admin.act('stock',{ids:[a.id],state:'out'})
  assert.equal(work(id).status,'review');assert.ok(work(id).reviewNeeded)
  assert.equal(work(solo).status,'invalid')
  assert.ok(db.notices('demo-1').some(n=>n.target===id))
  await admin.act('approve',{id,updatedAt:work(id).updatedAt},409)
  await admin.act('recommend',{id:a.id},409)
  await admin.act('produce',payload,409)
  assert.ok(db.all('works').some(w=>w.sources.includes(a.id)&&w.status==='published'))
})
test('18 种构图和全部画幅均可输出本地图片',async()=>{
  const list=[asset('product-0'),asset('product-v31-0'),asset('product-v31-2')]
  const ratios=['1:1','3:4','4:5','9:16','16:9']
  for(let n=1;n<=18;n++){
    const ps=list.slice(0,n===10?2:[11,17].includes(n)?3:1)
    const ratio=ratios[n%5]
    const bytes=await poster({...buildDesign(ps[0],undefined,ps),layout:n,ratio},ps,db.files,true)
    const img=await loadImage(bytes)
    const [x,y]=ratio.split(':').map(Number)
    assert.equal(img.height,Math.round(540*y/x))
  }
})

