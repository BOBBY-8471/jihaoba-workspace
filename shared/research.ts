import {mask} from './model.ts'
import {defaultKnowledge} from './enterprise.ts'
export {defaultKnowledge,knowledgeLabels} from './enterprise.ts'
export type {Knowledge} from './enterprise.ts'
import type {Asset,Base,State} from './model.ts'
import {productCode} from './catalog.ts'
import type {CatalogGroup} from './catalog.ts'
import type {BuyerFit} from './buyerFit.ts'

export const modeLabels={single:'单品研究',group:'分组研究',compare:'对比研究'}
export type ResearchTarget={mode:'single'|'group';id:string}|{mode:'compare';ids:string[]}
export function targetKey(t:ResearchTarget){
  return t.mode+':'+(t.mode==='compare'?[...new Set(t.ids)].sort().join('|'):t.id)
}
export type Fact={code:string;topic:string;detail:string;productIds:string[];question?:string}
export type Profile={position:string;audience:string;assetFit?:BuyerFit;motivation:string;comparison:string;limits:string}
export const profileLabels={position:'定位',audience:'潜在客户',motivation:'可能的购买动机',comparison:'比较与选择',limits:'限制与核实建议'}
export type PointText={ref:string;title:string;audience:string;motivation:string;idea:string;scene:string}
export type SellingPoint=PointText&{id:string;disabled:boolean}
export interface Study extends Base {
  target:ResearchTarget;key:string;name:string;rule:string;members:string[]
  versions:Record<string,number>;knowledgeAt:number;skillVersion:number
  facts:Fact[];profile:Profile;points:SellingPoint[];model:string
  inputTokens:number;outputTokens:number;elapsedMs:number
}
// The stored study name is safe for logs. Resolve the UI label from the
// current session's inventory by ID, never by a shared prefix or suffix.
export function studyLabel(record:Pick<Study,'target'|'name'>,products:ReadonlyMap<string,Pick<Asset,'title'>>){
  if(record.target.mode!=='single')return record.name
  const product=products.get(record.target.id)
  return product?product.title+' · '+productCode(record.target.id):record.name
}
// Use the authorized inventory for matching links, preserving the original audit text.
export function activityLabels(s:Pick<State,'assets'|'studies'>){
  const products=new Map(s.assets.filter(a=>a.kind==='product').map(a=>[a.id,a]))
  const studies=new Map(s.studies.filter(r=>r.target.mode==='single').map(r=>[r.id,r]))
  return (event:Pick<State['events'][number],'target'|'label'>)=>{
    const product=products.get(event.target)
    if(product&&event.label===mask(product.title))return product.title
    const record=studies.get(event.target)
    return record&&event.label===record.name?studyLabel(record,products):event.label
  }
}
export interface StudySummary {
  records:Study[];current:Study[];points:{point:SellingPoint;record:Study}[]
  ready:number;disabled:number;review:boolean
}
export const emptySummary=():StudySummary=>({records:[],current:[],points:[],ready:0,disabled:0,review:false})
export function stillCurrent(study:Study,byId:Map<string,Asset>,groups:Map<string,CatalogGroup>,contextAt:number,skillVersion:number){
  if(study.knowledgeAt!==contextAt||study.skillVersion!==skillVersion)return false
  if(study.target.mode==='group'){
    const group=groups.get(study.target.id)
    if(!group||group.items.length!==study.members.length||group.items.some(a=>!Object.hasOwn(study.versions,a.id)))return false
  }
  return Object.entries(study.versions).every(([id,version])=>{
    const a=byId.get(id)
    return a&&a.state==='active'&&a.updatedAt===version
  })
}
export function indexStudies(s:Pick<State,'assets'|'knowledge'|'studies'|'skills'>,groups:Map<string,CatalogGroup>){
  const products=new Map(s.assets.map(a=>[a.id,a]))
  const index=new Map<string,StudySummary>()
  const knowledge=s.knowledge[0]||defaultKnowledge
  const skill=s.skills.find(k=>k.title==='商品研究'&&k.category==='商品策划')
  for(const record of [...s.studies].sort((a,b)=>b.createdAt-a.createdAt)){
    let entry=index.get(record.key)
    if(!entry){entry=emptySummary();index.set(record.key,entry)}
    entry.records.push(record)
    if(!stillCurrent(record,products,groups,knowledge.updatedAt,skill?.version||0))continue
    entry.current.push(record)
    for(const point of record.points){
      entry.points.push({point,record})
      if(point.disabled)entry.disabled++
      else entry.ready++
    }
  }
  for(const entry of index.values())entry.review=!entry.current.length
  return index
}
export function statusText(summary?:StudySummary){
  if(!summary?.records.length)return '待研究'
  if(summary.review)return '待复核'
  if(summary.ready)return '待用 '+summary.ready
  return summary.disabled?'已停用':'暂无新发现'
}
