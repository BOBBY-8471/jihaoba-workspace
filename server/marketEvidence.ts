import {marketTitle} from '../shared/market.ts'
import type {Confidence,DiscoveryPath,EvidenceType,MarketFields,MarketPoint,MarketSource} from '../shared/market.ts'
import {redact} from './researchFacts.ts'

export const plain=(s:string,len=400)=>redact(s).replace(/sk-[\w-]{6,}|[\w.-]+@[\w.-]+\.\w+|\d{17}[\dXx]/gi,'[隐去]').replace(/\s+/g,' ').trim().slice(0,len)
const key=(s:string)=>s.toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}]/gu,'')
const groupKey=(s:string)=>key(s).replace(/手机靓号|手机号码?|的|市场需求|需求点|需求|客户|用户/g,'')
  .replace(/([四五六七八4-8])连号?/g,(_,n:string)=>(Number(n)||'零一二三四五六七八'.indexOf(n))+'a')
// Swapping the number grade or wording alone is not a new decision.
const scenarioKey=(title:string)=>groupKey(marketTitle(title)).replace(/[4-8]a号?/g,'连号')
  .replace(/(?:另办|新办|再办|加办|再买)/g,'另办')
  .replace(/更稳妥|更合适|更划算|更好|自己|直接|先|到底|究竟|应该|该/g,'')
function similarity(a:string,b:string){
  if(!a||!b)return 0
  if(a===b)return 1
  if(Math.min(a.length,b.length)<5)return 0
  const grams=(s:string)=>new Set(Array.from({length:s.length-1},(_,i)=>s.slice(i,i+2)))
  const x=grams(a),y=grams(b)
  return 2*[...x].filter(g=>y.has(g)).length/(x.size+y.size)
}
export function sameDecision(a:MarketFields&{aliases?:string[]},b:MarketFields){
  const title=key(marketTitle(b.title)),scenario=scenarioKey(b.title)
  return [a.title,...a.aliases||[]].some(t=>key(marketTitle(t))===title||
    !!scenario&&scenarioKey(t)===scenario&&scenario.length>=6)
}
function numericFacts(text:string){
  return (text.replace(/(\d)[,，](?=\d{3}(?!\d))/g,'$1').match(/\d+(?:\.\d+)?\s*(?:[%％]|万[人次]|[万千]元?|元|倍|轮|人竞拍)|[一二三四五六七八九十百两]+[万千](?!人|家|个|名|条|户|次)(?:多)?元?/g)||[])
    .map(v=>v.replace(/\s/g,'').replace('％','%').replace(/([万千])元$/,'$1'))
}
export function unsupported(text:string,sources:MarketSource[]){
  const facts=new Set(sources.flatMap(s=>numericFacts(s.quote)))
  return numericFacts(text).some(v=>!facts.has(v))||
    /保证升值|稳赚|保值增值|搜索暴涨|全网爆火|改变(?:运势|财运)|必然升值|稳赚不赔/.test(text)
}
export function verifiedAttributes(fields:MarketFields,sources:MarketSource[]){
  const phone=sources.filter(s=>!s.crossIndustry),text=phone.map(s=>s.quote).join(' ')
  if(!phone.some(s=>s.type==='直接需求'&&s.relation!=='部分支持'&&/(?:预算|能出|求购|想花|打算花|价位在).{0,10}[\d一二三四五六七八九十两]+(?:[.,，]\d+)?\s*(?:万|千|元|[wW])/.test(s.quote)&&
    !/(?:每月|月租|月费|低消|最低消费|套餐费).{0,5}预算|预算.{0,5}(?:每月|月租|月费|低消|最低消费|套餐费)/.test(s.quote)))fields.band=''
  if(!text.includes(fields.region.replace(/[市省]$/,'')))fields.region=''
  fields.carriers=[...new Set(fields.carriers.filter(c=>text.includes(c)))]
  fields.levels=[...new Set(fields.levels.filter(l=>text.toUpperCase().includes(l)||l!=='个性号码'&&new RegExp('['+l[0]+'零一二三四五六七八'[Number(l[0])]+']连').test(text)))]
}

export function headingOnly(source:MarketSource){
  const quote=key(source.quote),title=key(source.title)
  return !!quote&&(title===quote||quote.length>=8&&title.startsWith(quote))
}
// Classify the publisher separately from the event described in an article.
export function webChannel(url:string,channel:string){
  const host=new URL(url).hostname
  if(/(?:^|\.)miit\.gov\.cn$/.test(host))return '监管部门官网'
  if(/(?:^|\.)(?:10086\.cn|10010\.com|189\.cn|10099\.com\.cn)$/.test(host))return '运营商官网'
  if(/^(?:news|finance|economy|tech)\.|(?:^|\.)(?:ycwb\.com|xinhuanet\.com|people\.com\.cn|thepaper\.cn|chinanews\.com\.cn)$/.test(host))return '新闻媒体'
  return channel
}
export function matchMarket(existing:MarketPoint[],next:MarketFields&Partial<Pick<MarketPoint,'origin'>>,preferred=''){
  const goal=groupKey(next.title)
  const ranked=existing.filter(p=>p.origin!=='演示示例'&&!p.archived).map(p=>{
    if(sameDecision(p,next))return {p,score:1}
    const title=similarity(groupKey(p.title),goal),body=similarity(groupKey(p.need),groupKey(next.need))
    const sameTopic=p.category===next.category&&!!p.topic&&p.topic===next.topic
    const suggested=p.id===preferred
    const same=title>=.87||sameTopic&&body>=.8||suggested&&(title>.48||body>.5||sameTopic&&(title>.26||body>.3||similarity(key(p.scene),key(next.scene))>.55))
    return {p,score:same?.4+.35*title+.24*body:0}
  })
  return ranked.sort((a,b)=>b.score-a.score).find(v=>v.score>0)?.p
}

export function reviewWebSource(source:MarketSource):MarketSource{
  if(!source.jobId||source.type!=='直接需求')return source
  // “我碰到过一个创业者” is the writer's account, not that entrepreneur speaking.
  const retold=/我[^。！？]{0,24}(?:碰到|见过|遇到|听说|听过|认识|接触过)(?:过)?(?:一|个|有|几|不少|很多)[^。！？]{0,18}(?:老板|企业主|创业者|商人|客户|同行|负责人|经营者|买家|朋友|从业者)|我(?:的)?(?:一位|一个|有个|有位)(?:朋友|同行|客户|老板)/.test(source.quote)
  if(!retold&&!/号码吉凶|测吉凶|数字能量学|手机号旺事业/.test(source.title))return source
  return {...source,type:'间接需求',reason:'文章转述或评论，不能作为购号人亲述。'+source.reason}
}
export function reviewedPoint(p:MarketPoint):MarketPoint{
  if(p.archived)return p
  const sources=p.sources.map(reviewWebSource)
  if(sources.every((s,i)=>s===p.sources[i]))return p
  return {...p,sources,...discover(sources,p.discovery,p)}
}

function publisher(source:MarketSource){
  if(!source.url)return key(source.title)
  const parts=new URL(source.url).hostname.split('.')
  return parts.slice(/\.(?:com|org|gov|net)\.cn$/.test(new URL(source.url).hostname)?-3:-2).join('.')
}
export function combineSources(a:MarketSource[],b:MarketSource[]){
  const result=[...a]
  for(const src of b){
    const text=key(src.quote)
    const repeated=result.some(s=>(s.url&&s.url===src.url&&key(s.quote)===text)||
      (text&&similarity(key(s.quote),text)>.86)||(!text&&!s.quote&&s.title===src.title&&s.url===src.url))
    if(!repeated)result.push(src)
  }
  return result
}
// A new URL alone does not establish a second independent buyer or event.
export function assess(sources:MarketSource[]):{confidence:Confidence;type:EvidenceType}{
  const originals:MarketSource[]=[]
  for(const source of sources){
    if(!source.quote||source.crossIndustry||source.relation==='部分支持'||source.type==='潜在需求')continue
    if(originals.some(s=>similarity(key(s.quote),key(source.quote))>.78||
      s.url&&source.url&&similarity(key(s.title),key(source.title))>.87))continue
    originals.push(source)
  }
  const direct=originals.filter(s=>s.type==='直接需求')
  const type=direct.length?'直接需求':originals.some(s=>s.type==='间接需求')?'间接需求':originals.length?'事件驱动需求':'潜在需求'
  const high=direct.some(s=>!s.jobId&&s.channel==='企业真实咨询')||new Set(direct.map(publisher)).size>=2
  // Multiple reports of an auction describe an event, not multiple customers.
  const independent=new Set(originals.map(s=>s.type==='事件驱动需求'?'event':publisher(s)))
  const confidence=high?'高':direct.length||independent.size>=2?'中':originals.length?'低':'待验证'
  return {type,confidence}
}
// Losing a bid establishes the budget limit, but not a willingness to pay more next time.
const extraSpend=/加价|加钱|溢价|多(?:花|出|付|给|掏)|加(?:点|些)?预算|(?:提高|增加|追加|上调|放宽)(?:了)?预算|预算(?:提高|增加|上调|追加|翻倍|从.{1,12}到)/
export function discover(sources:MarketSource[],path?:DiscoveryPath,claim?:Pick<MarketFields,'title'|'need'>):Pick<MarketPoint,'confidence'|'type'|'discovery'>{
  const relevant=claim&&extraSpend.test(claim.title+' '+claim.need)?sources.filter(s=>extraSpend.test(s.quote)):sources
  const observed=relevant.some(s=>!s.crossIndustry&&s.relation!=='部分支持'&&!!s.quote&&(s.type==='直接需求'||s.type==='事件驱动需求'))
  if(!observed||path==='潜在推理')return {discovery:'潜在推理',type:'潜在需求',confidence:'待验证'}
  return {...assess(relevant),discovery:'直接发现'}
}
export function joinPoint(base:MarketPoint,extra:MarketPoint,now:number,manual=false):MarketPoint{
  const sources=combineSources(base.sources,extra.sources)
  const unique=<T>(list:T[])=>[...new Set(list)]
  const keep=base.adjusted||manual&&base.ratings.length>0
  const best=keep||!extra.ratings.length?base:extra
  const path=[base,extra].some(p=>p.discovery==='直接发现')?'直接发现':'潜在推理'
  const merged:MarketPoint={...base,...discover(sources,path,base),sources,
    ratings:best.ratings,adjusted:best.adjusted,scoring:best.scoring,
    ...!base.previousRatings?.length&&extra.previousRatings?.length?{previousRatings:extra.previousRatings,previousAdjusted:extra.previousAdjusted}:{},
    starredBy:unique([...base.starredBy,...extra.starredBy]),jobIds:unique([...base.jobIds,...extra.jobIds]),
    aliases:unique([...base.aliases,...extra.aliases,extra.title]).filter(v=>v!==base.title),
    updatedAt:Math.max(now,base.updatedAt+1)}
  if(!base.decision&&extra.decision)merged.decisionQuestion=extra.decisionQuestion
  for(const f of ['audience','voice','scene','need','pain','cause','fit','decision','next','region'] as const)if(!merged[f])merged[f]=extra[f]
  if(!merged.stage)merged.stage=extra.stage
  if(!merged.band)merged.band=extra.band
  merged.levels=unique([...base.levels,...extra.levels])
  merged.carriers=unique([...base.carriers,...extra.carriers])
  return merged
}
