import {creativeOf,currentIdeaProducts} from './creative.ts'
import type {Creative,IdeaRequest} from './creative.ts'
import {dayKey,DAY} from './model.ts'
import type {Asset,Work} from './model.ts'

export function excludedConcept(text:string){
  const t=text.normalize('NFKC').replace(/[\p{P}\p{Z}\s]/gu,'')
  if(/(?:像|仿|如同|照着|按照).{0,5}(?:展示|展出|陈列|摆放|呈现).{0,3}(?:珠宝|钻石|宝石|首饰)|(?:高端|顶级|奢华|奢品)[订定]制.{0,8}(?:发布|首发|首秀|大秀)|(?:私人|私享|私藏|私密|私家).{0,5}(?:号码|靓号)(?:艺术|主题|藏品)?展/.test(t))return true
  return /(?:珠宝|宝石|钻石|珠宝柜|首饰|钻戒)(?:级|般|式|化|一样|橱窗|展柜|柜台|般的)?.{0,8}(?:陈列|展示|展现|展台|展柜|展陈|呈现|展示柜|橱窗|布展|鉴赏会)|(?:像|仿照|当作|当成|比作|打造成|如同|化身).{0,4}(?:珠宝|宝石|钻石).{0,8}(?:展示|陈列|展出|鉴赏|赏鉴)|(?:高定|高级[订定]制|高级定做|私人定制|奢华|奢侈品|高级时装).{0,8}(?:发布|走秀|秀场|时装秀|大秀|首秀|首发|新品会)|(?:发布会|秀场|大秀).{0,6}(?:高定|高级定制)|(?:私人|私享|私藏|私密|专属|私家|私属|私域|百万级?).{0,8}(?:展览|博物馆|藏馆|藏品展|收藏馆|陈列馆|美术馆|展厅|展馆|画廊|特展|展会|鉴赏展)|(?:号码|靓号|手机号).{0,5}(?:珠宝展|高定秀|私人展)/.test(t)
}

export const ideaParents=(c:Creative)=>c.parents?.length?c.parents:c.parentId?[c.parentId]:[]
export const requestParents=(r:IdeaRequest)=>[r.seedId,...r.partnerIds||[]].filter(Boolean)
export function ideaSource(a:Asset){
  const c=creativeOf(a)
  return c.origin==='人工灵感'?'人工添加':c.origin==='AI 延伸'?'AI 创意延伸':
    c.origin==='AI 融合'?'AI 创意融合':c.origin==='AI 联网研究'&&a.source&&a.source!==c.origin?c.origin+' · '+a.source:c.origin
}
export const expired=(a:Asset,day:string)=>!!a.creative?.expiresOn&&a.creative.expiresOn<day
export const timeReady=(a:Asset,day:string)=>!expired(a,day)&&!a.creative?.needsDate
export function confirmed(a:Asset){
  const c=creativeOf(a)
  return a.state==='active'&&!!(c.adoptedAt||c.featured)
}
export function effective(a:Asset){
  const c=creativeOf(a)
  return !!c.audit&&c.audit.kind!=='普通变体'&&c.audit.kind!=='表达修订'&&
    (c.grade==='推荐保留'||c.grade==='优先推荐')&&!c.editedAt
}
// Completion of a real, non-sample work and an explicit use marker are independent signals.
export function workUses(works:Work[]){
  const uses=new Map<string,number[]>()
  for(const w of works)if(w.kind==='idea'&&!w.sample&&w.generatedAt&&w.status!=='invalid'&&w.status!=='failed'){
    for(const id of w.sources)uses.set(id,[...uses.get(id)||[],w.generatedAt])
  }
  return uses
}
export function ideaLibrary(assets:Asset[],works:Work[],now:number){
  const day=dayKey(now),all=assets.filter(a=>a.kind==='idea'),byId=new Map(assets.map(a=>[a.id,a]))
  const uses=workUses(works)
  const used=(a:Asset)=>!!a.creative?.usedAt||uses.has(a.id)
  const current=(a:Asset)=>timeReady(a,day)&&currentIdeaProducts(a,id=>byId.get(id))
  const eligible=(a:Asset)=>confirmed(a)&&current(a)&&!!a.description.trim()&&!used(a)&&
    !excludedConcept(a.title+a.description)&&
    !a.creative?.editedAt&&a.creative?.grade!=='不建议采用'&&(a.creative?.featured||a.creative?.grade!=='建议优化')
  const today=all.filter(a=>dayKey(a.createdAt)===day)
  const added=today.filter(a=>a.state!=='out'&&effective(a)&&current(a))
  const adopted=all.filter(a=>a.creative?.adoptedAt&&dayKey(a.creative.adoptedAt)===day&&confirmed(a))
  const available=all.filter(eligible)
  const reserve=available.filter(a=>!a.creative?.drawnAt)
  // A card approved today, or created today, cannot also be counted as replenishment.
  const arriving=new Set([...today,...adopted].map(a=>a.id))
  const fresh=reserve.filter(a=>arriving.has(a.id))
  const backup=reserve.filter(a=>!arriving.has(a.id))
  const drawn=all.filter(a=>a.creative?.drawnAt&&dayKey(a.creative.drawnAt)===day)
  const ready=[...fresh,...drawn.filter(eligible)]
  // An idea used this morning has already contributed to today's supply. Never
  // reserve another one for it just because it has left the available list.
  const usedToday=all.filter(a=>[a.creative?.usedAt,...uses.get(a.id)||[]].some(t=>t&&t<=now&&dayKey(t)===day))
  const supplied=ready.length+usedToday.length
  const recent=all.filter(a=>[a.creative?.usedAt,...uses.get(a.id)||[]].some(t=>t&&t<=now&&dayKey(t)>=dayKey(now-6*DAY)))
  return {day,all,uses,used,eligible,current,today,added,adopted,reserve,fresh,backup,drawn,ready,usedToday,supplied,weekly:recent.length}
}
export function ideaRelations(rows:Asset[]){
  const parents=new Map<string,string[]>(),children=new Map<string,Asset[]>()
  for(const a of rows){
    const ids=ideaParents(creativeOf(a))
    parents.set(a.id,ids)
    for(const id of ids)children.set(id,[...children.get(id)||[],a])
  }
  const roots=(id:string)=>{
    const stack=[id],seen=new Set<string>(),result=new Set<string>()
    while(stack.length){
      const key=stack.pop()!
      if(seen.has(key))continue
      seen.add(key)
      const next=parents.get(key)
      if(next?.length)stack.push(...next)
      else result.add(key)
    }
    return [...result]
  }
  return {parents,children,roots}
}
