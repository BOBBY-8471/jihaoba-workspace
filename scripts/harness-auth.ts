// Run manually on the workbench host as the account that runs the service.
import {spawnSync} from 'node:child_process'
import {mkdirSync} from 'node:fs'
import {join} from 'node:path'
import {DATA} from '../server/database.ts'
import {authArgs,authHome,cliInfo,loginEnv,subscriptionReady} from '../server/harness/config.ts'

const [action,space,flag,...unknown]=process.argv.slice(2)
if(!['demo','company'].includes(space)||unknown.length||(flag&&(flag!=='--device-auth'||action!=='login'))||
  action!=='login'&&action!=='status'&&action!=='logout'){
  console.error('请指定空间，例如 npm run harness:login -- company 或 npm run harness:login -- demo --device-auth')
  process.exit(2)
}
const cli=cliInfo()
if(!cli.available){
  console.error('请在工作台目录执行 npm ci，安装项目 Codex CLI。')
  process.exit(1)
}
const home=authHome({root:join(DATA,space)})
mkdirSync(home,{recursive:true,mode:0o700})
console.log('美号网 Harness · '+(space==='company'?'正式空间':'演示空间')+' · 项目专用 GPT 订阅')
if(action==='status'){
  const ready=subscriptionReady(home)
  console.log(ready?'已配置项目订阅登录，可用额度以服务端为准。':'未登录或项目订阅凭据不完整。')
  process.exit(ready?0:1)
}
const result=spawnSync(cli.file,authArgs(action,flag==='--device-auth'),{
  cwd:home,env:loginEnv(home),stdio:'inherit',shell:false,windowsHide:true
})
if(result.error)console.error('无法启动项目 Codex CLI，请检查本机安装。')
process.exitCode=result.status??1
