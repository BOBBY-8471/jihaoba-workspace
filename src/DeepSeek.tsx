import {useEffect,useState} from 'react'
import {ArrowUpRight,CheckCircle2,Cloud,FileKey2,RefreshCw,ShieldCheck} from 'lucide-react'
import {api,message,useApp,useBusy} from './context'
import {Button,ErrorText,Label,Note} from './ui'
import './styles/deepseek.css'

type Status={model:string;ok:boolean;web:boolean;temporary:boolean;temporaryOnly?:boolean;source:string;message:string;verified?:boolean}

export function useDeepSeek(){
  const [status,set]=useState<Status>(),[revision,refresh]=useState(0)
  const recheck=()=>refresh(v=>v+1)
  useEffect(()=>{
    const ctrl=new AbortController()
    set(undefined)
    api<Status>('deepseek/status',undefined,ctrl.signal).then(s=>{if(!ctrl.signal.aborted)set(s)}).catch(e=>{
      if(!ctrl.signal.aborted)set({model:'DeepSeek',ok:false,web:false,temporary:false,source:'无法读取',message:message(e)})
    })
    return ()=>ctrl.abort()
  },[revision])
  return {status,recheck}
}

export function ModelBadge({status,recheck}:{status?:Status;recheck:()=>void}){
  const {go}=useApp()
  return <div className="wrap ds-badge">
    <Label tone={status?.ok?'green':status?'orange':'gray'} dot>{status?.ok?'DeepSeek 已配置':status?'DeepSeek 待配置':'读取配置中'}</Label>
    {status&&!status.ok&&!status.temporaryOnly&&<Button variant="text" onClick={()=>go('settings',{tab:'ai'})}>AI 执行设置</Button>}
    <Button icon={RefreshCw} variant="text" disabled={!status} onClick={recheck}>重新检测</Button>
  </div>
}

export function DeepSeekSettings(){
  const {status,recheck}=useDeepSeek()
  const [verified,update]=useState(false),task=useBusy()
  const retry=()=>{task.setError('');update(false);recheck()}
  const verify=()=>task.run(async()=>{
    update(false)
    try{
      const result=await api<Status>('deepseek/verify',{})
      update(result.verified===true)
    }finally{recheck()}
  })
  const ready=status?.ok,success=verified&&ready&&!task.busy
  return <section className="box ds-config">
    <header className="ds-config-top">
      <span className="ds-icon"><Cloud size={23}/></span>
      <div className="grow"><h2>DeepSeek</h2><p>Flash、Pro 模型及网页搜索和阅读共用本连接</p></div>
      <div role="status"><Label dot tone={ready?'green':status?'orange':'gray'}>{task.busy?'验证中':!status?'读取配置中':success?'验证通过':ready?'已配置':'待配置'}</Label></div>
    </header>
    <div className="ds-fieldset">
      <div><small>模型名称</small><strong>{status?.model||'读取中'}</strong></div>
      <div><small>密钥来源</small><strong>{status?.source||'读取中'}</strong></div>
      <div><small>适用范围</small><strong>研究模型及联网工具</strong></div>
    </div>
    {status?.temporaryOnly?<div className="ds-guide">
      <h3><FileKey2 size={17}/> 预览空间的临时连接</h3>
      <p>打开「创意库 → AI 自主构思」即可连接或断开 DeepSeek。密钥只在当前空间的服务内存中使用，服务停止后需要重新连接。</p>
    </div>:<div className="ds-guide">
      <h3><FileKey2 size={17}/> 配置项目密钥</h3>
      <p>打开工作台根目录下的 <code>.env</code>，找到下面这一行。把密钥粘贴到等号后面，保存后点击「重新检测」。</p>
      <div className="ds-example"><code>DEEPSEEK_API_KEY=</code><span>在文件中填写</span></div>
      <p>只填写密钥本身，无需添加 Bearer。文件保存在本机，密钥不在页面上显示。</p>
      <a className="ds-link" href="https://platform.deepseek.com/api_keys" target="_blank" rel="noreferrer">管理 DeepSeek API Key <ArrowUpRight size={14}/></a>
    </div>}
    {status&&!ready&&status.source!=='未配置'&&<Note tone="warn">{status.message}</Note>}
    <div className="ds-footer">
      <div className="ds-caption" aria-live="polite">{success?<><CheckCircle2 size={16}/> 已在官方模型列表中确认 DeepSeek Flash。</>:<><ShieldCheck size={16}/> 验证只读取官方模型列表，不发送库存或发起研究。</>}</div>
      <div className="wrap">
        <Button icon={RefreshCw} disabled={task.busy||!status} onClick={retry}>重新检测</Button>
        <Button variant="primary" busy={task.busy} disabled={!ready} onClick={verify}>验证连接</Button>
      </div>
    </div>
    <ErrorText text={task.error}/>
  </section>
}
