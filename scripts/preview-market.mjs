import {resolve} from 'node:path'
import {spawn} from 'node:child_process'
import {existsSync,mkdirSync,openSync,closeSync} from 'node:fs'
import {setTimeout as delay} from 'node:timers/promises'
import {build} from 'vite'
import {createApp} from '../server/http.ts'
import {createWorkspaceKeys} from '../server/ideaWebKeys.ts'

process.chdir(resolve(import.meta.dirname,'..'))
const root=resolve('.local','market-l1-preview-harness')
const port=Number(process.env.JHB_HARNESS_MARKET_PORT||43284)
const clientDirectory=resolve(root,'dist')
const address='http://127.0.0.1:'+port

async function ready(){
  const response=await fetch(address+'/api/health',{redirect:'manual',signal:AbortSignal.timeout(1500)}).catch(()=>null)
  if(!response)return false
  const info=await response.json().catch(()=>null)
  if(info?.ok&&info.harness==='codex-cli'&&info.marketPreview&&info.marketL1)return true
  throw new Error('预览端口 '+port+' 已由其他服务使用。')
}
async function launch(){
  if(await ready())return
  mkdirSync(root,{recursive:true})
  const log=openSync(resolve(root,'preview.log'),'a')
  const child=spawn(process.execPath,['--disable-warning=ExperimentalWarning',import.meta.filename],{
    detached:true,windowsHide:true,stdio:['ignore',log,log]
  })
  closeSync(log)
  let failure
  child.on('error',error=>{failure=error})
  child.unref()
  for(let count=0;count<80;count++){
    await delay(250)
    if(await ready())return
    if(failure)throw failure
    if(child.exitCode!==null)break
  }
  throw new Error('预览启动失败，请查看 .local/market-l1-preview-harness/preview.log。')
}
if(!existsSync(resolve(clientDirectory,'index.html'))||process.argv.includes('--build')){
  await build({build:{outDir:clientDirectory},logLevel:'warn'})
}
if(process.argv.includes('--launch')){
  await launch()
}else if(!process.argv.includes('--build-only')&&!await ready()){
  const service=await createApp({marketPreview:true,data:resolve(root,'data'),clientDirectory,keyFactory:createWorkspaceKeys})
  const server=service.app.listen(port,'127.0.0.1',()=>console.log('市场需求部 L1 · 独立预览 http://127.0.0.1:'+server.address().port+'/#/insight'))
  const close=()=>{server.close(()=>service.close());server.closeIdleConnections()}
  server.on('error',err=>{service.close();console.error(err.message);process.exitCode=1})
  process.once('SIGINT',close)
  process.once('SIGTERM',close)
}
