import {createRoot} from 'react-dom/client'
import {useCallback, useEffect, useRef, useState} from 'react'
import { AlertCircle, CheckCircle2, Info, RotateCw } from 'lucide-react'
import type {State} from '../shared/model'
import {can} from '../shared/model'
import {api,ApiError,AppContext,getRoute,message,toQuery,titles} from './context'
import type {App, Panel, SignIn, FeedbackType, Result} from './context'
import { Brand, Shell } from './Shell'
import { Button } from './ui'
import { Route, Dialogs, Login } from './routes'
import '@fontsource-variable/noto-sans-sc'
import './styles/base.css'
import './styles/shell.css'
import './styles/dashboard.css'
import './styles/modules.css'
import './styles/small.css'
import './styles/libraries.css'
import './styles/studio.css'
import './styles/products.css'
import './styles/ideas.css'
import './styles/market.css'

type Payload=State|SignIn
function Root(){
  const [payload,setData]=useState<Payload>()
  const [error,setError]=useState('')
  const [notice,notify]=useState<{text:string;type:FeedbackType;at:number}>()
  const [route,setRoute]=useState(getRoute)
  const [panels,setPanels]=useState<Panel[]>([])
  const seq=useRef(0),active=useRef<Payload|undefined>(undefined)
  const clear=useCallback(()=>setPanels([]),[])
  const back=useCallback(()=>setPanels(a=>a.slice(0,-1)),[])
  const show=useCallback((m:Panel)=>setPanels(a=>[...a,m]),[])
  const toast=useCallback((text:string,type:FeedbackType='ok')=>notify({text,type,at:Date.now()}),[])
  const go:App['go']=useCallback((page,params)=>{
    clear()
    const next=toQuery(page,params)
    if(next===location.hash)setRoute(getRoute())
    else location.hash=next
    window.scrollTo({top:0,behavior:'instant'})
  },[clear])
  const refresh=useCallback(async(quiet=false)=>{
    const id=++seq.current,prev=active.current
    let since=''
    if(quiet&&prev&&!('login' in prev))since='?since='+encodeURIComponent([prev.space,prev.me.id,prev.view,prev.revision,prev.companyExists].join('/'))
    try{
      const next=await api<Payload|null>('state'+since)
      if(id!==seq.current)return
      setError('')
      if(!next)return
      if(prev&&('login'in next||'login'in prev||prev.me.id!==next.me.id||prev.space!==next.space||prev.view!==next.view))clear()
      active.current=next;setData(next)
    }catch(e){if(id===seq.current)setError(message(e))}
  },[clear])
  const auth:App['auth']=useCallback(async(action,body={})=>{
    try{
      await api(action,body)
      if(action!=='password'){clear();history.replaceState(null,'','#/home');setRoute(getRoute());window.scrollTo(0,0)}
      await refresh()
    }catch(e){if(['view','logout'].includes(action))toast(message(e),'error');else throw e}
  },[clear,toast,refresh])
  const act:App['act']=useCallback(async(action,body={})=>{
    try{
      const result=await api<Result>('do/'+action,body)
      await refresh()
      return result
    }catch(e){
      if(e instanceof ApiError&&[401,403,409].includes(e.status))await refresh()
      throw e
    }
  },[refresh])
  useEffect(()=>{
    void refresh()
    const handle=()=>{setRoute(getRoute());clear();window.scrollTo({top:0,behavior:'instant'})}
    const focus=()=>{if(!document.hidden)void refresh(true)}
    window.addEventListener('hashchange',handle)
    document.addEventListener('visibilitychange',focus)
    return()=>{window.removeEventListener('hashchange',handle);document.removeEventListener('visibilitychange',focus)}
  },[refresh,clear])
  const signed=payload&&!('login' in payload)?payload:null
  const queued=!!signed&&(signed.works.some(w=>w.status==='making'||w.status==='editing')||signed.ideaJobs.some(j=>j.status==='queued'||j.status==='running')||signed.marketJobs?.some(j=>j.status==='queued'||j.status==='running')||signed.productJobs?.some(j=>j.status==='queued'||j.status==='running'))
  useEffect(()=>{
    if(!signed)return
    let rounds=0
    const timer=setInterval(()=>{if(!document.hidden)void refresh(++rounds%(queued?30:12)!==0)},queued?1200:5000)
    const key=(e:KeyboardEvent)=>{
      if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){
        e.preventDefault();if(!panels.length)show({type:'search'})
      }
    }
    window.addEventListener('keydown',key)
    return()=>{clearInterval(timer);window.removeEventListener('keydown',key)}
  },[!!signed,queued,refresh,show,panels.length])
  useEffect(()=>{if(!notice)return;const t=setTimeout(()=>notify(undefined),3100);return()=>clearTimeout(t)},[notice])
  useEffect(()=>{document.body.classList.toggle('dialog-open',!!panels.length)},[panels.length])
  let page=route.page
  if(signed){
    if(signed.view==='staff'&&(!['home','library','marketing','mine','live'].includes(page)||(page==='live'&&!can(signed.me,'live'))))page='home'
    if(signed.view==='admin'&&['library','marketing','mine'].includes(page))page='home'
  }
  useEffect(()=>{document.title=(signed?signed.view==='staff'&&page==='home'?'员工首页':titles[page]:'登录')+' · 美号网 Harness · AI 数字员工工作台'},[page,signed?.view])
  if(!payload)return <div className="splash"><Brand/>{error?<><p>{error}</p><Button icon={RotateCw} onClick={()=>void refresh()}>重新连接</Button></>:<div className="loading-line"/>}</div>
  if(!signed)return <Login data={payload as SignIn} auth={auth}/>
  const ctx:App={state:signed,page,query:route.query,go,show,back,clear,act,refresh,auth,toast,confirm:(title,message,onConfirm,danger=false)=>show({type:'confirm',title,message,onConfirm,danger})}
  return <AppContext.Provider value={ctx}>
    <Shell><Route key={signed.space+signed.me.id+signed.view+page+route.query.toString()}/></Shell>
    {panels.map((m,i)=><Dialogs m={m} key={i+'-'+m.type+'-'+m.id}/>)}
    {error&&<button className="connect-error" onClick={()=>void refresh()}>{error} · 点击重试</button>}
    {notice&&<div className={'toast '+notice.type} role="status" key={notice.at}>{notice.type==='error'?<AlertCircle/>:notice.type==='info'?<Info/>:<CheckCircle2/>}{notice.text}</div>}
  </AppContext.Provider>
}
createRoot(document.getElementById('root')!).render(<Root/>)

