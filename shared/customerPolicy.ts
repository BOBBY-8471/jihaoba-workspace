import type {MarketFields,MarketPoint,MarketRequest,MarketSource} from './market.ts'

export const targetRule='营销只面向自用、企业用号、升级、收藏或礼赠的终端买家。靓号同行和渠道商仅是供货合作方。代卖只用于判断供货能力，不研究中间商拿货、转售或合作意愿。'
export const respectRule='尊重客户的职业、预算、审美和现有号码。可以研究同行参照、个人偏好和不买的理由。禁止用数字谐音取笑客户，或用身份高低和消费羞辱促使换号。原文和模拟独白同样适用。'
export const customerRules=targetRule+respectRule
export const policyMessages={
  不当表达:'请尊重客户及其现有号码，避免用负面标签或羞辱促使换号。',
  非目标客群:'请围绕终端买家的用号需求。靓号同行和渠道商属于供货合作方。'
}
export type PolicyIssue=keyof typeof policyMessages
const compact=(s:string)=>s.normalize('NFKC').replace(/[\s\p{Cf}·‘’“”"'_*-]/gu,'')

export function customerDisrespect(text:string){
  const t=compact(text)
  if(/智商税|冤大头|割韭菜|人傻钱多|穷鬼|穷酸|穷光蛋|土包子|装[逼B]|暴发户|死要面子|打肿脸|没脑子|虚荣心作祟|智商低|傻[子瓜逼B]|蠢货|大冤种|屌丝|二百五(?![十万千元])|二[五伍][零〇]/i.test(t))return true
  // Amounts and ordinary number preferences are not a judgement on the holder.
  if(/(?:尾号|号尾|尾数|末三位|谐音|号码是)(?:是|为|带|含|叫|有|的|带有|:)?(?:250|2[五伍]0)(?![\d.万千元])/.test(t))return true
  if(/嘲[笑讽]|讥笑|笑话|取笑|被笑|笑柄|被.{0,8}调侃|拿.{0,10}开(?:涮|玩笑)|丢人|丢脸|没面子|抬不起头|拿不出手|上不了台面|低人一等|撑场面|看不起|瞧不起|掉价|掉档次|寒酸|没档次|不配用|不配买|才配得上/.test(t))return true
  const ridicule=/(?:报号|报.{0,6}号|尾号|号码|手机号|谐音|听到|念出|读出|250(?![万千元])).{0,18}(?:憋着?笑|哄笑|偷笑|[就却都]笑|笑[了出场喷]|惹人笑|闹笑|调侃|被人看低|拉低.{0,8}(?:印象|身份|档次))/
  const status=/(?:普通(?:手机)?号|用这号|用这个号|低价号|买不起|没钱).{0,14}(?:没实力|没品位|没出息|不像老板|没钱|廉价|不够格|太土|很土|不够体面|不是成功人士)|(?:打工仔|小职员|外卖员|穷人|普通上班族).{0,12}(?:也配|还用得起|凭什么|不配)/
  return ridicule.test(t)||status.test(t)
}

// Match the decision maker. A business peer, or a buyer checking a third party's
// right to transfer a number, is different from a reseller sourcing it for sale.
const intermediary=/渠道商|经销商|代理商|分销商|代销商|靓号同行|号码同行|号贩子|号商(?!务|城|品|场|家)|(?:靓号|号码)(?:中间商|中介|代理|供货商|经纪人|批发商)|同行(?:及|和|与|或)?渠道|^同行$/
const buyerSide=/(?:通过|向|从|找|经由|担心|核实|买|与|对)(?:全国|本地|异地|外地|手机|靓号|的)*(?:渠道商|经销商|代理商|号商|靓号同行|同行渠道|中介)(?=手里|处|购|买|办|选|过户|付|提|交易|代卖|的|能否|是否|不配合|无法|拒绝)/g
export function resellerAudience(audience:string){
  const t=compact(audience).replace(buyerSide,'').replace(/(?:不含|排除|不包括|不面向)(?:全国|手机|靓号)*(?:同行及渠道商|渠道商|经销商|号商|靓号同行)/g,'')
  return intermediary.test(t)||
    /代卖商|代售商|代卖者|转售商|倒卖|二道贩子|(?:代理销售|转售|分销|代销|转卖)(?:手机)?(?:号码|靓号)|(?:找号|卖号|转卖|转售|拿货|调货|代卖|代销|供货|采购|收号)(?:的)?(?:商家|同行|卖家|中间商|中介|商户|商贩)|^(?:中间商|中介|代卖|渠道客户)$/.test(t)
}
export function resellerDecision(text:string){
  const t=compact(text)
  const channel=/(?:同行|渠道商|经销商|代理商|分销商|代理人|号商|中间商|卖家|商家).{0,10}(?:采购|找货|调货|囤货|拿货|代客找号|收号|分润|批发|客户询价|赚差价|愿意代卖|合作意愿|的代卖需求|向客户出售)|(?:渠道商|号商|靓号同行|靓号经销商).{0,5}(?:找号|合作需求|获客|选品|备货|转卖|进货|代销|代卖意愿)/
  const target=/(?:面向|吸引|营销给|开发|我是|我作为|目标客户是|研究)(?:全国|本地|异地|手机|的)*(?:靓号同行|号码同行|同行及渠道商|(?:靓号|号码)?(?:渠道商|经销商|代理商|号商|中间商))|(?:同行|渠道商|号商)(?:及渠道商)?(?:是|属于|作为|为)(?:我们的?|美号网的?)?(?:目标|核心|潜在|重点|主要)(?:消费)?(?:客户|客群|用户)/
  const proxy=/(?:为|帮|替|给)客户.{0,12}(?:找号|找货|匹配资源|拿货|垫[资钱款]|调货|采购|锁号)|代客(?:选购|找号|选号|采购)|(?:客户询价|客户问价|客户点名|客户只问|客户看中).{0,24}(?:拿下|锁号|预留|垫|调货|拿货|压货|压资金)/
  const stock=/(?:我|要不要|是否|该不该|值不值得|值得|考虑|准备|选择|怎么|如何|还是|应该|需要|能否|长期|合作|决定|先).{0,5}(?:拿货|进货|调货|备货|囤号|囤货|收号|垫[资钱款]|代卖(?!的)|代销(?!的)|赚差价)/
  const resale=/(?:采购|买断|买下|拿下|收购|囤货|转售|转卖|代卖).{0,15}(?:代卖|代售|代销|转卖|转售|分销|赚差价)|(?:代卖|代销)(?:还是|或|与|和|意愿|需求|合作条件|更稳妥)|(?:招募|招揽|发展)(?:代理|渠道|同行)/
  return channel.test(t)||target.test(t)||proxy.test(t)||stock.test(t)||resale.test(t)
}
export function customerIssue(text:string,audience=''):PolicyIssue|undefined{
  if(customerDisrespect(text)||customerDisrespect(audience))return '不当表达'
  if(resellerAudience(audience)||resellerDecision(audience)||resellerDecision(text))return '非目标客群'
}
export function marketRequestIssue(r:Pick<MarketRequest,'audience'|'focus'|'categories'|'region'>){
  const issue=customerIssue([r.focus,r.region,...r.categories].join('。'),r.audience)
  if(issue)return issue
  if([r.focus,...r.categories].some(s=>/^(?:全国|中国|本地|手机|号码|靓号)*(?:同行及渠道商|同行与渠道商|渠道商|经销商|号商|靓号同行|渠道合作|渠道采购)$/.test(compact(s))))return '非目标客群'
}
export function blockedPoint(p:MarketPoint){
  return p.archived==='不当表达'||p.archived==='非目标客群'
}

type ReviewFields=Partial<MarketFields&Pick<MarketPoint,'decisionQuestion'|'aliases'|'previousRatings'>>
type SourceText=Pick<MarketSource,'title'|'quote'>&Partial<Pick<MarketSource,'reason'>>
export function marketContentIssue(p:ReviewFields,sources:SourceText[]=[]):PolicyIssue|undefined{
  const rows=[p.title,p.topic,p.category,p.voice,p.scene,p.cause,p.decision,p.decisionQuestion,p.pain,p.need,p.next,p.region,p.fit,
    ...p.aliases||[],...sources.flatMap(s=>[s.title,s.quote,s.reason]),...[...p.ratings||[],...p.previousRatings||[]].map(v=>v.reason)]
  const issue=customerIssue('',p.audience)
  if(issue)return issue
  for(const field of rows){
    if(!field)continue
    const bad=customerIssue(field)
    if(bad)return bad
  }
}
