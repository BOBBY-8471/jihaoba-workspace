import {bandNames,priceBand} from './catalog.ts'
import type {Asset} from './model.ts'
import {analyzeNumber} from './phone.ts'

type Product=Pick<Asset,'price'|'title'>
export const buyerTiers=['不限定资产层级','富裕客群','富裕及高净值客群','高净值客群','高净值及超高净值客群','超高净值客群','跨层级客群','资料不足'] as const
export type BuyerFit={tier:typeof buyerTiers[number];basis:string;source:'research'|'reference'}
const largeBudget=(fen:number)=>fen>=1_000_000_000?'千万元级或以上':fen>=200_000_000?'数百万元级':'百万元级'

// Use the same six groups as the catalogue. Within its open-ended top group
// describe the order of magnitude without sending an individual quote.
export function researchPriceLabel(fen:number){
  if(!Number.isFinite(fen)||fen<=0)return '标价待核'
  const band=priceBand(fen),label=bandNames[band]
  if(band!==bandNames.length-1)return label
  return label+'（'+largeBudget(fen)+'）'
}

// A conservative local reading of the product for reports without this field.
// No customer record, grade, owner, occupation or marketing priority is used.
export function buyerReference(items:readonly Product[]):BuyerFit{
  const ref=(tier:BuyerFit['tier'],basis:string):BuyerFit=>({tier,basis,source:'reference'})
  if(!items.length||items.some(a=>!Number.isFinite(a.price)||a.price<=0))return ref('资料不足','标价尚未核实，先了解具体号型和购号预算。')
  const bands=new Set(items.map(a=>priceBand(a.price)))
  if(bands.size>1)return ref('跨层级客群','所选号码涉及多个标价区间，需分别了解各档买家的数字偏好、升级需求和预算。')
  const patterns=items.map(a=>analyzeNumber(a.title))
  if(patterns.some(f=>!f.phone||f.masked||f.primary==='分段记忆')){
    return ref('不限定资产层级','可核实的号型特征有限，先了解数字偏好和可接受的购号预算。')
  }
  const shape=patterns.every(f=>f.primary===patterns[0].primary)?patterns[0].primary:'这些号码'
  const price=items[0].price,band=priceBand(price)
  if(band<=1)return ref('不限定资产层级','喜欢'+shape+'、有独立换号预算的客户都可考虑。先核实数字偏好和预算上限。')
  if(band===2)return ref('富裕客群','可了解有数万元专项预算、愿意为'+shape+'更换常用号码的买家。')
  if(band===3)return ref('富裕及高净值客群','可了解愿为'+shape+'安排十万至数十万元预算的升级买家，核实其对替代号型的接受程度。')
  if(band===4)return ref('高净值客群','可了解有数十万元换号预算的买家，核实其对'+shape+'的偏好是否足以支持这次升级。')
  const levels=[...new Set(items.map(a=>largeBudget(a.price)))]
  const budget=levels.length===1?levels[0]:'百万元级或以上'
  return ref('高净值及超高净值客群','按研究时的标价，选择'+shape+'需要'+budget+'的专项预算。可先了解客户的升级或收藏意愿，以及能否接受相近的号型。')
}

// Never apply a new listing price to an older study, or include a comparison
// peer in the profile of the single number being researched.
export function previousBuyerFit(record:{members:string[];versions:Record<string,number>},assets:Asset[]):BuyerFit|undefined{
  const ids=new Set(record.members)
  const matched=assets.filter(a=>a.kind==='product'&&ids.has(a.id)&&record.versions[a.id]===a.updatedAt)
  if(!ids.size||matched.length!==ids.size)return
  return buyerReference(matched)
}
