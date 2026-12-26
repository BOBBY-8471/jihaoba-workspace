import {z} from 'zod'
import {customerIssue} from '../../shared/customerPolicy.ts'
import {allowHypotheses,budgetBands,customerChecks,discoveryPaths,evidenceTypes,factors,marketCarriers,
  marketLimits,marketMode,marketScope,phoneLevels,webSources} from '../../shared/market.ts'
import type {MarketJob} from '../../shared/market.ts'
import {ensure} from '../database.ts'
import type {Store} from '../database.ts'
import {publicLine} from '../ideaGuard.ts'
import type {RunContext} from '../ideaTools.ts'
import {marketPlanSchema,timeScope} from '../ideaWeb.ts'
import {openQuestions,historyBrief,recallIndex} from '../marketMemory.ts'
import {cardRule,collectDemands,leadSchema,prepareMarket,ratingRule,titleRule,validateHypothesis} from '../marketResearch.ts'
import {applyReviews,prepareReview,reviewCheck,reviewRules} from '../marketReview.ts'
import type {Candidate,Reviewed} from '../marketReview.ts'
import {searchStrategy,serviceRequested} from '../marketStrategy.ts'
import type {Runtime} from './runtime.ts'
import {memoryTools} from './memory.ts'
import {selectDrafts,tool} from './task.ts'
import {passages,webTools} from './web.ts'

export async function runMarketAgent(db:Store,ctx:RunContext<MarketJob>,runtime:Runtime,check:()=>void){
  const {job,signal,event}=ctx,trace=job.trace!,r=job.request
  const provider=runtime.approve(db,r,true)
  const {context,points,config,version}=prepareMarket(db,r)
  trace.context=context
  const seed=r.seedId?db.need('marketPoints',r.seedId):undefined
  const requested=serviceRequested(r,seed),allowed=allowHypotheses(r),max=marketLimits[r.depth]
  const strategy=searchStrategy(r,context,requested)
  const groups=config.groups.filter(g=>!r.categories.length||r.categories.includes(g.name))
  const memory=memoryTools(db,'market')
  const exclude=new Set((seed?.sources||[]).map(s=>s.url))
  if(marketMode(r)==='AI 自主探索'&&!job.previousId){
    for(const point of points)for(const source of point.sources)if(source.jobId&&source.url)exclude.add(source.url)
  }
  const web=webTools(ctx,{env:runtime.env(),visited:memory.visited,requested,exclude,recent:job.previousId?undefined:strategy.recent})
  const recall=recallIndex(points),pool:Candidate[]=[],accepted=new Map<string,Reviewed>()
  let reviewed=false
  const direction=tool('research_direction','记录当前研究方向和决策条件，可随新证据调整。返回全库中相关的旧题。',marketPlanSchema.omit({query:true}),input=>{
    const {angle,direction,lens}=input
    ensure(!customerIssue(Object.values(lens).join('。')+direction,lens.customer),'请研究终端买家的实际选择。')
    job.direction=angle
    job.plan=publicLine(direction,180)
    job.lens=Object.fromEntries(Object.entries(lens).map(([k,v])=>[k,publicLine(v,60)])) as MarketJob['lens']
    if(marketMode(r)==='AI 自主探索')job.title=angle+' · '+job.plan.slice(0,70)
    const related=recall({focus:job.plan,category:angle,audience:lens.customer,cause:lens.motive,scene:lens.scene},12,r.seedId)
    trace.recalled=related.map(x=>({id:x.id,title:publicLine(x.title,100)}))
    event('研究方向',job.title+' · 召回 '+related.length+' 条历史需求')
    return {related:related.map(historyBrief)}
  })
  const draft=leadSchema(groups).extend({
    discovery:z.enum(discoveryPaths),band:z.enum(['',...budgetBands]).default(''),region:z.string().max(60).default(''),
    levels:z.array(z.enum(phoneLevels)).max(6).default([]),carriers:z.array(z.enum(marketCarriers)).max(4).default([]),
    evidence:z.array(z.object({ref:z.string().regex(/^W\d+-\d+$/),channel:z.enum(webSources),type:z.enum(evidenceTypes),
      reason:z.string().trim().min(2).max(320)})).max(6)
  })
  const propose=tool('propose_demand','提交候选，按本轮 W页-段 绑定真实引文。独立假设必须允许且 evidence 为空。返回候选 C 和相近旧题 H。',draft,input=>{
    ensure(!reviewed&&pool.length<max,'候选已复核或达到任务上限。')
    const {discovery,band,levels,carriers,region,evidence,...fields}=input
    const parts=trace.pages.flatMap(page=>passages(page).map(part=>({...part,title:page.title,url:page.url,
      published:page.published,accessed:page.accessed})))
    trace.crossIndustryRefs=parts.filter(p=>p.crossIndustry).map(p=>p.ref)
    ensure(evidence.length||allowed&&discovery==='潜在推理','当前要求只接受有依据的结果，或请标注为潜在推理。')
    ensure(new Set(evidence.map(v=>v.ref)).size===evidence.length&&evidence.every(v=>parts.some(p=>p.ref===v.ref)),
      '引文必须来自本次阅读的具体段落，不能重复或虚构。')
    const n=pool.length
    collectDemands(ctx,{summary:'',demands:evidence.length?[{...fields,discovery,band,levels,carriers,region,evidence,same:seed?1:0}]:[],
      hypotheses:evidence.length?[]:[fields]},context,parts,seed?[seed]:[],pool,requested)
    if(pool.length===n)return {rejected:trace.skipped.at(-1)?.reason||'未通过校验'}
    const {candidates,history,prior}=prepareReview(pool,recall)
    trace.recalled=history.map(x=>({id:x.id,title:publicLine(x.title,100)}))
    event('对照全库需求','候选 '+pool.length+' 条，召回 '+history.length+' 条相近旧题。')
    return {candidate:candidates[n],prior:prior.filter(x=>candidates[n].matches.includes(x.code)),
      batch:candidates.map(x=>[x.code,x.title,x.decision])}
  })
  const review=tool('review_demands','对本轮全部 C 编号执行一次语义去重、逐段复核。target 仅填旧题 H、较早 C 编号或空串。每段证据恰好复核一次。',z.object({
    reviews:z.array(reviewCheck).min(1).max(max)
  }),({reviews})=>{
    ensure(!reviewed&&reviews.length===pool.length,'请在所有候选齐备后一次性提交全部复核。')
    const prepared=prepareReview(pool,recall)
    for(const [i,{code}] of prepared.candidates.entries()){
      const row=reviews.find(x=>x.code===code)
      ensure(row&&row.evidence.length===pool[i].refs.length&&pool[i].refs.every(ref=>row.evidence.filter(x=>x.ref===ref).length===1),
        code+' 缺少唯一的逐段证据判断。')
      ensure(!row.target||prepared.prior.some(x=>x.code===row.target)||prepared.candidates.slice(0,i).some(x=>x.code===row.target),
        code+' 关联对象无效。')
      ensure((row.kind==='新增核心需求'&&!row.target)||row.kind==='重复跳过'||(row.kind!=='新增核心需求'&&row.target),
        '新增核心需求的 target 需留空，深化和细分必须指出关联旧题。')
    }
    const valid=applyReviews(ctx,pool,prepared,reviews,requested,validateHypothesis)
    for(const item of valid)accepted.set(item.entry.code,item)
    reviewed=true
    event('语义复核完成','通过 '+accepted.size+' 条，其他候选不入库。')
    return {accepted:[...accepted.keys()],skipped:trace.skipped.slice(-max)}
  })
  const result=await runtime.execute({db,department:'market',job,provider,signal,event,check,
    tools:[...memory.tools,...web.tools,direction,propose,review],
    instructions:[
      strategy.instruction,strategy.selection,
      '结合长期覆盖与历史来源寻找新问题、独立证据或反例。可用 research_direction 记录或调整选题。已覆盖问题可以只补证，也可以零新增。',
      strategy.auto&&!job.previousId?'避开近期自主研究已用关键词及同一事件的转载。可更换客群、触发事件或决策条件。':'',
      '优先查证能够证实或推翻旧假设的直接材料。直接发现须由本段买家原话或实际购号行为支持。交易金额不能证明动机或财富，成交、起拍、履约应分开。旁人转述属间接需求。同文转载不算新证据。主动核查跨行业类比能否被手机消费原文支持，类比只能作为潜在推理。正文不支持的预算、地区、号型、运营商字段清空。',
      allowed?'独立假设不附引文，明确标潜在推理。不得编造数据、引语、客户或调查结论。':'只收录有原文依据的候选，不提交无来源假设。',
      titleRule,cardRule,ratingRule,'先用 propose_demand 暂存值得保留的候选。在收集完成后用 review_demands 自检。仅复核通过的 C 编号可进入 selected。无需凑满。',reviewRules
    ].join('\n'),
    context:{研究方式:marketMode(r),指定问题:publicLine(r.focus,1000),条件:marketScope(r),来源:r.channels,时间范围:timeScope(r,job.startedAt),
      深入对象:seed?historyBrief(seed):undefined,参考背景:context,可补证方向:openQuestions(points,context.opportunities||[]),
      各客群自检:customerChecks,可比领域参考:strategy.references,类别:groups,商业评分顺序:factors,候选上限:max,联网限制:web.limits}
  })
  check()
  // A later proposal can depend on an earlier C code, even when the model
  // ranks the supplemental evidence first in its final selection.
  const selected=new Set(selectDrafts(accepted,result,max))
  const candidates=[...accepted.values()].filter(item=>selected.has(item))
  if(!job.plan)job.plan=publicLine(result.summary,180)
  if(!reviewed)for(const {point} of pool)trace.skipped.push({title:point.title,reason:'候选未经复核，本轮未选用'})
  for(const [id,item] of accepted)if(!result.selected.includes(id)){
    item.entry.discarded='本轮未选用'
    trace.skipped.push({title:item.point.title,reason:item.entry.discarded})
  }
  return {version,candidates,revisions:new Map(points.map(p=>[p.id,p.updatedAt])),verify:memory.verify}
}
