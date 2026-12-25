import {z} from 'zod'
import {blankAsset,dayKey,isAdmin} from '../shared/model.ts'
import type {Asset} from '../shared/model.ts'
import {customerIssue,customerRules,policyMessages} from '../shared/customerPolicy.ts'
import {audienceFocus,audiences,categoriesFor,creativeOf,emptyAnalysis,ideaBand,ideaKnowledge,purposes,scoreWeights} from '../shared/creative.ts'
import type {Creative,IdeaJob,IdeaRequest,IdeaScores,Source} from '../shared/creative.ts'
import {phonePattern} from '../shared/phone.ts'
import {Store,ensure,uid} from './database.ts'
import {contentIssue,excludedGuide,publicLine,publicRisk} from './ideaGuard.ts'
import {amounts,pickPhones} from './ideaProducts.ts'
import {ask} from './ideaTools.ts'
import type {RunContext} from './ideaTools.ts'
import {investigate,timeScope,verifyEvidence} from './ideaWeb.ts'
import {checkRequest} from './ideaService.ts'
import {angleHints} from './ideaAngles.ts'

export function prepareIdea(db:Store,job:IdeaJob){
  const r=job.request
  const member=db.member(job.creator)
  ensure(member.enabled&&isAdmin(member),'任务发起人已停用或不再具有管理权限。',403)
  checkRequest(db,r)
  const agent=db.find('agents','idea-planner')
  ensure(agent?.enabled,'请在数字员工中启用创意研究岗位。',409)
  const titles=[r.channel==='web'?'营销创意研究':r.mode==='完善灵感'?'创意理解与完善':r.mode==='创意延伸'?'创意延伸':'创意自主构思',
    ...(r.channel==='web'&&['跨行业研究','自主研究'].includes(r.mode)?['跨行业创意迁移']:[]),'创意评估']
  const assigned=db.all('skills').filter(s=>agent.skills.includes(s.id)&&s.enabled&&s.category==='创意策划')
  const skills=titles.map(title=>{
    const skill=assigned.find(s=>s.title===title)
    ensure(skill,'请为创意研究岗位启用「'+title+'」技能。',409)
    return skill
  })
  const knowledge=db.find('knowledge','research')||ideaKnowledge
  const all=db.all('assets'),ideas=all.filter(a=>a.kind==='idea').sort((a,b)=>b.createdAt-a.createdAt),seed=ideas.find(a=>a.id===r.seedId)
  const inventory=all.filter(a=>a.kind==='product'&&a.state==='active'&&phonePattern.test(a.title))
  const required=r.mode==='商品特征'||r.product==='结合商品库'
  if(required)ensure(inventory.length,'商品库没有可用手机号，请先添加在库商品或调整商品关联。',409)
  const products=pickPhones(inventory,r,[r.focus,r.subject,seed?.title,seed?.description].join(' '),ideas)
  if(required)ensure(products.length,'没有符合本次标价范围的在库商品，不能用其他价格或 A 数替代。',409)
  const contextVersion=JSON.stringify([agent.updatedAt,skills.map(s=>[s.id,s.version]),knowledge.updatedAt,seed?.updatedAt])
  const categories=categoriesFor(db.find('ideaConfig','categories')?.custom)
  return {knowledge,agent,skills,ideas,seed,products,required,inventory:inventory.length,contextVersion,categories}
}
type Preparation=ReturnType<typeof prepareIdea>
const norm=(s:string)=>s.toLowerCase().replace(/[^\p{L}\p{N}]/gu,'')
const grams=(s:string)=>{const t=norm(s);return new Set(Array.from({length:Math.max(0,t.length-1)},(_,i)=>t.slice(i,i+2)))}
function similarity(a:string,b:string){
  const x=grams(a),y=grams(b)
  if(!x.size||!y.size)return 0
  return 2*[...x].filter(v=>y.has(v)).length/(x.size+y.size)
}
const oneLine=publicLine
const promptText=(a:Asset)=>[oneLine(a.title),oneLine(a.description,100),oneLine(creativeOf(a).hook,70)].filter(Boolean).join('｜')
function counts(items:string[]){
  const map=new Map<string,number>()
  for(const s of items.filter(Boolean))map.set(s,(map.get(s)||0)+1)
  return Array.from(map).sort((a,b)=>b[1]-a[1]).slice(0,14).map(([k,n])=>k+'×'+n)
}
function distribution(ideas:Asset[]){
  const rows=ideas.map(creativeOf)
  return {分类:counts(rows.flatMap(c=>c.categories)),吸引机制:counts(rows.map(c=>c.mechanism||c.categories[0])),
    价格带:counts(rows.flatMap(c=>c.priceBands||[])),营销目的:counts(rows.map(c=>c.purpose)),客户:counts(rows.map(c=>c.audience))}
}

const sentence=z.string().trim().min(3).max(220)
function proposalSchema(p:Preparation,r:IdeaRequest,pages:Source[],max:number){
  const categories=r.categories.length?r.categories:p.categories
  const code=(values:string[])=>z.enum(values as [string,...string[]])
  const core={
    title:z.string().trim().min(1).max(80),description:z.string().trim().min(4).max(300),
    categories:z.array(code(categories)).min(1).max(Math.min(3,categories.length)),
    audience:r.audience?z.literal(r.audience):z.string().max(50),purpose:r.purpose?z.literal(r.purpose):z.string().max(30),
    mechanism:z.string().trim().min(2).max(28),hook:sentence,value:sentence,
    directions:z.array(z.string().trim().min(2).max(100)).max(3),
    products:p.products.length?z.array(code(p.products.map(x=>x.ref))).min(p.required?1:0).max(3):z.array(z.string()).max(0),
    suggestion:z.string().max(24).optional()
  }
  const choice=pages.length?z.object({...core,references:z.array(code(pages.map(x=>x.ref))).min(1).max(2),finding:sentence,transfer:sentence}):
    z.object({...core,foundation:p.required?z.literal('商品标价'):z.enum(['自主构思','假设预算','虚构情景','商品标价'])})
  return z.object({ideas:z.array(choice).max(max)})
}
type Proposal=z.output<ReturnType<typeof proposalSchema>>['ideas'][number]

function planningContext(p:Preparation){
  const {brand,business,customers,principles}=p.knowledge
  const active=p.ideas.filter(a=>a.state!=='out')
  const feedback=p.ideas.flatMap(a=>creativeOf(a).feedback.map(x=>({title:a.title,...x}))).sort((a,b)=>b.at-a.at)
  return {
    企业:[brand,business,customers,principles].map(t=>oneLine(t,600)),岗位:oneLine(p.agent.instructions,400),
    研究技能:p.skills.map(s=>oneLine(s.details,300)),
    近期反馈:feedback.slice(0,8).map(f=>[oneLine(f.title,50),oneLine(f.text,160)]),
    已停用:p.ideas.filter(a=>a.state==='out').slice(0,6).map(a=>oneLine(a.title,50)),
    请勿模仿以下已有创意:active.slice(0,18).map(a=>oneLine(a.title,60)),最近四十条:distribution(active.slice(0,40)),
    商品样本:p.products.map(x=>[x.ref,x.info])
  }
}
function buildBrief(p:Preparation,ctx:RunContext,pages:Source[],recent:Asset[],max:number){
  const {job}=ctx,r=job.request,seed=p.seed&&creativeOf(p.seed)
  return {
    ...planningContext(p),目标客户可选值:audiences,营销目的可选值:purposes,任务:{模式:r.mode,客群:r.audience||'继承企业目标客户',目的:r.purpose||'按选题判断，可留空',创新程度:r.novelty,
      商品:r.product,指定对象:oneLine(r.subject,240),补充要求:oneLine(r.focus,800),今天:dayKey(job.startedAt),时间范围:timeScope(r,job.startedAt),本批最多:max},
    客户线索:r.audience?audienceFocus[r.audience]||r.audience:audienceFocus,
    原始灵感:p.seed?[p.seed.title,p.seed.description,p.seed.topic,seed!.note,seed!.audience,seed!.purpose,seed!.hook,seed!.value,...seed!.directions].map(s=>oneLine(s,360)):undefined,
    本条反馈:seed?.feedback.slice(0,3).map(f=>oneLine(f.text,170)),
    已采用请勿重复:recent.map(a=>oneLine(a.title,70)),本轮分布:distribution(recent),
    本轮避开:job.trace!.skipped.slice(-8).map(x=>[x.title,x.reason]),
    已用来源:counts(recent.flatMap(a=>a.creative!.sources.map(s=>s.ref))),
    网页正文:pages.map(x=>[x.ref,x.title,x.published||'发布日期未明',x.excerpt])
  }
}
function authorGuide(r:IdeaRequest){
  const web=r.channel==='web'
  return [
    '你是美号网创意总监兼新闻编辑。只提炼 L1 手机靓号创意营销点。重点找让有购买能力的人停下来、好奇、共鸣、表达立场或产生选号兴趣的内容。无需人物痛点、客户咨询流程、策划执行、口播和脚本。',
    customerRules+'同行研究只借鉴公开的竞品做法。',
    'title 自然简短。一个词、节日、陈述、公开事件、观点、悬念、竞猜、冲突、故事或系列栏目都可以。不要全写问句。description 解释创意本身，保留具体数字、情感或矛盾。mechanism 用短词概括吸引机制，hook 说清哪类人为什么想看，value 说清对企业的具体价值，勿堆营销术语。directions 仅在有独立延伸时给出，否则用空数组。类别选最贴切的1到3个。客户和目的逐字复制可选值，无法匹配时填空字符串。',
    '结合企业经营策略和人工要求，不按库存、固定比例或身份分配。参考最近分类、价格、机制及被退回的原因，补齐缺少的方向。避免一窝蜂猜价、名片试读、接线分工、换号清单、通讯琐事和抽象奢华造型。'+excludedGuide,
    '像写给真实买家的内容编辑。用人物的一句大白话、一段意外的数据、好玩的赌题或一个能连载的栏目名把人拉进来。让企业主、有个人爱好的成熟买家愿意主动转给朋友、伴侣或同行。少用营销术语。避免反复念旧、报号方式、通讯录、员工选号码、算月租。不要写“不给结论”“把选择权交给用户”等创作说明。每条切口不同。',
    '可讨论金钱、家庭意见差异与身份感受，尊重选择。不得羞辱买家、贬损职业或许诺财富、运势、升值、改号、回报。不得虚构成交、稀缺、价格成因或商品归属。不能拼装手机号，禁止透露或索取完整号码。不出现内部编号、链接与联系方式。',
    '内部引用号只能写在 products 和 references 数组。正文、标题、吸引机制、延伸方向与原始发现只能用自然语言指代，严禁出现 P1、P2、W1 等编号。products 只填直接用到的样本 P 编号。真实报价须引对应商品，原样写标价，可精确换算为万元，不能写成成交价。不要自行做差或算倍数。不要猜测全号内容。全号个数必须说“全号共”，中间、尾部的连续重复要用“连”字。核对尾部连号、中间连号、整串总个数和企业分级，不能互换。未给出的信息不能推测。两个实物比价须引两件。单品的中间连号必须说明在中间，个数不要与连号混用。标题的每个数字必须与正文一一对应，不确定就用悬念替代断言。不要自行补位或推算看不到的部分。用商品时避免另加假设金额，未用商品则填空数组。',
    web?'references 仅引用真正支持事实的 W 编号，优先一页。finding 独立记录原始报道、同行具体做法或本人公开内容。transfer 另写如何将其转化为美号网靓号话题。禁止引用网页标题、搜索摘要或拼凑。忠实区分事件发生日和报道时间、拍卖环节和实际付款。不要把新闻金额当本店标价。不推断个人号码、客户反馈或营销效果。只借鉴传播机制，不复述办理步骤。缺乏正文依据时允许空数组。':
    '独立构思不引用新闻、名人或真实客户。地域偏好、数字文化结论与历史事实要另做联网核实。避免无来源的文化频率、老玩家共同偏好与群体陈述，不要把日期巧合写成选择的原因。foundation 选主要依据。所有消费金额明确写成假设预算或所引商品标价。含人物经历须明确写出假设或虚构情景，禁止冒充真实反馈。审美设问和示意排列不暗示现货。',
    r.mode==='社会热点研究'?'聚焦一个真实事件，选正文出现实际发生月日的资料。发布时间和通报时间不能代替拍卖发生日。不要编故事补全背景。':
      r.mode==='名人话题研究'?'提炼一个在公开采访出现的数字偏好，保留本人原意。不用匿名人士的猜测推断名人的选择动机。穿过某球衣不代表本人选了号码。明确引向读者挑选手机靓号的趣味或消费联想，不暗示真实手机号相关性。':'',
    r.mode==='完善灵感'?'保留母题、关键数字和节日，可以保留原词并丰富内涵。':r.mode==='创意延伸'?'保留母题，换一种有独立价值的切口。':'',
    r.novelty==='大胆'?'尝试反常识、悬念和体面的价值观对立。':r.novelty==='稳妥'?'优先易理解、有把握的传播点。':''
  ].filter(Boolean).join('\n')
}
function batchGuide(p:Preparation,r:IdeaRequest,n:number,recent:Asset[]){
  const focus=[p.seed?.title,r.subject,r.focus,r.categories.join('、')].filter(Boolean).join('，')
  const angles=angleHints(r,p.ideas,recent,n)
  return ['本批构思 '+n+' 条有独立价值的主题。不要抄已有标题，批内每条都要用不同的吸引机制。优先直接让买靓号的人感兴趣的具体细节。',focus?'紧扣「'+oneLine(focus,800)+'」。':'',
    angles.length?'本批重点按顺序各取一个不同切口，结合具体补充要求，证据不匹配可以换角度。以下为启发，不能当标题。\n'+angles.join('\n')+'\n':'',
    r.mode==='自由构思'?'优先覆盖企业自身重点经营的中高端买家。请在不同条目中变换表达形式，避免全部靠列价格和比较连号吸引人。':'',
    p.required?'每条都要用一件真实商品的具体特征激发好奇。每次另挑一件，别把同一组标价重复用。优先用单品出题。试试有答案的悬念、兴趣阵营、特色专题和预算边界。别把商品参数当创意。':'',
    r.mode==='营销节点'?'节日本身也能独立成立。保留一条直接用最重要的节点名称作主题，其他切口可选精品鉴赏、节日礼物、年初消费选择和号码谜题。':'',
    r.mode==='同行研究'?'提炼能让目标客户停留的商品包装或互动体验。销售合同与月租规则不作为主创意。':'',
    !r.audience&&/争议|观点|冲突/.test(r.focus)?'保留一点火药味，分歧落在金钱优先级、心意、私人爱好、社会印象和家庭决定。让两边都有充分理由。金额要让核心买家有代入感。':'',
    r.channel==='web'?'请让创意本身明确回到手机靓号，竞技号码和跨行案例只是原始发现。优先发掘未使用过的不同正文。不能只换个场景重复同一发现。':'',
    r.channel==='think'&&!p.products.length?'本批无商品资料。发挥原创，不得捏造任何在库、标价或成交。允许虚构演绎和假设消费，包括金额。':'',
    !p.required&&r.channel==='think'&&p.products.length?'只有讲真实商品时才引用。纯观点、礼物、家庭和社会讨论可直接发挥想象。不要把每条都写成某一串在售数字。':'',
    '直接写让人想看的话题，避免抽象术语和重复的“有人认为……有人认为……”或“低调还是醒目”。优先自然口语、反转和意料之外的具体细节。精简到每条约100字。'].join('')
}

function toDraft(x:Proposal,ctx:RunContext,p:Preparation,pages:Source[]):Asset|string{
  const {job}=ctx,r=job.request
  const items=p.products.filter(y=>x.products.includes(y.ref))
  const sources='references' in x?pages.filter(y=>x.references.includes(y.ref)):[]
  const title=x.title
  // An inline ref can be rendered only if this proposal actually links the
  // corresponding source. Unknown numbers are rejected, never guessed.
  const render=(s:string)=>s.replace(/[（(]([PW]\d+)[）)]|[PW]\d+/g,(token,paren)=>{
    const ref=paren||token
    const item=items.find(y=>y.ref===ref)
    if(item)return paren?'':'尾号'+item.number.slice(-4)+'的号码'
    if(sources.some(y=>y.ref===ref))return paren?'':'该来源'
    return token
  })
  const description=render(x.description)
  const foundation='finding' in x?'公开资料':items.length?'商品标价':x.foundation
  const primary:Record<string,string>={社会热点研究:'社会热点',名人话题研究:'名人研究',数字文化研究:'数字文化',跨行业研究:'跨界联想'}
  const category=!r.categories.length&&primary[r.mode]
  const categories=Array.from(new Set([...(category?[category]:[]),...x.categories])).slice(0,3)
  const meta:Creative={...emptyAnalysis(),origin:job.origin,jobId:job.id,parentId:r.seedId,link:'',note:'',feedback:[],categories,
    audience:r.audience||audiences.find(s=>s===x.audience)||'',purpose:r.purpose||purposes.find(s=>s===x.purpose)||'',
    mechanism:render(x.mechanism),foundation,hook:render(x.hook),value:render(x.value),directions:[...new Set(x.directions.map(render))],
    dependency:items.length?'必须关联':'无需商品',products:items.map(({id,version,features})=>({id,version,features})),sources,
    priceBands:[...new Set(items.length?items.map(v=>v.band):foundation==='公开资料'?[]:amounts(title+' '+description).map(ideaBand))],
    ...('finding' in x?{finding:render(x.finding),transfer:render(x.transfer)}:{}),
    suggestion:x.suggestion&&!p.categories.includes(x.suggestion)&&/^[\u3400-\u9fffa-zA-Z0-9]{2,10}$/.test(x.suggestion)&&!/暂无|无需|不需要/.test(x.suggestion)?x.suggestion:''}
  const audienceIssue=customerIssue('',x.audience)
  if(audienceIssue)return policyMessages[audienceIssue]
  const issue=contentIssue(title,description,meta,r,items)
  if(issue)return issue
  if(p.required&&!items.length)return '未使用所要求的商品样本'
  if(r.mode==='完善灵感'&&p.seed){
    const tokens=p.seed.title.match(/\d{2,}|春节|中秋|开业|创业|开工|纪念日|生日/g)||[]
    if(tokens.some(v=>!(title+description+x.hook).includes(v)))return '未保留原始灵感中的关键元素'
  }
  const at=Date.now()
  return {...blankAsset('idea'),id:uid(),createdAt:at,updatedAt:at,creator:job.creator,
    title,description,topic:meta.directions.join(' · ').slice(0,240),category:categories[0],creative:meta,
    source:job.origin,state:'paused'}
}

function enrichedSeed(a:Asset,b:Asset){
  return a.creative?.origin==='AI 完善'&&a.creative.parentId===b.id&&!b.creative?.jobId&&!b.description.trim()&&!!a.description.trim()
}
export function exactDuplicate(a:Asset,existing:Asset[]){
  const title=norm(a.title),details=norm(a.description)
  return existing.find(b=>{
    if(enrichedSeed(a,b))return false
    if(norm(b.title)===title)return true
    if(a.creative?.event&&b.creative?.event&&a.creative.event.date===b.creative.event.date&&a.creative.event.stage===b.creative.event.stage&&
      (a.creative.sources.some(x=>b.creative!.sources.some(y=>x.url===y.url))||similarity(a.creative.finding||'',b.creative.finding||'')>.5))return true
    const repeats=[/用了.{1,6}年.{0,10}换|旧号.{0,8}换|老号.{0,8}加钱/,/买表|选了表|腕表|换表|买块表/,/号.{0,6}礼物.{0,12}(用|送)/]
    if(repeats.some(pattern=>pattern.test(a.title)&&pattern.test(b.title))&&a.category===b.category)return true
    const prices=(row:Asset)=>[...new Set(amounts(row.title+'。'+row.description))].sort((x,y)=>x-y)
    const refs=a.creative?.products.map(x=>x.id)||[]
    if(refs.length===1&&b.creative?.products.length===1&&b.creative.products[0].id===refs[0]){
      const combined=(row:Asset)=>row.title+' '+row.creative?.mechanism+' '+row.description
      const contexts=[/礼赠|送.{0,4}礼|伴侣|纪念|心意|收礼/,/中间.{0,10}尾|尾.{0,10}中间|位置|中段/,/竞猜|猜一猜|盲猜|猜价/,/全号.{0,12}种数字|极简/]
      if(contexts.some(pattern=>pattern.test(combined(a))&&pattern.test(combined(b)))&&
        (similarity(a.title,b.title)>.26||a.category===b.category))return true
    }
    if(refs.length>=2&&refs.length===b.creative?.products.length&&b.creative.products.every(x=>refs.includes(x.id))){
      const quoted=prices(a),compared=prices(b)
      if(quoted.filter(n=>compared.includes(n)).length>=2&&/标价|报价|差价|贵|便宜/.test(a.title+a.description)&&
        /标价|报价|差价|贵|便宜/.test(b.title+b.description)&&(/标价|报价|差价|贵|便宜/.test(a.title)&&/标价|报价|差价|贵|便宜/.test(b.title)||
        /价差|价格反差|价格对比/.test(a.creative!.mechanism||'')&&/价差|价格反差|价格对比/.test(b.creative.mechanism||'')))return true
    }
    if(a.creative?.mechanism&&a.creative.mechanism===b.creative?.mechanism&&similarity(a.description,b.description)>.28)return true
    if(details.length>=15&&details===norm(b.description))return true
    if(title.replace(/20\d\d年?/g,'')===norm(b.title).replace(/20\d\d年?/g,'')&&/春节|中秋|元旦|端午|元宵/.test(title))return true
    return similarity(a.title,b.title)>.84&&similarity(a.description,b.description)>.62
  })
}
const rating=z.number().int().min(0).max(10)
const scoreSchema=z.object({业务关联:rating,客户吸引力:rating,趣味传播:rating,商业价值:rating,新颖程度:rating,品牌调性:rating,延伸空间:rating})
export function scoreIdea(scores:IdeaScores){
  const fields=Object.keys(scoreWeights) as (keyof IdeaScores)[]
  const score=fields.reduce((total,k)=>total+scores[k]*scoreWeights[k],0)/10
  const grade=score<55||scores.业务关联<5||scores.品牌调性<5?'不建议采用':
    score<70||scores.客户吸引力<6||scores.商业价值<5?'建议优化':score>=82?'优先推荐':'推荐保留'
  return {score,grade} as const
}

// The second pass does not see an author's self-rating. It compares the
// proposal with saved and rejected ideas and checks the cited samples as pairs.
async function evaluate(ctx:RunContext,a:Asset,existing:Asset[],p:Preparation){
  const same=exactDuplicate(a,existing)
  if(same)return '与「'+oneLine(same.title)+'」重复'
  const c=a.creative!,r=ctx.job.request
  const nearby=existing.filter(b=>!enrichedSeed(a,b)).map(b=>{
    const other=creativeOf(b)
    const score=Math.max(similarity(a.title,b.title),similarity(a.description,b.description),similarity(c.hook,other.hook),
      c.categories.some(k=>other.categories.includes(k))?.19:0,c.mechanism===other.mechanism?.28:0,
      c.products.some(x=>other.products.some(y=>y.id===x.id))?.25:0)
    return {b,score}
  }).filter(x=>x.score>=.12).sort((a,b)=>b.score-a.score).slice(0,6)
  const result=await ask(ctx,z.object({same:z.number().int().min(0).max(nearby.length),scores:scoreSchema,
    reject:z.boolean(),reason:sentence}),{
    purpose:'review',temperature:.12,tokens:375,
    system:[
      '独立审核一条手机靓号创意。same 为高度重复的对照编号，没有填0。只换数字、价格、职业、年份或标题而主题和吸引机制相同算重复。同商品、同节点、同数字但玩法或核心观点不同，以及把词语完善为具体灵感均可保留。',
      '每维打0至10分。9至10分代表高度贴合，7至8分为良好，5至6分为普通，4分及以下为很弱。reason 只写最关键的一个判断，不超过55字。优点与不足只选一个。拒绝时说清原因。无需场景、顾虑和制作步骤。根据经营策略和指定客群判断。万元级看消费兴趣，中高端看独特性和精准客户，百万级看传播和品牌。社会讨论看自然分歧和尊重，娱乐看参与传播，个性号看隐藏规律，节点看时效，升级不限于增加连号。',
      '按这一条的营销目的评分。以吸引消费讨论、品牌认知、娱乐参与为目的时，能让目标客户想参与、想转发就有高商业价值。买家感兴趣的价值话题、有辨识度的精品、可信报道、强烈选择冲突均可达9至10分。只评创意营销点，后续执行不在评审之列。理由只谈看点本身，禁用对成交路径、未展示完整号码、未明确购买流程等套话的评论。',
      'reject 只用于硬伤。偏离题意、凭空许诺收益或稀缺性、羞辱财富职业或智商、纯视觉包装、日常通信管理、简单复述商品列表、把需求调研当创意、捏造人物经历均拒绝。'+excludedGuide,
      '逐件核对标题与正文的标价、等级、位置、出现次数与差额，标题和正文不同样要拒绝，不能把不同商品的信息混合。实际商品断言必须有对应商品。假设数字、预算、开放观点和明确虚构的故事允许。联网事件由另一步核验。不可将标价或新闻说成已付款。'
    ].join(''),
    input:{任务:[r.mode,r.focus,r.audience||p.knowledge.customers,r.purpose],经营策略:oneLine(p.knowledge.business,600),
      本条目的:c.purpose||'未限定',维度权重:scoreWeights,新创意:[a.title,a.description,c.mechanism,c.hook,c.audience,c.purpose,c.value,c.foundation,c.directions,c.finding,c.transfer],
      商品依据:p.products.filter(x=>c.products.some(y=>x.id===y.id)).map(x=>x.info),
      对照:nearby.map(({b},i)=>[i+1,promptText(b)])}
  })
  const issue=publicRisk(result.reason)
  if(issue)return issue
  if(result.same)return '与「'+oneLine(nearby[result.same-1].b.title)+'」近似 · '+oneLine(result.reason)
  const {score,grade}=scoreIdea(result.scores)
  Object.assign(c,{score,scores:result.scores,grade:result.reject?'不建议采用':grade,reason:oneLine(result.reason,220)})
  if(c.grade==='不建议采用')return c.reason
  a.value=grade==='优先推荐'?'高':grade==='推荐保留'?'中':'低'
  a.state=ctx.job.review||grade==='建议优化'?'paused':'active'
  return ''
}

export async function researchIdeas(db:Store,ctx:RunContext){
  const {job,tools,signal,event}=ctx,r=job.request,trace=job.trace!
  const p=prepareIdea(db,job)
  trace.candidates=[]
  trace.products=p.products.map(({ref,info})=>({ref,info}))
  event('载入资料',p.knowledge.brand+' · 在库手机 '+p.inventory+' 件，取 '+p.products.length+' 件脱敏样本 · 已有创意 '+p.ideas.length+' 条 · 有反馈 '+p.ideas.filter(a=>a.creative?.feedback.length).length+' 条')
  event('启用技能',p.skills.map(s=>s.title+' v'+s.version).join('、'))
  const brief=planningContext(p)
  event('检查创意分布','近期主题 '+(brief.最近四十条.分类.join('、')||'暂无')+' · 价格带 '+(brief.最近四十条.价格带.join('、')||'暂无记录'))
  await tools.ready()
  signal.throwIfAborted()
  const previous=job.previousId?db.find('ideaJobs',job.previousId)?.trace:undefined
  const seed=p.seed?oneLine(p.seed.title,90)+(p.seed.creative?.link?' '+new URL(p.seed.creative.link).hostname:''):''
  const pages=r.channel==='web'?await investigate(ctx,seed,previous?.pages.map(p=>p.url)||[],{
    企业:brief.企业,已有分布:brief.最近四十条,商品概况:counts(p.products.map(x=>x.band)),近期反馈:brief.近期反馈.slice(0,3)
  }):[]
  const limit=r.count||(r.mode==='完善灵感'?1:3)
  const saved:Asset[]=[]
  const size=Math.min(pages.length?3:4,limit)
  let repeatedEmpty=0
  const maxRounds=Math.ceil(limit/size)+(limit>=10?5:limit>=4&&r.channel==='think'?2:1)
  for(let round=0;saved.length<limit&&round<maxRounds;round++){
    signal.throwIfAborted()
    if(r.channel==='web'&&!pages.length)break
    const n=Math.min(size,limit-saved.length)
    event(pages.length?'提炼与迁移':'创意构思',r.mode+' · 第 '+(round+1)+' 批，最多 '+n+' 条 · '+(r.audience||'企业目标客户')+' · '+(r.purpose||'自主判断营销目的'))
    const recent=saved.slice(-size)
    const free=r.product==='AI 判断'&&(r.mode==='营销节点'&&!round||r.mode==='自由构思'&&(repeatedEmpty>0||recent.length&&recent.filter(a=>a.creative?.products.length).length>=recent.length/2))
    const batch=free?{...p,products:[]}:p
    if(free)event('调整方向',r.mode==='营销节点'?'先保留节点本身的价值，不限定在库样本。':'上批多围绕商品展开，本批从消费观点、情绪和互动中独立构思。')
    const answer=await ask(ctx,proposalSchema(batch,r,pages,n),{purpose:'create',tokens:n*690+240,temperature:r.novelty==='大胆'?.91:r.novelty==='稳妥'?.48:.79,
      system:authorGuide(r),input:buildBrief(batch,ctx,pages,saved,n),instruction:batchGuide(batch,r,n,saved)})
    if(!answer.ideas.length){event('停止提炼','模型未发现值得保留的新候选。');break}
    const before=saved.length
    for(const x of answer.ideas){
      signal.throwIfAborted()
      const title=oneLine(x.title),candidate=toDraft(x,ctx,batch,pages)
      const unsafe=!!publicRisk([x.title,x.description,x.hook,x.value].join(' '))
      const record={title:unsafe?'已拦截的候选':title,description:unsafe?'':oneLine(x.description,300),hook:unsafe?'':oneLine(x.hook,220),value:unsafe?'':oneLine(x.value,220),
        grade:'' as const,reason:'',refs:[...x.products,...('references' in x?x.references:[])],result:'审核中'}
      trace.candidates.push(record)
      event('评估与去重',record.title)
      let reason=typeof candidate==='string'?candidate:await evaluate(ctx,candidate,[...saved,...p.ideas],p)
      if(!reason&&typeof candidate!=='string'&&pages.length){
        reason=await verifyEvidence(ctx,candidate)
        const prior=!reason&&exactDuplicate(candidate,[...saved,...p.ideas])
        if(prior)reason='与「'+oneLine(prior.title)+'」属于相同事件或玩法'
      }
      if(typeof candidate!=='string'){
        const {score,grade,reason:judgment}=candidate.creative!
        Object.assign(record,{score,grade,reason:judgment})
      }
      if(typeof candidate==='string'||reason){
        record.result=reason
        trace.skipped.push({title:record.title,reason})
        event('过滤创意',record.title+' · '+reason)
      }else{
        record.result='通过审核'
        saved.push(candidate)
        event('通过审核',title+' · '+candidate.creative!.score+' 分 · '+candidate.creative!.grade)
      }
    }
    repeatedEmpty=before===saved.length?repeatedEmpty+1:0
    if(repeatedEmpty>=(limit>=10?3:2)||(!r.count||r.channel==='web')&&answer.ideas.length<n)break
  }
  if(r.mode==='名人话题研究'&&!saved.length){
    trace.pending=['待研究 · '+oneLine(r.subject||'名人本人公开分享的数字偏好')+'。缺少可独立核实的新材料，未形成事实创意。']
    event('待研究',trace.pending[0])
  }
  return {saved,contextVersion:p.contextVersion}
}
