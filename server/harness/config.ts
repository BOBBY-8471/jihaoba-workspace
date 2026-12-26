import {existsSync,readFileSync,statSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
import {createRequire} from 'node:module'
import {dirname,join,resolve} from 'node:path'
import {parseEnv} from 'node:util'
import {z} from 'zod'
import {connections,defaultSettings} from '../../shared/harness.ts'
import type {Connection,Execution,HarnessSettings,ProfileStatus} from '../../shared/harness.ts'
import {depths} from '../../shared/creative.ts'
import {digest,ensure,Problem} from '../database.ts'
import type {Store,Session} from '../database.ts'
import type {WebKeys} from '../ideaWebKeys.ts'
import {deepSeekModel} from '../deepSeekConfig.ts'
import {researchPermission} from '../research.ts'

const root=resolve(import.meta.dirname,'../..')
const require=createRequire(import.meta.url)
export const profileSchema=z.enum(Object.keys(connections) as [Connection,...Connection[]])
export const executionSchema=z.strictObject({profile:profileSchema,signature:z.string().regex(/^[a-f0-9]{16}$/)})
export const budgetSchema=z.number().positive().max(10000).multipleOf(.0001)
export const choiceSchema=z.strictObject({profile:profileSchema,depth:z.enum(depths),budget:budgetSchema})
const settingsSchema=z.strictObject({
  id:z.literal('codex'),updatedAt:z.number().int().nonnegative(),concurrency:z.number().int().min(1).max(3),
  defaults:z.strictObject({product:choiceSchema,idea:choiceSchema,market:choiceSchema})
})
export function settings(db:Store){return db.find('harnessSettings','codex')||defaultSettings}
export function saveSettings(db:Store,s:Session,input:unknown):HarnessSettings{
  researchPermission(s)
  const value=settingsSchema.parse(input)
  return db.write(()=>{
    ensure(settings(db).updatedAt===value.updatedAt,'执行设置已变更，请刷新后再试。',409)
    const saved={...value,updatedAt:Math.max(Date.now(),value.updatedAt+1)}
    db.put('harnessSettings',saved)
    db.log(s.member.id,'更新 AI 执行设置','codex','Codex CLI',Object.values(saved.defaults).map(x=>connections[x.profile]).join(' · '))
    return saved
  })
}

// Resolve the pinned native binary directly. This avoids cmd.exe quoting and lets
// cancellation stop the actual CLI, without a detached npm wrapper.
export function cliInfo(){
  const cpu=process.arch==='arm64'?'aarch64':'x86_64'
  const suffix=process.platform==='win32'?'pc-windows-msvc':process.platform==='darwin'?'apple-darwin':'unknown-linux-musl'
  const binary=process.platform==='win32'?'codex.exe':'codex'
  try{
    const pkg=require.resolve('@openai/codex-'+process.platform+'-'+process.arch+'/package.json')
    const file=join(dirname(pkg),'vendor',cpu+'-'+suffix,'bin',binary)
    const version=String(require('@openai/codex/package.json').version)
    return {file,version,available:existsSync(file)}
  }catch{return {file:'',version:'未安装',available:false}}
}
export const authHome=(db:Pick<Store,'root'>)=>resolve(db.root,'.harness','subscription')
export function authArgs(action:'login'|'status'|'logout',device=false){
  return ['-c','cli_auth_credentials_store="file"','-c','forced_login_method="chatgpt"',
    ...action==='logout'?['logout']:action==='status'?['login','status']:device?['login','--device-auth']:['login']]
}
export function loginEnv(home:string){
  const env:NodeJS.ProcessEnv={CODEX_HOME:home}
  // Allow operating-system browser startup, never pass model credentials.
  for(const name of ['SystemRoot','WINDIR','PATH','PATHEXT','HOME','USERPROFILE','APPDATA','LOCALAPPDATA','LANG','LC_ALL',
    'TEMP','TMP','TMPDIR','DISPLAY','WAYLAND_DISPLAY','XDG_RUNTIME_DIR','SSL_CERT_FILE','SSL_CERT_DIR']){
    if(process.env[name])env[name]=process.env[name]
  }
  return env
}
const sessionChecks=new Map<string,{revision:string;ok:boolean;expires:number}>()
export function subscriptionReady(home:string){
  const cli=cliInfo()
  if(!cli.available)return false
  try{
    const file=statSync(join(home,'auth.json'))
    if(!file.isFile())return false
    const revision=[file.mtimeMs,file.size,file.ino].join('/')
    const cached=sessionChecks.get(home)
    if(cached&&cached.revision===revision&&cached.expires>Date.now())return cached.ok
    // The CLI status check alone can accept an empty JSON object as a
    // ChatGPT session. Reject incomplete or API credentials before invoking it.
    if(file.size<2||file.size>1024*1024)return false
    const record=JSON.parse(readFileSync(join(home,'auth.json'),'utf8'))
    if(record?.OPENAI_API_KEY||record?.auth_mode&&record.auth_mode!=='chatgpt'||
      !['access_token','refresh_token'].every(k=>typeof record?.tokens?.[k]==='string'&&record.tokens[k].trim()))return false
    const result=spawnSync(cli.file,authArgs('status'),{cwd:home,env:loginEnv(home),shell:false,windowsHide:true,
      encoding:'utf8',timeout:3500,maxBuffer:65536})
    const ok=result.status===0&&/logged in (?:with|using) chatgpt/i.test(result.stderr+' '+result.stdout)
    sessionChecks.set(home,{revision,ok,expires:Date.now()+60000})
    return ok
  }catch{return false}
}
export function projectEnv(){
  const values:Record<string,string|undefined>={}
  for(const filename of ['.env.local','.env']){
    try{Object.assign(values,parseEnv(readFileSync(join(root,filename),'utf8').replace(/^\uFEFF/,'')))}
    catch(error){if((error as NodeJS.ErrnoException).code!=='ENOENT')throw new Problem('无法读取项目环境配置。',409)}
  }
  return {...values,...process.env}
}
export type Provider=ProfileStatus & {
  endpoint:string;load:()=>Promise<string|undefined>
}
function relayEndpoint(raw:string){
  try{
    const url=new URL(raw)
    if(url.protocol==='https:'&&!url.username&&!url.password&&!url.search&&!url.hash)
      return url.href.replace(/\/+$/,'')+'/responses'
  }catch{ /* report configuration errors without echoing the URL */ }
  return ''
}
export function provider(profile:Connection,db:Store,keys:WebKeys,env=projectEnv()):Provider{
  const subscription=profile==='chatgpt',deep=profile==='flash'||profile==='pro'
  const prefix=profile==='relay'?'JHB_RELAY_':'JHB_OPENAI_'
  const model=profile==='flash'?deepSeekModel:profile==='pro'?'deepseek-v4-pro':
    subscription?env.JHB_CHATGPT_MODEL||'gpt-5.4':env[prefix+'MODEL']||(profile==='openai'?'gpt-5.4':'')
  const endpoint=subscription?'':deep?'https://api.deepseek.com/responses':
    profile==='relay'?relayEndpoint(env.JHB_RELAY_BASE_URL||''):'https://api.openai.com/v1/responses'
  // RMB per 1M tokens, peak and cache miss. Non-DeepSeek API prices must
  // be supplied by the operator for the chosen model and billing currency.
  const inputRate=subscription?0:deep?profile==='flash'?2:9:Number(env[prefix+'INPUT_CNY'])||0
  const outputRate=subscription?0:deep?profile==='flash'?8:27:Number(env[prefix+'OUTPUT_CNY'])||0
  const key=profile==='relay'?env.JHB_RELAY_API_KEY:profile==='openai'?env.OPENAI_API_KEY:undefined
  const validModel=/^[\w./:-]{1,100}$/.test(model)&&!/^sk-/i.test(model)
  const message=!validModel?'请配置有效的模型名。':
    subscription?!subscriptionReady(authHome(db))?'请在此空间执行项目专用的订阅登录。':'':
    deep?!keys.status().key?'请配置项目 DeepSeek API Key。':'':
    !endpoint?'请配置可信的 HTTPS Responses 中转根地址。':
    !key?.trim()?'请在服务端配置独立 API Key。':
    ![inputRate,outputRate].every(v=>v>0&&v<=100000)?'请填写所选模型每百万输入和输出 Token 的人民币单价。':''
  const signature=digest(JSON.stringify([profile,model,endpoint,inputRate,outputRate])).slice(0,16)
  return {profile,model:validModel?model:'未指定',signature,ready:!message,message:message||'已配置',inputRate,outputRate,
    endpoint,load:deep?keys.load:async()=>key?.trim()}
}
export function publicProfile(p:Provider):ProfileStatus{
  const {profile,signature,model,ready,message,inputRate,outputRate}=p
  return {profile,signature,model,ready,message,inputRate,outputRate}
}
export function checkExecution(p:Provider,approved?:Execution){
  ensure(approved&&approved.profile===p.profile&&approved.signature===p.signature,'模型或计价配置已变化，请重新选择模型并确认调用。',409)
  ensure(p.ready,p.message,409)
}
