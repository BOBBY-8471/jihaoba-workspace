import {z} from 'zod'
import {executionSchema} from './harness/config.ts'
import {customerIssue,policyMessages} from '../shared/customerPolicy.ts'
import {blankAsset,dayKey,DAY,isAdmin} from '../shared/model.ts'
import type {Asset,Base} from '../shared/model.ts'
import {activeJob,categoriesFor,creativeOf,currentIdeaProducts,depths,emptyAnalysis,ideaCategories,ideaLimit,noveltyLevels,productModes,purposes,thinkModes,timeRanges,validHttpLink,webModes} from '../shared/creative.ts'
import type {Creative,IdeaRequest,IdeaSchedule} from '../shared/creative.ts'
import {ensure,uid} from './database.ts'
import type {Session,Store} from './database.ts'
import {id,required,str,file,unique} from './validation.ts'
import {rewriteParts,strategies} from '../shared/creative.ts'
import {ideaLibrary,ideaParents,requestParents,expired} from '../shared/ideaLibrary.ts'
import {excludedConcept} from './ideaGuard.ts'
import {invalidate} from './production.ts'

const price=z.number().finite().nonnegative().max(10000).multipleOf(.0001)
const tags=unique(required(32),20)
const purpose=z.union([z.enum(purposes),z.literal('')])
const dateKey=(s:string)=>/^\d{4}-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s))&&dayKey(Date.parse(s))===s
export const requestSchema=z.object({
  execution:executionSchema.optional(),
  provider:z.literal('deepseek',{error:'旧任务的联网服务不兼容，请重新选择执行设置。网页服务仅支持 DeepSeek。'}).default('deepseek'),
  channel:z.enum(['think','web']),mode:z.union([z.enum(thinkModes),z.enum(webModes)]),
  partnerIds:unique(id,3).optional(),autoSeed:z.boolean().optional(),part:z.enum(rewriteParts).optional(),
  audience:str(60),purpose,categories:tags,focus:str(800),subject:str(240),seedId:str(64),product:z.enum(productModes),
  count:z.number().int().min(0).max(ideaLimit),novelty:z.enum(noveltyLevels),depth:z.enum(depths),range:z.enum(timeRanges),
  from:str(10),to:str(10),budget:price,searchRate:price,fetchRate:price
}).superRefine((r,ctx)=>{
  const bad=(message:string)=>ctx.addIssue({code:'custom',message})
  const issue=customerIssue('',r.audience)
  if(issue)bad(policyMessages[issue])
  if(!(r.channel==='web'?webModes:thinkModes as readonly string[]).some(x=>x===r.mode))bad('研究方式与模式不匹配')
  if((['完善灵感','营销改写'].includes(r.mode)||r.mode==='创意延伸'&&!r.autoSeed)&&!r.seedId)bad('请选择原始灵感')
  if(r.mode==='营销改写'&&r.count>1)bad('每次只改写一张卡片')
  if(r.autoSeed&&(!['创意延伸','创意融合'].includes(r.mode)||r.seedId||r.partnerIds?.length))bad('自动选题不能同时指定母题')
  if(r.partnerIds?.length&&r.mode!=='创意融合')bad('仅融合任务可指定多个母题')
  if(r.mode==='创意融合'&&!r.autoSeed&&(!r.seedId||!r.partnerIds?.length||r.partnerIds.includes(r.seedId)))bad('请选择 2 至 4 个不同的母题，或启用自动选择')
  if(r.mode==='指定方向'&&!r.focus&&!r.categories.length&&!r.audience&&!r.purpose)bad('请指定一个方向或补充要求')
  if(r.mode==='商品特征'&&r.product==='无需商品')bad('商品特征构思需要使用商品库')
  if(/sk-[\w.-]{8,}/i.test(JSON.stringify(r)))bad('请勿在研究要求中输入密钥')
  if(/(?:1(?:[\s-]*\d){10}|[\w.-]+@[\w.-]+\.\w+|\d{17}[\dXx])/.test([r.audience,r.subject,r.focus,...r.categories].join(' ')))bad('外部调用请勿填写完整号码、邮箱或身份证号')
  if(r.channel==='web'){
    if(!r.searchRate||!r.fetchRate)bad('搜索和网页阅读单价必须大于零')
    if(r.range==='自定义'&&(!dateKey(r.from)||!dateKey(r.to)||r.from>r.to))bad('请填写有效的起止日期')
    if(r.budget>0&&r.budget<r.searchRate+r.fetchRate-1e-8)bad('预算至少覆盖一次搜索和一次阅读')
  }
})
export function checkRequest(db:Store,r:IdeaRequest){
  for(const id of requestParents(r)){
    const item=db.find('assets',id)
    ensure(item?.kind==='idea','原始创意不存在，请重新选择')
    ensure(item.state!=='out'&&!excludedConcept(item.title+item.description),'原始创意已停用或属于排除方向',409)
    if(['创意延伸','创意融合'].includes(r.mode))ensure(item.creative?.extendable!==false&&!expired(item,dayKey(Date.now())),'母题已过期或已暂停延伸',409)
  }
  const available=categoriesFor(db.find('ideaConfig','categories')?.custom)
  ensure(r.categories.every(c=>available.includes(c)),'分类已发生变化，请重新选择',409)
}
export function ideaAdmin(s:Session){
  ensure(s.view==='admin'&&isAdmin(s.member),'创意研究和配置仅限管理端管理员',403)
}
export const supplySchema=z.object({
  goal:z.number().int().min(1).max(100),maxRounds:z.number().int().min(1).max(30),reserveDays:z.number().int().min(1).max(90),
  strategies:unique(z.enum(strategies),4).refine(a=>a.length>0,'至少开启一种策略'),
  refill:z.boolean(),explore:z.boolean(),draw:z.boolean()
})
export function checkSupply(request:IdeaRequest){
  ensure(request.mode==='自由构思'&&!requestParents(request).length&&request.product!=='结合商品库','持续供给使用独立构思或按需引用，不接受固定母题或强制选品。')
  ensure(request.searchRate>0&&request.fetchRate>0,'请填写有效的检索和阅读单价。')
}
const scheduleSchema=z.object({
  supply:supplySchema.optional(),
  title:required(70),time:required(5).regex(/^([01]\d|2[0-3]):[0-5]\d$/),weekdays:unique(z.number().int().min(0).max(6),7).refine(xs=>xs.length>0,'至少选择一天'),
  enabled:z.boolean(),review:z.boolean(),request:requestSchema
})
export function nextRun(s:Pick<IdeaSchedule,'weekdays'|'time'>,after:number){
  const start=Date.parse(dayKey(after)+'T'+s.time+':00+08:00')
  for(let i=0;i<=7;i++){
    const at=start+i*DAY
    if(at>after&&s.weekdays.includes(new Date(at+8*3600000).getUTCDay()))return at
  }
  throw new Error('定时日期无效')
}
const noteSchema=z.object({
  title:required(100),description:str(4000),categories:tags,photo:file,link:str(1000).refine(u=>!u||validHttpLink(u),'请填写公开的 HTTP 或 HTTPS 链接'),
  note:str(1500),audience:str(60),purpose,topic:str(240),source:str(500),formats:z.array(z.enum(['image','video'])).min(1).max(2),
  analysis:z.object({motivation:str(400),scene:str(400),hook:required(400),value:required(400),concern:str(400),
    directions:unique(required(160),6)}).optional()
})
const ref=z.object({id,updatedAt:z.number()})
const optionalRef=ref.partial()
export const ideaActions=new Set(['saveIdea','ideaControl','applyIdeaRevision','ideaStatus','ideaFeedback','ideaDelete','ideaCategory','ideaSchedule','deleteIdeaSchedule'])
export function ideaAction(db:Store,s:Session,action:string,data:unknown,now:number){
  const user=s.member.id,admin=s.view==='admin'&&isAdmin(s.member)
  const base=(old?:Base)=>({id:old?.id||uid(),creator:old?.creator||user,createdAt:old?.createdAt||now,updatedAt:Math.max(now,(old?.updatedAt??0)+1)})
  const fresh=(old:Base,time?:number)=>ensure(old.updatedAt===time,'记录已更新，请重新打开',409)
  const get=(key:string,time?:number)=>{
    const a=db.need('assets',key)
    ensure(a.kind==='idea','请选择创意')
    fresh(a,time)
    return a
  }
  if(action==='saveIdea'){
    const input=optionalRef.extend({fields:noteSchema}).parse(data)
    const old=input.id?get(input.id,input.updatedAt):undefined
    ensure(!old||admin||old.creator===user&&!old.creative?.jobId,'只能编辑自己提交的灵感',403)
    const {categories,link,note,audience,purpose,analysis,...fields}=input.fields
    const audienceIssue=customerIssue('',audience)
    if(audienceIssue)ensure(false,policyMessages[audienceIssue])
    if(fields.photo&&fields.photo!==old?.photo){
      const stored=db.db.prepare('SELECT owner,scope FROM files WHERE name=?').get(fields.photo)
      ensure(stored?.owner===user&&stored.scope==='idea','请上传自己的创意参考图片',403)
    }
    const meta:Creative=old?creativeOf(old):{...emptyAnalysis(),origin:'人工灵感',jobId:'',parentId:'',feedback:[],categories:[],link:'',note:''}
    if(analysis)ensure(admin&&old&&(meta.scene||meta.hook),'只能由管理员修订已有创意分析',403)
    if(meta.jobId)fields.source=old!.source
    if(analysis)fields.topic=analysis.directions.join(' · ').slice(0,240)
    else if(!meta.scene&&!meta.hook)meta.directions=fields.topic?[fields.topic]:[]
    const allowed=categoriesFor(db.find('ideaConfig','categories')?.custom)
    ensure(categories.every(t=>allowed.includes(t)||meta.categories.includes(t)),'存在无效创意分类')
    const changed=old&&(old.title!==fields.title||old.description!==fields.description||meta.audience!==audience||meta.purpose!==purpose||
      analysis&&Object.keys(analysis).some(key=>JSON.stringify(analysis[key as keyof typeof analysis])!==JSON.stringify(meta[key as keyof typeof analysis])))
    const copyChanged=old&&(old.title!==fields.title||old.description!==fields.description)
    if(copyChanged){
      meta.versions=[{title:old.title,description:old.description,at:old.updatedAt,jobId:meta.jobId,audit:meta.audit},...meta.versions||[]]
    }
    if(changed){
      meta.audit=undefined
      meta.editedAt=now
      meta.featured=false
      meta.adoptedAt=undefined
      meta.drawnAt=undefined
    }
    const a:Asset={...(old||blankAsset('idea')),...base(old),...fields,category:categories[0]||'未分类',
      creative:{...meta,...analysis,link,note,audience,purpose,categories,...(changed&&meta.grade?{grade:'' as const,scores:undefined,score:undefined,reason:'人工修订后尚未重新评估。原评估为「'+meta.grade+'」。'+meta.reason}:{})}}
    db.put('assets',a)
    db.log(user,old?'编辑创意':'新增创意',a.id,a.title)
    return {id:a.id}
  }
  ideaAdmin(s)
  if(action==='ideaCategory'){
    const {name,remove,updatedAt}=z.object({name:required(32),remove:z.boolean(),updatedAt:z.number()}).parse(data)
    const old=db.find('ideaConfig','categories')
    ensure(updatedAt===(old?.updatedAt||0),'分类已更新，请重新打开',409)
    const custom=old?.custom||[]
    ensure(!ideaCategories.includes(name)&&name!=='未分类','系统分类已保留')
    if(remove){
      ensure(custom.includes(name),'该分类不存在')
      ensure(!db.all('assets').some(a=>a.kind==='idea'&&creativeOf(a).categories.includes(name))&&
        !db.all('ideaSchedules').some(p=>p.request.categories.includes(name))&&
        !db.all('ideaJobs').some(j=>activeJob(j)&&j.request.categories.includes(name)),'该分类仍被创意、研究任务或定时计划引用',409)
    }else ensure(!custom.includes(name)&&custom.length<100,'分类已存在或已达到 100 个自定义分类')
    db.put('ideaConfig',{...base(old),id:'categories',custom:remove?custom.filter(x=>x!==name):[...custom,name]})
    db.log(user,remove?'删除创意分类':'新增创意分类','categories',name)
    return {}
  }
  if(action==='ideaSchedule'){
    const {id,updatedAt,fields,paid}=optionalRef.extend({fields:scheduleSchema,paid:z.boolean().optional()}).parse(data)
    const old=id?db.need('ideaSchedules',id):undefined
    if(old)fresh(old,updatedAt)
    checkRequest(db,fields.request)
    ensure(fields.request.mode!=='营销改写','改写需要管理员查看对照后手动应用')
    if(fields.supply){
      checkSupply(fields.request)
      ensure(fields.review,'持续供给的创意必须由人工确认')
      if(fields.enabled)ensure(!db.all('ideaSchedules').some(p=>p.id!==id&&p.enabled&&p.supply),'已启用一个持续供给计划，请编辑原计划',409)
    }
    if(fields.enabled){
      ensure(paid&&fields.request.budget>0,'启用付费定时任务需要确认费用并设置每次预算')
    }
    const item={...base(old),...fields,revision:uid(),creator:user,nextAt:fields.enabled?nextRun(fields,now):0,lastAt:old?.lastAt||0,lastJob:old?.lastJob||''}
    db.put('ideaSchedules',item)
    db.log(user,'保存创意研究计划',item.id,item.title,fields.enabled?'启用':'停用')
    return {id:item.id}
  }
  const r=ref.parse(data)
  if(action==='deleteIdeaSchedule'){
    const old=db.need('ideaSchedules',r.id)
    fresh(old,r.updatedAt)
    db.remove('ideaSchedules',r.id)
    db.log(user,'删除创意研究计划',r.id,old.title)
    return {}
  }
  const a=get(r.id,r.updatedAt),meta=creativeOf(a)
  if(action==='applyIdeaRevision'){
    const job=db.need('ideaJobs',z.object({jobId:id}).parse(data).jobId)
    const revision=job.revision
    ensure(job.status==='done'&&revision&&!revision.appliedAt&&revision.sourceId===a.id,'没有可应用的改写',409)
    ensure(revision.sourceVersion===a.updatedAt&&a.state!=='out','原创意已变化，请重新改写',409)
    ensure(meta.dependency==='待匹配商品'||currentIdeaProducts(a,id=>db.find('assets',id)),'商品资料已变化，不能使用旧报价',409)
    ensure(!db.all('assets').some(b=>b.kind==='idea'&&b.id!==a.id&&b.title===revision.title),'已有相同营销标题',409)
    meta.versions=[{title:a.title,description:a.description,at:a.updatedAt,jobId:meta.jobId,audit:meta.audit},...meta.versions||[]]
    meta.brief={...revision.brief,concept:meta.brief?.concept||revision.brief.concept}
    meta.audit={...revision.audit,kind:meta.audit?.kind||'表达修订'}
    meta.score=revision.audit.value
    meta.scores=undefined
    meta.grade=revision.grade
    meta.reason=revision.reason
    meta.editedAt=undefined
    revision.appliedAt=now
    db.put('ideaJobs',{...job,updatedAt:now})
    db.put('assets',{...a,...base(a),title:revision.title,description:revision.description,creative:meta})
    db.log(user,'采用营销改写',a.id,revision.title,job.request.part||'标题与正文')
    return {id:a.id}
  }
  if(action==='ideaControl'){
    const dataIn=z.object({op:z.enum(['featured','extendable','used','expiry','release']),value:z.boolean(),date:str(10).optional()}).parse(data)
    const {op,value,date}=dataIn
    ensure(a.state!=='out','停用的创意不能调整使用设置',409)
    let label=''
    if(op==='expiry'){
      ensure(!value||date&&dateKey(date),'请填写正确的截止日期')
      meta.expiresOn=value?date:''
      meta.needsDate=false
      label=value?'有效至 '+date:'设为长期有效'
    }else if(op==='extendable'){
      meta.extendable=value
      label=value?'允许延伸':'暂停延伸'
    }else if(op==='release'){
      ensure(meta.drawnAt&&!ideaLibrary(db.all('assets'),db.all('works'),now).used(a),'仅未使用的调取项可放回',409)
      meta.drawnAt=undefined
      label='放回储备'
    }else{
      ensure(a.state==='active','请先采纳创意',409)
      const library=ideaLibrary(db.all('assets'),db.all('works'),now)
      if(value)ensure(library.current(a)&&a.description.trim()&&!excludedConcept(a.title+a.description),'请核对正文、商品及有效期',409)
      if(op==='used'){
        ensure(!library.uses.has(a.id),'已有真实作品记录，无法更改使用状态',409)
        ensure(value!==!!meta.usedAt,'使用状态未变化',409)
        meta.usedAt=value?now:undefined
        label=value?'登记已使用':'撤销使用登记'
      }else{
        meta.featured=value
        if(value)meta.editedAt=undefined
        label=value?'重点推荐':'取消重点推荐'
      }
    }
    db.put('assets',{...a,...base(a),creative:meta})
    db.log(user,label,a.id,a.title)
    return {id:a.id}
  }
  if(action==='ideaDelete'){
    ensure(!db.all('plans').some(p=>p.sources.includes(a.id))&&!db.all('works').some(w=>w.sources.includes(a.id))&&
      !db.all('drafts').some(d=>d.sourceIds.includes(a.id))&&!db.all('assets').some(c=>c.creative&&ideaParents(c.creative).includes(a.id))&&
      !db.all('ideaSchedules').some(p=>requestParents(p.request).includes(a.id))&&!db.all('ideaJobs').some(j=>activeJob(j)&&requestParents(j.request).includes(a.id)),
      '已有方案、作品、衍生创意或任务引用，请保留原始记录并使用停用',409)
    db.remove('assets',a.id)
    db.log(user,'删除创意',a.id,a.title)
    return {}
  }
  if(action==='ideaStatus'){
    const {state}=z.object({state:z.enum(['active','out'])}).parse(data)
    ensure(a.state!==state,'状态未变化',409)
    if(state==='active'){
      if(meta.dependency!=='待匹配商品')ensure(currentIdeaProducts(a,id=>db.find('assets',id)),'关联商品已变化，需重新研究后再采纳',409)
      if(a.state==='paused'){
        meta.adoptedAt=now
        meta.editedAt=undefined
      }
    }else meta.drawnAt=undefined
    const affected=state==='out'?invalidate(db,a,user,'创意已停用',now):0
    db.put('assets',{...a,...base(a),state,creative:meta})
    db.log(user,state==='out'?'停用创意':a.state==='paused'?'采纳创意':'恢复创意',a.id,a.title)
    return {id:a.id,affected}
  }
  const {text,reject}=z.object({text:required(400),reject:z.boolean().optional()}).parse(data)
  if(reject)ensure(a.state==='paused','仅待确认创意可以退回',409)
  meta.feedback=[{text:reject?'未采纳。'+text:text,at:now,actor:user},...meta.feedback].slice(0,20)
  db.put('assets',{...a,...base(a),state:reject?'out':a.state,creative:meta})
  db.log(user,reject?'未采纳创意':'评价创意',a.id,a.title)
  return {id:a.id}
}
