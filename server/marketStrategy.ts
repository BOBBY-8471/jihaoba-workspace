import {customerIssue} from '../shared/customerPolicy.ts'
import {marketDirections,marketMode,marketReferences} from '../shared/market.ts'
import type {MarketContext,MarketPoint,MarketRequest,MarketSource} from '../shared/market.ts'

export const phoneTopic=/靓号|吉祥号|吉利号|手机号码|手机号|商务号|工作号|连号|尾号|电话号码|号码过户|换号|买号|购号|号码升级|老号段|[四五六七八]连[号\d]|优质号码|优选号码|选号|[4-8]A号/i
export const economics=/圈层|圈子|认同|参照群体|同行参照|同行影响|面子|社交|商务|企业主|企业家|创业|合伙人|公司扩张|生意|老板|商会|名片|形象|身份|品牌|声望|地位|认可|影响|成就|纪念|礼赠|辨识|记忆|好记|象征|收藏|喜爱|喜欢|独特|稀缺|稀有|升职|溢价|愿意|意愿|攀比|决策|选择|权衡|高价|竞拍|成交|支付|付款|交易|转让|卖家|过户|权益保障|值不值|值得|没必要|没用|没意义|微信|好处|信任|审美|品位|偏好|低调|换号|升级|复购|加价|购买动机|自我奖励|消费心理|消费升级/
export const comparison=/奢侈|奢华|高端消费|高净值|商务社交|名表|腕表|手表|劳力士|豪车|豪华车|豪华汽车|豪华品牌汽车|高端汽车|豪华轿车|高端白酒|白酒|茅台|高端西装|定制西装|商会|企业经营|企业家|企业主|创业者|合伙人|品牌建设|个人品牌|商务形象|参照群体|社会认同|符号消费|身份认同|身份表达|身份象征|消费动机|炫耀性消费|消费心理|消费行为|消费升级|群体影响|自我奖励/
export const communication=/合[账帐]|副卡|宽带|代付账单|低消|保底(?:消费|费)|最低(?:消费|月费|承诺)|月租|月费|套餐|话费|停机|保号费|欠费|合约(?:期|成本|费用|时长|年限)|通信资费|运营商资费|预存(?:款|费)|赠送?流量|转网|携转|违约金|解约费|流量包|销户|扣费|通话时长/
export const referenceSubject=/\b(?:luxury|luxurious|high[ -]net[ -]worth|watch(?:es)?|horology|collectors?|entrepreneurs?|social recognition|social identit\w+|conspicuous consumption|personal brand|reference group|luxus\w*|uhren?|unternehmer\w*|luxe|montres?|horlogerie|reconnaissance sociale)\b/i
export const referenceMotive=/\b(?:buy(?:ing|ers?)?|bought|purchas\w*|consum\w+|motivat\w*|behavio\w+|perceiv\w+|symbol\w*|identity|exclusiv\w+|belong\w*|distinction|personal pleasure|achievement|prestige|reward\w*|status|social recognition|preference\w*|decision\w*|collecting|self[ -]expression|kauf\w*|entschei\w+|identität|anerkennung|konsum\w*|achat\w*|acheter|consomm\w+|identité|statut|valeur\w*|reconnaissance)\b/i
const buyMotive=/圈层|同行|商会|名片|形象|身份(?:表达|认同|象征)|商务社交|好记|辨识|纪念|审美|偏好|收藏|升职|成就|更喜欢|老号段|加价|溢价|复购|稀缺|交易担保|支付安全/
const bigDeal=/(?:[1-9]\d{4,6}|[1-9]\d{1,2}[,，]\d{3})\s*元|高价(?:靓号|手机号|号码|交易)|高客单价|大额(?:交易|购号|付款)|高价值交易|(?:[\d.]+|[一二三四五六七八九十百两几数]+)\s*万(?!人|家|个|笔|件|次|张|条|户)/
const purchaseImpact=/不敢买|不敢付|不愿买|不愿付|不想买|拒绝(?:购买|付款)|拒付|反悔|悔拍|拒不支付|放弃|弃拍|弃购|流拍|中止交易|取消(?:交易|购买)|未能?成交|不成交|无法(?:交易|过户|成交)|不能过户|终止交易|暂缓(?:交易|购买|付款)|犹豫|影响(?:成交|交易|付款)|才(?:敢|愿意)(?:付|买)|不考虑了|退订|退回定金/
const otherProducts=/名表|腕表|手表|劳力士|豪车|豪华(?:车|汽车|轿车|品牌汽车)|高端汽车|白酒|茅台|西装|奢侈品/
const study=/消费研究|消费心理|研究报告|参照群体|符号消费|社会认同理论|受访者|样本分析/
export function serviceRequested(r:MarketRequest,target?:MarketPoint){
  if(marketMode(r)==='AI 自主探索')return false
  const explicit=[r.focus,...r.categories,target?.title,target?.topic].filter(Boolean).join(' ')
  return communication.test(explicit.replace(/(?:不含|排除|忽略|不要|不研究|不关心|不考虑|无需|不涉及)[^，。；\n]*/g,''))
}
export function highValueBlocker(sources:MarketSource[]){
  return sources.some(s=>!s.crossIndustry&&s.relation!=='部分支持'&&['直接需求','事件驱动需求'].includes(s.type)&&communication.test(s.quote)&&dealAtRisk(s.quote))
}
function dealAtRisk(text:string){
  const price=text.replace(/(?:赔偿?|违约金|解约费|欠费|罚款|索赔)[^\d，。；]{0,5}[\d.,，一二三四五六七八九十百两几数]+\s*(?:万元?|元)|(?:预存话费|最低消费|月租)(?:为|是|达|约|需|共|合计|每月|[:：\s]){0,3}[\d.,，一二三四五六七八九十百两几数]+\s*(?:万元?|元)|[\d.,，一二三四五六七八九十百两几数]+\s*(?:万元?|元)(?:的)?(?:违约金|解约费|罚款|欠费|赔偿|预存话费|最低消费)/g,'')
  return bigDeal.test(price)&&purchaseImpact.test(text)&&phoneTopic.test(text)
}
export function routineServicePage(title:string,excerpt:string){
  return communication.test(title)&&!buyMotive.test(title+' '+excerpt)&&!dealAtRisk(title+' '+excerpt)
}
export function serviceIssue(title:string,topic:string,need:string){
  if(communication.test(title+' '+topic))return true
  return communication.test(need)&&!/圈层|事业|社会认同|审美|溢价|身份|品牌|纪念|收藏|进阶|交易保障|支付安全|付款安全|转让资格/.test(title)
}
export function serviceEvidenceOnly(sources:MarketSource[]){
  // A buyer may mention a monthly fee in passing while describing why they chose the number.
  return !!sources.length&&sources.every(s=>communication.test(s.title+' '+s.quote)&&!buyMotive.test(s.quote))
}
export function upgradeTopic(title:string,topic:string){
  const levels=title.toUpperCase().match(/[4-8]A/g)
  if(levels?.length!==2||!/(?:升级|进阶|换成|换到|换个|升到)/.test(title)||!/[4-8]A.*[4-8]A/i.test(topic))return topic
  return levels[0]+'升级'+levels[1]
}
export function crossReference(text:string){
  return !phoneTopic.test(text)&&(comparison.test(text)&&(economics.test(text)||/购买|需求|偏爱|犹豫|动机|顾虑|放弃|选购|购置|花费/.test(text))||referenceSubject.test(text)&&referenceMotive.test(text))
}
export function crossPassage(title:string,excerpt:string,quote:string){
  // A second sentence of a phone buyer interview may mention only the buyer's motivation.
  if(phoneTopic.test(quote))return false
  if(otherProducts.test(quote)||study.test(quote)||referenceSubject.test(quote))return true
  if(!phoneTopic.test(excerpt))return true
  return !phoneTopic.test(title)&&(otherProducts.test(title)||study.test(title))
}

// The model owns the question and keywords. A follow-up requests the missing kind of evidence.
export function researchStep(queries:string[],pages:{title:string;excerpt:string}[],direction?:string){
  if(!queries.length)return
  const phone=pages.some(p=>phoneTopic.test(p.excerpt))
  const comparison=pages.some(p=>crossReference(p.excerpt))
  const searchedPhone=queries.some(q=>phoneTopic.test(q))
  const searchedComparison=queries.some(q=>!phoneTopic.test(q))
  // Transfer and payment procedures need original transaction records, not an analogy.
  if(direction===marketDirections[8].name)return {
    label:'核对大额交易',
    guide:'围绕原问题找真实的大额购号交易、买家疑虑及履约条件。不要从其他商品的流程推断号码能否过户。'
  }
  if(!searchedComparison&&!comparison&&(phone||searchedPhone))return {
    label:'跨行业对照',
    guide:'这轮只查跨行业消费行为。承接原选题中的触发事件、价值判断或购买异议，自选一个可比的高端消费领域或心理学研究，寻找实证、访谈或反例。query 聚焦中国市场，用少量能找到中文原文的领域及心理关键词，不要带入靓号、手机号、号码和通信业务词。若没有可比机制，可转向同一客群的相反选择或结束。',
    selection:'本轮只选可用于对照的跨行业原文，优先中文访谈、公开研究报告或学术研究中描述消费动机、触发事件、反对意见或实际选择的页面。也可阅读外文。无需出现任何手机号码。优先可直接阅读的文字网页，跳过只有音视频、登录或商品参数的页面。'
  }
  if(!phone&&(comparison||searchedComparison))return {
    label:'补查靓号买家',
    guide:'目前没有靓号买家资料。其他领域不能证明靓号购买行为。围绕原问题查手机靓号实际购买、拍卖或当事人访谈，检索词中明确商品。放弃购买的异议在阅读时查找，无需在检索词中加后悔或放弃。资料充分或继续无益可结束。'
  }
  return {
    label:'核对购买异议',
    guide:'沿用本次选题，寻找能推翻或限定判断的靓号买家经历，优先核实真实决策和未购买的原因。已有充分材料时可结束。'
  }
}

// Allocate attention over recent autonomous tasks, never by how many points one task happened to produce.
// A tie is resolved by coverage, then by rotation. The agent sees all directions and decides its own question.
export function researchPriorities(history:string[],coverage:{name:string;count:number}[]){
  const used=history.slice(0,100)
  const unseen=(name:string)=>coverage.find(g=>g.name===name)?.count||0
  const stats=marketDirections.map(({name,weight},i)=>{
    const runs=used.filter(h=>h===name).length
    return {name,weight,runs,deficit:weight*(used.length+1)-100*runs,order:(i+9-used.length%9)%9}
  })
  return stats.sort((a,b)=>b.deficit-a.deficit||unseen(a.name)-unseen(b.name)||a.order-b.order)
    .map(({name,weight,runs})=>({name,weight,runs}))
}

export function searchStrategy(r:MarketRequest,context:MarketContext,requested:boolean){
  const auto=marketMode(r)==='AI 自主探索'
  const priorities=context.priorities||[]
  const recent=auto?context.recentSearches?.filter(q=>!communication.test(q)&&!customerIssue(q)):[]
  const used=(s:string)=>recent?.filter(q=>q.includes(s.slice(0,3))||q.includes(s.slice(-2))).length||0
  const references=[...marketReferences].sort((a,b)=>used(a)-used(b))
  const instruction=[
    '研究美号网中高端手机靓号的选购与升级。区分实际成交结构和经营战略，找出影响客户决定的具体时刻。',
    auto?'结合近期选题、客群覆盖和在库结构，按九个方向的长期权重自主提出问题。兼顾日常成交、重点自营和低频高价需求，适当补充此前较少研究的客群。不要给价格或客群设固定比例，不把在库需求条数当作市场规模。':
      '以发起人指定的条件和问题为主，保留其地区、客群、号型和来源范围，方向权重不适用。',
    r.seedId?'对已有需求寻找新依据，特别关注有可能推翻假设的材料。':'',
    requested?'本次包含用户指定的通信服务问题，按原问题检索。':'普通通信服务细节不作为选题，只关注直接左右大额交易的条件。',
    r.channels.length?'仅从指定来源取证。':'可以查买家自述、访谈、成交与放弃购买的案例，也可查高端商品消费研究。',
    '检索词由你生成，不要包含内部资料或联系方式。'
  ].filter(Boolean).join('')
  const planning=[
    '为美号网规划手机靓号需求研究。先确定研究对象，再结合该客群的自检问题。企业经营价位并非客户预算，也不是必须搜索的关键词。angle 使用给出的研究方向名称，direction 写客户、触发场景和要验证的判断，query 自行拟定。',
    'lens 用简短词组说明 customer 具体终端买家、capacity 消费能力区间（研究假定）、motive 消费动机、phase 决策阶段、trigger 具体事件、scene 用途、method 研究方法。方向只写一个可被证伪的问题。可研究买家拒绝、等待、降低预算或改变选择的分界条件。',
    auto?'结合七个维度选择未覆盖的组合。优先从近期较少涉及的客群切入，避免连续研究同一类人或相同触发事件。分类权重只是长期参考。不要只改金额、职业或一级分类。历史里有未验证的高价值问题时也可找真实买家来验证或推翻。':'严格围绕发起人指定问题，不因历史分布而替换客户或条件。',
    '首轮关键词贴近该客群自己描述取舍的用语，结合具体触发事件和行为，找当事人经历、访谈、真实问答或交易后续。避开近期已搜关键词和重复拍卖报道。也可检索心理学、商务社交、个人品牌、企业经营等研究，按共同心理机制选择领域，避免连续使用同一行业。旧题只供寻找证据和反例，不要换个说法把旧题当新题。',
    '不要搜索创意或广告文案。',
    requested||r.channels.length?'每一轮都遵守指定的问题和来源，优先寻找独立依据和反例。':'多轮研究购买动机时，查到靓号案例后主动检索与该决策相关的跨行业消费行为或反例；若只有跨领域资料则补查靓号买家行为。查找反对、放弃、没有换号的理由。围绕同一个决策问题转换角度，避免仅换同义词。'
  ].join('')
  return {
    instruction,planning,auto,requested,
    selection:'按本次客群优先选择购买或放弃的经历、买家访谈、公开交易、商务社交和消费心理实证。优先可验证已有判断的新经历，不要重复阅读同一事件的转载。跨行业内容不需要出现手机号码。不要按金额从高到低选网页。'+
      (requested?'按指定服务问题寻找原始问答与办理依据。':'跳过号码吉凶、数字能量、测算财运等页面。跳过一般套餐办理和运营商服务条款，除非直接阻碍大额交易。'),
    angles:auto?priorities.map(v=>[v.name,v.weight+'%',v.runs+' 次']):undefined,
    references,recent:auto?recent:undefined
  }
}
