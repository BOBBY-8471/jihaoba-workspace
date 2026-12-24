import { DAY, dayKey, categories, yuan } from './model.ts'
import type { Asset, Work } from './model.ts'

export const carriers=['中国移动','中国联通','中国电信','中国广电','其他运营商']
export const carrierColor=['#038677','#cc4654','#2468cb','#8755c3','#737c8c']
export const carrierShort=(c:string)=>c==='其他运营商'?'其他':c.replace(/^中国/,'')||'未填写'
export function normalizeCarrier(input:string) {
  const name=input.trim()
  return carriers.find(c=>c===name||carrierShort(c)===name)||name
}
export function city(region:string){
  const clean=region.trim()
  return (clean.split(/[\s·•/、，,>|-]+|省|自治区/).filter(Boolean).at(-1)||'')
    .replace(/^(广东|福建|湖南|浙江|河南|湖北|河北|山东|山西|四川|江西|江苏|安徽|辽宁|陕西|云南|广西|贵州|甘肃|海南|吉林|青海|黑龙江)(?=.{2,})/,'').replace(/市$/,'')
}
export const rentLabel=(a:Pick<Asset,'rent'|'rentKnown'>)=>a.rentKnown===false?'未填写':'¥'+yuan(a.rent)+'/月'
export const grade=(a:Pick<Asset,'category'>)=>categories.product.includes(a.category)?a.category:'待确认'
export const tailOf=(a:Pick<Asset,'title'>)=>a.title.slice(-4)
export const linkedIds=(w:Pick<Work,'sources'|'productIds'>)=>[...new Set([...w.sources,...w.productIds||[]])]
export const daysSince=(time:number,now:number)=>time?Math.max(0,Math.round((Date.parse(dayKey(now))-Date.parse(dayKey(time)))/DAY)):Infinity
export const lastLabel=(days:number)=>!Number.isFinite(days)?'从未推广':days===0?'今天':days===1?'昨天':days+' 天前'
export function timeScore(days:number) {
  return days>=30?100:days>=21?90:days>=14?65:days>=7?40:days>=3?20:5
}
export function priority(score:number) {
  return score>=90?['重点推广','#de4844']:score>=75?['优先推广','#ed8119']:score>=50?['正常推广','#b88a12']:score>=25?['近期已推广','#07966e']:['低优先级','#87909d']
}
export function features(number:string){
  const tail=number.slice(-4)
  if(!/^\d{4}$/.test(tail))return []
  const names=[]
  if(/^(\d)\1{3}$/.test(tail))names.push('四连')
  else if(/(\d)\1{2}/.test(tail))names.push('三连')
  else if(/^(\d)\1(\d)\2$/.test(tail))names.push('双对')
  else if(/^(\d\d)\1$/.test(tail))names.push('交叉')
  if('01234567890'.includes(tail)||'9876543210'.includes(tail))names.push('顺子')
  if(tail===tail.split('').reverse().join('')&&!names.includes('四连'))names.push('回文')
  if(['1314','0520','5200','5201'].includes(tail))names.push('纪念')
  if(['1688','6688','8888','6666','8866','6868'].includes(tail))names.push('数字寓意')
  if(tail==='8848')names.push('数字联想')
  return names.length?names:['分段记忆']
}
export type Promotion={
  score:number|null; days:number; last:number; pending:number; images:number; videos:number; reasons:string[]; points:number[]
  national:number; local:number; coverage:number; combination:number
}
type Group={stock:Set<string>;covered:Set<string>;posts:Set<string>}
const dimensionKeys=(a:Pick<Asset,'title'|'carrier'|'region'>)=>{
  const t=tailOf(a), local=city(a.region)+'|'+t, c=normalizeCarrier(a.carrier)
  return [t,local,c,local+'|'+c]
}
// 近 21 个北京时间自然日。同一篇对比内容在同类中只计一次曝光，覆盖每个关联商品。
export function promotionIndex(assets:Asset[],works:Work[],now:number){
  const all=assets.filter(a=>a.kind==='product')
  const byId=new Map(all.map(a=>[a.id,a]))
  const groups=Array.from({length:4},()=>new Map<string,Group>())
  const get=(dim:number,key:string)=>{
    const map=groups[dim]
    if(!map.has(key))map.set(key,{stock:new Set(),covered:new Set(),posts:new Set()})
    return map.get(key)!
  }
  for(const a of all)if(a.state==='active')dimensionKeys(a).forEach((key,i)=>get(i,key).stock.add(a.id))
  const published=new Map<string,number>()
  const pending=new Map<string,{images:number;videos:number}>()
  for(const w of works){
    for(const id of linkedIds(w)){
      const a=byId.get(id)
      if(!a)continue
      if(w.status==='published'&&w.publishedAt>0&&w.publishedAt<=now){
        published.set(id,Math.max(w.publishedAt,published.get(id)||0))
        if(daysSince(w.publishedAt,now)>=21)continue
        const facts=w.productFacts?.find(x=>x.id===id)||a
        dimensionKeys(facts).forEach((key,i)=>{
          const g=get(i,key)
          g.posts.add(w.id)
          if(g.stock.has(id))g.covered.add(id)
        })
      }else if(['open','held','editing','review'].includes(w.status)){
        const p=pending.get(id)||{images:0,videos:0}
        if(w.format==='image')p.images++
        else p.videos++
        pending.set(id,p)
      }
    }
  }
  const result=new Map<string,Promotion>()
  for(const a of all){
    const last=published.get(a.id)||0,days=daysSince(last,now)
    const {images,videos}=pending.get(a.id)||{images:0,videos:0}
    const count=images+videos
    const [n,l,c,combo]=dimensionKeys(a).map((key,i)=>get(i,key))
    const coverage=c.covered.size/Math.max(1,c.stock.size)
    const exposure=(g:Group)=>Math.max(0,1-g.posts.size/Math.max(1,g.stock.size))
    const points=[timeScore(days)*.45,exposure(n)*20,exposure(l)*15,
      a.carrier?(1-coverage)*6+exposure(combo)*4:5,Math.max(0,10-count*2)]
    const score=a.state==='active'?Math.round(points.reduce((s,v)=>s+v,0)):null
    const reasons=[
      !last?'该商品还没有成功发布记录。':(days?days+' 天前':'今天')+'成功发布，'+(days>=21?'已满 21 天。':'距下次轮换还有 '+(21-days)+' 天。'),
      '全国尾号 '+tailOf(a)+' 在库 '+n.stock.size+' 件，近 21 天发布 '+n.posts.size+' 次。',
      (city(a.region)||'未填城市')+'同尾号在库 '+l.stock.size+' 件，近 21 天发布 '+l.posts.size+' 次。',
      a.carrier?a.carrier+'覆盖 '+c.covered.size+' / '+c.stock.size+' 件（'+Math.round(coverage*100)+'%），本地同尾号该运营商发布 '+combo.posts.size+' 次。':'运营商未填写，覆盖项取中间值。',
      count?'已有 '+images+' 条图文、'+videos+' 条视频待发布，建议优先处理关联作品。':'当前没有待发布作品。'
    ]
    result.set(a.id,{score,days,last,pending:count,images,videos,reasons,points,national:n.posts.size,local:l.posts.size,coverage,combination:combo.posts.size})
  }
  return result
}

