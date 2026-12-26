import {spawn} from 'node:child_process'
import {existsSync,mkdirSync,openSync,closeSync} from 'node:fs'
import {resolve} from 'node:path'
import {setTimeout as delay} from 'node:timers/promises'
import {build} from 'vite'
import {createApp} from '../server/http.ts'
import {createWorkspaceKeys} from '../server/ideaWebKeys.ts'

process.chdir(resolve(import.meta.dirname,'..'))
const root=resolve('.local','creative-l1-v32-harness')
const clientDirectory=resolve(root,'dist')
const port=Number(process.env.JHB_HARNESS_IDEA_PORT||5221)
const endpoint='http://127.0.0.1:'+port
async function ready(){
  const response=await fetch(endpoint+'/api/health',{redirect:'manual',signal:AbortSignal.timeout(1500)}).catch(()=>null)
  if(!response)return false
  const health=await response.json().catch(()=>null)
  if(health?.ok&&health.harness==='codex-cli'&&health.creativePreview&&health.creativeL1===2)return true
  throw new Error('端口 '+port+' 已有其他服务，请换一个预览端口。')
}
if(!existsSync(resolve(clientDirectory,'index.html'))||process.argv.includes('--build')){
  await build({build:{outDir:clientDirectory},logLevel:'warn'})
}
if(!process.argv.includes('--build-only')&&!await ready()){
  mkdirSync(root,{recursive:true})
  if(process.argv.includes('--launch')){
    const log=openSync(resolve(root,'preview.log'),'a')
    const child=spawn(process.execPath,['--disable-warning=ExperimentalWarning',import.meta.filename],{
      detached:true,windowsHide:true,stdio:['ignore',log,log]
    })
    closeSync(log)
    let failure
    child.on('error',error=>{failure=error})
    child.unref()
    for(let n=0;n<80;n++){
      await delay(250)
      if(await ready())break
      if(failure)throw failure
      if(child.exitCode!==null||n===79)throw new Error('预览启动失败，请查看 .local/creative-l1-v32-harness/preview.log。')
    }
  }else{
    const service=await createApp({creativePreview:true,data:resolve(root,'preview-data'),clientDirectory,keyFactory:createWorkspaceKeys})
    const server=service.app.listen(port,'127.0.0.1',()=>console.log('创意部 L1 预览 '+endpoint+'/#/idea'))
    server.on('error',error=>{service.close();console.error(error.message);process.exitCode=1})
    const close=()=>{server.close(()=>service.close());server.closeIdleConnections()}
    process.once('SIGINT',close)
    process.once('SIGTERM',close)
  }
}
