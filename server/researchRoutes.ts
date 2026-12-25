import type {Request,Router} from 'express'
import {z} from 'zod'
import {ensure} from './database.ts'
import type {Session,Store} from './database.ts'
import type {WebKeys} from './ideaWebKeys.ts'
import {modelStatus} from './deepSeek.ts'
import {studyGenerator} from './productResearch.ts'
import type {Generator} from './productResearch.ts'
import {runStudy,researchPermission} from './research.ts'

type Auth=(req:Request)=>{db:Store;s:Session}
const consent=z.object({
  paid:z.literal(true,{error:'请确认本次 DeepSeek 调用可能产生的费用。'}),
  provider:z.literal('deepseek',{error:'工作台仅使用 DeepSeek，请刷新后重试。'}).optional()
})

export function registerResearch(api:Router,auth:Auth,company:Store,keysFor:(db:Store)=>WebKeys,generate?:Generator){
  const allowed=(db:Store)=>db.space==='company'||!company.initialized
  function admin(req:Request){
    const {db,s}=auth(req)
    researchPermission(s)
    return {db,s}
  }
  function authorize(req:Request){
    const {db,s}=admin(req)
    ensure(allowed(db),'请在正式空间使用 DeepSeek。',403)
    return {db,s}
  }
  api.get(['/deepseek/status','/research/model','/ideas/tools'],(req,res)=>{
    const {db}=admin(req)
    res.json(modelStatus(keysFor(db),allowed(db)))
  })
  api.post('/deepseek/verify',async(req,res,next)=>{
    try{
      const {db,s}=authorize(req)
      const keys=keysFor(db)
      await keys.verify()
      const current=authorize(req)
      ensure(current.db===db&&current.s.key===s.key,'账号已变更。',409)
      res.json({...modelStatus(keys),verified:true})
    }catch(e){next(e)}
  })
  api.post('/research/run',async(req,res,next)=>{
    const controller=new AbortController()
    const cancel=()=>{if(!res.writableEnded)controller.abort()}
    res.on('close',cancel)
    try{
      const {db,s}=authorize(req)
      consent.parse(req.body)
      const keys=keysFor(db)
      const status=modelStatus(keys)
      ensure(generate||status.ok,status.message,409)
      const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(180000)])
      const recheck=()=>{
        const current=authorize(req)
        ensure(current.db===db,'工作空间已变更。',409)
        return current.s
      }
      res.json(await runStudy(db,s,req.body,generate||studyGenerator(keys),signal,recheck))
    }catch(e){if(!controller.signal.aborted)next(e)}
    finally{res.off('close',cancel)}
  })
}
