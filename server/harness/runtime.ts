import {connections,departments,runLimits} from '../../shared/harness.ts'
import type {Connection,Execution,HarnessStatus,Depth} from '../../shared/harness.ts'
import type {Store} from '../database.ts'
import {ensure,Problem} from '../database.ts'
import type {WebKeys} from '../ideaWebKeys.ts'
import {checkExecution,cliInfo,projectEnv,provider,publicProfile,settings} from './config.ts'
import type {Executor} from './task.ts'
import {executeCodex} from './cli.ts'
import {skillFiles} from './skills.ts'
import {browserAccess} from './browser.ts'

type Request={execution?:Execution;budget:number;searchRate?:number;fetchRate?:number}
type Waiting={start:()=>void}
export type RuntimeOptions={execute?:Executor;env?:()=>NodeJS.ProcessEnv;timeout?:(depth:Depth)=>AbortSignal}
export function createHarness(databases:Store[],keyFactory:()=>WebKeys,options:RuntimeOptions={}){
  const keys=new Map(databases.map(db=>[db,keyFactory()]))
  const queues=new Map<Store,{active:number;waiting:Waiting[]}>()
  const env=options.env??projectEnv
  const timeout=options.timeout??((depth:Depth)=>AbortSignal.timeout(runLimits[depth].minutes*60000))
  const allowed=(db:Store)=>db.space==='company'||!databases.some(d=>d.space==='company'&&d.initialized)
  function keysFor(db:Store){
    const value=keys.get(db)
    ensure(value,'工作空间无效。',403)
    return value
  }
  function status(db:Store):HarnessStatus{
    const cli=cliInfo(),values=env(),keys=keysFor(db)
    const profiles=Object.fromEntries((Object.keys(connections) as Connection[]).map(id=>{
      const p=publicProfile(provider(id,db,keys,values))
      if(!allowed(db)){p.ready=false;p.message='请切换至正式空间。'}
      return [id,p]
    })) as HarnessStatus['profiles']
    const skills=Object.fromEntries((Object.keys(departments) as (keyof typeof departments)[]).map(id=>[id,
      skillFiles(id).map(({name,description,version})=>({name,description,version}))])) as HarnessStatus['skills']
    return {cli:cli.version,available:cli.available,profiles,allowed:allowed(db),web:allowed(db)&&keys.status().key,
      browser:allowed(db)&&browserAccess(values).enabled,skills}
  }
  function approve(db:Store,r:Request,web=false){
    ensure(allowed(db),'请在正式空间发起研究。',403)
    ensure(r.execution,'请重新选择 Codex CLI 模型并确认费用。',409)
    ensure(r.budget>0&&r.budget<=10000,'请设置有效的费用上限。')
    ensure(cliInfo().available,'项目未安装 Codex CLI，请先执行 npm ci。',409)
    const keys=keysFor(db),p=provider(r.execution.profile,db,keys,env())
    checkExecution(p,r.execution)
    if(web){
      ensure(keys.status().key,'网页检索与阅读需要 DeepSeek 连接。',409)
      ensure((r.searchRate||0)>=.005&&(r.fetchRate||0)>=.005,'搜索和阅读单价不能低于每次 ¥0.005。',409)
    }
    return p
  }
  // FIFO within one space. Department runners retain their own deduplication
  // and durable job rows. Waiting for a slot never starts a billable timeout.
  function drain(db:Store){
    const q=queues.get(db)
    if(!q||!q.waiting.length)return
    const cap=settings(db).concurrency
    while(q.active<cap&&q.waiting.length)q.waiting.shift()!.start()
  }
  function acquire(db:Store,signal:AbortSignal):Promise<()=>void>{
    const q=queues.get(db)||{active:0,waiting:[]}
    queues.set(db,q)
    return new Promise((resolve,reject)=>{
      signal.throwIfAborted()
      const cancel=()=>{
        q.waiting=q.waiting.filter(x=>x!==entry)
        reject(new Problem('排队任务已终止。',409))
      }
      const entry={start:()=>{
        signal.removeEventListener('abort',cancel)
        q.active++
        let done=false
        resolve(()=>{
          if(done)return
          done=true
          q.active--
          drain(db)
        })
      }}
      q.waiting.push(entry)
      signal.addEventListener('abort',cancel,{once:true})
      drain(db)
    })
  }
  return {approve,allowed,keysFor,status,acquire,drain,env,timeout,execute:options.execute??executeCodex}
}
export type Runtime=ReturnType<typeof createHarness>
