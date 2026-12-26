import {z} from 'zod'
import {copyWeights,ideaKinds,valueWeights} from '../shared/creative.ts'
import type {Creative,IdeaAudit,IdeaBrief,IdeaRequest,Grade} from '../shared/creative.ts'
import type {Asset} from '../shared/model.ts'
import {dayKey,DAY} from '../shared/model.ts'
import {publicLine,publicRisk} from './ideaGuard.ts'

const short=z.string().trim().max(160)
export const briefSchema=z.object({
  concept:short.min(2),plan:short.min(3),action:z.string().trim().min(2).max(52),
  assumption:short,match:short,difference:short,contributions:z.array(short.min(2)).max(4)
})
const mark=z.number().int().min(0).max(10)
export const dualSchema={
  valueScores:z.object({吸引力:mark,新颖度:mark,业务相关:mark,客群适配:mark,制作可行:mark}),
  copyScores:z.object({标题吸引力:mark,标题清晰度:mark,正文可读性:mark,内容具体:mark,题文一致:mark}),
  kind:z.enum(ideaKinds),expression:short.min(2),retained:z.boolean()
}
export function dualRating(result:z.infer<z.ZodObject<typeof dualSchema>>,r:IdeaRequest){
  const {valueScores:v,copyScores:w}=result
  function points<T extends Record<string,number>>(weights:T,marks:T){
    return Object.entries(weights).reduce((n,[k,m])=>n+m*marks[k],0)/10
  }
  const value=points(valueWeights,v),copy=points(copyWeights,w)
  let kind=result.kind
  if(r.mode==='营销改写')kind='表达修订'
  else if(kind!=='普通变体'){
    if(r.mode==='创意融合')kind='创意融合'
    else if(r.mode==='创意延伸'||r.mode==='完善灵感')kind='有效延伸'
    else if(kind==='表达修订'||kind==='创意融合')kind='有效延伸'
  }
  const audit:IdeaAudit={kind,value,copy,valueScores:v,copyScores:w,expression:publicLine(result.expression)}
  const grade:Grade=value<55||v.业务相关<5||v.客群适配<5?'不建议采用':
    kind==='普通变体'||value<70||copy<70||v.吸引力<6||v.客群适配<6||w.标题清晰度<6||w.题文一致<7?'建议优化':
    value>=82&&copy>=80?'优先推荐':'推荐保留'
  return {audit,score:value,grade}
}

export const expressionGuide=[
  '同时写营销卡片和策划信息。新标题简短有力，单独看能懂在讲买靓号、选手机号或具体号码挑战，主语自然融入题中。让人好奇接下来发生了什么。不要用统一前缀、栏目名或策划术语。',
  'description 是给购号人看的营销正文，通常 50 到 200 字。用买家之间能说出口的短句，可自然换行。给一道真能参与的题、一段有转折的对话、一桩有证据的事或一期具体内容。不解释栏目定位，不写“引导用户、通过展示、让读者、每期、设计一个、请制作”。故事用“如果”等自然假设开场。只有虚构排列才需说明示意，真实样本不写“非在售”或免责声明。',
  'brief 只给策划人员看。concept 保留原始灵感或栏目本意；plan 一句讲清什么冲突或动作让目标买家愿意停留；action 用短语写买家具体做的判断及揭晓规则，略去金额、人物、节日和具体数字；assumption 写假设或示意；match 仅写创作需要的商品条件；difference 说明与母题和相似旧题相比改变了什么。无内容用空字符串。',
  '有母题时 contributions 严格按给出的顺序各写一项，纯原创用空数组。母题的新闻、标价不能当作本次事实。有商品资料且实际使用，标必须关联。缺商品才能揭晓时写成开放问题，标待匹配商品并写出条件，严禁编造标价。假想预算和无须实物的讨论可独立成立。',
  '读者要能当场参与。找不同、记忆、解谜题必须给可见且自洽的局部示意与问题，别问没给的内容。猜实际标价时把押注写在揭晓前。放出价格后再让猜、本来没有答案却说已经揭晓，都不能用。'
].join('')
export const editorGuide=[
  '按两套维度分别打分。valueScores 只评想法，copyScores 只评标题和消费者能看到的正文。expression 单独写表达优点或具体改法。创意好而表述欠佳，保留想法，降低表达分。晦涩栏目名、只写策划说明、先公布竞猜答案、题文不一致应大幅扣表达分。',
  'kind 按实质玩法判定。全新必须有新的关注点或动作；有效延伸须改变规则、信息或冲突且有独立价值；创意融合必须同时用到各母题；仅改人、金额或号型是普通变体，选中 same。表达修订只用于改写。',
  'retained 逐一核查全部母题的核心动作在实际标题与正文中是否实现，不能依据策划自述。例如猜价必须先给线索让读者押注；家庭消费分歧须出现家人的不同意见。融合时移掉任何一个母题仍成立就填 false；改写须保留原意，没母题填 true。',
  '检查读者实际看到了哪些线索。题面缺失、谜底不唯一却说唯一、已泄露答案却要竞猜、示意数字自身矛盾、无依据断言某人为交易当事人，均为硬伤。普通的偏好二选一、空洞道理、把旧题换一件商品，不能打高分。题目单看不知在谈手机靓号时，标题清晰度最多5分。'
].join('')
const technical=/引导(?:目标)?(?:用户|读者|买家)|让(?:读者|用户)(?:参与|选择|感受|理解)|(?:提升|增强)(?:用户|客户)?(?:互动|参与|转化)|本(?:期|栏目|系列)(?:展示|通过|将)|创作(?:思路|方向)|文案建议|设置悬念|画面切换|引发(?:用户|客户)讨论|每期(?:用|换|选)|策划一[场个]|(?:建议|可用)(?:采用|制作|拍摄)/
export function cardIssue(title:string,body:string,brief:IdeaBrief,parents:Asset[],r:IdeaRequest){
  const text=title+'。'+body
  const issue=publicRisk([brief.action,brief.assumption,brief.match,brief.difference,brief.plan,brief.concept,...brief.contributions].join('。'))
  if(issue)return issue
  if(technical.test(r.mode==='营销改写'&&r.part==='仅标题'?title:text))return '营销正文夹有策划说明'
  if(r.mode==='营销改写')return ''
  if(['创意延伸','创意融合'].includes(r.mode)){
    if(new Set(brief.contributions).size!==parents.length||brief.contributions.length!==parents.length||!brief.difference)return '缺少母题贡献或新的看点'
    for(const a of parents){
      const core=a.title+' '+(a.creative?.brief?.action||'')
      if(/(?:价格|价钱|标价|差价)(?:竞猜|挑战|配对)|猜(?:一猜)?(?:价|价格|标价)|哪个更贵/.test(core)&&
        !/猜.{0,18}(价|贵|钱|便宜|预算|高|低)|配对|哪.{0,10}(贵|便宜|买得|价)|贵.{0,3}多少|能买|估价|标价.{0,5}(更高|更低|排序|谁高)|价格排序|排个价/.test(text))return '丢失了母题的猜价动作'
      if(/(?:三|3)秒(?:钟)?.{0,8}记忆挑战/.test(core)&&(!/(?:三|3)秒/.test(text)||!/记住|记忆|复述|回忆|背出|还原|遮住|认出|选出/.test(text)))return '丢失了母题的限时记忆动作'
      if(/(?:老婆|老公|伴侣|家人).{0,8}(?:没理|不理|冷战|不同意|吵架|分歧)/.test(core)&&
        !/家[里人]|两口子|另一半|伴侣|爱人|夫妻|先生|太太|老公|老婆|妻子|丈夫|对象|情侣/.test(text))return '缺少母题的家庭分歧'
      if(/中轴线|镜像排列/.test(core)&&!/中轴|对称|镜像|回文|倒[过着]读|正反|反过来/.test(text))return '未保留母题的对称规律'
    }
  }
  return ''
}
export function setValidity(c:Creative,r:IdeaRequest,now:number){
  c.needsDate=false
  if(c.eventDate&&r.mode==='营销节点研究')c.expiresOn=c.eventDate
  else if(c.event?.recency==='近期事件')c.expiresOn=dayKey(Date.parse(c.event.date)+29*DAY)
  else if(r.mode==='热门玩法研究')c.expiresOn=dayKey(now+6*DAY)
  else if(c.categories.some(x=>['节日营销','营销节点','社会热点','热点借势'].includes(x))||r.mode==='营销节点')c.needsDate=true
}
const fold=(s:string)=>s.normalize('NFKC').toLowerCase().replace(/(?:\d+(?:\.\d+)?|[一二两三四五六七八九十百千零]+)(?:万元|年|万|元)?/g,'#')
  .replace(/(?:女朋友|男朋友|妻子|丈夫|爱人|老婆|老公|太太|先生|女友|男友)/g,'伴侣')
  .replace(/(?:手机靓号|手机号码|手机号|靓号)/g,'号码')
  .replace(/[^\p{L}#]/gu,'')
// Retrieval cues are separate from hard matches. A shared topic alone is never decisive.
export function intent(a:Asset){
  const t=a.title+' '+a.description
  const action=a.creative?.brief?.action||''
  const cues=[
    /(?:手表|名表|腕表|买表|块表|戴表)/, /(?:中间|中段).{0,22}(?:尾部|尾号|末尾)|(?:尾号|尾部).{0,22}(?:中间|中段)/,
    /猜.{0,10}(?:价|贵|钱)|哪个更贵|价格竞猜/,/收礼|送给|礼物|礼赠/,/旧号|老号|换号/,
    /纪念|生日|结婚|相识/,/记住|记忆|复述|背出/,/数数|几个|有多少个|数错/,
    /对称|镜像|倒过来|倒着/,/接听|接谁|接哪个|先接/,/老板|生意|合伙人|公司/,/印象|高看|身价|实力/
  ].map((re,i)=>re.test(t+' '+action)?i:-1).filter(i=>i>=0)
  const binary=/还是|选谁|选哪|更想|二选一|留哪|只能|换成|更愿意|宁可|与.+之间|更值|花在|会买|放弃/.test(t)
  const family= /家里|家人|伴侣|夫妻|另一半|老公|老婆/.test(t)
  const game=cues.includes(8)&&/倒[着过]|正反|中轴|对称|回文/.test(t)&&/选|找|猜|挑/.test(t)
  const recall= /复述|记住了几|记下|念一遍|倒背|念几遍|念一遍|念三遍/.test(t)&&/朋友|同事|人听|伙伴|身边|默念|同学|同伴/.test(t)
  const plainGuess= /(?:猜|盲押|押|选).{0,14}(?:价|贵|多少|高|低)|哪个.{0,8}贵|哪个.{0,8}标价/.test(t)&&!/配对|遮住|蒙住|遮挡|揭开|限时|三秒|先淘汰|反悔|改主意|押注后|高估|低估|估错|排序|分别猜|盲测/.test(t)
  const key=game&&cues.includes(3)?'收礼人找对称后决定要不要换号':
    recall&&!cues.some(i=>[2,3,5,8].includes(i))?'请旁人复述局部数字':
    plainGuess&&family?'两号盲猜后向家人解释预算':
    /为什么有(?:人|老板|企业主)/.test(a.title)&&/像|觉得|念|总是|反而|先问/.test(a.title)?'虚构他人的选号习惯':
    cues.includes(0)&&binary&&!cues.includes(2)?'表与号码消费取舍':
    cues.includes(1)&&!cues.some(i=>[2,3,6,7,8,9].includes(i))&&/先看|先记|看哪|记哪|看漏|主角|偏好|更喜欢|更好看|选哪|更看重|更顺眼|喜欢哪/.test(t)?'中尾位置偏好':''
  return {key,cues,title:fold(a.title),action:fold(action)}
}
export function sameIntent(a:ReturnType<typeof intent>,b:ReturnType<typeof intent>){
  return !!(a.key&&a.key===b.key||a.title.length>=7&&a.title.includes('#')&&a.title===b.title||
    a.action.length>=10&&a.action===b.action&&a.cues.some(i=>b.cues.includes(i)))
}
