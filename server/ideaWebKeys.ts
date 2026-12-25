// Workbench-wide DeepSeek credentials. Only status metadata goes to the UI.
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import {configuredKey,workspaceKey,deepSeekModel,keyLabels} from './deepSeekConfig.ts'
import type {ConfigValue,KeySource} from './deepSeekConfig.ts'
import {ensure,Problem} from './database.ts'
export type KeyStatus={key:boolean;keySource:KeySource;error?:string}

export class KeyError extends Error {
  status: number
  constructor(message: string, status = 400) {
    super(message)
    this.status = status
  }
}

const localFile = join(
  process.env.LOCALAPPDATA || join(homedir(), '.local', 'share'),
  'Jihaoba',
  'Developer',
  'deepseek-key.dpapi',
)

// Run only a fixed DPAPI operation. Neither plaintext nor encrypted bytes ever become
// command-line arguments, a script on disk, or part of a returned error message.
function protect(data: Buffer, operation: 'Protect' | 'Unprotect'): Promise<Buffer> {
  const exe = join(
    process.env.SystemRoot || 'C:\\Windows',
    'System32',
    'WindowsPowerShell',
    'v1.0',
    'powershell.exe',
  )
  const script = [
    "$ErrorActionPreference='Stop'",
    'Add-Type -AssemblyName System.Security',
    '$m = New-Object System.IO.MemoryStream',
    '[Console]::OpenStandardInput().CopyTo($m)',
    '$b = [System.Security.Cryptography.ProtectedData]::' +
      operation +
      '($m.ToArray(), $null, [System.Security.Cryptography.DataProtectionScope]::CurrentUser)',
    '[Console]::OpenStandardOutput().Write($b, 0, $b.Length)',
  ].join(';')
  return new Promise((accept, reject) => {
    const child = execFile(
      exe,
      ['-NoProfile', '-NoLogo', '-NonInteractive', '-Command', script],
      { windowsHide: true, encoding: 'buffer', timeout: 9000, maxBuffer: 16384 },
      (err, out) => {
        if (err || !out?.length) reject(new KeyError('Windows 无法处理本机密钥，请检查当前用户权限。', 500))
        else accept(out)
      },
    )
    child.stdin?.on('error', () => {})
    child.stdin?.end(data)
  })
}

function validateKey(raw: unknown) {
  if (typeof raw !== 'string' || !/^sk-[A-Za-z0-9_.-]{12,250}$/.test(raw.trim()))
    throw new KeyError('请粘贴完整的 DeepSeek API Key，以 sk- 开头，不含空格或 Bearer 前缀。')
  return raw.trim()
}

async function verifyModel(value:string){
  try{
    const result=await fetch('https://api.deepseek.com/models',{
      headers:{Authorization:'Bearer '+value},redirect:'error',signal:AbortSignal.timeout(15000)
    })
    if(!result.ok){
      await result.body?.cancel().catch(()=>{})
      throw new Problem('DeepSeek 未通过验证（HTTP '+result.status+'）。请核实密钥或权限。')
    }
    const payload=await result.json() as {data?:{id:string}[]}
    ensure(payload.data?.some(m=>m.id===deepSeekModel),'模型列表中没有 '+deepSeekModel+'。')
  }catch(e){
    if(e instanceof Problem)throw e
    throw new Problem('DeepSeek 连接失败，请检查网络后重试。',502)
  }
}

export function createKeyStore(file:string|null=localFile,external:()=>ConfigValue|undefined=configuredKey){
  let sessionKey=''
  function current(){
    if(sessionKey)return {source:'memory' as const,value:sessionKey}
    if(file===null)return {source:'none' as const}
    const configured=external()
    if(configured)return configured
    if(file&&process.platform==='win32'&&existsSync(file))return {source:'windows' as const}
    return {source:'none' as const}
  }
  function inspect(saved:ReturnType<typeof current>):KeyStatus{
    const keySource=saved.source
    if('unreadable' in saved&&saved.unreadable)return {key:false,keySource,error:'无法读取'+keyLabels[keySource]+'，请检查文件和权限。'}
    if('value' in saved){
      try{validateKey(saved.value)}
      catch{return {key:false,keySource,error:keyLabels[keySource]+' 中的 DeepSeek 密钥格式不正确，请填写以 sk- 开头的完整密钥。'}}
    }
    return {key:keySource!=='none',keySource}
  }
  const status=()=>inspect(current())
  async function load(){
    const saved=current()
    const {error}=inspect(saved)
    if(error)throw new Problem(error,409)
    if(saved.source!=='windows')return 'value' in saved?saved.value:undefined
    try{
      const bytes=await protect(await readFile(file!), 'Unprotect')
      try{return validateKey(bytes.toString('utf8'))}finally{bytes.fill(0)}
    }catch{
      throw new Problem('无法读取本机密钥，请使用保存时的 Windows 账户或重新配置密钥。',409)
    }
  }
  async function verify(){
    const value=await load()
    ensure(value,'请先在项目根目录 .env 中填写 DEEPSEEK_API_KEY。',409)
    await verifyModel(value)
    ensure(await load()===value,'验证期间配置已变更，请重新验证。',409)
  }
  async function connect(raw:unknown,recheck:()=>void){
    ensure(status().keySource==='none','已有服务端配置，不能在此覆盖。',409)
    let value:string
    try{value=validateKey(raw)}catch{throw new Problem('请填写完整的 DeepSeek API Key。')}
    await verifyModel(value)
    recheck()
    ensure(status().keySource==='none','已有其他连接生效，请刷新。',409)
    sessionKey=value
  }
  return {status,load,verify,connect,temporaryOnly:file===null,disconnect:()=>{sessionKey=''}}
}
// A preview may opt in to the project file without reading unrelated machine credentials.
export const createWorkspaceKeys=()=>createKeyStore('',workspaceKey)
export const deepSeekKeys = createKeyStore()
export type WebKeys=ReturnType<typeof createKeyStore>
