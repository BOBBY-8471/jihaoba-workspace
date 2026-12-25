import {activityLabels} from '../shared/research'
import { useId, useMemo, useRef, useState, useLayoutEffect } from 'react'
import { ArrowDownRight, ArrowUpRight, ArrowRight, ChevronDown, CircleCheck, Package, Lightbulb, Radar, Radio, Files, Image as ImageIcon, PackagePlus, Plus, Inbox, UserRoundCheck, Send, Play, ChevronRight, ChartNoAxesCombined } from 'lucide-react'
import { dayKey,fileUrl,deptName,clock,relative,author,formatName } from '../shared/model'
import type { State,Work, Kind } from '../shared/model'
import { Avatar, Button, Dropdown, Empty, Label, More, Platform, SectionHead, Segmented, Status, kindTone } from './ui'
import { useApp } from './context'
import { daily,execution } from './stats'
import type {Totals} from './stats'

type Pt=[number,number]
function curve(pts:Pt[]){
  if(!pts.length)return ''
  const d=['M'+pts[0].join(',')]
  for(let i=1;i<pts.length;i++){
    const a=pts[i-1],b=pts[i],prev=pts[i-2]||a,next=pts[i+1]||b
    const dx=(b[0]-a[0])/3
    const tangent=(l:Pt,mid:Pt,r:Pt)=>((mid[1]-l[1])*(r[1]-mid[1])<=0)?0:(r[1]-l[1])/(r[0]-l[0])
    const da=i===1?(b[1]-a[1])/(b[0]-a[0]):tangent(prev,a,b)
    const db=i===pts.length-1?(b[1]-a[1])/(b[0]-a[0]):tangent(a,b,next)
    d.push('C'+[a[0]+dx,a[1]+da*dx,b[0]-dx,b[1]-db*dx,...b].join(','))
  }
  return d.join(' ')
}
function Sparkline({data,color}:{data:number[];color:string}){
  const id=useId()
  const lo=Math.min(...data),span=Math.max(...data)-lo||1
  const path=curve(data.map((v,i)=>[i*116/(data.length-1),39-(v-lo)*32/span]))
  return <svg className="spark" viewBox="0 0 116 52" preserveAspectRatio="none" aria-hidden>
    <defs><linearGradient id={id} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={color} stopOpacity=".21"/><stop offset="1" stopColor={color} stopOpacity="0"/></linearGradient></defs>
    <path d={path+'L116,52 L0,52Z'} fill={'url(#'+id+')'}/>
    <path d={path} fill="none" stroke={color} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke"/>
  </svg>
}
function Metrics({rows}:{rows:Totals[]}){
  const {go}=useApp()
  return <div className="metric-grid">{[
    {title:'今日产出',Icon:Files,color:'#08ab7c',tone:'green',values:rows.map(d=>d.image+d.video),target:'created'},
    {title:'待领取作品',Icon:Inbox,color:'#478bf5',tone:'blue',values:rows.map(d=>d.open),target:'open'},
    {title:'今日领取',Icon:UserRoundCheck,color:'#9066ed',tone:'purple',values:rows.map(d=>d.held),target:'claimed'},
    {title:'今日发布',Icon:Send,color:'#f3993d',tone:'orange',values:rows.map(d=>d.published),target:'published'},
  ].map(({title,Icon,color,tone,values,target})=>{
    const n=values.at(-1)!,y=values.at(-2)!,diff=n-y
    return <button key={title} className="box metric" onClick={()=>go('analytics',{metric:target,days:'1'})}>
      <div className="metric-name"><span className={'metric-icon tone-'+tone}><Icon size={18}/></span>{title}</div>
      <div className="metric-value">{n.toLocaleString('zh-CN')}</div>
      <div className="compare">较昨日{diff===0?<span>持平</span>:<b className={diff>0?'positive':'negative'}>{diff>0?<ArrowUpRight size={15}/>:<ArrowDownRight size={15}/>}{y?Math.abs(diff*100/y).toFixed(1)+'%':Math.abs(diff)+' 件'}</b>}</div>
      <Sparkline data={values} color={color}/>
    </button>
  })}</div>
}
export function RangeMenu({days,onChange,options=[7,14,30]}:{days:number;onChange:(n:number)=>void;options?:number[]}){
  const name=(n:number)=>n===1?'今天':'近 '+n+' 天'
  return <Dropdown trigger={<button type="button" className="range-menu">{name(days)}<ChevronDown size={14}/></button>}>{close=><div className="menu compact-menu">{options.map(n=><button key={n} className={n===days?'selected':''} onClick={()=>{onChange(n);close()}}>{name(n)}{days===n&&<CircleCheck size={14}/>}</button>)}</div>}</Dropdown>
}
export const trendLines=[
  {name:'图文作品',key:'image',color:'#0aaf80'},
  {name:'视频作品',key:'video',color:'#508df6'}
] as const
export function Trend({fixedDays}:{fixedDays?:number}){
  const {state}=useApp()
  const [days,setDays]=useState(7)
  const [hover,setHover]=useState<number|null>(null)
  const [hide,setHide]=useState('')
  const [width,setWidth]=useState(620)
  const ref=useRef<HTMLDivElement>(null)
  const rows=useMemo(()=>daily(state,fixedDays||days),[state,days,fixedDays])
  const entries=trendLines.filter(l=>l.key!==hide)
  const maximum=Math.max(...entries.flatMap(e=>rows.map(r=>r[e.key])),1)
  const step=([1,2,5,10,15,20,25,30,40,50,75,100,200,500,1000,2000].find(k=>maximum/k<=6)||Math.ceil(maximum/6))
  const intervals=Math.max(4,Math.ceil(maximum/step))
  const top=step*intervals
  const height=230,left=width<410?30:37,right=width-17,yBottom=height-31
  const dx=(right-left)/Math.max(1,rows.length-1)
  const x=(i:number)=>rows.length>1?i*dx+left:width/2
  const y=(n:number)=>yBottom-(n/top)*(yBottom-15)
  const id=useId()
  useLayoutEffect(()=>{
    const observer=new ResizeObserver(([entry])=>setWidth(Math.max(230,entry.contentRect.width)))
    observer.observe(ref.current!)
    return ()=>observer.disconnect()
  },[])
  const idx=hover===null?null:Math.max(0,Math.min(rows.length-1,hover))
  const ticks=Math.min(rows.length-1,width<450?4:6)
  const labels=new Set(Array.from({length:ticks+1},(_,i)=>Math.round(i*(rows.length-1)/(ticks||1))))
  const legend=<div className="legend">{trendLines.map(t=><button type="button" key={t.key} onClick={()=>setHide(t.key===hide?'':t.key)} className={hide===t.key?'muted':''} aria-pressed={hide!==t.key}><i style={{background:t.color}}/>{t.name}</button>)}</div>
  return <section className="box trend">
    <SectionHead title="作品产出趋势">{legend}{!fixedDays&&<RangeMenu days={days} onChange={d=>{setDays(d);setHover(null)}}/>}</SectionHead>
    <div ref={ref} className="chart" role="group" tabIndex={0} aria-label="图文和视频每日产出，使用左右方向键查看数据"
      onPointerMove={e=>{setHover(Math.round((e.clientX-e.currentTarget.getBoundingClientRect().left-left)/dx))}}
      onPointerLeave={()=>setHover(null)} onBlur={()=>setHover(null)}
      onKeyDown={e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();setHover((idx??0)+(e.key==='ArrowLeft'?-1:1))}if(e.key==='Escape')setHover(null)}}>
      <svg width="100%" height="100%" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none">
        <defs>{trendLines.map(line=><linearGradient key={line.key} id={id+line.key} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={line.color} stopOpacity=".16"/><stop offset="1" stopColor={line.color} stopOpacity=".012"/></linearGradient>)}</defs>
        {Array.from({length:intervals+1},(_,i)=><g key={i}><text x={left-14} y={y(i*step)+4} textAnchor="end">{i*step}</text><line x1={left} x2={right} y1={y(i*step)} y2={y(i*step)} stroke="#e7ecf0" strokeDasharray={i?'4 4':undefined}/></g>)}
        {rows.map((row,i)=>labels.has(i)&&<text key={i} x={x(i)} y={height-5} textAnchor="middle">{row.key.slice(5).replace('-','/')}</text>)}
        {entries.map(line=>{
          const path=curve(rows.map((r,i)=>[x(i),y(r[line.key])]))
          return <g key={line.key}><path d={path+' L'+right+','+yBottom+' L'+left+','+yBottom+'Z'} fill={'url(#'+id+line.key+')'}/><path d={path} stroke={line.color} strokeWidth="2.6" strokeLinecap="round" fill="none"/>
            {rows.map((r,i)=>(rows.length<=7||idx===i)&&<circle key={i} cx={x(i)} cy={y(r[line.key])} r={idx===i?4.7:3.25} fill="white" stroke={line.color} strokeWidth="2.1"/>)}
          </g>
        })}
        {idx!==null&&<line x1={x(idx)} x2={x(idx)} y1={10} y2={yBottom} stroke="#a6b5be" strokeDasharray="3 3"/>}
      </svg>
      {idx!==null&&<div role="status" className="chart-tip" style={{left:Math.min(width-153,Math.max(0,x(idx)+(x(idx)>width*.56?-160:16)))}}><b>{rows[idx].key}</b>{entries.map(l=><div key={l.key}><i style={{background:l.color}}/>{l.name}<strong>{rows[idx][l.key]}</strong></div>)}</div>}
    </div>
  </section>
}
export const departmentIcons={product:Package,idea:Lightbulb,insight:Radar,live:Radio}
export const depts:(Kind|'live')[]=['product','idea','insight','live']
function Team(){
  const {state,go}=useApp()
  return <section className="box team">
    <div className="team-spot"><div className="orbit-art"/><div className="tiny-star a"/><div className="tiny-star b"/><div className="tiny-star c"/><img src="/robot.webp" alt="" className="team-robot"/></div>
    <div className="team-info"><button onClick={()=>go('agents')}><h2>数字员工</h2><ArrowRight size={17}/></button>
      <p><strong>{state.agents.length}</strong> 位数字员工<span/> <b>{depts.length}</b> 个部门</p></div>
    <div className="team-list">
      {depts.map(k=>{
        const Icon=departmentIcons[k]
        const group=state.agents.filter(a=>a.kind===k)
        const amount=k==='insight'?(state.marketPoints||[]).filter(p=>!p.ignored&&!p.archived&&p.origin!=='演示示例'&&dayKey(p.createdAt)===dayKey(state.now)).length:
          state.works.filter(w=>w.kind===k&&w.agentId&&w.generatedAt&&dayKey(w.generatedAt)===dayKey(state.now)).length
        return <button key={k} onClick={()=>go('agents',{dept:k})}>
          <span className={'dept-icon tone-'+kindTone[k]}><Icon size={17}/></span>
          <strong>{deptName[k]}</strong><span className="team-n">{group.length} 人</span>
          <span className="team-output">{k==='live'?'已排 '+state.schedules.filter(s=>s.type==='live').length+' 场':<>{k==='insight'?'今日新增需求':'今日产出'} <b>{amount}</b></>}</span>
          <ChevronRight size={15}/>
        </button>
      })}
    </div>
  </section>
}
export function Thumb({work:w,showType=true}:{work:Work;showType?:boolean}){
  return <div className={'thumb'+(!w.cover?' blank':'')}>{w.cover?<img loading="eager" src={fileUrl(w.cover)} alt={w.title}/>:<div className="pending-cover"><img src="/head.webp" alt=""/><small>{w.status==='making'?'正在生成样稿':'暂无预览'}</small></div>}
    {showType&&<span className="format-pill">{w.format==='image'?<ImageIcon size={13}/>:<Play size={11} fill="currentColor"/>}{formatName[w.format]}</span>}
  </div>
}
function Recent(){
  const [value,set]=useState<'all'|'image'|'video'>('all')
  const {state,show,go}=useApp()
  const works=state.works.filter(w=>w.status!=='invalid'&&(value==='all'||w.format===value)).toSorted((a,b)=>b.createdAt-a.createdAt).slice(0,5)
  return <section className="box latest">
    <SectionHead title="最新作品" aside={<Segmented items={[['all','全部'],['image','图文'],['video','视频']]} value={value} onChange={set}/>}>
      <More onClick={()=>go(value==='video'?'videos':'images')}>查看全部</More>
    </SectionHead>
    {works.length?<div className="latest-grid">{works.map(w=><button key={w.id} className="latest-item" onClick={()=>show({type:'work',id:w.id})}>
      <Thumb work={w}/><strong title={w.title}>{w.title}</strong><span className="latest-detail"><Platform name={w.platform}/><Status work={w}/></span>
    </button>)}</div>:<Empty title="暂无作品" detail="从商品、创意或情报发起制作，也可以上传已有成品。"/>}
  </section>
}
export function Execution({days=1,limit=0}:{days?:number;limit?:number}){
  const {state,go}=useApp()
  return <section className="box execution">
    <SectionHead title={limit?'今日员工执行':'员工执行情况'}>{!!limit&&<More onClick={()=>go('analytics')}>运营分析</More>}</SectionHead>
    <div className="scroll-table"><table><thead><tr><th>成员</th><th>发起制作</th><th>领取</th><th>发布</th><th>待处理</th></tr></thead><tbody>
      {execution(state,days).slice(0,limit||undefined).map(({member,started,held,published,pending})=><tr key={member.id}>
        <td><div className="inline"><Avatar person={member} size={27}/>{member.name}</div></td><td>{started}</td><td>{held}</td><td>{published}</td><td>{pending}</td></tr>)}
    </tbody></table></div>
  </section>
}
export function ActivityList({state,rows=state.events.slice(0,6)}:{state:State;rows?:State['events']}){
  const {show}=useApp()
  const label=activityLabels(state)
  return <div className="activity-list">{rows.length?rows.map(e=>{
    const work=state.works.find(w=>w.id===e.target)
    const asset=state.assets.find(a=>a.id===e.target)
    return <button key={e.id} disabled={!work&&!asset} onClick={()=>show({type:work?'work':'asset',id:e.target})}><i/><span><strong>{author(state,e.actor)}</strong> {e.action} · {label(e)}</span><time title={relative(e.at,state.now)}>{dayKey(e.at)===dayKey(state.now)?clock(e.at):dayKey(e.at).slice(5)}</time></button>
  }):<Empty title="暂无操作记录"/>}</div>
}
export function Dashboard(){
  const {state,show,go}=useApp()
  const hour=Number(clock(state.now).slice(0,2))
  const greeting=hour<5?'夜深了':hour<11?'早上好':hour<14?'中午好':hour<18?'下午好':'晚上好'
  const dates=new Date(state.now+8*3600000)
  const rows=useMemo(()=>daily(state,14),[state])
  return <div className="dashboard page-stack">
    <div className="welcome"><div className="welcome-line">
      <h1>{greeting}，{state.me.name}</h1><span className="welcome-date">{dates.getUTCFullYear()}年{dates.getUTCMonth()+1}月{dates.getUTCDate()}日<span>星期{'日一二三四五六'[dates.getUTCDay()]}</span></span>
    </div>
    <div className="actions"><Button icon={PackagePlus} onClick={()=>show({type:'assetForm',kind:'product'})}>添加商品</Button><Button variant="primary" icon={Plus} onClick={()=>show({type:'produce'})}>发起制作</Button></div></div>
    <Metrics rows={rows}/>
    <div className="dash-main"><Trend/><Team/></div>
    <Recent/>
    <div className="dash-main lower"><Execution limit={5}/><section className="box recent-actions"><SectionHead title="团队动态"><More onClick={()=>go('settings',{tab:'log'})}>全部记录</More></SectionHead><ActivityList state={state}/></section></div>
  </div>
}

