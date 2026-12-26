import {z} from 'zod'
import {runLimits} from '../../shared/harness.ts'
import type {Department,Depth,RunInfo,Usage} from '../../shared/harness.ts'
import {ensure,Problem} from '../database.ts'
import type {Store} from '../database.ts'
import type {Provider} from './config.ts'

export type MeteredJob=Usage & {
  request:{depth:Depth;budget:number}
  run?:RunInfo
}
export type Tool={
  name:string;description:string;inputSchema:object
  call:(args:unknown)=>Promise<unknown>
}
export function tool<T extends z.ZodObject>(name:string,description:string,schema:T,call:(args:z.output<T>)=>unknown):Tool{
  const { $schema,...inputSchema }=z.toJSONSchema(schema,{target:'draft-7',io:'input'})
  return {name,description,inputSchema,call:async args=>call(schema.parse(args))}
}
export type Task={
  department:Department;db:Store;job:MeteredJob;provider:Provider
  signal:AbortSignal;check:()=>void;event:(step:string,detail:string)=>void
  instructions:string;context:object;tools:Tool[]
}
export const finalSchema=z.strictObject({
  summary:z.string().trim().min(2).max(480),
  selected:z.array(z.string().regex(/^[A-Z]\d{1,3}$/)).max(20)
}).refine(x=>new Set(x.selected).size===x.selected.length)
export type Final=z.output<typeof finalSchema>
export type Executor=(task:Task)=>Promise<Final>

export async function callTool(t:Task,name:string,args:unknown){
  t.signal.throwIfAborted()
  t.check()
  const target=t.tools.find(x=>x.name===name)
  ensure(target,'该任务无此工具。',403)
  const run=t.job.run!
  ensure(run.toolCalls<runLimits[t.job.request.depth].tools,'已达到工具调用上限，请结束研究。',409)
  run.toolCalls++
  const start=Date.now()
  t.event('调用工具',target.name)
  try{
    const result=await target.call(args)
    t.signal.throwIfAborted()
    t.check()
    t.event('工具完成',target.name+' · '+(Date.now()-start)+' ms')
    return result
  }catch(error){
    t.signal.throwIfAborted()
    const reason=error instanceof Problem?error.message:error instanceof z.ZodError?
      '请按工具格式修正 '+error.issues.slice(0,4).map(x=>x.path.join('.')+' '+x.code).join('、'):'工具不可用，请检查配置或调整方向。'
    t.event('工具未完成',target.name+' · '+reason)
    throw new Problem(reason,422)
  }
}
export function selectDrafts<T>(drafts:Map<string,T>,result:Final,max:number){
  ensure(result.selected.length<=max,'超出本轮允许收录数量，未入库。',502)
  return result.selected.map(id=>{
    const value=drafts.get(id)
    ensure(value,'返回的候选编号未通过本轮校验，未入库。',502)
    return value
  })
}
