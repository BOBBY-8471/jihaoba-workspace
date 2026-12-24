import {upgradeStudio} from './styles.ts'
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
import { seedDemo,createCompany,demoIdentities } from './seed.ts'
import { can, isAdmin } from '../shared/model.ts'
import * as v from './validation.ts'

const cookie='jhb_session'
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
export async function createApp({data=DATA,dev=false,delay=4500,seedTime=Date.now()}={}){
  const demo=new Store('demo',data),company=new Store('company',data)
  if(!demo.initialized)seedDemo(demo,seedTime)
  upgradeStudio(demo,seedTime)
  upgradeStudio(company,seedTime)
  const app=express()
  const stop=localRunner([demo,company],delay)
  app.disable('x-powered-by')
  app.disable('etag')
  app.use((req,res,next)=>{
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
  api.get('/health',(_,res)=>res.json({app:'jihaoba-workbench',ok:true}))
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
    const result=db.write(()=>act(db,s,req.params.action,req.body))
    res.json(result)
  })
  api.post('/upload/:scope',(req,res,next)=>{
    const {s}=auth(req)
    const scope=z.enum(['asset','material','work','studio']).parse(req.params.scope)
    if(scope==='asset')ensure(can(s.member,'addProduct')||can(s.member,'editProduct'),'没有上传商品图片权限',403)
    else if(scope!=='studio')ensure(isAdmin(s.member)&&s.view==='admin','无上传权限',403)
    next()
  },express.raw({type:'application/octet-stream',limit:'100mb'}),(req,res)=>{
    const {db,s}=auth(req)
    const scope=req.params.scope
    const b=req.body
    ensure(Buffer.isBuffer(b)&&b.length>10,'请选择有效文件')
    const ext=mediaExt(b)
    const image=['jpg','png','webp'].includes(ext)
    if(scope==='asset'||scope==='studio')ensure(image,'只支持 JPG、PNG 或 WebP 图片')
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
    app.use(express.static(path.resolve('dist'),{index:'index.html',maxAge:0}))
    app.get('*',(req,res,next)=>{
      if(path.extname(req.path))return next()
      res.sendFile(path.resolve('dist/index.html'))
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
  return {app,company,demo,close:()=>{stop();demo.close();company.close();void vite?.close()}}
}

