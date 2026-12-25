import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {parseEnv} from 'node:util'

// The server, launchers and isolated previews share this file. Do not import it
// in browser code or copy the values into process.env or child processes.
const root=resolve(import.meta.dirname,'..')
export const deepSeekModel='deepseek-flash'
export type KeySource='environment'|'dotenv'|'dotenv-local'|'windows'|'memory'|'none'
export type ConfigValue={source:'environment'|'dotenv'|'dotenv-local';value:string;unreadable?:boolean}
function pick(env:Record<string,string|undefined>){
  return env.DEEPSEEK_API_KEY?.trim()||env.JHB_DEEPSEEK_API_KEY?.trim()
}
function fromFile(folder:string,name:'.env'|'.env.local'):ConfigValue|undefined{
  const source=name==='.env'?'dotenv':'dotenv-local'
  try{
    const value=pick(parseEnv(readFileSync(resolve(folder,name),'utf8').replace(/^\uFEFF/,'')))
    if(value)return {source,value}
  }catch(e){
    if((e as NodeJS.ErrnoException).code!=='ENOENT')return {source,value:'',unreadable:true}
  }
}
// Resolve at the time of each check and call. Saving a new key, replacing it or
// removing it does not require a restart. The isolated previews use .env only.
export function workspaceKey(folder=root){return fromFile(folder,'.env')}
export function configuredKey(folder=root,env:Record<string,string|undefined>=process.env):ConfigValue|undefined{
  const value=pick(env)
  if(value)return {source:'environment',value}
  return workspaceKey(folder)??fromFile(folder,'.env.local')
}
export const keyLabels:Record<KeySource,string>={
  environment:'系统环境变量',dotenv:'项目根目录 .env','dotenv-local':'项目根目录 .env.local',
  memory:'当前空间的临时连接',windows:'Windows 本机密钥',none:'未配置'
}
