import {studioActions,studioAct,validateDesign} from './studioService.ts'
import {ideaActions,ideaAction} from './ideaService.ts'
import {marketActions,marketAction,marketConfig,marketExclusions,visibleMarketJob,visibleMarketPoint} from './marketService.ts'
import {customerIssue,policyMessages} from '../shared/customerPolicy.ts'
import {linkedIds} from '../shared/promotion.ts'
import {factConflict} from '../shared/studio.ts'
import { z } from 'zod'
import { blankAsset, can, canReadNumber, isAdmin, kindName, assetLabel, mask, sourceLabel, defaultGrants } from '../shared/model.ts'
import {catalog} from '../shared/catalog.ts'
import {stillCurrent} from '../shared/research.ts'
import type { Asset, Grant, State, Work, Base, Material, Plan, Schedule } from '../shared/model.ts'
import { Store, uid, ensure, Problem } from './database.ts'
import type { Session } from './database.ts'
import * as v from './validation.ts'
import { checkPlan,checkPlatform,checkSources,checkTeam,produce,invalidate,productSnapshot } from './production.ts'

export function snapshot(db:Store,s:Session,companyExists:boolean):State{
  const full=s.view==='admin'&&isAdmin(s.member)
  const numbers=canReadNumber(s.member)
  const hide=(v:string)=>v.replace(/1\d{10}/g,mask)
  const assets=db.all('assets').map(a=>numbers||a.kind!=='product'?a:{
    ...a,title:mask(a.title),origin:undefined,description:hide(a.description),tariffText:a.tariffText&&hide(a.tariffText)
  })
  const members=db.members()
  const schedules=db.all('ideaSchedules')
  const target=schedules.find(p=>p.enabled&&p.supply)?.supply
  const points=db.all('marketPoints')
  const blocked=marketExclusions(points)
  const jobs=full?db.db.prepare("SELECT json_remove(payload,'$.trace') AS summary FROM objects WHERE collection='marketJobs' ORDER BY rowid DESC")
    .all().map(row=>visibleMarketJob(JSON.parse(String(row.summary)),blocked)):[]
  const restricted=new Set(full?[]:db.all('materials').map(m=>m.file).filter(Boolean))
  const works=db.all('works').map(w=>{
    if(full)return w
    // Do not send the unmasked inventory snapshot with a masked post.
    if(!numbers&&w.productFacts)w.productFacts=w.productFacts.map(p=>({...p,title:mask(p.title),description:hide(p.description),tariffText:p.tariffText&&hide(p.tariffText)}))
    const mine=w.assignee===s.member.id
    const visible=mine?w:{...w,feedback:null,channelAccount:'',url:'',brief:'',revision:''}
    const canSee=mine||w.creator===s.member.id
    if(!w.design)return visible
    const design=canSee?{...w.design,refs:w.design.refs.filter(i=>!restricted.has(i.file))}:{...w.design,prompt:'',negative:'',original:'',refs:[],logo:''}
    const shooting=w.shooting?{...w.shooting,videoPrompt:canSee?w.shooting.videoPrompt:'领取后查看制作要求',shots:w.shooting.shots.map(shot=>({...shot,file:canSee&&!restricted.has(shot.file)?shot.file:w.cover}))}:undefined
    return {...visible,design,shooting}
  })
  return {space:db.space,view:s.view,companyExists,me:s.member,revision:db.version,now:Date.now(),
    harnessSettings:full?db.all('harnessSettings'):[],productSchedules:full?db.all('productSchedules'):[],
    productJobs:full?db.db.prepare("SELECT json_remove(payload,'$.trace') AS summary FROM objects WHERE collection='productJobs' ORDER BY rowid DESC").all().map(row=>JSON.parse(String(row.summary))):[],
    people:members.map(({id,name,photo})=>({id,name,photo})),members:full?members:[],
    styles:db.all('styles').filter(i=>full||i.status==='enabled'&&i.type!=='prompt'&&!i.originalId&&![i.file,...i.images].some(key=>restricted.has(key))).map(i=>({...i,favorites:i.favorites.filter(id=>id===s.member.id)})),
    recommendations:db.all('recommendations'),drafts:db.all('drafts').filter(d=>d.creator===s.member.id),
    works,assets:full?assets:assets.filter(a=>a.kind!=='idea'||a.state!=='paused').map(a=>!a.creative?a:{...a,creative:{...a.creative,feedback:[],versions:undefined}}),plans:db.all('plans'),materials:full?db.all('materials'):[],
    ideaConfig:db.all('ideaConfig'),ideaSchedules:full?schedules:[],
    ideaTarget:target?{goal:target.goal,reserveDays:target.reserveDays}:undefined,
    marketConfig:[marketConfig(db)],marketSchedules:full?db.all('marketSchedules'):[],
    marketPoints:points.filter(p=>!blocked.ids.has(p.id)&&(full||!p.ignored&&!p.archived)).map(p=>visibleMarketPoint(p,s.member.id,full)),
    marketJobs:jobs,
    ideaJobs:full?db.db.prepare("SELECT json_remove(payload,'$.trace') AS summary FROM objects WHERE collection='ideaJobs' ORDER BY rowid DESC").all().map(row=>JSON.parse(String(row.summary))):[],
    knowledge:full?db.all('knowledge'):[],studies:full?db.all('studies'):[],
    agents:full?db.all('agents'):[],skills:full?db.all('skills'):[],
    schedules:db.all('schedules').filter(r=>full||(r.type==='live'&&can(s.member,'live')&&r.hostId===s.member.id)),
    events:db.events(full?undefined:s.member.id).map(e=>blocked.ids.has(e.target)||/需求|市场研究/.test(e.action)&&(blocked.titles.has(e.label)||customerIssue(e.label+'。'+e.detail))
      ?{...e,label:'已拦截的市场线索',detail:''}:numbers?e:{...e,label:hide(e.label),detail:hide(e.detail)}),
    notices:db.notices(s.member.id).map(n=>n.title.startsWith('市场需求部')&&(customerIssue(n.content)||[...blocked.titles].some(t=>n.content.includes(t)))
      ?{...n,content:'部分历史内容已拦截，请查看研究记录。'}:n)}
}

export function getFile(db:Store,key:string){
  ensure(/^[\w-]+(?:\.page)?\.(jpg|png|webp|mp4|webm|pdf)$/.test(key),'文件名无效',404)
  const file=db.db.prepare('SELECT owner,scope FROM files WHERE name=?').get(key) as {owner:string;scope:string}|undefined
  ensure(file,'找不到该文件',404)
  return file
}

export function act(db:Store,s:Session,action:string,data:unknown){
  const me=s.member,user=me.id,full=isAdmin(me)&&s.view==='admin'
  const requireAdmin=()=>ensure(full,'仅管理员可执行此操作',403)
  const grant=(key:Grant)=>ensure(can(me,key),'没有此操作权限，请联系管理员',403)
  const now=Date.now()
  const base=(old?:Base):Base=>({id:old?.id??uid(),creator:old?.creator??user,createdAt:old?.createdAt??now,updatedAt:Math.max((old?.updatedAt||0)+1,now)})
  const fresh=(item:{updatedAt:number},time:number|undefined)=>ensure(item.updatedAt===time,'记录已被更新，请关闭后重新打开',409)
  const assertFile=(file:string,scope:string,previous?:string)=>{
    if(!file)return
    const record=getFile(db,file)
    ensure(record.scope===scope&&(record.owner===user||file===previous),'不能附加此文件',403)
  }
  const saveAsset=(a:Asset)=>{
    if(a.kind==='product'){
      const dup=db.db.prepare("SELECT id FROM objects WHERE collection='assets' AND json_extract(payload,'$.kind')='product' AND lower(json_extract(payload,'$.title'))=lower(?) AND id<>?").get(a.title,a.id)
      ensure(!dup,'商品 '+assetLabel(a)+' 已存在，请检查号码',409)
    }
    db.put('assets',a)
  }
  const changedProduct=(old:Asset,a:Asset)=>{
    const changed=(['title','region','carrier','category','price','rent','description','tariffText'] as const)
      .some(k=>(old[k]??'')!==(a[k]??''))||(old.rentKnown===false)!==(a.rentKnown===false)
    if(!changed)return 0
    db.remove('recommendations',a.id)
    return invalidate(db,a,user,'商品资料发生变化',now,true)
  }
  if(studioActions.has(action))return studioAct(db,s,action,data,now)
  if(ideaActions.has(action))return ideaAction(db,s,action,data,now)
  if(marketActions.has(action))return marketAction(db,s,action,data,now)
  switch(action){
    case 'knowledge':{
      requireAdmin()
      const {updatedAt,...knowledge}=z.object({updatedAt:z.number(),brand:v.required(48),business:v.required(600),customers:v.required(600),principles:v.required(600)}).parse(data)
      const issue=customerIssue('',knowledge.customers)
      if(issue)ensure(false,policyMessages[issue]+' 供货合作请填写在「企业定位与经营策略」。')
      const old=db.find('knowledge','research')
      ensure((old?.updatedAt||0)===updatedAt,'企业知识已更新，请重新打开',409)
      db.put('knowledge',{...knowledge,...base(old),id:'research'})
      db.log(user,'更新研究知识','research',knowledge.brand)
      return {id:'research'}
    }
    case 'togglePoint':{
      requireAdmin()
      const p=z.object({id:v.id,updatedAt:z.number(),pointId:v.id,disabled:z.boolean()}).parse(data)
      const record=db.need('studies',p.id)
      fresh(record,p.updatedAt)
      const assets=db.all('assets')
      const skill=db.all('skills').find(k=>k.title==='商品研究'&&k.category==='商品策划')
      ensure(stillCurrent(record,new Map(assets.map(a=>[a.id,a])),catalog(assets),db.find('knowledge','research')?.updatedAt||0,skill?.version||0),
        '该营销点的依据已变化，请重新研究。',409)
      const point=record.points.find(k=>k.id===p.pointId)
      ensure(point,'营销点不存在',404)
      point.disabled=p.disabled
      db.put('studies',{...record,...base(record)})
      db.log(user,p.disabled?'停用营销点':'启用营销点',record.id,point.title)
      return {id:record.id}
    }
    case 'asset':{
      const {id,fields,updatedAt}=v.assetForm.parse(data)
      const old=id?db.need('assets',id):undefined
      if(old){fresh(old,updatedAt);ensure(old.kind===fields.kind,'资料类型不允许修改')}
      ensure(!old?.creative,'请在创意库编辑这条创意',409)
      if(fields.kind==='product'){
        grant(old?'editProduct':'addProduct')
        assertFile(fields.photo,'asset',old?.photo)
      }else{
        ensure(!old||full||user===old.creator,'只能编辑自己添加的资料',403)
        fields.photo=''
      }
      ensure((old?.state||'active')===fields.state,'请单独操作库存状态')
      const a={...fields,...base(old)}
      saveAsset(a)
      if(old&&a.kind==='product')changedProduct(old,a)
      db.log(user,old?'编辑'+kindName[a.kind]:'添加'+kindName[a.kind],a.id,assetLabel(a))
      return {id:a.id}
    }
    case 'import':{
      grant('addProduct')
      const {rows}=z.object({rows:z.array(v.assetFields).min(1).max(500)}).parse(data)
      for(const row of rows){
        ensure(row.kind==='product'&&row.state==='active'&&!row.photo,'仅支持导入在库商品')
        const a={...row,...base()}
        saveAsset(a)
        db.log(user,'导入商品',a.id,assetLabel(a))
      }
      return {count:rows.length}
    }
    case 'syncProducts':{
      grant('addProduct')
      const {rows}=z.object({rows:z.array(z.object({
        id:v.id.optional(),updatedAt:z.number().optional(),asset:v.assetFields
      })).min(1).max(500)}).parse(data)
      const seen=new Set<string>()
      let added=0,updated=0,affected=0
      for(const {id,updatedAt,asset:row} of rows){
        ensure(row.kind==='product'&&row.state==='active'&&!row.photo&&/^1\d{2}(?:\d{4}|\*{4})\d{4}$/.test(row.title),'仅支持手机号码资料')
        ensure(!seen.has(row.title),'同一批次中有重复号码',409)
        seen.add(row.title)
        if(id){
          grant('editProduct')
          const old=db.need('assets',id)
          fresh(old,updatedAt)
          ensure(old.kind==='product'&&row.title===old.title&&!row.title.includes('*'),'请按原完整号码更新商品',409)
          // Do not reset stock, artwork, notes or operator on a sparse supplier update.
          const a:Asset={...old,...base(old),region:row.region,regionPending:row.regionPending,
            carrier:row.carrier||old.carrier,carrierPending:!(row.carrier||old.carrier),
            price:row.price,category:row.category,description:row.description||old.description,
            origin:row.origin??old.origin,rent:row.rent,tariffText:row.tariffText,rentKnown:row.rentKnown}
          saveAsset(a)
          affected+=changedProduct(old,a)
          db.log(user,'更新商品',a.id,assetLabel(a),old.price===a.price?'批量更新资料':'标价调整 '+old.price/100+' → '+a.price/100+' 元')
          updated++
        }else{
          const a:Asset={...row,...base()}
          saveAsset(a)
          db.log(user,'导入商品',a.id,assetLabel(a))
          added++
        }
      }
      return {count:rows.length,added,updated,affected}
    }
    case 'stock':{
      const {ids,state}=z.object({ids:v.unique(v.id,500),state:z.enum(['active','paused','out'])}).parse(data)
      const rows=ids.map(x=>db.need('assets',x))
      ensure(rows.length&&rows.every(r=>r.kind===rows[0].kind),'请选择同一库的资料')
      let affected=0
      for(const a of rows){
        ensure(!a.creative,'请在创意库中管理创意状态',409)
        if(a.kind==='product')grant('stock')
        else ensure((full||a.creator===user)&&state!=='paused','没有归档权限',403)
        ensure(a.state!==state,'部分资料状态已改变，请刷新后重试',409)
        ensure(a.state!=='out'||state==='active','出库后需要先恢复入库',409)
        a.state=state;a.updatedAt=Math.max(now,a.updatedAt+1)
        if(state==='out')affected+=invalidate(db,a,user,a.kind==='product'?'已出库':'已归档',now)
        db.put('assets',a)
        db.log(user,state==='active'?'恢复'+kindName[a.kind]:sourceLabel(a),a.id,assetLabel(a))
      }
      return {affected}
    }
    case 'plan':{
      requireAdmin()
      const {id,fields,updatedAt}=v.planForm.parse(data)
      const old=id?db.need('plans',id):undefined
      if(old){fresh(old,updatedAt);ensure(old.kind===fields.kind,'方案部门不能更改')}
      checkSources(db,fields.kind,fields.sources,true)
      const p:Plan={...fields,...base(old)}
      db.put('plans',p);db.log(user,old?'编辑方案':'添加方案',p.id,p.title)
      return {id:p.id}
    }
    case 'material':{
      requireAdmin()
      const {id,fields,updatedAt}=v.materialForm.parse(data)
      const old=id?db.need('materials',id):undefined
      if(old)fresh(old,updatedAt)
      ensure(fields.description||fields.file,'请填写内容或上传文件')
      assertFile(fields.file,'material',old?.file)
      const m:Material={...fields,...base(old)}
      db.put('materials',m);db.log(user,old?'编辑素材':'添加素材',m.id,m.title)
      return {id:m.id}
    }
    case 'schedule':{
      requireAdmin()
      const {id,fields,updatedAt}=v.scheduleForm.parse(data)
      const old=id?db.need('schedules',id):undefined
      if(old){fresh(old,updatedAt);ensure(old.type===fields.type,'计划类型不能更改')}
      if(fields.type==='live'){
        const host=db.member(fields.hostId)
        ensure(host.enabled&&can(host,'live'),'请选择拥有直播权限的主播')
        ensure(/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(fields.at)&&Number.isFinite(Date.parse(fields.at+'+08:00')),'请填写开播时间')
      }else{ensure(fields.target&&db.find('agents',fields.target),'请选择数字员工')}
      const item:Schedule={...fields,...base(old)}
      db.put('schedules',item);db.log(user,'保存计划',item.id,item.title)
      return {id:item.id}
    }
    case 'remove':{
      requireAdmin()
      const {id,collection,updatedAt}=z.object({id:v.id,collection:z.enum(['materials','plans','schedules']),updatedAt:z.number()}).parse(data)
      const item=db.need(collection,id)
      fresh(item,updatedAt)
      if(collection==='materials')ensure(!db.all('styles').some(i=>i.originalId===id),'该素材已被风格空间引用，请先移除关联')
      if(collection==='plans')ensure(!db.all('works').some(w=>w.planId===id),'已有作品引用该方案，请保留原始记录')
      db.remove(collection,id);db.log(user,'移除记录',id,item.title)
      return {}
    }
    case 'produce':{
      const p=v.produceForm.parse(data)
      if(!p.sources.length&&p.customTitle&&p.design&&p.kind==='idea'){
        const previous=db.all('assets').find(i=>i.kind==='idea'&&i.source==='风格实验室'&&i.state==='active'&&i.title===p.customTitle&&i.creator===user&&i.description===p.design?.subtitle)
        const a=previous||{...blankAsset('idea'),...base(),title:p.customTitle,source:'风格实验室',category:'视觉创意',description:p.design.subtitle}
        if(!previous){saveAsset(a);db.log(user,'添加创意',a.id,a.title,'来自风格实验室')}
        p.sources=[a.id];p.versions={...p.versions,[a.id]:a.updatedAt}
      }
      ensure(p.sources.length,'请至少选择一条资料')
      const sources=checkSources(db,p.kind,p.sources)
      const extra=p.productIds?.length?checkSources(db,'product',p.productIds):[]
      ensure(!extra.length||p.kind!=='product'&&!!p.design,'仅创意或情报可额外关联在库商品')
      if(p.design){
        ensure(!p.split&&p.quantity===1,'一次视觉搭配仅创建一组作品')
        const all=[...sources,...extra]
        for(const a of all)ensure(p.versions?.[a.id]===a.updatedAt,'商品或资料已更新，请重新核对并确认制作',409)
        validateDesign(db,s,p.design,all.filter(a=>a.kind==='product'),true)
      }
      const ids=produce(db,me,p,now)
      if(p.draftId){
        ensure(db.need('drafts',p.draftId).creator===user,'草稿不属于当前账号',403)
        db.remove('drafts',p.draftId)
      }
      return {ids}
    }
    case 'manual':{
      requireAdmin()
      const f=v.manualForm.parse(data)
      checkPlatform(f.kind,f.format,f.platform)
      if(f.sources.length)checkSources(db,f.kind,f.sources)
      else ensure(f.platform!=='闲鱼','闲鱼作品需要关联在库商品')
      checkPlan(db,f.planId,f.kind,f.sources)
      for(const file of f.files){
        assertFile(file,'work')
        ensure(f.format==='image'?/\.(png|jpg|webp)$/.test(file):/\.(mp4|webm)$/.test(file),'作品文件格式不匹配')
      }
      if(f.format==='video'){
        assertFile(f.cover,'work')
        ensure(f.files.length===1&&/\.(png|jpg|webp)$/.test(f.cover),'请上传一个视频及封面')
      }
      const w:Work={...f,...base(),cover:f.format==='image'?f.files[0]:f.cover,
        brief:'',variant:0,status:'open',assignee:'',claimedAt:0,publishedAt:0,publishedBy:'',generatedAt:now,
        startedAt:now,reason:'',revision:'',url:'',channelAccount:'',feedback:null,agentId:'',sample:false}
      db.put('works',w)
      db.log(user,'上传成品',w.id,w.title,w.platform)
      return {id:w.id}
    }
    case 'agent':{
      requireAdmin()
      const {id,updatedAt,...patch}=v.agentForm.parse(data)
      const a=db.need('agents',id);fresh(a,updatedAt)
      const allowed=a.job==='image'?'平台图文':a.job==='video'?'平台视频':a.kind==='product'?'商品策划':a.kind==='idea'?'创意策划':a.kind==='insight'?'市场研究':'直播运营'
      const skills=patch.skills.map(k=>db.need('skills',k))
      ensure(skills.every(k=>k.category===allowed&&(k.title!=='闲鱼商品图文'||a.kind==='product')),'请选择符合岗位的技能')
      db.put('agents',{...a,...patch,...base(a),tools:[...new Set(skills.flatMap(k=>k.tools))]})
      db.log(user,'更新岗位',id,a.title,patch.enabled?'已启用':'已停用')
      return {}
    }
    case 'skill':{
      requireAdmin()
      const {id,updatedAt,details,enabled}=v.skillForm.parse(data)
      const skill=db.need('skills',id);fresh(skill,updatedAt)
      db.log(user,'更新技能',id,skill.title,'v'+skill.version+' · '+(skill.enabled?'启用':'停用')+' · '+skill.details)
      db.put('skills',{...skill,...base(skill),details,enabled,version:skill.version+1})
      return {}
    }
    case 'member':{
      requireAdmin()
      const {id,updatedAt,account,name,enabled,roles,grants,password}=v.userForm.parse(data)
      const old=id?db.member(id):undefined
      if(old){
        fresh(old,updatedAt)
        ensure(account===old.account,'登录账号不可修改')
      }else ensure(password,'请为新账号设置登录密码')
      ensure(id!==me.id||(enabled&&roles.includes('管理员')&&!password),'不能停用或降级自己的账号，请在个人设置修改密码')
      const m={...base(old?{...old,creator:user}:undefined),photo:old?.photo||'',account,name,enabled,roles,grants:roles.includes('管理员')?defaultGrants.管理员:grants}
      const {creator:_,...profile}=m
      db.saveMember(profile,password)
      if(old&&id!==me.id&&(isAdmin(old)!==isAdmin(m)))db.revoke(old.id)
      db.log(user,id?'更新成员':'新增成员',m.id,name,roles.join('、')+' · '+(enabled?'启用':'停用'))
      return {id:m.id}
    }
    case 'profile':{
      const {name}=z.object({name:v.required(24)}).parse(data)
      db.saveMember({...me,name,updatedAt:now})
      db.log(user,'修改姓名',user,name)
      return {}
    }
    case 'read':{
      const {id}=z.object({id:v.id.optional()}).parse(data)
      db.read(user,id)
      return {}
    }
    case 'approve':case 'returnReview':case 'resubmit':{
      const {id,updatedAt,reason}=z.object({id:v.id,updatedAt:z.number(),reason:v.str(500).optional()}).parse(data)
      const w=db.need('works',id)
      fresh(w,updatedAt)
      if(action!=='resubmit')requireAdmin()
      else ensure(full||w.creator===user,'仅发起人或管理员能重新提交',403)
      ensure(w.status===(action==='resubmit'?'returned':'review'),'作品当前无法执行该操作',409)
      if(action==='returnReview'){
        ensure(reason,'请说明退回原因')
        w.status='returned';w.reason=reason
      }else{
        const ps=linkedIds(w).map(x=>db.need('assets',x))
        ensure(ps.every(a=>a.state==='active'),'关联资料已暂停、出库或归档，请更换商品重新创作',409)
        ensure(w.files.length&&!w.reviewNeeded,'请核对最新商品，调整关联内容后重新制作',409)
        if(action==='resubmit'){
          const patch=z.object(v.workText).parse(data)
          if(w.design){
            const issue=factConflict({...w.design,title:patch.title,prompt:patch.body},ps.filter(a=>a.kind==='product'))
            ensure(!issue,issue)
          }
          Object.assign(w,patch)
        }
        w.reason='';w.status=action==='approve'?'open':'review'
      }
      const label=action==='approve'?'审核通过':action==='resubmit'?'重新送审':'退回修改'
      w.updatedAt=Math.max(now,w.updatedAt+1)
      db.put('works',w);db.log(user,label,id,w.title,w.reason)
      db.notify(w.creator,label,w.title+(w.reason?' · '+w.reason:''),id)
      return {id}
    }
    case 'claim':case 'release':case 'copyedit':case 'revise':case 'publish':case 'feedback':case 'retry':case 'withdraw':{
      const {id,updatedAt}=z.object({id:v.id,updatedAt:z.number().optional()}).parse(data)
      const w=db.need('works',id)
      const owner=w.assignee===user
      const held=()=>ensure(owner&&w.status==='held','只有当前领取人可以操作未发布作品',403)
      let event=''
      let detail=w.platform
      if(action==='claim'){
        ensure(w.status==='open'&&!w.assignee,w.assignee?'该作品已被领取':'作品已无法领取',409)
        ensure(linkedIds(w).every(k=>db.need('assets',k).state!=='out'),'关联资料已出库或归档',409)
        w.status='held';w.assignee=user;w.claimedAt=now;event='领取'
        if(w.creator!==user)db.notify(w.creator,'作品已被领取',me.name+' 领取了《'+w.title+'》。',id)
      }else if(action==='feedback'){
        ensure(owner&&w.publishedBy===user&&w.status==='published','只有发布人能补充反馈',403)
        const {id:_,updatedAt:time,...f}=v.feedbackForm.parse(data);fresh(w,time)
        w.feedback=f;event='填写反馈'
      }else if(action==='retry'){
        ensure(w.status==='failed'&&(full||user===(w.assignee||w.creator)),'无权重试该作品',403)
        checkSources(db,w.kind,w.sources)
        checkTeam(db,w.kind,w.format,w.platform)
        w.status=w.assignee?'editing':'making';w.reason='';w.startedAt=now;event='重试制作'
      }else if(action==='withdraw'){
        requireAdmin()
        ensure(w.status!=='published'&&w.status!=='invalid','已发布或失效作品不可撤下')
        w.reason=z.object({reason:v.required(240)}).parse(data).reason
        w.status='invalid';event='撤下作品';detail=w.reason
        if(w.assignee)db.notify(w.assignee,'作品已撤下',w.title+' · '+w.reason,w.id)
      }else if(action==='release'){
        ensure(owner&&['held','failed'].includes(w.status),'作品无法归还',403)
        if(updatedAt)fresh(w,updatedAt)
        w.status=w.files.length?'open':'failed';w.assignee='';w.claimedAt=0;w.reason='';w.revision='';event='归还'
      }else{
        held()
        fresh(w,updatedAt)
        if(action==='publish'){
          const p=v.publishForm.parse(data)
          ensure(linkedIds(w).every(k=>db.need('assets',k).state!=='out'),'关联商品已出库或资料已归档',409)
          if(p.url)ensure(!db.all('works').some(other=>other.status==='published'&&other.url&&other.url.trim()===p.url),'该作品链接已登记发布，请勿重复提交',409)
          w.status='published';w.publishedAt=now;w.publishedBy=user;w.url=p.url;w.channelAccount=p.channelAccount
          w.productFacts??=productSnapshot(linkedIds(w).map(k=>db.need('assets',k)))
          event='发布'
        }else if(action==='copyedit'){
          const f=z.object(v.workText).parse(data)
          if(w.design){
            const issue=factConflict({...w.design,title:f.title,prompt:f.body},linkedIds(w).map(k=>db.need('assets',k)).filter(a=>a.kind==='product'))
            ensure(!issue,issue)
          }
          Object.assign(w,f);event='编辑文案'
        }else{
          ensure(w.sample,'上传的成品可手动修改文案，不能套用样稿模板')
          const {revision,body}=z.object({revision:v.required(600),body:v.required(8000)}).parse(data)
          checkSources(db,w.kind,w.sources)
          checkTeam(db,w.kind,w.format,w.platform)
          if(w.design){
            const issue=factConflict({...w.design,prompt:body},linkedIds(w).map(k=>db.need('assets',k)).filter(a=>a.kind==='product'))
            ensure(!issue,issue)
            w.design.variant=(w.design.variant+1)%5
          }
          w.status='editing';w.revision=revision;w.body=body;w.startedAt=now;w.variant=(w.variant+5)%18
          event='申请修改'
        }
      }
      w.updatedAt=Math.max(now,w.updatedAt+1)
      db.put('works',w)
      db.log(user,event,w.id,w.title,detail,now)
      return {id:w.id}
    }
    default:throw new Problem('未知操作',404)
  }
}

