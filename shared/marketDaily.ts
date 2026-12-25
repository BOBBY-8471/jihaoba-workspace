import {DAY,dayKey} from './model.ts'
import {customerChecks,marketTitle} from './market.ts'
import type {FollowUpQuestion,MarketPoint} from './market.ts'

// A single Beijing-day slot. Never queue a backlog after the workstation has been off.
export function nextMarketRun(time:string,now:number,lastAt=0){
  const day=dayKey(now)
  const today=Date.parse(day+'T'+time+':00+08:00')
  return lastAt&&dayKey(lastAt)>=day?Date.parse(dayKey(lastAt)+'T'+time+':00+08:00')+DAY:today
}

// A question to follow up is useful on quiet days. It never creates a research lead.
export function marketFollowUp(points:MarketPoint[],date:string):FollowUpQuestion{
  const day=Math.floor(Date.parse(date)/DAY)
  const pending=points.filter(p=>!p.ignored&&!p.archived&&p.origin!=='演示示例'&&p.confidence==='待验证'&&p.next)
    .sort((a,b)=>a.id.localeCompare(b.id))
  if(pending.length){
    const point=pending[day%pending.length]
    return {id:point.id,title:point.origin==='人工录入'?point.title:marketTitle(point.title),question:point.next}
  }
  const [title,question]=customerChecks[day%customerChecks.length]
  return {id:'',title,question}
}
