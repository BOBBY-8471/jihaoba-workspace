import {z} from 'zod'
import {allowHypotheses,findings,marketScope,relations} from '../shared/market.ts'
import type {MarketFields,MarketJob,MarketPoint,MarketReview,MarketSource,ReviewEntry} from '../shared/market.ts'
import {customerIssue,customerRules,marketContentIssue,policyMessages} from '../shared/customerPolicy.ts'
import {ask} from './ideaTools.ts'
import type {RunContext} from './ideaTools.ts'
import {combineSources,discover,headingOnly,joinPoint,matchMarket,plain,sameDecision,unsupported,verifiedAttributes} from './marketEvidence.ts'
import {historyBrief} from './marketMemory.ts'
import type {Recall} from './marketMemory.ts'
import {highValueBlocker,serviceEvidenceOnly,serviceIssue} from './marketStrategy.ts'

export type Candidate={point:MarketPoint;preferred:string;refs:string[]}
export type Reviewed=Candidate&{entry:ReviewEntry;target?:MarketPoint}
const score=z.number().int().min(0).max(100)
const note=z.string().trim().min(2).max(190)
export const reviewCheck=z.object({
  code:z.string().max(8),kind:z.enum(findings),target:z.string().max(8),valid:z.boolean(),
  novelty:score,usability:score,reason:note,
  evidence:z.array(z.object({ref:z.string().max(12),relation:z.enum(relations),fresh:z.boolean(),reason:note})).max(6)
})
export const reviewRules=[
  '作为独立复核员，逐一审查本轮所有手机靓号候选，按 C1、C2 顺序各返回一条 reviews。先比较它和所有历史 H、同批 C 的真实购买决定，再独立核对它自己的每个引用。既有内容是待比较的假设，不是事实。',
  '新增核心需求是旧库缺失的决策矛盾，target 填空字符串。新增细分场景必须说明哪个新限制会实质性改变旧决定、需验证什么不同的条件，target 指向最接近的 H 或前一个 C。没有上位旧题用新增核心需求。',
  '已有问题找到直接相关且独立的新事实、反例或新买家原话才是深化已有需求。只给该旧题补证，target 为 H 或前一个 C。必须支持原题中的具体判断。只增加另一种猜想、同一案例转载、标题改写或仅有相似消费心理均不算补证。',
  '同一决策换创业阶段、职务、行业、级别、运营商、地区、预算、数字、纪念日期或问法，改变叙述而答案相同，判重复跳过。不同主题标签也要互相比较。相同问题只保留最早一条，后续指向前项。不要把“付款顺序”和“转让资格”等需要不同答案的相邻决策混在一起。target 只可用表中编号，禁止自指或指向后项。',
  'reason 写最接近的问题及关键差异或重复理由。novelty 新颖性 0–100，纯改写或相同问题低于 40，确实不同的细分场景 50–79，新动机或新决策 80 以上。usability 营销可用性 0–100，看是否能解释特定客户为什么会买、为何没买、什么会改变选择且可验证。两项与标价、证据条数、商业价值独立。只评价，不产出方案。',
  '每条 evidence 只核对本候选列出的每个 ref，不得遗漏、换引用、用网页标题或前后文替代。直接支持要求该段明确支持标题核心诉求。部分支持需指出同一购号决定中哪些动机有依据，不能证明哪些。跨行业类比要写出相同的决策机制及局限。只有宽泛相似或不同风险、买卖双方偷换、广告或标题均为无关。fresh 仅当对目标提供新客观信息且非重复报道时为 true。无引用返回空数组。',
  '若去掉不当引用后仍是自洽、有商业价值且可独立验证的潜在需求，valid 可为 true。概念牵强、偏离指定任务、凭空归因、数字或主体错误（多人合计竞价写成一人）、虚构具体案例、无法脱离错误引文的论断，valid 必须为 false。真实的购号反对意见可以保留。不得因缺少引文拒绝合理的假设。',
  customerRules
].join('\n')

function compactHistory(p:MarketPoint,code:string){
  const [title,audience,scene,decision,state]=historyBrief(p)
  return {code,title,audience,scene,decision,state,依据:p.sources.filter(s=>s.channel!=='企业真实咨询'&&s.channel!=='经营观察').slice(-2).map(s=>[plain(s.title,32),plain(s.quote,66)])}
}
function briefCandidate(item:Candidate,i:number,matches:string[]){
  const {point:p,refs}=item
  return {code:'C'+(i+1),title:p.title,audience:p.audience,scene:p.scene,cause:p.cause,decision:p.decision,need:p.need,pain:p.pain,next:p.next,
    matches,引文:p.sources.map((s,k)=>({ref:refs[k],行业:s.crossIndustry?'跨行业':'手机号码',来源:s.channel,标题:s.title,正文:s.quote}))}
}

type Validate=(fields:MarketFields,requested:boolean)=>string|undefined
// Source URLs, original words and the card being updated are resolved locally.
// Omitting a citation, or attaching another candidate's ref, never confirms it.
function reviseSources(item:Candidate,row:z.output<typeof reviewCheck>,entry:ReviewEntry,job:MarketJob,requested:boolean,validate:Validate){
  const {point:p,refs}=item
  if(!p.sources.length)return
  const kept:MarketSource[]=[],keptRefs:string[]=[]
  for(const [i,s] of p.sources.entries()){
    const ref=refs[i],checks=row.evidence.filter(e=>e.ref===ref)
    const verdict=checks.length===1?checks[0]:undefined
    let relation=verdict?.relation||'无关',reason=plain(verdict?.reason||'缺少唯一的逐段判断',180)
    if(headingOnly(s)){relation='无关';reason='引用内容只有网页标题'}
    if(relation!=='无关'&&s.crossIndustry)relation='跨行业类比'
    if(relation==='直接支持'&&!['直接需求','事件驱动需求'].includes(s.type))relation='部分支持'
    if(entry.kind==='深化已有需求'&&!verdict?.fresh)reason='未提供独立新信息。'+reason
    entry.evidence.push({ref,relation,reason})
    if(relation==='无关'||entry.kind==='深化已有需求'&&(!verdict?.fresh||relation==='跨行业类比'))continue
    const crossIndustry=relation==='跨行业类比'
    kept.push({...s,relation,reason,crossIndustry,type:crossIndustry?'潜在需求':s.type})
    keptRefs.push(ref)
  }
  if(!kept.length){
    if(entry.kind==='深化已有需求')return '没有可补入旧需求的独立新依据'
    if(!allowHypotheses(job.request))return '缺少相关原文，已按只收录原文的要求排除'
    const invalid=validate(p,requested)
    const body=[p.title,p.voice,p.scene,p.decision,p.need,p.cause,p.pain,p.fit,p.next,...p.ratings.map(r=>r.reason)].join(' ')
    if(invalid||unsupported(body,[])||/原文|据报道|受访|实拍|竞得者|采访显示|报道显示|研究指出/.test(body))return invalid||'移除无关引用后仍依赖未经支持的事实'
    p.origin='AI 假设'
  }
  const phone=kept.filter(s=>!s.crossIndustry)
  if(!requested&&(serviceIssue(p.title,p.topic,p.need)||serviceEvidenceOnly(phone))&&!highValueBlocker(phone))return '没有保留直接阻碍高价成交的依据'
  if(unsupported([p.title,p.voice,p.scene,p.decision,p.need,p.cause,p.pain].join(' '),phone))return '保留的引文不支持具体金额或结论'
  verifiedAttributes(p,kept)
  p.sources=kept
  item.refs=keptRefs
  Object.assign(p,discover(kept,p.discovery,p))
}

export async function reviewCandidates(ctx:RunContext<MarketJob>,items:Candidate[],recall:Recall,requested:boolean,validate:Validate){
  const {job,event}=ctx,trace=job.trace!,reviewed:Reviewed[]=[]
  if(!items.length)return reviewed
  const prepared=prepareReview(items,recall)
  const {history,candidates,prior}=prepared
  event('批量语义复核','同时比较 '+items.length+' 条本轮候选与 '+history.length+' 条近似旧题，逐段核实依据。')
  const schema=z.object({reviews:z.array(reviewCheck).length(items.length)}).refine(({reviews})=>candidates.every(c=>reviews.some(v=>v.code===c.code)))
  const {reviews}=await ask(ctx,schema,{
    purpose:'review',temperature:.1,tokens:380+items.length*340+items.reduce((n,item)=>n+item.refs.length*135,0),
    system:reviewRules,
    input:{指定问题:plain(job.request.focus,1000),指定条件:marketScope(job.request),研究计划:job.plan,允许独立假设:allowHypotheses(job.request),候选:candidates,历史:prior}
  })
  return applyReviews(ctx,items,prepared,reviews,requested,validate)
}

export function prepareReview(items:Candidate[],recall:Recall){
  const history:MarketPoint[]=[],codes=new Map<string,string>()
  const candidates=items.map((item,i)=>{
    const matches=recall(item.point,8,item.preferred).map(p=>{
      if(!codes.has(p.id)){history.push(p);codes.set(p.id,'H'+history.length)}
      return codes.get(p.id)!
    })
    return briefCandidate(item,i,matches)
  })
  const prior=history.map((p,i)=>compactHistory(p,'H'+(i+1)))
  return {history,candidates,prior}
}

export function applyReviews(ctx:RunContext<MarketJob>,items:Candidate[],prepared:ReturnType<typeof prepareReview>,
  reviews:z.output<typeof reviewCheck>[],requested:boolean,validate:Validate){
  const {job,event}=ctx,trace=job.trace!,reviewed:Reviewed[]=[]
  const {history,candidates}=prepared
  const resolved=new Map<string,MarketPoint>(history.map((p,i)=>['H'+(i+1),p]))
  trace.reviews=[]
  for(const [i,item] of items.entries()){
    const {point}=item,{code,matches}=candidates[i]
    const row=reviews.find(v=>v.code===code)!
    if(customerIssue([row.reason,...row.evidence.map(e=>e.reason)].join('。'))){
      trace.skipped.push({title:'已拦截',reason:'复核说明不符合终端客户研究要求'})
      continue
    }
    const target=resolved.get(row.target)
    const entry:ReviewEntry={code,title:point.title,kind:row.kind,novelty:row.novelty,usability:row.usability,
      reason:plain(row.reason,190)||'无可展示的复核说明',matches:matches.map(n=>resolved.get(n)!.title),target:target?.title,evidence:[]}
    trace.reviews.push(entry)
    const reject=(why:string,duplicate=false)=>{
      if(duplicate){entry.kind='重复跳过';job.duplicates=(job.duplicates||0)+1}
      entry.discarded=why
      trace.skipped.push({title:point.title,reason:why})
    }
    const issue=reviseSources(item,row,entry,job,requested,validate)
    if(row.kind==='重复跳过'||target?.ignored){
      reject(target?.ignored?'已忽略相同需求，未重新收录':'重复 · '+entry.reason,true)
      continue
    }
    if(!row.valid){reject('复核未通过 · '+entry.reason);continue}
    if(issue){reject(issue,entry.kind==='深化已有需求');continue}
    if(row.kind!=='新增核心需求'&&!target){reject('未能核实关联对象，跳过本条');continue}
    if(row.kind==='深化已有需求'&&(!point.sources.length||!target||combineSources(target.sources,point.sources).length===target.sources.length)){
      reject('相同需求没有独立新依据',true);continue
    }
    if(row.kind!=='深化已有需求'&&row.novelty<40){reject('研究新颖性不足 · '+entry.reason,true);continue}
    const related=row.kind==='新增核心需求'?undefined:target
    const review:MarketReview={kind:row.kind,novelty:entry.novelty,usability:entry.usability,reason:entry.reason,relatedId:related?.id}
    entry.relatedId=related?.id
    point.review=review
    reviewed.push({...item,entry,target:related})
    resolved.set(code,row.kind==='深化已有需求'?target!:point)
    event('复核判断',point.title+' · '+row.kind+' · '+entry.reason)
  }
  return reviewed
}

// Recheck in the same transaction as the write. A stale semantic match is not
// permission to overwrite a colleague's revision or to recreate a deleted card.
export function stageMarketPoint(points:MarketPoint[],item:Reviewed,changed:MarketPoint[]){
  const {point,target,entry}=item
  const issue=marketContentIssue(point,point.sources)
  if(issue)return {reason:policyMessages[issue],blocked:true} as const
  const related=target&&points.find(p=>p.id===target.id)
  if(target&&(!related||related.ignored||(['title','need','decision','audience','scene','cause','pain','category'] as const).some(k=>related[k]!==target[k]))){
    return {reason:'关联需求已被编辑、忽略或移除，未写入'} as const
  }
  const existing=entry.kind==='深化已有需求'?related:undefined
  const equal=points.find(p=>p.id!==existing?.id&&sameDecision(p,point))
  if(equal||!existing&&matchMarket(changed,point)){
    return {reason:equal?.ignored?'已忽略相同需求，未重新收录':'相同决定已存在，跳过重复写入',duplicate:true} as const
  }
  if(existing){
    // A syndication can already be attached to a different paraphrase of this
    // question. A new link to the same passage is not an independent update.
    const prior=points.flatMap(p=>p.sources.filter(s=>!!s.quote&&(p.id===existing.id||s.jobId!==point.jobIds[0])))
    const sources=combineSources(prior,point.sources).slice(prior.length)
    if(!sources.length)return {reason:'未发现独立新依据，跳过重复写入',duplicate:true} as const
    item.refs=item.refs.filter((_,i)=>sources.includes(point.sources[i]))
    // Only evidence is being added. Keep the original card, business score,
    // authorship, chosen wording and any manual updates.
    const joined=joinPoint(existing,{...point,sources,ratings:[]},Date.now())
    const saved:MarketPoint={...existing,sources:joined.sources,confidence:joined.confidence,discovery:joined.discovery,
      band:existing.band||joined.band,type:joined.type,aliases:joined.aliases,jobIds:joined.jobIds,updatedAt:joined.updatedAt}
    points[points.indexOf(existing)]=saved
    return {existing,saved,added:sources.length} as const
  }
  const sources=combineSources([],point.sources)
  item.refs=item.refs.filter((_,i)=>sources.includes(point.sources[i]))
  point.sources=sources
  Object.assign(point,discover(sources,point.discovery,point))
  points.push(point)
  return {existing:undefined,saved:point,added:point.sources.length} as const
}
