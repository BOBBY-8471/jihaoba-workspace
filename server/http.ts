import {upgradeStudio} from './styles.ts'
import {upgradeProductDefaults} from './productDefaults.ts'
import {upgradeIdeaTeam,upgradeMarketTeam} from './organization.ts'
import {marketRunner} from './marketRunner.ts'
import {marketAdmin,marketExclusions,visibleMarketJob} from './marketService.ts'
import {marketBackground} from './marketResearch.ts'
import {seedMarketExamples} from './marketDemo.ts'
import {upgradeMarketLibrary} from './marketUpgrade.ts'
import {ideaRunner} from './ideaRunner.ts'
import {ideaTools} from './ideaTools.ts'
import {ideaAdmin} from './ideaService.ts'
import {seedIdeaExamples} from './ideaDemo.ts'
import {validateDesign,usableImage} from './studioService.ts'
import {poster} from './poster.ts'
import express from 'express'
import type { Request, Response, NextFunction } from 'express'
import { z } from 'zod'
import { writeFileSync } from 'node:fs'
import path from 'node:path'
import { DATA, Store, uid, ensure, Problem, verify } from './database.ts'
import type { Session } from './database.ts'
import { act, getFile, snapshot } from './service.ts'
import { localRunner } from './production.ts'
import {registerResearch} from './researchRoutes.ts'
import {createHarness} from './harness/runtime.ts'
import type {RuntimeOptions} from './harness/runtime.ts'
import {productRunner} from './harness/product.ts'
import type {Generator} from './productResearch.ts'
import {createKeyStore} from './ideaWebKeys.ts'
import { seedDemo,createCompany,demoIdentities } from './seed.ts'
import { can, isAdmin } from '../shared/model.ts'
import * as v from './validation.ts'

const opts={httpOnly:true,sameSite:'strict' as const,path:'/',maxAge:7*86400000}
function mediaExt(b:Buffer){
  if(b.subarray(0,3).toString('hex')==='ffd8ff')return 'jpg'
  if(b.subarray(0,8).toString('hex')==='89504e470d0a1a0a')return 'png'
  if(b.subarray(0,4).toString()==='RIFF'&&b.subarray(8,12).toString()==='WEBP')return 'webp'
  if(b.subarray(4,8).toString()==='ftyp')return 'mp4'
  if(b.subarray(0,4).toString('hex')==='1a45dfa3')return 'webm'
  if(b.subarray(0,5).toString()==='%PDF-')return 'pdf'
  throw new Problem('不支持的文件格式，请选择 JPG、PNG、WebP、MP4、WebM 或 PDF')
}
type AppOptions={
  data?:string;dev?:boolean;delay?:number;seedTime?:number;clientDirectory?:string
  researchGenerator?:Generator;creativeTools?:typeof ideaTools;keyFactory?:()=>ReturnType<typeof createKeyStore>
  creativePreview?:boolean;marketPreview?:boolean
  harness?:RuntimeOptions|false
}
export async function createApp({
  data=DATA,harness={},dev=false,delay=4500,seedTime=Date.now(),researchGenerator,creativeTools=ideaTools,
  creativePreview=false,marketPreview=false,clientDirectory='dist',
  keyFactory=()=>createKeyStore(creativePreview||marketPreview?null:'')
}:AppOptions={}){
  const cookie=marketPreview?'mh_h_market_preview':creativePreview?'mh_h_creative_preview':'jhb_harness_session'
  const demo=new Store('demo',data),company=new Store('company',data)
  if(!demo.initialized)seedDemo(demo,seedTime)
  upgradeStudio(demo,seedTime)
  upgradeStudio(company,seedTime)
  upgradeProductDefaults(demo,seedTime)
  upgradeProductDefaults(company,seedTime)
  upgradeIdeaTeam(demo,seedTime)
  upgradeIdeaTeam(company,seedTime)
  upgradeMarketTeam(demo,seedTime)
  upgradeMarketTeam(company,seedTime)
  upgradeMarketLibrary(demo,seedTime)
  upgradeMarketLibrary(company,seedTime)
  seedIdeaExamples(demo,seedTime)
  seedMarketExamples(demo,seedTime)
  const app=express()
  const stop=localRunner([demo,company],delay)
  const runtime=harness===false?undefined:createHarness([demo,company],keyFactory,harness)
  const products=runtime&&productRunner([demo,company],runtime)
  const ideas=ideaRunner([demo,company],creativeTools,creativePreview,keyFactory,runtime)
  const market=marketRunner([demo,company],ideas,runtime)
  app.disable('x-powered-by')
  app.disable('etag')
  app.use((req,res,next)=>{
    if(/(?:^|\/)\.env(?:\.|\/|$)/i.test(req.path))return res.sendStatus(404)
    const host=req.get('host')||''
    if(!/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host))return res.status(403).send('本地工作台仅限本机访问')
    res.set('X-Content-Type-Options','nosniff')
    res.set('X-Frame-Options','DENY')
    res.set('Referrer-Policy','no-referrer')
    if(!dev)res.set('Content-Security-Policy',"default-src 'self'; object-src 'none'; frame-ancestors 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; base-uri 'self'; form-action 'self'")
    next()
  })
  const api=express.Router()
  app.use('/api',api)
  api.use((req,res,next)=>{
    res.set('Cache-Control','private, no-store')
    if(req.method!=='GET'&&req.method!=='HEAD'){
      ensure(!req.get('origin')||req.get('origin')==='http://'+req.get('host'),'来源无效',403)
      ensure(req.get('X-Workbench')==='1','无效的请求',403)
    }
    next()
  })
  api.use(express.json({limit:'4mb'}))
  function resolve(req:Request){
    const raw=req.headers.cookie?.split(/;\s*/).find(s=>s.startsWith(cookie+'='))?.slice(cookie.length+1)||''
    const [type,token]=raw.split('.')
    const db=type==='company'?company:demo
    return {db,raw,s:token?db.resolve(token):undefined}
  }
  function auth(req:Request):{db:Store;s:Session}{
    const {db,s}=resolve(req)
    ensure(s,'登录已过期，请重新登录',401)
    return {db,s}
  }
  function loginInfo(){
    return {login:true,companyExists:company.initialized,demos:demo.members()
      .filter(m=>m.enabled&&demoIdentities.some(d=>d[1]===m.account))
      .map(({name,account,photo,roles})=>({name,account,photo,roles}))}
  }
  api.get('/health',(_,res)=>res.json({app:'jihaoba-workbench',ok:true,harness:"codex-cli",productL1:4,deepSeekOnly:false,creativeL1:2,marketL1:2,creativePreview,marketPreview}))
  registerResearch(api,auth,company,ideas.keysFor,researchGenerator,runtime,products)
  api.post('/ideas/connection',async(req,res,next)=>{
    try{
      const {db,s}=auth(req)
      const check=()=>{
        const current=auth(req)
        ideaAdmin(current.s)
        ensure(current.db===db&&current.s.key===s.key,'账号已变更。',409)
        ensure(db.space==='company'||!company.initialized,'请在正式空间配置。',403)
      }
      check()
      const input=z.discriminatedUnion('action',[z.object({action:z.literal('connect'),key:z.string().max(255)}),z.object({action:z.literal('disconnect')})]).parse(req.body)
      if(input.action==='disconnect'){
        ensure(ideas.temporary(db),'当前没有临时连接。',409)
        products?.disconnect(db)
        market.disconnect(db)
        ideas.disconnect(db)
      }
      else await ideas.connect(db,input.key,check)
      res.json({web:ideas.hasWeb(db),temporary:ideas.temporary(db)})
    }catch(e){next(e)}
  })
  api.post('/ideas/run',(req,res)=>{
    const {db,s}=auth(req)
    res.json(ideas.enqueue(db,s,req.body))
  })
  api.get('/ideas/tasks/:id',(req,res)=>{
    const {db,s}=auth(req)
    ideaAdmin(s)
    res.json(db.need('ideaJobs',v.id.parse(req.params.id)))
  })
  api.post('/ideas/stop',(req,res)=>{
    const {db,s}=auth(req)
    ideas.cancel(db,s,v.id.parse(req.body.id))
    res.json({ok:true})
  })
  api.get('/market/context',(req,res)=>{
    const {db,s}=auth(req)
    marketAdmin(s)
    res.json(marketBackground(db).context)
  })
  api.post('/market/run',(req,res)=>{
    const {db,s}=auth(req)
    res.json(market.start(db,s,req.body))
  })
  api.post('/market/daily',(req,res)=>{
    const {db,s}=auth(req)
    res.json(market.configureDaily(db,s,req.body))
  })
  api.get('/market/tasks/:id',(req,res)=>{
    const {db,s}=auth(req)
    marketAdmin(s)
    const job=db.need('marketJobs',v.id.parse(req.params.id))
    res.json(visibleMarketJob(job,marketExclusions(db.all('marketPoints'))))
  })
  api.post('/market/stop',(req,res)=>{
    const {db,s}=auth(req)
    market.cancel(db,s,v.id.parse(req.body.id))
    res.json({ok:true})
  })
  api.get('/state',(req,res)=>{
    let {db,s,raw}=resolve(req)
    // Only a fresh installation without a real administrator opens the isolated demo.
    if(!s&&!raw&&!company.initialized){
      const key=demo.issue(demo.credential('admin')!.member)
      res.cookie(cookie,key,opts)
      s=demo.resolve(key.split('.')[1])
    }
    if(!s)return res.json(loginInfo())
    const rev=[db.space,s.member.id,s.view,db.version,company.initialized].join('/')
    if(req.query.since===rev)return res.status(204).end()
    res.json(snapshot(db,s,company.initialized))
  })
  api.get('/accounts',(_,res)=>res.json(loginInfo()))
  const attempts=new Map<string,{count:number;expires:number}>()
  api.post('/login',(req,res)=>{
    const p=z.object({space:z.enum(['demo','company']),account:v.account,password:v.str(128).optional(),quick:z.boolean().optional()}).parse(req.body)
    const db=p.space==='demo'?demo:company
    const a=db.credential(p.account)
    const quick=db===demo&&p.quick&&demoIdentities.some(d=>d[1]===p.account)
    if(!quick){
      const key=p.space+'-'+p.account.toLowerCase()
      const previous=attempts.get(key)
      const window=previous&&previous.expires>Date.now()?previous:{count:0,expires:Date.now()+60000}
      ensure(window.count<8,'尝试次数过多，请稍后再试',429)
      attempts.set(key,{...window,count:window.count+1})
      const pw=typeof req.body.password==='string'?req.body.password:''
      ensure(a&&pw&&pw.length<=128&&verify(pw,a.hash),'账号或密码错误',401)
      attempts.delete(key)
    }
    ensure(a?.member.enabled,'账号不可用，请联系管理员',403)
    const old=resolve(req)
    if(old.s)old.db.logout(old.s.key)
    res.cookie(cookie,db.issue(a.member),opts).json({ok:true})
  })
  api.post('/logout',(req,res)=>{
    const {db,s}=resolve(req)
    if(s)db.logout(s.key)
    res.cookie(cookie,'signedout',opts).json(loginInfo())
  })
  api.post('/setup',(req,res)=>{
    const fields=v.memberFields.parse(req.body)
    ensure(!company.initialized,'已有正式空间，请使用账号登录',409)
    const {db,s}=resolve(req)
    ensure(!s||isAdmin(s.member),'请使用管理员账号创建正式空间',403)
    const admin=createCompany(company,fields)
    products?.disconnect(demo,true)
    market.disconnect(demo)
    ideas.disconnect(demo,true)
    if(s)db.logout(s.key)
    res.cookie(cookie,company.issue(admin),opts).json({ok:true})
  })
  api.post('/view',(req,res)=>{
    const {db,s}=auth(req)
    ensure(isAdmin(s.member),'只有管理员可以切换端',403)
    const view=z.enum(['admin','staff']).parse(req.body.view)
    db.db.prepare('UPDATE sessions SET view=? WHERE token=?').run(view,s.key)
    res.json({ok:true})
  })
  api.post('/password',(req,res)=>{
    const {db,s}=auth(req)
    const input=z.object({current:z.string().max(128),password:v.password}).parse(req.body)
    const record=db.credential(s.member.account)!
    ensure(record.hash&&verify(input.current,record.hash),'原密码不正确',403)
    db.write(()=>{
      db.saveMember({...s.member,updatedAt:Date.now()},input.password)
      db.log(s.member.id,'修改密码',s.member.id,s.member.name)
    })
    res.cookie(cookie,db.issue(s.member,s.view),opts).json({ok:true})
  })
  api.post('/preview',async(req,res,next)=>{
    try{
      const {db,s}=auth(req)
      const {ids,design}=v.previewForm.parse(req.body)
      const products=ids.map(id=>db.need('assets',id))
      ensure(products.every(a=>a.kind==='product'&&a.state==='active'),'请选择在库且允许推广的商品',409)
      validateDesign(db,s,design,products)
      const data=await poster(design,products,db.files,true)
      res.json({image:'data:image/jpeg;base64,'+data.toString('base64')})
    }catch(e){next(e)}
  })
  api.post('/do/:action',(req,res)=>{
    const {db,s}=auth(req)
    const result=db.write(()=>{
      const saved=act(db,s,req.params.action,req.body)
      if(runtime&&req.params.action==='ideaSchedule'&&'id' in saved&&saved.id){
        const plan=db.need('ideaSchedules',saved.id)
        if(plan.enabled)runtime.approve(db,plan.request,plan.request.channel==='web'||plan.supply?.strategies.includes('外部灵感研究'))
      }
      return saved
    })
    // Only interrupt the old revision once the new schedule has committed.
    if(runtime&&['ideaSchedule','deleteIdeaSchedule'].includes(req.params.action))ideas.stopChangedSchedules(db)
    res.json(result)
  })
  api.post('/upload/:scope',(req,res,next)=>{
    const {s}=auth(req)
    const scope=z.enum(['asset','material','work','studio','idea']).parse(req.params.scope)
    if(scope==='asset')ensure(can(s.member,'addProduct')||can(s.member,'editProduct'),'没有上传商品图片权限',403)
    else if(scope!=='studio'&&scope!=='idea')ensure(isAdmin(s.member)&&s.view==='admin','无上传权限',403)
    next()
  },express.raw({type:'application/octet-stream',limit:'100mb'}),(req,res)=>{
    const {db,s}=auth(req)
    const scope=req.params.scope
    const b=req.body
    ensure(Buffer.isBuffer(b)&&b.length>10,'请选择有效文件')
    const ext=mediaExt(b)
    const image=['jpg','png','webp'].includes(ext)
    if(scope==='asset'||scope==='studio'||scope==='idea')ensure(image,'只支持 JPG、PNG 或 WebP 图片')
    if(scope==='work')ensure(ext!=='pdf','作品须为图片或视频')
    if(image)ensure(b.length<=12*1024*1024,'单张图片请控制在 12 MB 内')
    const name=uid()+'.'+ext
    writeFileSync(path.join(db.files,name),b,{flag:'wx'})
    db.db.prepare('INSERT INTO files VALUES(?,?,?,?)').run(name,s.member.id,Date.now(),scope)
    res.json({key:name})
  })
  api.get('/file/:id',(req,res)=>{
    const {db,s}=auth(req)
    const file=getFile(db,req.params.id)
    if(file.scope==='studio')ensure(usableImage(db,s,req.params.id),'没有查看权限',403)
    if(file.scope==='material')ensure(s.view==='admin'&&isAdmin(s.member),'没有查看权限',403)
    if(req.params.id.endsWith('.pdf'))res.attachment(req.params.id)
    res.sendFile(req.params.id,{root:db.files,cacheControl:false})
  })
  api.use((_req,res)=>{res.status(404).json({error:'找不到此操作'})})
  let vite:import('vite').ViteDevServer|undefined
  if(dev){
    vite=await (await import('vite')).createServer({server:{middlewareMode:true,hmr:false},appType:'spa'})
    app.use(vite.middlewares)
  }else{
    app.use(express.static(path.resolve(clientDirectory),{index:'index.html',maxAge:0}))
    app.get('*',(req,res,next)=>{
      if(path.extname(req.path))return next()
      res.sendFile(path.resolve(clientDirectory,'index.html'))
    })
  }
  app.use((err:unknown,_req:Request,res:Response,next:NextFunction)=>{
    if(res.headersSent)return next(err)
    if(err instanceof Problem)return res.status(err.status).json({error:err.message})
    if(err instanceof z.ZodError){
      const issue=err.issues[0]
      const line=issue.path[0]==='rows'&&typeof issue.path[1]==='number'?'第 '+(issue.path[1]+2)+' 行：':''
      const msg=issue.message.match(/[\u4e00-\u9fa5]/)?issue.message:issue.code==='too_big'?'输入内容超出长度或数值限制':'请检查必填项和输入格式'
      return res.status(400).json({error:line+msg})
    }
    const code=(err as {status?:number}).status
    if(code===413)return res.status(413).json({error:'文件或数据过大，单次上传不超过 100 MB'})
    if(code===400||code===404)return res.status(code).json({error:'请求格式错误或文件不存在'})
    console.error(err)
    res.status(500).json({error:'保存失败，请检查本机服务和磁盘空间后重试'})
  })
  return {app,company,demo,ideas,market,products,runtime,close:()=>{products?.close();market.close();ideas.close();stop();demo.close();company.close();void vite?.close()}}
}

