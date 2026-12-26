import {z} from 'zod'
import {isAdmin} from '../shared/model.ts'
import {defaultKnowledge,modeLabels,targetKey} from '../shared/research.ts'
import type {ResearchTarget,Study} from '../shared/research.ts'
import {ensure,uid} from './database.ts'
import type {Store,Session} from './database.ts'
import {id,required,unique} from './validation.ts'
import {buildFacts} from './researchFacts.ts'
import type {Generator} from './productResearch.ts'

export const targetSchema=z.discriminatedUnion('mode',[
  z.object({mode:z.literal('single'),id}),
  z.object({mode:z.literal('group'),id:required(160)}),
  z.object({mode:z.literal('compare'),ids:unique(id,6).refine(v=>v.length>=2,'对比研究需选择 2～6 件不同商品')})
])
export function researchPermission(s:Session){
  ensure(s.view==='admin'&&isAdmin(s.member),'商品研究仅限管理端管理员',403)
}
export function prepareStudy(db:Store,target:ResearchTarget){
  const skill=db.all('skills').find(k=>k.title==='商品研究'&&k.category==='商品策划')
  const planner=db.find('agents','product-planner')
  ensure(skill?.enabled&&planner?.enabled&&planner.skills.includes(skill.id),'请在数字员工中启用商品营销策划及「商品研究」技能。',409)
  const knowledge=db.find('knowledge','research')||defaultKnowledge
  const facts=buildFacts(target,db.all('assets'))
  const key=targetKey(target)
  const history=db.all('studies').filter(r=>r.key===key)
  return {facts,knowledge,skill,key,history,planner}
}
const busy=new WeakSet<Store>()
export async function runStudy(db:Store,session:Session,body:unknown,generate:Generator,signal:AbortSignal,recheck:()=>Session,committed?:(result:{id:string;count:number})=>void){
  researchPermission(session)
  const target=targetSchema.parse(body)
  ensure(!busy.has(db),'当前空间已有研究正在进行，请完成后再试。',409)
  const start=Date.now(),source=prepareStudy(db,target)
  busy.add(db)
  try{
    // The model sees selected facts, never original Excel rows or inventory records.
    // Await the model outside the synchronous SQLite transaction.
    const {knowledge,skill,history,key}=source
    const {clues,reference,...facts}=source.facts
    // Superseded evidence must not suppress a new point after a correction.
    const validHistory=history.filter(r=>r.knowledgeAt===knowledge.updatedAt&&r.skillVersion===skill.version&&
      Object.keys(r.versions).length===Object.keys(facts.versions).length&&
      Object.entries(r.versions).every(([id,version])=>facts.versions[id]===version))
    const output=await generate({target,rule:facts.rule,facts:facts.facts,clues,reference,knowledge,skill:skill.details,history:validHistory},signal)
    ensure(!signal.aborted,'研究已取消',408)
    return db.write(()=>{
      const current=recheck()
      researchPermission(current)
      ensure(current.key===session.key&&current.member.id===session.member.id,'账号已切换，请重新研究。',409)
      const now=prepareStudy(db,target)
      ensure(now.planner.updatedAt===source.planner.updatedAt&&now.skill.version===skill.version&&now.knowledge.updatedAt===knowledge.updatedAt&&
        JSON.stringify(now.facts)===JSON.stringify(source.facts)&&now.history[0]?.id===history[0]?.id&&now.history.every((x,i)=>x.updatedAt===history[i]?.updatedAt),
        '研究期间商品、分组或知识发生变化，旧结果未写入。请重新研究。',409)
      const at=Date.now()
      const profile={...output.profile,assetFit:output.profile.assetFit??reference}
      const record:Study={...facts,...output,profile,id:uid(),key,target,knowledgeAt:knowledge.updatedAt,skillVersion:skill.version,
        points:output.points.map(point=>({...point,id:uid(),disabled:false})),
        elapsedMs:at-start,creator:session.member.id,createdAt:at,updatedAt:at}
      db.put('studies',record)
      db.log(session.member.id,modeLabels[target.mode],record.id,record.name,record.model+' · '+record.points.length+' 条营销点')
      const result={id:record.id,count:record.points.length}
      committed?.(result)
      return result
    })
  }finally{busy.delete(db)}
}
