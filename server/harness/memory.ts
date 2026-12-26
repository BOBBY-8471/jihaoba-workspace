import {z} from 'zod'
import type {Store} from '../database.ts'
import {ensure} from '../database.ts'
import {publicLine} from '../ideaGuard.ts'
import {priceScope,summarize} from '../ideaProducts.ts'
import type {PhoneSample} from '../ideaProducts.ts'
import {creativeOf,ideaKnowledge,ideaStatus} from '../../shared/creative.ts'
import type {IdeaRequest,Source} from '../../shared/creative.ts'
import {blockedPoint,customerIssue,marketContentIssue} from '../../shared/customerPolicy.ts'
import {marketScore,marketSearchText} from '../../shared/market.ts'
import {dayKey} from '../../shared/model.ts'
import {phonePattern} from '../../shared/phone.ts'
import {catalog,groupLabels} from '../../shared/catalog.ts'
import type {Department} from '../../shared/harness.ts'
import {recallIndex} from '../marketMemory.ts'
import {tool} from './task.ts'

const page={query:z.string().trim().max(120).default(''),offset:z.number().int().min(0).default(0),limit:z.number().int().min(1).max(12).default(6)}
type Page={query:string;offset:number;limit:number}
const clean=(v:string,size=240)=>publicLine(v,size).replace(/https?:\/\/\S+/gi,'[链接]')
function rank(query:string,value:string){
  if(!query)return 1
  const normalized=(s:string)=>s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'')
  const v=normalized(value),q=normalized(query)
  if(!q)return 0
  if(v.includes(q))return 1000
  let score=0
  for(let i=0;i<q.length-1;i++)if(v.includes(q.slice(i,i+2)))score++
  return score
}
function results<T>(rows:T[],p:Page,describe=(x:T)=>JSON.stringify(x)){
  const list=p.query?rows.map(item=>({item,score:rank(p.query,describe(item))})).filter(v=>v.score)
    .sort((a,b)=>b.score-a.score).map(v=>v.item):rows
  const next=p.offset+p.limit
  return {total:list.length,nextOffset:next<list.length?next:null,items:list.slice(p.offset,next)}
}
function counts(values:string[]){
  const n=new Map<string,number>()
  for(const v of values)if(v)n.set(v,(n.get(v)||0)+1)
  return [...n].sort((a,b)=>b[1]-a[1]).slice(0,60)
}
export function domain(url:string){
  try{return new URL(url).hostname}catch{return ''}
}
type IdeaScope={products:PhoneSample[];request:IdeaRequest}
export function memoryTools(db:Store,department:Department,idea?:()=>IdeaScope){
  const market=department==='market',creative=department==='idea'
  const assets=db.all('assets')
  const items=assets.filter(a=>a.kind==='product'&&a.state==='active'&&phonePattern.test(a.title))
  const versionsById=new Map(items.map(a=>[a.id,a.updatedAt]))
  const summaries=items.map(summarize)
  // B/G codes are ephemeral references to this task's snapshot. Do not expose
  // internal asset keys or numbers to let the agent compare inventory.
  const product=department==='product'
  const inventoryCodes=new Map(items.map((x,i)=>[x.id,'B'+(i+1)]))
  const comparedGroups=new Set<string>()
  let index:ReturnType<typeof catalog>|undefined
  const groups=()=>index??=catalog(items)
  const members=(g:{items:typeof items})=>JSON.stringify(g.items.map(x=>[x.id,x.updatedAt]).sort())
  const ideas=creative?assets.filter(a=>a.kind==='idea'):[]
  const studies=department==='product'?db.all('studies'):[]
  const points=market?db.all('marketPoints').filter(p=>!blockedPoint(p)&&p.origin!=='演示示例'&&!marketContentIssue(p,p.sources)):[]
  const recall=recallIndex(points)
  const usage=new Map<string,number>()
  for(const id of [...studies.flatMap(s=>s.members),...ideas.flatMap(i=>creativeOf(i).products.map(p=>p.id))]){
    usage.set(id,(usage.get(id)||0)+1)
  }
  const versions=new Map<string,number>()
  const verify=()=>{
    if(comparedGroups.size){
      const live=catalog(db.all('assets'))
      for(const id of comparedGroups){
        const snapshot=groups().get(id),current=live.get(id)
        ensure(snapshot&&current&&members(snapshot)===members(current),'研究期间所查对照分组已变化，请重新核对。',409)
      }
    }
    for(const [id,version] of versions){
      const current=db.find('assets',id)
      ensure(current?.kind==='product'&&current.state==='active'&&current.updatedAt===version,
        '研究期间所查商品已出库或变更，未写入旧结果。',409)
    }
  }
  const history=tool('history','检索本部门全库历史，支持相近决策、旧标题、场景和关键词。用 offset 分页，查询为空时浏览全部。',z.object({
    ...page,...product?{stock:z.string().regex(/^B\d+$/).optional().describe('可按 inventory 返回的 B 编号定位该商品的历史')}:{}
  }),p=>{
    if(market){
      const near=p.query?recall({focus:p.query,title:p.query},points.length):[]
      const found=new Set(near.map(x=>x.id))
      const ranked=points.map(item=>({item,score:rank(p.query,marketSearchText(item))}))
        .filter(x=>!found.has(x.item.id)&&x.score).sort((a,b)=>b.score-a.score)
      const list=[...near,...ranked.map(x=>x.item)]
      return results(list.map(x=>({
        title:clean(x.title),audience:clean(x.audience),decision:clean(x.decision),scene:clean(x.scene),
        need:clean(x.need),cause:clean(x.cause),pain:clean(x.pain),next:clean(x.next),date:dayKey(x.updatedAt),
        state:x.archived?'已归档':x.ignored?'已忽略':x.confidence,kind:x.origin,score:marketScore(x.ratings)?.score,
        sources:x.sources.filter(s=>s.url&&s.channel!=='企业真实咨询'&&s.channel!=='经营观察').slice(-4).map(s=>[domain(s.url),clean(s.title,70),clean(s.quote,115)])
      })),{...p,query:''})
    }
    if(creative)return results(ideas.map(a=>{
      const c=creativeOf(a)
      return {title:clean(a.title),body:clean(a.description,380),status:ideaStatus(a),used:!!c.usedAt,adopted:!!c.adoptedAt,
        date:dayKey(a.updatedAt),action:clean(c.brief?.action||c.hook),mechanism:clean(c.mechanism||''),
        categories:c.categories.map(s=>clean(s)),value:c.audit?.value,copy:c.audit?.copy,feedback:c.feedback.slice(0,4).map(f=>clean(f.text))}
    }),p)
    const target=typeof p.stock==='string'?items.find(a=>inventoryCodes.get(a.id)===p.stock):undefined
    ensure(!p.stock||target,'请使用本轮有效的库存 B 编号。')
    return results(studies.filter(s=>!target||s.members.includes(target.id)).flatMap(s=>s.points.map(v=>({
      title:clean(v.title),date:dayKey(s.createdAt),group:clean(s.rule),audience:clean(v.audience),scene:clean(v.scene),
      decision:clean(v.motivation),status:v.disabled?'已停用':'已研究',
      current:Object.entries(s.versions).every(([id,version])=>versionsById.get(id)===version)
    }))),p)
  })
  const groupPage=tool('inventory_groups','查阅在库手机的地域、等级、尾号、价格和运营商分组。G 编号可用于 inventory 筛选。统计只作比较。',z.object(page),p=>{
    const rows=results([...groups().values()].map((group,i)=>({group,code:'G'+(i+1)})),p,
      ({group:g})=>[groupLabels[g.kind],g.name,g.rule].join(' '))
    return {...rows,items:rows.items.map(({group:g,code})=>{
      comparedGroups.add(g.id)
      return {code,kind:groupLabels[g.kind],name:clean(g.name),rule:clean(g.rule),count:g.items.length,
        unstudied:g.items.filter(a=>!usage.has(a.id)).length,priceYuan:{min:g.min/100,median:g.median/100,max:g.max/100}}
    })}
  })
  const inventory=tool('inventory','筛选、比较本空间在库商品，支持关键词、等级、地域、运营商、标价带与低覆盖排序。仅返回脱敏特征。',z.object({
    ...page,leastStudied:z.boolean().default(false),
    ...product?{group:z.string().regex(/^G\d+$/).optional().describe('按 inventory_groups 返回的 G 编号筛选')}:{}
  }),p=>{
    const scope=idea?.(),request=scope?.request
    ensure(!request||request.product!=='无需商品','本任务明确无需商品。',403)
    const band=request&&(request.mode==='商品特征'||request.product==='结合商品库')?priceScope(request.subject+' '+request.focus):undefined
    const group=typeof p.group==='string'?[...groups().values()][Number(p.group.slice(1))-1]:undefined
    ensure(!p.group||group&&comparedGroups.has(group.id),'请先查询有效的对照分组。')
    const within=group&&new Set(group.items.map(x=>x.id))
    const inventory=summaries.filter(x=>(!within||within.has(x.id))&&(!band||x.price>=band.min&&x.price<=band.max))
    if(p.leastStudied)inventory.sort((a,b)=>(usage.get(a.id)||0)-(usage.get(b.id)||0))
    const rows=results(inventory,p,x=>[x.grade,x.carrier,x.region,x.features,x.band,x.shape].join(' '))
    return {...rows,items:rows.items.map(x=>{
      versions.set(x.id,x.version)
      let ref=scope?.products.find(y=>x.id===y.id)?.ref
      if(scope&&!ref&&request?.mode!=='营销改写'){
        ref='P'+(scope.products.length+1)
        scope.products.push({...x,ref})
      }
      return {ref:product?inventoryCodes.get(x.id):ref,grade:x.grade,carrier:x.carrier,region:x.region,band:x.band,features:clean(x.features),
        sample:ref||product?clean(x.info):undefined,historyCount:market?undefined:usage.get(x.id)||0}
    })}
  })
  const knowledge=tool('knowledge','查看本企业经营定位、目标客群、判断原则及本部门已启用的岗位要求。',z.object({}),()=>{
    const k=db.find('knowledge','research')||ideaKnowledge
    const staff=db.need('agents',market?'insight-planner':creative?'idea-planner':'product-planner')
    return {brand:clean(k.brand),business:clean(k.business,600),customers:clean(k.customers,600),principles:clean(k.principles,600),
      instructions:clean(staff.instructions,1500),skills:db.all('skills').filter(s=>s.enabled&&staff.skills.includes(s.id))
        .map(s=>({title:clean(s.title),version:s.version,standards:clean(s.details,460)}))}
  })
  const analytics=tool('coverage','按类别和时间汇总全库覆盖、历史状态和在库结构。数量只是已研究分布，不代表市场偏好。',z.object({}),()=>{
    const lib=market?points:creative?ideas:studies
    return {asOf:dayKey(Date.now()),inventory:items.length,grade:counts(summaries.map(x=>x.grade)),priceBands:counts(summaries.map(x=>x.band)),
      history:lib.length,byMonth:counts(lib.map(x=>dayKey(x.createdAt).slice(0,7))),
      byCategory:counts(market?points.map(x=>clean(x.category)):creative?ideas.flatMap(a=>creativeOf(a).categories.map(x=>clean(x))):studies.map(x=>x.target.mode)),
      byAudience:counts((market?points.map(x=>x.audience):creative?ideas.map(x=>creativeOf(x).audience):studies.map(x=>x.profile.audience)).map(s=>clean(s,60))),
      ignored:market?points.filter(x=>x.ignored).length:undefined}
  })
  const materials=tool('materials','检索工作台企业素材的公开标题、分类和说明，不打开上传文件。',z.object(page),p=>
    results(db.all('materials').map(m=>({title:clean(m.title),category:clean(m.category),description:clean(m.description,350)})),p))
  const feedback=tool('feedback','按需检索本部门历史采用、停用、使用与员工反馈，排除人员信息。',z.object(page),p=>{
    if(creative)return results(ideas.flatMap(a=>{
      const c=creativeOf(a)
      return (c.feedback.length?c.feedback:[{text:'',at:a.updatedAt}]).map(f=>({title:clean(a.title),feedback:clean(f.text),
        status:ideaStatus(a),adopted:!!c.adoptedAt,used:!!c.usedAt,date:dayKey(f.at)}))
    }),p)
    if(market)return results(points.map(x=>({title:clean(x.title),ignored:x.ignored,favorites:x.starredBy.length,adjusted:x.adjusted,next:clean(x.next)})),p)
    return results(studies.flatMap(s=>s.points.map(x=>({title:clean(x.title),scene:clean(x.scene),disabled:x.disabled}))),p)
  })
  const log=tool('research_log','回看本部门历次研究方向、结论和实际产出，包含零新增和失败任务。',z.object(page),p=>{
    const collection=market?'marketJobs':creative?'ideaJobs':'productJobs'
    const jobs=db.db.prepare("SELECT json_remove(payload,'$.trace','$.revision') AS summary FROM objects WHERE collection=? AND json_extract(payload,'$.status') NOT IN ('queued','running') ORDER BY rowid DESC").all(collection)
    return results(jobs.flatMap(row=>{
      const job=JSON.parse(String(row.summary))
      const subject=clean(job.title||job.name||job.request.mode||'')
      const goal=clean(job.plan||job.request.focus||'')
      const summary=clean(job.run?.summary||'',380)
      if(customerIssue([subject,goal,summary].join('。')))return []
      return [{subject,goal,summary,status:job.status,date:dayKey(job.createdAt),model:clean(job.model||'',100),
        added:job.created??job.count??job.resultIds?.length??0,merged:job.merged||0,searches:job.searches,reads:job.reads}]
    }),p)
  })
  const tools=[knowledge,history,inventory,...product?[groupPage]:[],analytics,materials,feedback,log]
  const sources=():Pick<Source,'title'|'url'|'published'|'excerpt'|'accessed'>[]=>{
    const saved=market?points.flatMap(x=>x.sources.filter(s=>s.channel!=='企业真实咨询'&&s.channel!=='经营观察')):ideas.flatMap(x=>creativeOf(x).sources)
    const collection=market?'marketJobs':'ideaJobs'
    const pages=db.db.prepare("SELECT json_extract(payload,'$.trace.pages') AS pages FROM objects WHERE collection=? AND json_extract(payload,'$.status') NOT IN ('queued','running') ORDER BY rowid DESC").all(collection)
    const past=pages.flatMap(x=>JSON.parse(String(x.pages||'[]')) as Source[])
    const results=saved.filter(x=>x.url).map(s=>({title:s.title,url:s.url,published:s.published,accessed:s.accessed,excerpt:s.quote||('excerpt' in s?s.excerpt:'')}))
    const seen=new Set<string>()
    return [...results,...past].filter(s=>{
      const key=JSON.stringify([s.url,s.excerpt])
      if(seen.has(key)||!domain(s.url)||customerIssue(s.title+' '+s.excerpt))return false
      seen.add(key)
      return true
    })
  }
  let prior:ReturnType<typeof sources>|undefined
  const visited=()=>prior??=sources()
  if(market||creative)tools.push(tool('source_history','查阅本部门已用或读过的来源、发布日期及片段。旧片段不得作为本轮新依据。',z.object(page),p=>
    results(visited().map(s=>({domain:domain(s.url),title:clean(s.title),published:clean(s.published||'',40),
      accessed:s.accessed?dayKey(s.accessed):'',excerpt:clean(s.excerpt,200)})),p)))
  return {tools,verify,visited}
}
