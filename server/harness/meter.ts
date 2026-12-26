import {runLimits} from '../../shared/harness.ts'
import {ensure} from '../database.ts'
import type {Task} from './task.ts'

export function reserve(t:Task,bytes:number){
  t.signal.throwIfAborted()
  t.check()
  const {job,provider:p}=t,run=job.run!,limits=runLimits[job.request.depth]
  const cost=(input:number,output:number)=>(input*p.inputRate+output*p.outputRate)/1e6
  ensure(run.calls<limits.calls,'已达到模型请求上限，停止本轮研究。',409)
  // Reserve conservatively (one token per UTF-8 byte plus framing), then
  // clamp generation at the provider before even the first billable request.
  const input=bytes+512
  const left=job.request.budget-job.estimate-cost(input,0)
  // Flash counts reasoning and tool arguments against the same output limit.
  const outputLimit=t.department==='idea'&&p.profile==='flash'&&job.request.depth==='标准'
    ?30_000:limits.output
  const max=Math.min(outputLimit,Math.floor(left*1e6/p.outputRate))
  ensure(max>=256,'剩余预算不足下一次模型调用，已停止。',409)
  const held=cost(input,max)
  run.calls++
  run.reserved=(run.reserved||0)+held
  job.modelCost+=held
  job.estimate+=held
  t.event('模型请求',p.model+' · 第 '+run.calls+' 次 · 预留 ¥'+held.toFixed(4))
  let settled=false
  return {max,settle(usage?:{input_tokens?:number;output_tokens?:number}){
    if(settled||t.signal.aborted)return
    settled=true
    const a=usage?.input_tokens,b=usage?.output_tokens
    if(typeof a!=='number'||typeof b!=='number'||!Number.isSafeInteger(a)||!Number.isSafeInteger(b)||a<0||b<0||a+b===0){
      run.usageEstimated=true
      t.event('用量未返回','保留本次预留费用，实际以账单为准。')
      return
    }
    run.reserved=Math.max(0,(run.reserved||0)-held)
    job.inputTokens+=a
    job.outputTokens+=b
    const delta=cost(a,b)-held
    job.estimate+=delta
    job.modelCost+=delta
    t.event('模型用量','输入 '+a+' · 输出 '+b+' tokens · 预估 ¥'+cost(a,b).toFixed(4))
    ensure(job.estimate<=job.request.budget+1e-8,'服务返回用量超过预算，停止本轮研究。',409)
  }}
}
