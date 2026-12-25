import { DAY, dayKey, categories, yuan } from './model.ts'
import type { Asset, Work } from './model.ts'
import { analyzeNumber, locationParts } from './phone.ts'

export const carriers=['中国移动','中国联通','中国电信','中国广电','其他运营商']
export const carrierColor=['#038677','#cc4654','#2468cb','#8755c3','#737c8c']
export const carrierShort=(c:string)=>c==='其他运营商'?'其他':c.replace(/^中国/,'')||'待核实'
export function normalizeCarrier(input:string) {
  const name=input.trim()
  return carriers.find(c=>c===name||carrierShort(c)===name)||name
}
export function city(region:string){
  return locationParts(region).city
}
export const rentLabel=(a:Pick<Asset,'rent'|'rentKnown'|'tariffText'>)=>a.rentKnown===false?a.tariffText||'未填写':'¥'+yuan(a.rent)+'/月'
export const grade=(a:Pick<Asset,'category'>)=>categories.product.includes(a.category)?a.category:'待确认'
export const tailOf=(a:Pick<Asset,'title'>)=>a.title.slice(-4)
export const linkedIds=(w:Pick<Work,'sources'|'productIds'>)=>[...new Set([...w.sources,...w.productIds||[]])]
export const daysSince=(time:number,now:number)=>time?Math.max(0,Math.round((Date.parse(dayKey(now))-Date.parse(dayKey(time)))/DAY)):Infinity
export const lastLabel=(days:number)=>!Number.isFinite(days)?'从未推广':days===0?'今天':days===1?'昨天':days+' 天前'
export const overdueDays=21
export const promotionTone=(days:number)=>!Number.isFinite(days)?'never':days>=overdueDays?'overdue':days>=14?'orange':days>=7?'amber':'recent'
export function wasPublished(w:Pick<Work,'status'|'publishedAt'>,now:number){
  return w.status==='published'&&w.publishedAt>0&&w.publishedAt<=now
}
export function features(number:string){
  const tail=number.slice(-4)
  if(!/^\d{4}$/.test(tail))return []
  const names=[]
  const info=analyzeNumber(number)
  if(/^(\d)\1{3}$/.test(tail))names.push(info.primary)
  else if(/(\d)\1{2}/.test(tail))names.push('三连')
  else if(/^(\d)\1(\d)\2$/.test(tail))names.push('双对')
  else if(/^(\d\d)\1$/.test(tail))names.push('交叉')
  if('01234567890'.includes(tail)||'9876543210'.includes(tail))names.push('顺子')
  if(tail===tail.split('').reverse().join('')&&!names.includes('四连'))names.push('回文')
  if(['1314','0520','5200','5201'].includes(tail))names.push('纪念')
  if(['1688','6688','8888','6666','8866','6868'].includes(tail))names.push('数字寓意')
  if(tail==='8848')names.push('数字联想')
  return [...new Set([...names,...info.patterns.map(p=>p.name).filter(n=>n!=='分段记忆'||!names.length)])]
}
export type PromotionHistory={last:number;days:number;pending:number;images:number;videos:number}

// Each published work counts once per linked product, even when a product
// appears in both sources and productIds. Pending work never resets the clock.
export function promotionHistory(assets:Asset[],works:Work[],now:number){
  const result=new Map<string,PromotionHistory>()
  for(const a of assets)if(a.kind==='product'){
    result.set(a.id,{last:0,days:Infinity,pending:0,images:0,videos:0})
  }
  for(const w of works){
    const published=wasPublished(w,now)
    if(!published&&!['open','held','editing','review'].includes(w.status))continue
    for(const id of linkedIds(w)){
      const item=result.get(id)
      if(!item)continue
      if(published)item.last=Math.max(item.last,w.publishedAt)
      else{
        item.pending++
        if(w.format==='image')item.images++
        else item.videos++
      }
    }
  }
  for(const item of result.values())item.days=daysSince(item.last,now)
  return result
}
