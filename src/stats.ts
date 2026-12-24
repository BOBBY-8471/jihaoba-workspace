import { DAY,dayKey } from '../shared/model.ts'
import type { State } from '../shared/model.ts'
export type Totals={key:string;image:number;video:number;open:number;held:number;published:number;started:number}
export function daily(s:State,count:number){
  const rows:Totals[]=Array.from({length:count},(_,i)=>({
    key:dayKey(s.now-(count-i-1)*DAY),image:0,video:0,open:0,held:0,published:0,started:0
  }))
  const map=new Map(rows.map(r=>[r.key,r]))
  for(const w of s.works){
    if(!w.generatedAt)continue
    const gen=map.get(dayKey(w.generatedAt))
    if(gen)gen[w.format]++
  }
  const events=s.events.toSorted((a,b)=>a.at-b.at)
  const free=new Set<string>()
  let i=0
  for(const row of rows){
    while(i<events.length&&dayKey(events[i].at)<=row.key){
      const event=events[i++]
      switch(event.action){
        case '审核通过':case '完成制作':case '上传成品':case '归还': free.add(event.target);break
        case '商品变更待复核':case '领取':case '作品失效':case '撤下作品': free.delete(event.target);break
      }
      if(dayKey(event.at)===row.key){
        if(event.action==='领取')row.held++
        if(event.action==='发布')row.published++
        if(event.action==='发起制作')row.started++
      }
    }
    row.open=free.size
  }
  rows[rows.length-1].open=s.works.filter(w=>w.status==='open').length
  return rows
}
export function execution(s:State,days=1){
  const from=dayKey(s.now-(days-1)*DAY)
  const events=s.events.filter(e=>dayKey(e.at)>=from)
  return s.members.map(m=>{
    const own=events.filter(e=>e.actor===m.id)
    const count=(action:string)=>own.filter(e=>e.action===action).length
    const pending=s.works.filter(w=>w.assignee===m.id&&['held','editing','failed'].includes(w.status)).length
    return {member:m,started:count('发起制作'),held:count('领取'),published:count('发布'),pending}
  }).sort((a,b)=>b.published-a.published||b.held-a.held)
}

