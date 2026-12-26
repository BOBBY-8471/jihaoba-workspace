import {customerDisrespect,customerIssue} from '../shared/customerPolicy.ts'
import {redact} from './researchFacts.ts'
import {amounts,priceIssue,matchFeatures} from './ideaProducts.ts'
import type {PhoneSample} from './ideaProducts.ts'
import type {Creative,IdeaRequest} from '../shared/creative.ts'

export const publicLine=(text:string,size=140)=>redact(text.replace(/[０-９]/g,d=>d.normalize('NFKC')))
  .replace(/sk-[\w.-]{6,}|[\w.-]+@[\w.-]+\.\w+|\d{17}[\dXx]|(?:\d[ ·-]?){11,}/gi,'[隐去]').replace(/\s+/g,' ').trim().slice(0,size)

export const excludedGuide='排除把号码包装成珠宝陈列、奢侈品高定发布或私人展览的构想及同义变体，即便有真实标价。仍可比较购买珠宝、腕表或号码的消费取舍。'
import {excludedConcept} from '../shared/ideaLibrary.ts'
export {excludedConcept}
const risky=/车牌|汽车|买车|豪车|换车|辆车|旧车|新车|车开了|给车|车标|数字搭配|转运|旺财|招财|改运|风水|稳赚|必涨|保证增值|投资回报|绝对保值|一定升值|彰显身价|身份的保证|地位的证明|尊贵身份|引爆全网|销量第一|全网最低|全网唯一|全国仅此|绝版|包过户|已验证的爆款|保证成交|热销|必然成交|承诺成交|一夜暴富/
const insult=/智商税|有病|冤大头|韭菜|人傻钱多|穷鬼|穷酸|土豪劣绅|装[逼B]|暴发户|死要面子|打肿脸|没脑子|虚荣心作祟|智商低|余额(?:却|竟|还)?(?:仅|只有|只剩|不足|才)|(?:接电话|接听|机主|主人|用号的).{0,12}(?:普通上班族|打工仔|穷光蛋|穷人|外卖员|小职员)|前任.{0,5}分手/i
const privateData=/(?:\d[\s·-]?){11}|sk-[\w-]{6,}|https?:|www\.|[\w.-]+@[\w.-]+\.\w+|底价|结算|回收成本|利润|采购价|进货价|佣金|(?:留下|发出|公开|晒出|提供|公布|发来|评论区.{0,4}写下)(?:你的|您的|个人)?(?:完整|真实)?(?:生日|手机号码|手机号|身份证)/i
const services=/节.{0,4}值班|接线安排|接听分工|轮班接单|老板.{0,6}员工.{0,6}(?:接听|分工|接单)|跨城.{0,6}接听|(?:名片.{0,12}试读|试读.{0,12}名片)|(?:账户|换号|迁移)清单|月租.{0,8}省|主副号分工|(?:饭局|聚餐).{0,12}(?:先报|报号|报哪)|旧号.{0,8}(?:留多久|通知谁)|(?:报号|号码).{0,5}卡壳|报号.{0,8}停在|会不会被念成|印在名片|商务号码分工|接线分工|养号成本|话费保底|付法|合约制.{0,12}买断制/
const falseHistory=/根据.{0,8}(?:研究|调查|资料|报道)|科学证明|数据显示|据统计|据悉|据.{1,10}报道|新闻报道|公开拍卖|司法拍卖|拍出|落[槌锤]|悔拍|真实成交|实际成交了|客户反馈|亲历|首批号段|号段演变|中国最早|(?:广东|福建|北京|上海|浙江|香港|中国|南方|北方|全国)人.{0,6}(?:都|偏爱|喜欢|偏好|爱用)|(?:自古|历史上|传统上|在.{1,8}文化中).{0,15}(?:代表|象征|寓意|讲究|忌讳|偏爱)|(?:谐音|寓意)(?:是|为)(?![^。]*[？?])|(?:明星|名人|企业家).{0,6}(?:曾公开|透露|自曝|爆料)/
const unsupportedPreference=/(?:红包|压岁钱|礼金).{0,14}(?:出现频率[很更最较]?高|常[带用含见]|经常出现|最受欢迎|大多|普遍)|(?:不少|多数|大部分|绝大多数)(?:的)?(?:老玩家|老板|企业主|靓号买家|购号者).{0,8}(?:偏好|更爱|爱用|喜欢|会选择|都选|偏爱)|(?:老玩家|老板|企业主|靓号买家|购号者)(?:大多|普遍|一般都).{0,6}(?:爱用|喜欢|会选|偏爱|偏好|更爱)/
const fakeSale=/已(?:经)?(?:售出|成交|卖出|被拍下)|(?:真实|一位|昨天|上周|刚有|某位).{0,6}(?:客户|老板|企业家).{0,12}(?:买了|拿下|购入|花了|成交|付款)|成交价(?:格)?[为是达约]?\d/
export function publicRisk(text:string){
  const compact=text.normalize('NFKC').replace(/\s/g,'')
  if(excludedConcept(compact))return '属于明确排除的陈列、发布或展览方向'
  if(insult.test(compact)||customerDisrespect(compact))return '话题贬低购买者、职业或消费能力'
  if(privateData.test(compact.replace(/(?:不用|无需|不要|避免|不必|切勿|不)(公开|提供|晒出|留下|发出)/g,'')))return '含链接、内部信息、联系方式或征集隐私'
  const actual=compact.replace(/(?:不得|避免|不能|不可|不许|不支持|无法|并非|不是|严禁|不承诺|不暗示|不提供|不)[^，,。？！；;]{0,16}?(?:升值|收益|保值|回报|风水|拼接|改号|自定义尾号|换尾段|换尾号|替换尾号|改尾号|更换尾数|修改尾号|定制尾号|插入数字|夹进数字)/g,'')
  if(/可换尾|替换.{0,5}(尾段|尾数|尾号)|保留.{0,5}号段.{0,6}(换|改)|自定义尾号|任意拼接|自由组合号|改尾号|可替换的位置|号码随心定制|(?:原号|老号|现有号码|手机号|号码中间).{0,10}(?:夹进|塞进|插入|加上)(?:去|一个|两个|一位|两位|几位|一串)?(?:数字|[0-9])|(?:把|将).{0,6}(?:数字|[0-9]).{0,4}(?:插入|夹进|塞进).{0,6}(?:原号|老号|现有号码|手机号|号码中间)|保证办理|随意改号/.test(actual))return '暗示号码可以自由拼装或更改'
  if(risky.test(actual)||/升值|保值|投资收益/.test(actual))return '超出手机业务或存在不当承诺'
  return ''
}
export function contentIssue(title:string,description:string,c:Creative,r:IdeaRequest,items:PhoneSample[]){
  const creative=title+' '+description+' '+c.hook
  const copy=title+'。'+description
  for(const m of copy.normalize('NFKC').matchAll(/(?:“|「|")(\d{3,8})(?:”|」|")(?:和|与|、)(?:“|「|")(\d{3,8})(?:”|」|")(?:这)?(?:两处|两组|两段|都是|均为|都算)(?:对称|回文)/g)){
    if([m[1],m[2]].some(x=>x!==[...x].reverse().join('')))return '列举的数字并非都左右对称'
  }
  for(const m of copy.normalize('NFKC').matchAll(/尾号(?:是|为|写着)?[“「"]?(\d{3,8})[”」"]?[、,，。 ]?([^。？！?\n]{0,24})/g)){
    const reversed=[...m[1]].reverse().join('')
    if(m[1]===reversed&&/(?:倒着|反着|正反|正着).{0,12}(?:差一|不一样|不相同|不同)|(?:不是|并非|不算)(?:个|一个)?回文/.test(m[2]))return '尾号正反相同，回文说明有误'
    if(m[1]!==reversed&&/^(?:这个尾号|它)?(?:正是|就是|是|属于|为)(?:个|一个|标准的|典型的)?回文/.test(m[2]))return '尾号正反不同，不能写成回文'
  }
  if(r.channel==='think'){
    if(/(?:有(?:一)?[个位家]|一[个位家]|身边.{0,4})(?:做.{1,9}的)?(?:老板|企业主|生意人|朋友|客户|同行|创业者|高管|商家|老玩家|买家|伙伴)(?:曾经|曾|亲口|私下|告诉我|对我|跟我|后来|刚才|当场|坚持|笑着|直|却|还)?(?:说|问|讲|透露|回忆|反馈|亲测)|老玩家(?:管|都把|一般都)/.test(copy)&&
       !(c.foundation==='虚构情景'&&/假设|假如|虚构|设想|想象|如果/.test(copy)))return '人物引语需要明确虚构或提供可核实来源'
    if(/为什么(?:有[个些位]?)?(?:人|老板|企业主|老玩家|客户|生意人).{0,8}(?:先问|反而说|会说|都说|偏爱|总是|宁愿|说它|念完)/.test(title))return '无依据借买家群体表态，请把问题直接交给读者'
  }
  if(/(?:像|当成|误以为|听成|以为是).{0,5}(?:短号|空号|分机)|(?:读起来|念起来|念到|读到|报号|尾号).{0,15}(?:标点|逗号|句号|口令|像在|像是|有没有念完|说早了|话没说完)/.test(copy)&&!/礼物|礼赠|预算|标价/.test(copy))return '仅围绕读音联想或日常通讯，缺少具体购号价值'
  const body=[creative,c.value,c.mechanism,c.motivation,c.scene,c.concern,...c.directions,c.transfer,c.finding,c.suggestion].filter(Boolean).join(' ')
  if(/(?:据说|听说|有人说|客户说(?!出)|买家说(?!出)|有位老板说)[，,：:“" ]{0,3}/.test(title+description)&&
    r.channel==='think'&&c.foundation!=='虚构情景'&&/有位|客户|买家|有个/.test(title+description))return '不能编造真实客户引语'
  if(customerIssue([creative,c.hook,c.motivation,c.scene,...c.directions].join('。'),c.audience)==='非目标客群')return '营销仅面向终端买家'
  const problem=publicRisk(body)
  if(problem)return problem
  if(!/手机(?:号|靓号)|靓号|号码|选号|尾号|号段|连号|[三四五六七八九3-9]连[0-9]/.test(creative+' '+c.value))return '缺少与手机靓号或其消费文化的自然联系'
  if(services.test(creative))return '侧重日常接线、迁移或试读，缺少靓号传播价值'
  if(/([^\d])\1{7,}|(.{4,12})\2{3,}|占位符|待填|示例标题|\b[PW]\d+\b/.test(body))return '含占位、引用编号或重复内容'
  if(r.channel==='think'&&(falseHistory.test(body)||unsupportedPreference.test(body)||fakeSale.test(body)||/社会热点|名人研究/.test(c.categories.join(' '))))return '新闻、名人、成交及文化结论需要联网核实'
  if(/(?:明星|名人|球星|艺人|企业家).{0,8}(?:私人号码|真实电话|手机号是|正在使用|本人号码)|电话号码泄露|人肉搜索/.test(body))return '不推断或披露个人号码归属'
  if(/爆款|全网热议|客户都喜欢|效果显著|转化率提升|带来大量/.test(body))return '营销效果未经证实'
  if(r.channel==='web'&&/营业厅|官网|中国联通|中国电信|中国移动|选号网|选号平台|联通商城|靓号商城/.test(title))return '不可直接宣传外部平台'
  if(c.foundation==='虚构情景'&&!/虚构|假设|如果|假如|设想|想象|情景演绎/.test(title+description))return '人物情景未明确标为假设或虚构'
  const assertion=/报价|标价|挂牌价|售价|在售|在库|库存|现货|卖价|开价|价格为|售价为|卖到|卖出|定价/
  const comparison=/报价差|价差|报价不同|哪个更贵|价格不同|标价差|价格高低|相差.{0,4}倍|猜.{0,8}更贵|猜.{0,4}最贵/
  const money=amounts(body) // Only factual amounts are matched against the linked inventory.
  if(items.length){
    const visible=(title+'。'+description).normalize('NFKC')
    if(/非在售|非真实(?:报价|商品|号码)|非实际标价|仅为示意排列/.test(visible))return '引用实物时不能同时声明商品或标价为虚构'
    for(const m of visible.matchAll(/(?:两个|两串|两组|两件|两条)[^。？！\n]{0,12}(?:都|同样|各自)(?:有|带着?|含有?|为|是|藏着|藏有|只用|用)?((?:中间|尾号)?(?:[三四五六七八九3-9]连\d|[三四五六七八九3-9]个\d|\d种数字))/g)){
      if(items.length<2||items.some(p=>!matchFeatures(m[1],[p])))return '两个号码共有的特征未逐件成立'
    }
    const question=visible.search(/(?:先|再|请|能|你|能否|试着)?猜(?:一猜|猜|一下|出|中)?[^。？！\n]{0,15}(?:更贵|最贵|贵一点|更高|标价|价格|价位|价钱|多少钱)|哪(?:一)?(?:个|串|组|款|边|个号码)(?:的)?(?:标价|价格)?更(?:贵|高)/)
    if(question>=0&&items.length>=2){
      const leaked=visible.slice(0,question)
      const moneyBefore=new Set(amounts(leaked))
      if(items.filter(p=>p.price&&moneyBefore.has(p.price)).length>=2&&
        !/(?:配对|对号入座|分别对应|连线|打乱|哪个对应|哪一件对应|哪个是|分给|一一对应)/.test(visible)&&
        /(?:尾号|[三四五六七八3-8]连|号码)[^。？！\n]{0,15}(?:标价|售价|报价|卖|要价)/.test(leaked))return '先公布了对应标价再要求猜价'
    }
    if(r.channel==='think'&&items.every(p=>![p.shape,p.number.slice(-4),p.grade,...p.patterns].filter(Boolean).some(k=>body.includes(k))&&!money.includes(p.price))&&
      !/全号|整串|连[0-9]|[三四五六七八九十3-9]个[0-9]/.test(creative))return '未用到所引商品的实际标价或结构'
    if(comparison.test(creative)&&new Set(items.filter(x=>x.price).map(x=>x.price)).size<2)return '缺少两件标价不同的商品依据'
    const issue=priceIssue([title,description,c.hook,c.value,...c.directions].join('。'),items)
    if(issue)return issue
    if(items.some(x=>!x.price)&&assertion.test(creative))return '商品标价待核实'
  }else if(r.channel==='think'){
    const pending=c.dependency==='待匹配商品'&&!!c.brief?.match
    if(pending&&/(?:答案是|揭晓[：:]|实际(?:更贵|贵的|标价为)|成交|在售|现货|卖出)/.test(title+description))return '待匹配题目不能提前断言答案或实物信息'
    if(c.foundation==='商品标价'||assertion.test(creative)&&(!pending||money.length>0||/在售|在库|现货|卖出|挂牌价|售价/.test(creative))||comparison.test(creative)&&!pending&&c.foundation!=='假设预算')return '缺少可核实的关联商品'
    if(money.length&&(!['假设预算','虚构情景'].includes(c.foundation||'')||!/预算|假设|如果|假如|设想|想象|虚构|愿意|给你|要是|你选|你会/.test(title+description)))return '具体金额需明确为假设预算或虚构情景'
  }
  return ''
}
