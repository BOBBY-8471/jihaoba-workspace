import {customerChecks,marketCheck,marketScore} from '../shared/market.ts'
import type {MarketFields,MarketPoint,ResearchLens} from '../shared/market.ts'
import {customerIssue} from '../shared/customerPolicy.ts'
import {plain} from './marketEvidence.ts'

// Only the summary and a bounded shortlist leave the store. These concepts widen
// retrieval across paraphrases. They are never used as an automatic merge rule.
const concepts=[
  ['首次筹办',/开公司|刚成立|新成立|成立公司|公司成立|创业|开业|初创|新公司|注册|营业执照|首次购号|第一次办/],
  ['同行参照',/同行|商会|跟风|生意伙伴|身边|圈层|效仿|参照/],
  ['身份表达',/身份|形象|体面|商务名片|数字名片|正式|档次|品位|象征|个人品牌/],
  ['低调表达',/低调|张扬|显摆|炫耀|内敛|含蓄/],
  ['客户延续',/老客户|老客|旧客户|失联|找不到|联系不上|联络不上|断联|旧号|客户流失|原来的号|换号成本/],
  ['记忆辨识',/好记|记错|记混|记住|记不|记得|好认|顺口|辨识|回拨|转述|报号|口述/],
  ['权属资格',/资质|归属证明|实名|有权|权属|名下|资格|所有权|机主身份/],
  ['支付与履约',/先付|定金|订金|尾款|全款|过户|付款|托管|付钱|交割|担保|违约/],
  ['企业审核',/投标|竞标|认定|审批|审核|尽调|背调|审查/],
  ['长期等待',/错过|等待|等不到|观望|可遇不可求|替代|难遇|等到/],
  ['升级取舍',/升级|加钱|加价|追加|再买|更高等级|一步到位|增购|加购|置换|复购/],
  ['偏好稀缺',/收藏|独特|稀缺|稀有|独一|独有|顶级|绝版|排列|品相|审美/],
  ['纪念礼赠',/礼物|礼赠|赠送|送给|周年|纪念|生日|送礼|传承/],
  ['自我奖励',/犒劳|奖励|奖赏|庆祝|成就|里程碑/],
  ['公司扩张',/规模|扩张|扩大|分店|连锁|跨城|新店|搬迁|迁址|外地市场|开拓/],
  ['职务变化',/升职|晋升|换届|新职|合伙人|接班|交接|接手/],
  ['商务社交',/聚会|宴请|饭局|社交|初次见面|交换|结识|见客户|拜访/],
  ['展会获客',/展会|展位|参展|展览|博览会/],
  ['客户层级变化',/大客户|大企业客户|大型客户|高端客户|重要客户|高层级客户|高层次客户|更高层级|客户层级|合作层级/],
  ['多号选择',/双号|第二个|另办|另配|再办|备用|分开|私用|公私|专用号/],
  ['替代沟通',/微信|扫码|二维码|社交软件|热线/],
  ['公开竞价',/竞拍|出价|拍下|拍卖|竞得|悔拍|竞价|流拍/],
  ['历史风险',/骚扰|催债|欠债|历史问题|二次放号|前号主|前机主|解绑/],
  ['号段取舍',/归属地|号段|本地号|异地号|区号|开头/]
] as const
const tags=(text:string)=>concepts.filter(([,rx])=>rx.test(text)).map(([name])=>name)
const notEmpty=(s:string)=>!!s&&!customerIssue(s)
const count=(values:string[])=>{
  const counts=new Map<string,number>()
  for(const name of values.filter(Boolean))counts.set(name,(counts.get(name)||0)+1)
  return [...counts].sort((a,b)=>b[1]-a[1])
}
const groups=(values:string[],limit=8)=>count(values).slice(0,limit).map(([n,v])=>n+' '+v).join('、')||'暂无'
type Prior={plan:string;lens?:ResearchLens;direction:string}
export function coverageMemory(points:MarketPoint[],previous:Prior[]){
  const active=points.filter(p=>!p.ignored)
  const identified=active.map(p=>marketCheck(p).customer)
  const coverage=customerChecks.map(([name])=>({name,n:identified.filter(x=>x===name).length}))
  const recent=previous.slice(0,8)
  const recentCustomers=recent.map(r=>marketCheck({audience:r.lens?.customer||r.plan}).customer)
  const customerCoverage=coverage.map(({name,n})=>name+' '+n+' 条')
  const recentPlans=recent.map(r=>plain(r.lens?Object.values(r.lens).join(' · '):r.plan,120)).filter(notEmpty)
  const distribution=[
    '已收录 '+active.length+' 条，未明确客群 '+identified.filter(x=>!x).length+' 条。以下为库内覆盖，可交叉，非真实成交统计。',
    '动机与决策：'+groups(active.flatMap(p=>tags([p.title,p.cause,p.pain].join(' '))),12),
    '触发与场景：'+groups(active.flatMap(p=>tags(p.scene))),
    '细分主题：'+groups(active.map(p=>plain(p.topic,26)).filter(notEmpty)),
    '购买阶段：'+groups(active.map(p=>p.stage)),
    '有明确购号预算：'+groups(active.map(p=>p.band)),
    '取证方式：'+groups(active.map(p=>p.discovery==='直接发现'?'直接发现':!p.sources.length?'自主假设':p.sources.some(s=>s.crossIndustry)?'含跨行业类比':'原文推理')),
    '近期研究客群：'+groups(recentCustomers)
  ]
  // Weigh sustained gaps against recency, not the price of a number. Keep the
  // original category weights separate and let the planner choose a combination.
  const gap=(c:typeof coverage[number])=>c.n/Math.max(1,active.length)+recentCustomers.reduce((n,s,i)=>n+(s===c.name?1/(1+i):0),0)
  const opportunities=coverage.sort((a,b)=>gap(a)-gap(b)).slice(0,3).map(c=>c.name)
  return {customerCoverage,recentPlans,distribution,opportunities}
}

// Offer a few unresolved decisions from different customer groups. An active
// card with no public evidence can be a better source of questions than news.
export function openQuestions(points:MarketPoint[],groups:string[]){
  const ordered=points.filter(p=>!p.ignored&&p.confidence==='待验证'&&p.next)
    .map(p=>({p,customer:marketCheck(p).customer,value:marketScore(p.ratings)?.score||0}))
    .sort((a,b)=>b.value-a.value||a.p.updatedAt-b.p.updatedAt)
  return groups.flatMap(group=>{
    const match=ordered.find(row=>row.customer===group)
    if(!match)return []
    const {p}=match
    return [[group,plain(p.title,70),plain(p.next,72)]]
  })
}

type Query=Partial<MarketFields>&{focus?:string;aliases?:string[]}
function profile(q:Query){
  const headline=[q.title,q.topic,q.focus,...(q.aliases?.slice(-4)||[])].filter(Boolean).join(' ')
  const rest=[q.audience,q.cause,q.scene,q.need,q.decision,q.pain].filter(Boolean).join(' ')
  const text=headline+' '+rest
  const terms=new Map<string,number>()
  for(const [s,w] of [[headline,2],[rest,1]] as const){
    const normalized=s.toLowerCase().normalize('NFKC').replace(/手机靓号|手机号码?|靓号|号码|要不要|该不该|有没有|能不能|值不值|是否|为什么|客户|企业主|购买|一个|考虑|应该|愿意|[4-8]a|[四五六七八]连|[\d.]+万元?/g,' ')
    for(const part of normalized.match(/[\u3400-\u9fff]+|[a-z0-9]+/g)||[]){
      for(let i=0;i<part.length-1;i++){
        const gram=part.slice(i,i+2)
        if(!terms.has(gram))terms.set(gram,w)
      }
    }
  }
  const primary=new Set(tags(headline))
  for(const label of tags(text))terms.set('#'+label,primary.has(label)?4:2)
  return {terms,primary,customer:marketCheck(q).customer}
}
export function recallIndex(points:MarketPoint[]){
  const df=new Map<string,number>()
  const index=points.filter(p=>!p.archived&&p.origin!=='演示示例').map(point=>{
    const fp=profile(point)
    for(const term of fp.terms.keys())df.set(term,(df.get(term)||0)+1)
    return {point,...fp}
  })
  return (query:Query,limit:number,preferred='')=>{
    const {terms,customer,primary}=profile(query)
    const weights=[...terms].map(([t,w])=>[t,w*(1+Math.log((index.length+1)/(1+(df.get(t)||0))))] as const)
    const ranked=index.map(row=>{
      const p=row.point
      let score=(p.id===preferred?1e6:0)+(p.category===query.category?8:0)+(p.topic&&p.topic===query.topic?17:0)+
        (customer&&row.customer===customer?6:0)+(p.stage&&p.stage===query.stage?2:0)
      for(const [term,weight] of weights)score+=(row.terms.get(term)||0)*weight
      if(query.title&&[p.title,...p.aliases].includes(query.title))score+=1e5
      return {point:p,score,primary:row.primary}
    })
    // Reserve space for the oldest anchor of each shared decision. Otherwise
    // a cluster of newer paraphrases can crowd the original question out.
    const byText=ranked.filter(row=>row.score>0).sort((a,b)=>b.score-a.score)
    const anchors=[...byText].sort((a,b)=>a.point.createdAt-b.point.createdAt)
    const selected=new Set(byText.slice(0,Math.ceil(limit*.7)).map(row=>row.point))
    for(const label of primary){
      const first=anchors.find(r=>r.primary.has(label))
      if(first)selected.add(first.point)
    }
    for(const row of byText){
      if(selected.size>=limit)break
      selected.add(row.point)
    }
    return [...selected].slice(0,limit)
  }
}
export type Recall=ReturnType<typeof recallIndex>
export function historyBrief(p:MarketPoint){
  return [plain(p.title,85),plain(p.audience,32),plain(p.scene,42),plain(p.decision||p.need,60),
    p.ignored?'已忽略':p.confidence+' · '+p.sources.length+' 段依据']
}
