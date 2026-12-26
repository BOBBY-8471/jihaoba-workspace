import {z} from 'zod'
import type {Asset} from '../../shared/model.ts'
import {creativeOf,copyWeights,valueWeights} from '../../shared/creative.ts'
import type {IdeaTrace} from '../../shared/creative.ts'
import {ensure} from '../database.ts'
import type {Store} from '../database.ts'
import {editorGuide,setValidity} from '../ideaCards.ts'
import {publicLine,publicRisk} from '../ideaGuard.ts'
import {authorGuide,buildBrief,exactDuplicate,ideaFields,ideaPriorPages,nearbyIdeas,prepareIdea,prepareRevision,promptText,proposalSchema,
  rateIdea,ratingSchema,rewriteSchema,toDraft} from '../ideaResearch.ts'
import {prepareRound} from '../ideaSupply.ts'
import type {RunContext} from '../ideaTools.ts'
import {creativeWebGuide,proofSchema,verifyEvidence} from '../ideaWeb.ts'
import type {Runtime} from './runtime.ts'
import {memoryTools} from './memory.ts'
import {selectDrafts,tool} from './task.ts'
import {webTools} from './web.ts'

type Entry=NonNullable<IdeaTrace['candidates']>[number]
type Pending={idea:Asset;record:Entry;nearby:ReturnType<typeof nearbyIdeas>}
export type IdeaResult={saved:Asset[];contextVersion:string;records?:Entry[];verify?:()=>void}

export async function runIdeaAgent(db:Store,ctx:RunContext,runtime:Runtime,check:()=>void):Promise<IdeaResult>{
  const {job,event,signal}=ctx,trace=job.trace!
  // Keep unpublished copy out of every progress snapshot, even on a crash.
  const entries:Entry[]=[]
  const planning=!!(job.supply||job.request.autoSeed)
  if(planning)job.auto=true
  let p=prepareIdea(db,job),planned=!planning
  const provider=runtime.approve(db,job.request,job.request.channel==='web')
  const plan=planning?prepareRound(db,ctx):undefined
  if(plan===false)return {saved:[],contextVersion:p.contextVersion}
  const memory=memoryTools(db,'idea',()=>({request:job.request,products:p.products}))
  const canWeb=job.request.channel==='web'||!!job.supply?.policy.strategies.includes('外部灵感研究')
  const {previous,prior:exclude}=ideaPriorPages(db,job)
  const web=canWeb?webTools(ctx,{env:runtime.env(),visited:memory.visited,exclude,enabled:()=>planned&&job.request.channel==='web'}):undefined
  const max=()=>job.request.count||(job.request.mode==='完善灵感'||job.request.mode==='营销改写'?1:3)
  const rewrite=job.request.mode==='营销改写'
  const staged=new Map<string,Asset>(),pending=new Map<string,Pending>()
  const brief=()=>{
    trace.products=p.products.map(({ref,info})=>({ref,info}))
    return {检索建议:creativeWebGuide(job.request)||undefined,指定网页:job.request.channel==='web'?web?.direct():undefined,
      资料:buildBrief(p,ctx,[],[],max()),可选分类:job.request.categories.length?job.request.categories:p.categories,
      改写范围:job.request.part,原始依据:rewrite&&p.seed?creativeOf(p.seed).sources.map(x=>[x.ref,publicLine(x.title),x.excerpt]):undefined}
  }
  const tools=[...memory.tools,...(web?.tools||[])]
  if(plan)tools.push(tool('choose_strategy','本轮需自主选策略或母题。按候选编号 picks 选择，返回对应的研究要求和母题。',plan.schema,answer=>{
    ensure(!planned,'本轮策略已选定。')
    ensure(p.contextVersion===prepareIdea(db,job).contextVersion,'规划期间企业资料或岗位技能已变化，请重新运行。',409)
    ensure(!answer.picks.some(n=>!plan.task.input.候选母题[n-1]),'母题编号无效。')
    ensure(answer.strategy!=='外部灵感研究'||canWeb,'未开启联网策略。')
    ensure(plan.apply(answer),'剩余预算不足以继续供给。')
    runtime.approve(db,job.request,job.request.channel==='web')
    p=prepareIdea(db,job)
    if(job.request.channel==='web')for(const url of ideaPriorPages(db,job).prior)exclude.add(url)
    planned=true
    return {...brief(),规则:authorGuide(job.request)}
  }))
  function skip(record:Entry,reason:string){
    record.result=publicLine(reason,220)
    trace.skipped.push({title:record.title,reason:record.result})
    event('过滤创意',record.title+' · '+record.result)
    return {rejected:record.result}
  }
  function submit(idea:Asset|string,record:Entry){
    if(typeof idea==='string')return skip(record,idea)
    const existing=rewrite?[]:[...staged.values(),...p.ideas]
    const duplicate=exactDuplicate(idea,existing)
    if(duplicate)return skip(record,'与「'+publicLine(duplicate.title)+'」重复')
    const nearby=nearbyIdeas(idea,existing)
    const code='I'+entries.length
    pending.set(code,{idea,record,nearby})
    event('核对创意',code+' · '+record.title+' · 召回 '+nearby.length+' 条相似创意')
    return {code,compare:nearby.map(({b},i)=>[i+1,promptText(b)]),needsProof:!!idea.creative?.sources.length}
  }
  if(rewrite){
    tools.push(tool('propose_revision','提交改写对照，保留母题、事实与指定不变的字段，不会直接覆盖原文。',rewriteSchema,result=>{
      const row=prepareRevision(ctx,p,result)
      entries.push(row.record)
      if(row.web)trace.pages=row.draft.creative.sources
      return submit(row.reason||row.draft,row.record)
    }))
  }else{
    const {core}=ideaFields(p,job.request)
    const fields=z.object({...core,products:z.array(z.string().regex(/^P\d+$/)).max(3),
      foundation:z.enum(['自主构思','假设预算','虚构情景','商品标价','公开资料']),
      references:z.array(z.string().regex(/^W\d+$/)).max(2).optional(),
      finding:z.string().max(220).optional(),transfer:z.string().max(220).optional()})
    tools.push(tool('propose_idea','提交一条候选并查相似历史。联网时必须有本轮 W 引用、原始发现和迁移说明。',fields,raw=>{
      ensure(planned,'请先选定本轮策略或母题。')
      const r=job.request,pages=trace.pages
      ensure(r.channel!=='web'||pages.length,'未获得本轮可用正文，不能作为联网创意。')
      ensure(r.channel==='web'||!raw.references?.length,'自由构思不能挂靠网页。')
      ensure(raw.products.every(ref=>p.products.some(y=>y.ref===ref)),'仅可使用已查到的在库样本。')
      const proposal=proposalSchema(p,r,pages,1).parse({ideas:[raw]}).ideas[0]
      const unsafe=!!publicRisk([raw.title,raw.description,raw.hook,raw.value].join(' '))
      const record:Entry={title:unsafe?'已拦截的候选':publicLine(raw.title),description:unsafe?'':publicLine(raw.description,300),
        hook:unsafe?'':publicLine(raw.hook,220),value:unsafe?'':publicLine(raw.value,220),grade:'',reason:'',
        refs:[...raw.products,...(raw.references||[])],result:'待复核'}
      entries.push(record)
      trace.products=p.products.map(({ref,info})=>({ref,info}))
      return submit(toDraft(proposal,ctx,p,pages),record)
    }))
  }
  const schema=ratingSchema.extend({code:z.string().regex(/^I\d+$/),proof:proofSchema().partial({stage:true,dateQuote:true,reliable:true}).optional()})
  tools.push(tool('review_idea','按 code 对照候选与相似创意，same 为重复项编号或 0。各维 0–10 分。引用网页时 proof 需附逐字引句。',schema,async answer=>{
    const row=pending.get(answer.code)
    ensure(row,'候选不存在或已经复核。')
    const {idea,nearby,record}=row,c=idea.creative!
    if(!rewrite&&staged.size){
      const latest=nearbyIdeas(idea,[...staged.values(),...p.ideas])
      if(latest.map(x=>x.b.id).join()!==nearby.map(x=>x.b.id).join()){
        row.nearby=latest
        return {retry:'本批已有相近候选通过，请对照最新列表重新复核。',compare:latest.map(({b},i)=>[i+1,promptText(b)])}
      }
    }
    ensure(!c.sources.length||answer.proof,'需要核对引用的原文。')
    const reason=rateIdea(idea,job,p,nearby,answer)
    if(reason){pending.delete(answer.code);return skip(record,reason)}
    if(c.sources.length){
      const failed=await verifyEvidence(ctx,idea,answer.proof!)
      if(failed){pending.delete(answer.code);return skip(record,failed)}
      setValidity(c,job.request,Date.now())
    }
    pending.delete(answer.code)
    if(!rewrite&&exactDuplicate(idea,[...staged.values(),...p.ideas]))return skip(record,'相同玩法或事件已存在。')
    Object.assign(record,{score:c.score,grade:c.grade,reason:c.reason,brief:c.brief,audit:c.audit,id:idea.id,result:'通过审核'})
    staged.set(answer.code,idea)
    event('通过审核',record.title+' · '+c.grade)
    return {accepted:answer.code,grade:c.grade,value:c.audit?.value,copy:c.audit?.copy}
  }))
  const result=await runtime.execute({db,department:'idea',provider,signal,job,check,event,tools,
    instructions:[planning?'选定策略后按照 choose_strategy 返回的写作规则执行。':authorGuide(job.request),editorGuide,
      plan?plan.task.system+plan.task.instruction+' 自主决定策略，用 choose_strategy 选定后按返回的新资料继续。':'',
      rewrite?'仅改写指定部分，用 propose_revision 暂存对照，不要改变原始事实。':'用 propose_idea 自主提交值得保留的创意。',
      '用 review_idea 对照返回的近似项自检，只有 accepted 编号能进入 selected。未要求实物时不强制关联库存。无新意或材料不足可以结束。',
      '联网引用逐页核实，不能用标题和摘要。proof.quotes 每个引用页提交一条连续逐字原句，核对人物、阶段、数字与来源。不得把推测或迁移的玩法当作原文。proof.eventDate 无事件时填空，新闻核对 stage、dateQuote、reliable，名人核对 reliable。'
    ].join('\n'),
    context:{...brief(),上次结论:previous?.saved.map(x=>publicLine(x.title,90)),策略:plan?.task.input,价值权重:valueWeights,表达权重:copyWeights,联网限制:web?.limits}
  })
  check()
  ensure(!plan||planned||!result.selected.length,'未选定本轮供给策略。')
  if(job.supply&&!planned)job.supply.stop='本轮未选定合适策略'
  const selected=selectDrafts(staged,result,max())
  // Different revision proposals share the source asset ID. Use the exact I code.
  const records=result.selected.map(code=>entries[Number(code.slice(1))-1])
  for(const row of entries){
    if(records.includes(row))continue
    if(['通过审核','待复核','审核中'].includes(row.result))skip(row,'本轮未选用')
  }
  if(rewrite&&selected.length){
    const a=selected[0],c=a.creative!
    job.revision={sourceId:p.seed!.id,sourceVersion:p.seed!.updatedAt,title:a.title,description:a.description,
      brief:c.brief!,audit:c.audit!,grade:c.grade as Exclude<typeof c.grade,''>,reason:c.reason}
    records[0].result='待选择版本'
  }
  return {saved:rewrite?[]:selected,records,contextVersion:p.contextVersion,verify:memory.verify}
}
