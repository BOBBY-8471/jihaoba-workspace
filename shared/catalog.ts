import {categories} from './model.ts'
import type {Asset,Work} from './model.ts'
import {analyzeNumber,locationParts,phonePattern,runName} from './phone.ts'
import type {PhoneFacts} from './phone.ts'
import {grade,linkedIds,wasPublished} from './promotion.ts'

export const groupLabels={area:'地域分组',grade:'A数等级',tail:'尾号类型',price:'价格分组',carrier:'运营商'} as const
export type GroupKind=keyof typeof groupLabels
export const groupKinds=Object.keys(groupLabels) as GroupKind[]
export const bandNames=['1 万以下','1 万至不足 5 万','5 万至不足 10 万','10 万至不足 50 万','50 万至不足 100 万','100 万及以上']
const edges=[0,1,5,10,50,100].map(v=>v*1000000)
export const priceBand=(fen:number)=>edges.findLastIndex(n=>n<=fen)
export const productCode=(id:string)=>id.startsWith('product-')?'P'+id.slice(8).toUpperCase():'P'+id.replaceAll('-','').slice(0,8).toUpperCase()
export const searchableNumber=(s:string)=>s.replace(/\s/g,'').replace(/([三四五六七八九]|[3-9])连(?=\d)/g,(_s,n:string)=>('零一二三四五六七八九'[Number(n)]||n)+'连').toLowerCase()
export function matchRun(f:PhoneFacts,digit:string,n:number,exact:boolean){
  return f.phone&&(!digit||f.digit===digit)&&(exact?f.exact&&f.length===n:f.length>=n)
}
export type Definition={id:string;kind:GroupKind;name:string;rule:string;parent?:string;family?:string;order:number}
export type PriceStats={min:number;max:number;median:number}
export type CatalogGroup=Definition&PriceStats&{items:Asset[]}
type ProductKey=Pick<Asset,'title'|'category'|'region'|'carrier'|'price'>

export function definitions(a:ProductKey,f=analyzeNumber(a.title)){
  const out:Definition[]=[]
  if(!f.phone)return out
  const add=(kind:GroupKind,key:string,name:string,rule:string,order=0,parent?:string,family?:string)=>{
    out.push({id:kind+'/'+key,kind,name,rule,order,parent,family})
  }
  const {province,city}=locationParts(a.region)
  const area=province||'省份待核实'
  add('area',area,area,province?'归属地为'+province:'尚未确定省份')
  if(city&&city!==area)add('area',area+'/'+city,city,area+' · '+city,0,'area/'+area)
  const g=grade(a),band=priceBand(a.price)
  add('grade',g,g,'按企业原始分类归入'+g,g==='待确认'?100:categories.product.indexOf(g))
  add('price',String(band),bandNames[band],(edges[band]?'标价 ≥ '+edges[band]/100+' 元':'')+
    (edges[band+1]?(band?' 且 ':'')+'标价 < '+edges[band+1]/100+' 元':''),band)
  add('carrier',a.carrier||'unknown',a.carrier||'待核实',a.carrier?'企业登记运营商为'+a.carrier:'尚未确认运营商，不能凭号段推断')
  if(f.length>=4){
    const series='series/'+f.digit
    add('tail',series,'连'+f.digit+'系列','尾部至少连续 4 个 '+f.digit,0,undefined,'连号')
    if(f.exact)add('tail','exact/'+f.digit+'/'+f.length,runName(f.length,f.digit),'尾部恰好连续 '+f.length+' 个 '+f.digit,f.length,'tail/'+series,'连号')
  }
  for(const p of f.patterns){
    if(p.type==='连号'&&f.length>=4)continue
    const rule=p.type==='连号'?'尾部恰好连续 '+f.length+' 个 '+f.digit:
      p.type==='寓意'?'号码包含数字组合 '+p.example:'完整可见数字中识别到'+p.name
    add('tail','pattern/'+p.name,p.name,rule,1,undefined,p.type)
  }
  return out
}

export function priceStats(items:Pick<Asset,'price'>[]):PriceStats{
  const p=items.map(a=>a.price).sort((a,b)=>a-b),i=Math.floor(p.length/2)
  return {min:p[0]??0,max:p.at(-1)??0,median:!p.length?0:p.length%2?p[i]:(p[i-1]+p[i])/2}
}
/** A group is a stable definition evaluated over live inventory. No product copies are saved. */
export function catalog(assets:Asset[]){
  const result=new Map<string,CatalogGroup>()
  for(const item of assets){
    if(item.kind!=='product'||item.state!=='active'||!phonePattern.test(item.title))continue
    for(const d of definitions(item)){
      let g=result.get(d.id)
      if(!g){g={...d,items:[],min:0,max:0,median:0};result.set(d.id,g)}
      g.items.push(item)
    }
  }
  for(const g of result.values())Object.assign(g,priceStats(g.items))
  return result
}
export const groupSort=(a:CatalogGroup,b:CatalogGroup)=>a.kind==='grade'||a.kind==='price'||a.parent&&a.kind==='tail'?
  a.order-b.order:b.items.length-a.items.length||a.name.localeCompare(b.name,'zh')

/** Promotion membership is determined from the published facts when available. */
export function publishedGroups<T extends Pick<Work,'sources'|'productIds'|'publishedAt'|'status'|'productFacts'>>(assets:Asset[],works:T[],now=Date.now()){
  const byId=new Map(assets.filter(a=>a.kind==='product').map(a=>[a.id,a]))
  const groups=new Map<string,T[]>()
  for(const w of works){
    if(!wasPublished(w,now))continue
    const keys=new Set<string>()
    for(const id of linkedIds(w)){
      const a=w.productFacts?.find(p=>p.id===id)||byId.get(id)
      if(a)for(const group of definitions(a))keys.add(group.id)
    }
    for(const id of keys){
      if(!groups.has(id))groups.set(id,[])
      groups.get(id)!.push(w)
    }
  }
  for(const list of groups.values())list.sort((a,b)=>b.publishedAt-a.publishedAt)
  return groups
}
