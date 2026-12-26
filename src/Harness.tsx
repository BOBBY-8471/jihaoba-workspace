import {useEffect,useState} from 'react'
import {ChevronDown,Cpu,RefreshCw,Settings2} from 'lucide-react'
import {depths,money} from '../shared/creative'
import {connections,defaultSettings,departments,runLimits} from '../shared/harness'
import type {Choice,Connection,Department,Depth,HarnessSettings,HarnessStatus,ProfileStatus,RunInfo} from '../shared/harness'
import {api,message,useApp,useBusy} from './context'
import {Button,ErrorText,Field,Label,Note,SectionHead,Select} from './ui'
import {DeepSeekSettings} from './DeepSeek'
import './styles/harness.css'

const models=Object.keys(connections) as Connection[]
const units=Object.keys(departments) as Department[]
const profiles=models.map(k=>[k,connections[k]] as const)
export function useDefaultsFor(department:Department){
  const {state:s}=useApp()
  return (s.harnessSettings[0]||defaultSettings).defaults[department]
}

function useStatus(){
  const {state:s}=useApp()
  const [status,set]=useState<HarnessStatus>(),[error,warn]=useState(''),[revision,reload]=useState(0)
  useEffect(()=>{
    const ctrl=new AbortController()
    set(undefined);warn('')
    api<HarnessStatus>('harness/status',undefined,ctrl.signal).then(v=>{if(!ctrl.signal.aborted)set(v)})
      .catch(e=>{if(!ctrl.signal.aborted)warn(message(e))})
    return ()=>ctrl.abort()
  },[revision,s.space,s.me.id,s.companyExists])
  return {status,error,recheck:()=>reload(x=>x+1)}
}

export function useExecution(initial:Connection,web=false){
  const [profile,select]=useState(initial)
  const {status,error,recheck}=useStatus()
  const p=status?.profiles[profile]
  const issue=error||(!status?'正在读取执行配置…':!status.available?'未安装项目 Codex CLI。':
    !p?.ready?p?.message||'连接不可用。':web&&!status.web?'联网研究还需要 DeepSeek 搜索和阅读连接。':'')
  const execution=p&&!issue?{profile,signature:p.signature}:undefined
  return {profile,select,p,issue,execution,recheck,status}
}
type Model=ReturnType<typeof useExecution>
function rate(p:ProfileStatus){
  if(p.profile==='chatgpt')return '模型消耗订阅额度，人民币预算只计付费检索和阅读。'
  return p.inputRate&&p.outputRate?'每百万 tokens 输入 ¥'+p.inputRate+'，输出 ¥'+p.outputRate+'。':'请在服务端填写模型单价。'
}
export function ExecutionBadge({model}:{model:Model}){
  const {go}=useApp()
  return <div className="wrap ds-badge">
    <Label tone={model.execution?'green':'orange'} dot>Codex CLI · {connections[model.profile]}</Label>
    <Button variant="text" icon={Settings2} onClick={()=>go('settings',{tab:'ai'})}>AI 执行设置</Button>
    <Button variant="text" icon={RefreshCw} onClick={model.recheck}>刷新</Button>
  </div>
}
type Fields={model:Model;depth:Depth;onChange:()=>void}
export function ModelField({model,depth,onChange}:Fields){
  const {go}=useApp()
  const {profile,select,p,issue}=model,limit=runLimits[depth]
  return <div className="hx-model">
    <div className="row-between wrap"><strong>Codex CLI</strong>
      <Button icon={RefreshCw} variant="text" onClick={()=>{onChange();model.recheck()}}>刷新连接</Button>
    </div>
    <Select aria="研究模型" options={profiles} value={profile} onChange={v=>{onChange();select(v)}}/>
    {issue?<div className="hx-missing"><span>{issue}</span>
      <Button variant="text" onClick={()=>go('settings',{tab:'ai'})}>AI 执行设置</Button></div>:
      p&&<small>{p.model} · {rate(p)}{profile==='relay'&&' 研究资料将发送至已配置的中转服务。'}</small>}
    <small>最长 {limit.minutes} 分钟 · 最多 {limit.tools} 次工具调用{profile!=='chatgpt'&&' · '+limit.calls+' 次模型请求'}</small>
  </div>
}
export function Limits({depth,budget,change,daily=false}:{depth:Depth;budget:number;change:(v:Partial<Pick<Choice,'depth'|'budget'>>)=>void;daily?:boolean}){
  const title=daily?'每日费用上限':'每次预算'
  return <div className="form-grid">
    <Field label="研究深度"><Select aria="研究深度" value={depth} options={depths} onChange={depth=>change({depth})}/></Field>
    <Field label={title+'（元）'} required><input type="number" className="control" step="0.0001" min="0.0001" max="10000" required aria-label={title} value={budget||''} onChange={e=>change({budget:Number(e.target.value)})}/></Field>
  </div>
}
export function RunSummary({job}:{job:{model:string;run?:RunInfo;request:{depth:Depth;budget:number}}}){
  const {run,request,model}=job
  if(!run)return null
  return <section className="hx-report">
    <div className="wrap"><strong>{run.engine} · {connections[run.profile]}</strong><Label>{model}</Label><Label>{request.depth}</Label></div>
    <small>{run.profile==='chatgpt'?'按订阅额度计，金额仅含付费工具':'模型请求 '+run.calls+' 次'} · 工具调用 {run.toolCalls} 次 · 预算 ¥{money(request.budget)}</small>
    {!!run.skills.length&&<small>已读取技能　{run.skills.join('、')}</small>}
    {(run.usageEstimated||(run.reserved||0)>.000001)&&<small>含尚未结算的预留费用 ¥{money(run.reserved||0)}，实际以服务账单为准。</small>}
    {run.summary&&<p>{run.summary}</p>}
  </section>
}
export function HarnessConfig(){
  const {state:s,refresh,toast}=useApp(),task=useBusy()
  const {status,error,recheck}=useStatus()
  const current=s.harnessSettings[0]||defaultSettings
  const [values,set]=useState(current)
  const update=(k:Department,x:Partial<Choice>)=>set(v=>({...v,defaults:{...v.defaults,[k]:{...v.defaults[k],...x}}}))
  const save=()=>task.run(async()=>{
    const result=await api<HarnessSettings>('harness/settings',values)
    set(result);await refresh()
    toast('已更新默认执行设置，已确认的计划保持原样')
  })
  const changed=current.updatedAt!==values.updatedAt
  return <div className="stack hx-config">
    <section className="box ds-config">
      <header className="ds-config-top">
        <span className="ds-icon"><Cpu size={23}/></span>
        <div className="grow"><h2>AI 执行设置</h2><p>Codex CLI {status?.cli} · 在工作台所在电脑或服务器运行</p></div>
        <Label tone={status?.available?'green':'orange'} dot>{!status?'读取中':status.available?'执行器已安装':'执行器未安装'}</Label>
        <Button icon={RefreshCw} onClick={recheck}>刷新连接</Button>
      </header>
      <ErrorText text={error}/>
      {status&&!status.allowed&&<Note tone="warn">已启用正式空间，请在正式空间配置与运行研究。</Note>}
      <div className="stack">
        <SectionHead title="模型连接" aside={<small>仅检查本机配置，不发起研究</small>}/>
        <div className="hx-profiles">{status&&models.map(id=>{
          const p=status.profiles[id]
          return <div key={id}><div><b>{connections[id]}</b><small>{p.model}</small></div>
            <small>{p.ready?rate(p):p.message}</small><Label dot tone={p.ready?'green':'gray'}>{p.ready?'已配置':'待配置'}</Label>
          </div>
        })}</div>
        <div className="wrap"><Label tone={status?.web?'green':'gray'}>DeepSeek 搜索与阅读 · {status?.web?'已配置':'待配置'}</Label>
          <Label tone={status?.browser?'green':'gray'}>授权浏览器 · {status?.browser?'已配置':'未启用'}</Label></div>
        <details className="hx-fold"><summary>配置其他连接与订阅登录 <ChevronDown size={15}/></summary>
          <p>项目专用 GPT 订阅在工作台目录执行 <code>npm run harness:login -- {s.space}</code>。登录只对本空间生效。</p>
          <p>官方 API 和兼容中转使用项目 .env 中的独立密钥、模型与人民币单价。中转需支持 Responses API。配置项见 .env.example。</p>
          <p>模型处理研究要求、脱敏资料及按需检索的业务记录。只使用企业认可的服务。订阅额度和 API 可用性以实际服务为准。</p>
        </details>
      </div>
      <form className="stack" onSubmit={e=>{e.preventDefault();void save()}}>
        <SectionHead title="部门默认设置"/>
        {units.map(k=>{
          const v=values.defaults[k]
          return <div className="hx-defaults" key={k}>
            <b>{departments[k]}</b>
            <Field label="研究模型"><Select aria={departments[k]+'默认模型'} value={v.profile} options={profiles} onChange={profile=>update(k,{profile})}/></Field>
            <Field label="深度"><Select aria={departments[k]+'默认深度'} value={v.depth} options={depths} onChange={depth=>update(k,{depth})}/></Field>
            <Field label="预算（元）"><input className="control" type="number" step=".0001" min=".0001" max="10000" required aria-label={departments[k]+'预算'} value={v.budget||''} onChange={e=>update(k,{budget:Number(e.target.value)})}/></Field>
          </div>
        })}
        <div className="row-between wrap">
          <div className="inline"><b>同时运行</b><Select aria="同时运行的部门数" options={['1','2','3'].map(n=>[n,n+' 个部门'] as const)} value={String(values.concurrency)} onChange={n=>set({...values,concurrency:Number(n)})}/></div>
          <small>超出后排队，同一部门依次执行。</small>
        </div>
        <small>默认值用于新任务，可在启动前调整。按用量预估，实际以服务账单为准。已确认的计划沿用原设置，模型或计价变化后需重新授权。</small>
        {changed&&<Note tone="warn">设置已更新。<Button variant="text" onClick={()=>set(current)}>载入最新设置</Button></Note>}
        <ErrorText text={task.error}/>
        <div className="wrap"><Button type="submit" variant="primary" busy={task.busy} disabled={!status?.allowed||changed}>保存执行设置</Button></div>
      </form>
      {status&&<details className="hx-fold"><summary>部门研究技能与版本 <ChevronDown size={15}/></summary>
        {units.map(k=><div key={k}><b>{departments[k]}</b>{status.skills[k].map(v=><p key={v.name}><code>{v.name} · {v.version}</code>　{v.description}</p>)}</div>)}
      </details>}
    </section>
    <DeepSeekSettings/>
  </div>
}
