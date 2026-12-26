import type { Asset, Work, Member, Produce, Format, Kind } from '../shared/model.ts'
import { assetLabel, makerId, formatName, platforms, yuan } from '../shared/model.ts'
import { Store, uid, ensure } from './database.ts'
import { skillFor } from './organization.ts'
import {renderDesign} from './poster.ts'
import {campaignCopy,shootingPlan,signature} from './campaign.ts'
import {linkedIds} from '../shared/promotion.ts'
import {currentIdeaProducts} from '../shared/creative.ts'
import {timeReady} from '../shared/ideaLibrary.ts'
import {dayKey} from '../shared/model.ts'
import {buildDesign,effectiveBrief} from '../shared/studio.ts'
import { renderLocal } from './media.ts'
import { unlink } from 'node:fs/promises'
import path from 'node:path'

export function checkSources(store:Store,kind:Kind,ids:string[],allowInactive=false){
  ensure(kind==='product'||ids.length===1,'创意和情报每次选择一条资料')
  return ids.map(id=>{
    const source=store.need('assets',id)
    ensure(source.kind===kind,'一次制作只能引用同一个库的资料')
    ensure(kind!=='idea'||source.state!=='paused','请先在创意库采纳创意',409)
    ensure(kind!=='idea'||timeReady(source,dayKey(Date.now())),'创意已过期或尚未确认有效期',409)
    ensure(kind!=='idea'||source.creative?.dependency!=='待匹配商品','创意尚待匹配商品，请核实后再制作',409)
    ensure(kind!=='idea'||currentIdeaProducts(source,key=>store.find('assets',key)),'关联商品已变化，需在创意库重新研究',409)
    ensure(allowInactive||source.state==='active','资料已暂停推广、出库或归档，请重新选择',409)
    return source
  })
}
export function checkPlan(store:Store,planId:string,kind:Kind,ids:string[]){
  if(!planId)return
  const plan=store.need('plans',planId)
  ensure(plan.kind===kind&&ids.length===plan.sources.length&&ids.every(x=>plan.sources.includes(x)),'方案与选中资料不一致，请重新选择')
  return plan
}
export function checkPlatform(kind:Kind,format:Format,platform:string) {
  ensure(platforms[format].includes(platform),'该平台不支持此作品形式')
  ensure(kind==='product'||platform!=='闲鱼','闲鱼商品图文需关联在库商品')
}
export function checkTeam(store:Store,kind:Kind,format:Format,platform:string){
  checkPlatform(kind,format,platform)
  const id=makerId(kind,format)
  const maker=store.need('agents',id)
  const planner=store.need('agents',kind+'-planner')
  ensure(maker.enabled&&planner.enabled,'对应的数字员工已停用，请联系管理员')
  const skill=skillFor(format,platform)
  ensure(store.all('skills').some(s=>maker.skills.includes(s.id)&&s.enabled&&s.title===skill),skill+'技能未启用，请联系管理员')
  return id
}
function getCopy(sources:Asset[],p:Produce,platform:string,k:number,title?:string) {
  const first=sources[0]
  const label=assetLabel(first)
  let heading=title||first.topic||label
  const pieces:string[]=[]
  if(first.kind==='product'){
    const focus=sources.length>1?sources.length+' 组号码':label
    const themes=[focus+'，你会怎么记？','一起看看这'+(sources.length>1?'几':'一')+'组号码',focus+'的选号笔记']
    heading=title||themes[k%themes.length]
    pieces.push(sources.length>1?'对比号码分类、售价和已提供的套餐，找到适合自己的组合。':'选号码时，除了数字本身，还可以一起看看办理条件。')
    pieces.push(sources.map(a=>assetLabel(a)+' · '+a.category+'\n'+[a.region,a.carrier,'售价 ¥'+yuan(a.price),a.rentKnown===false?'':'月租 ¥'+yuan(a.rent)].filter(Boolean).join(' / ')).join('\n\n'))
    pieces.push('具体库存与办理条件，请以办理时确认为准。')
  }else{
    pieces.push(first.title,first.description||first.topic)
    pieces.push(first.kind==='idea'?'如果是你，你会怎么选？':'办理前记得结合自己的需求，逐项核对实际条件。')
  }
  return {title:heading.slice(0,160),body:pieces.filter(Boolean).join('\n\n').slice(0,7900),tags:'#吉号吧 #'+first.category+(platform==='闲鱼'?'':' #选号指南')}
}

export function produce(db:Store,me:Member,p:Produce,now:number){
  const assets=checkSources(db,p.kind,p.sources)
  const plan=checkPlan(db,p.planId,p.kind,p.sources)
  ensure(!p.split||!plan,'组合方案需要一起制作')
  ensure(new Set(p.outputs.map(o=>o.format+o.platform)).size===p.outputs.length,'同一形式与平台不能重复提交')
  const groups=p.split?assets.map(a=>[a]):[assets]
  ensure(p.outputs.length*groups.length*p.quantity<=40,'单次最多发起 40 件作品，请拆分提交')
  const batch:string[]=[]
  const extra=(p.productIds||[]).map(id=>db.need('assets',id))
  const live=db.all('works').filter(w=>!['invalid','failed'].includes(w.status)&&!w.reviewNeeded)
  const existing=new Set(live.map(w=>w.signature).filter(Boolean))
  for(const {format,platform} of p.outputs){
    const agentId=checkTeam(db,p.kind,format,platform)
    for(const sources of groups){
      const previous=p.design?[]:live.filter(w=>!w.design&&w.sample&&w.format===format&&w.platform===platform&&w.sources.length===sources.length&&sources.every(a=>w.sources.includes(a.id)))
      const used=new Set(previous.map(w=>w.variant))
      ensure(!previous.some(w=>w.status==='making'&&w.angle===p.angle&&w.brief===p.brief),'相同的模板任务正在制作，请勿重复提交',409)
      for(let k=0;k<p.quantity;k++){
        const id=uid()
        const ps=[...sources,...extra].filter(a=>a.kind==='product')
        const d=p.design
        const copy=d?campaignCopy(sources[0],d,ps,platform,p.angle):getCopy(sources,p,platform,k+previous.length,plan?.title)
        const key=d?signature(d,[...sources,...extra].map(a=>a.id),format,platform,copy.body):undefined
        if(key){
          ensure(!existing.has(key),'该平台已有相同作品，请查看关联作品或更换标题、背景及排版后再制作',409)
          existing.add(key)
        }
        const w:Work={...copy,id,createdAt:now,startedAt:now,updatedAt:now,creator:me.id,kind:p.kind,
          sources:sources.map(s=>s.id),angle:p.angle,format,platform,brief:p.brief,agentId,planId:p.planId,
          status:'making',cover:'',files:[],variant:((p.kind==='product'?0:p.kind==='idea'?1:2)+batch.length*5)%18,
          assignee:'',claimedAt:0,publishedAt:0,publishedBy:'',generatedAt:0,reason:'',revision:'',url:'',channelAccount:'',feedback:null,sample:true}
        if(!d){
          ensure(used.size<18,'该组号码在此平台已使用全部快速模板，请使用自主搭配',409)
          while(used.has(w.variant))w.variant=(w.variant+1)%18
          used.add(w.variant)
          if(format==='video')w.shooting=shootingPlan(w,{...buildDesign(sources[0],undefined,ps),title:w.title,prompt:p.brief},ps)
        }
        w.productFacts=productSnapshot(ps)
        if(d){
          w.design=d;w.productIds=extra.map(a=>a.id);w.signature=key;w.brief=effectiveBrief(d,ps)
          if(format==='video')w.shooting=shootingPlan(w,d,ps)
        }
        db.put('works',w)
        db.log(me.id,'发起制作',id,w.title,platform+' · '+formatName[format],now)
        batch.push(id)
      }
    }
  }
  return batch
}

export function productSnapshot(items:Asset[]){
  return items.filter(a=>a.kind==='product').map(({id,title,category,price,rent,rentKnown,tariffText,carrier,region,description})=>
    ({id,title,category,price,rent,rentKnown,tariffText,carrier,region,description}))
}

export function invalidate(db:Store,a:Asset,actor:string,reason:string,now:number,changed=false){
  let count=0
  for(const w of db.all('works')){
    if(!linkedIds(w).includes(a.id)||w.status==='published'||w.status==='invalid')continue
    const needsCheck=changed||a.kind==='product'&&linkedIds(w).filter(id=>db.find('assets',id)?.kind==='product').length>1
    const owner=w.assignee
    w.status=needsCheck?'review':'invalid';w.reason=assetLabel(a)+' '+reason+(needsCheck?'，请按最新商品重新核对制作。':'')
    w.updatedAt=Math.max(now,w.updatedAt+1)
    if(needsCheck){w.reviewNeeded=true;w.assignee='';w.claimedAt=0}
    db.put('works',w)
    db.log(actor,needsCheck?'商品变更待复核':'作品失效',w.id,w.title,w.reason,now)
    if(owner)db.notify(owner,needsCheck?'已领取的作品需复核':'已领取的作品已失效',w.reason+'，请暂停发布《'+w.title+'》。',w.id,now)
    count++
  }
  return count
}

// The local template provider only consumes persisted making/editing records.
// It never assigns a new work to the requester and can resume after a restart.
export function localRunner(stores:Store[],delay=4500){
  const busy=new Set<string>()
  let stopped=false
  let offset=0
  async function run(db:Store,w:Work){
    const current=()=>{
      const live=db.find('works',w.id)
      return live&&live.status===w.status&&live.startedAt===w.startedAt?live:undefined
    }
    let media:{cover:string;files:string[]}|undefined
    let saved=false
    try{
      const sources=[...checkSources(db,w.kind,w.sources,true),...(w.productIds||[]).map(id=>db.need('assets',id))]
      media=w.design?await renderDesign(w,sources,db.files):await renderLocal(w,sources,db.files)
      if(!current()||stopped)return
      db.write(()=>{
        const live=current()
        if(!live||!media)return
        const now=Date.now()
        for(const file of new Set([media.cover,...media.files])){
          db.db.prepare("INSERT INTO files VALUES(?,?,?,'work')").run(file,live.creator,now)
        }
        const revision=!!live.assignee
        Object.assign(live,media,{updatedAt:now,status:revision?'held':'review',reason:''})
        if(!live.generatedAt)live.generatedAt=now
        db.put('works',live)
        db.log('system',revision?'完成修改':'提交审核',live.id,live.title,'本地样稿',now)
        if(!revision)for(const admin of db.members().filter(m=>m.enabled&&m.roles.includes('管理员')&&m.id!==live.creator)){
          db.notify(admin.id,'有新作品待审核',live.title,live.id,now)
        }
        db.notify(live.assignee||live.creator,revision?'修改样稿已就绪':'作品已制作，等待管理员审核',live.title,live.id,now)
      })
      saved=true
    }catch(e){
      if(!stopped&&current()){
        db.write(()=>{
          const live=current()
          if(!live)return
          live.status='failed';live.updatedAt=Date.now()
          live.reason=w.format==='video'&&!w.design?'本地视频渲染失败，请确认 FFmpeg 可用后重试。':'本地排版失败，请检查文件与磁盘后重试。'
          db.put('works',live)
          db.log('system','制作失败',live.id,live.title,live.reason)
          db.notify(live.assignee||live.creator,'作品制作失败',live.title,live.id)
        })
        console.error('本地样稿失败',w.id,e instanceof Error?e.message:e)
      }
    }finally{
      if(media&&!saved)for(const file of new Set([media.cover,...media.files]))await unlink(path.join(db.files,file)).catch(()=>{})
      busy.delete(w.id)
    }
  }
  const timer=setInterval(()=>{
    if(stopped||busy.size>=2)return
    for(let j=0;j<stores.length;j++){
      const db=stores[(offset+j)%stores.length]
      const pending=db.db.prepare("SELECT payload FROM objects WHERE collection='works' AND json_extract(payload,'$.status') IN ('making','editing') ORDER BY rowid").all() as {payload:string}[]
      for(const row of pending){
        const w:Work=JSON.parse(row.payload)
        if(busy.has(w.id)||!w.sample||Date.now()-w.startedAt<delay)continue
        busy.add(w.id);void run(db,w)
        if(busy.size>=2)break
      }
      if(busy.size>=2)break
    }
    offset=(offset+1)%stores.length
  },450)
  timer.unref()
  return ()=>{stopped=true;clearInterval(timer)}
}

