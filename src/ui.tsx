import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode, ButtonHTMLAttributes, FormEvent } from 'react'
import { X, ChevronDown, ChevronLeft, ChevronRight, CircleAlert, Check, FileText, ImagePlus, Inbox, Search, LoaderCircle, UploadCloud, Info } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { Kind, Person, Work, WorkStatus } from '../shared/model'
import { fileUrl, statusName } from '../shared/model'
import { api, useApp, useBusy, useOutside } from './context'
import type { Panel } from './context'

export function Button({children,icon:Icon,variant='plain',className='',busy=false,disabled,...props}:ButtonHTMLAttributes<HTMLButtonElement>&{variant?:'plain'|'primary'|'soft'|'ghost'|'danger'|'text';icon?:LucideIcon;busy?:boolean}){
  return <button type="button" className={`btn ${variant} ${className}`} {...props} disabled={busy||disabled}>{busy?<LoaderCircle size={16} className="spin"/>:Icon?<Icon size={16}/>:null}{children}</button>
}
export function IconButton({label,icon:Icon,onClick,className='',disabled,children}:{label:string;icon:LucideIcon;onClick:()=>void;className?:string;disabled?:boolean;children?:ReactNode}){
  return <button type="button" className={'icon-btn '+className} title={label} aria-label={label} onClick={onClick} disabled={disabled}><Icon size={19}/>{children}</button>
}
export function Avatar({person,size=32}:{person?:Partial<Person>;size?:number}){
  const photo=person?.photo,name=person?.name||'吉'
  return photo?<img width={size} height={size} className="avatar" alt={name} src={'/people/'+photo+'.jpg'}/>
    :<span aria-label={name} style={{width:size,height:size,fontSize:Math.max(size*.4,12)}} className={'avatar avatar-char c'+name.charCodeAt(0)%4}>{name[0]}</span>
}
export function Label({children,tone='gray',dot=false}:{children:ReactNode;tone?:string;dot?:boolean}){
  return <span className={'tag tone-'+tone}>{dot&&<i/>}{children}</span>
}
export function Status({work,personal=false}:{work:Work;personal?:boolean}){
  const tones:Record<WorkStatus,string>={review:'purple',returned:'red',making:'blue',open:'green',held:'orange',editing:'purple',published:'blue',failed:'red',invalid:'gray'}
  return <Label tone={tones[work.status]} dot>{personal&&work.status==='held'?'待发布':statusName[work.status]}</Label>
}
export const kindTone:Record<Kind|'live',string>={product:'green',idea:'purple',insight:'blue',live:'orange'}
export function Platform({name,compact=false}:{name:string;compact?:boolean}){
  const p:{[n:string]:[string,string]}={'小红书':['xhs','小红书'],'抖音':['dy','♪'],'闲鱼':['xy','闲'],'视频号':['sph','∞'],'朋友圈':['pyq','圈'],'微信公众号':['wx','公']}
  const [id,label]=p[name]||['other',name.slice(0,1)]
  return <span className="platform" title={name}><span className={'logo-'+id}>{id==='dy'?<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden><path d="M13 2h3c.35 3.05 2.4 5.07 5.33 5.43v3.39a10.4 10.4 0 0 1-5.35-1.76v7.36a6.18 6.18 0 1 1-6.46-6.21v3.5a2.74 2.74 0 1 0 2.99 2.75V2z" fill="white"/></svg>:label}</span>{!compact&&name}</span>
}
export function PageTitle({title,description,children}:{title:string;description?:ReactNode;children?:ReactNode}){
  return <div className="page-title"><div><h1>{title}</h1>{description&&<p>{description}</p>}</div>{children&&<div className="actions">{children}</div>}</div>
}
export function SectionHead({title,children,aside}:{title:ReactNode;children?:ReactNode;aside?:ReactNode}){
  return <div className="section-head"><div className="head-left"><h2>{title}</h2>{aside}</div>{children&&<div className="actions">{children}</div>}</div>
}
export function More({onClick,children='查看全部'}:{onClick:()=>void;children?:ReactNode}){
  return <button type="button" className="more" onClick={onClick}>{children}<ChevronRight size={15}/></button>
}
export function Segmented<T extends string>({items,value,onChange,style='segment'}:{items:readonly (readonly [T,ReactNode])[];value:T;onChange:(v:T)=>void;style?:'segment'|'tabs'|'pills'}){
  return <div className={style}>{items.map(([k,label])=><button type="button" key={k} className={value===k?'on':''} aria-pressed={value===k} onClick={()=>onChange(k)}>{label}</button>)}</div>
}
export function SearchBox({value,onChange,placeholder='搜索',className='',autoFocus=false}:{value:string;onChange:(t:string)=>void;placeholder?:string;className?:string;autoFocus?:boolean}){
  return <div className={'search-box '+className}><Search size={16}/><input aria-label={placeholder} autoFocus={autoFocus} type="text" value={value} onChange={e=>onChange(e.target.value)} placeholder={placeholder}/>{value&&<button type="button" aria-label="清空" onClick={()=>onChange('')}><X size={14}/></button>}</div>
}
export function Select<T extends string>({value,onChange,options,aria,className='',disabled=false}:{value:T;onChange:(v:T)=>void;options:readonly (T|readonly [T,string])[];aria?:string;className?:string;disabled?:boolean}){
  return <div className={'select '+className}><select aria-label={aria} value={value} onChange={e=>onChange(e.target.value as T)} disabled={disabled}>{options.map(i=>typeof i==='string'?<option key={i} value={i}>{i}</option>:<option key={i[0]} value={i[0]}>{i[1]}</option>)}</select><ChevronDown size={14}/></div>
}
export function Dropdown({trigger,children,align='right',className='',fitViewport=false}:{trigger:ReactNode;children:(close:()=>void)=>ReactNode;align?:'right'|'left';className?:string;fitViewport?:boolean}){
  const [open,setOpen]=useState(false)
  const ref=useRef<HTMLDivElement>(null),popup=useRef<HTMLDivElement>(null)
  useOutside(ref,()=>setOpen(false),open)
  useLayoutEffect(()=>{
    const anchor=ref.current,menu=popup.current
    if(!fitViewport||!open||!anchor||!menu)return
    const position=()=>{
      const rect=anchor.getBoundingClientRect(),gap=8
      const x=align==='left'?rect.left:rect.right-menu.offsetWidth
      const y=rect.bottom+gap+menu.offsetHeight<=innerHeight-gap?rect.bottom+gap:rect.top-gap-menu.offsetHeight
      menu.style.left=Math.max(gap,Math.min(x,document.documentElement.clientWidth-menu.offsetWidth-gap))+'px'
      menu.style.top=Math.max(gap,Math.min(y,innerHeight-menu.offsetHeight-gap))+'px'
    }
    position()
    window.addEventListener('scroll',position,true)
    window.addEventListener('resize',position)
    return ()=>{window.removeEventListener('scroll',position,true);window.removeEventListener('resize',position)}
  },[fitViewport,open,align])
  return <div ref={ref} className={'drop '+className}><div onClick={()=>setOpen(!open)}>{trigger}</div>{open&&<div ref={popup} className={'floating '+(fitViewport?'in-view':align)}>{children(()=>setOpen(false))}</div>}</div>
}
export function Field({label,required,children,hint,wide}:{label:string;required?:boolean;children:ReactNode;hint?:ReactNode;wide?:boolean}){
  return <div className={'field'+(wide?' wide':'')}><div className="field-label">{label}{required&&<b> *</b>}</div>{children}{hint&&<small>{hint}</small>}</div>
}
export function Toggle({value,onChange,label,disabled=false}:{value:boolean;onChange:(v:boolean)=>void;label:string;disabled?:boolean}){
  return <button type="button" aria-label={label} role="switch" aria-checked={value} disabled={disabled} className={'switch'+(value?' is-on':'')} onClick={()=>onChange(!value)}><span/></button>
}
export function Choose({items,selected,onChange,disabled=[]}:{items:readonly string[];selected:string[];onChange:(v:string[])=>void;disabled?:string[]}){
  return <div className="choices">{items.map(k=><button type="button" key={k} aria-pressed={selected.includes(k)} className={selected.includes(k)?'selected':''} disabled={disabled.includes(k)} onClick={()=>onChange(selected.includes(k)?selected.filter(x=>x!==k):[...selected,k])}>{selected.includes(k)&&<Check size={13}/>}{k}</button>)}</div>
}
export function ErrorText({text}:{text?:string}){return text?<div className="error-text" role="alert"><CircleAlert size={16}/>{text}</div>:null}
export function Note({children,tone='info'}:{children:ReactNode;tone?:'info'|'warn'|'green'}){
  return <div className={'note '+tone}><Info size={16}/><div>{children}</div></div>
}
export function Empty({title='暂无记录',detail,children,icon:Icon=Inbox}:{title?:string;detail?:string;children?:ReactNode;icon?:LucideIcon}){
  return <div className="empty"><div><Icon size={29}/></div><strong>{title}</strong>{detail&&<p>{detail}</p>}{children}</div>
}
export function Pagination({total,page,size,onChange}:{total:number;page:number;size:number;onChange:(n:number)=>void}){
  const count=Math.ceil(total/size)
  if(!total)return null
  const start=Math.max(1,Math.min(count-4,page-2))
  return <div className="pagination"><span>共 {total} 条</span>{count>1&&<div><button aria-label="上一页" disabled={page<=1} onClick={()=>onChange(page-1)}><ChevronLeft size={16}/></button>{Array.from({length:Math.min(5,count)},(_,i)=>start+i).map(k=><button key={k} onClick={()=>onChange(k)} className={k===page?'current':''}>{k}</button>)}<button aria-label="下一页" disabled={page>=count} onClick={()=>onChange(page+1)}><ChevronRight size={16}/></button></div>}</div>
}
export function usePage<T>(list:T[],size=12,watch='',initialPage=1){
  const [p,set]=useState(initialPage)
  const previous=useRef(watch)
  useEffect(()=>{if(previous.current!==watch){previous.current=watch;set(1)}},[watch])
  const page=Math.max(1,Math.min(p,Math.ceil(list.length/size)))
  return {rows:list.slice((page-1)*size,page*size),page,pager:<Pagination total={list.length} page={page} size={size} onChange={n=>{set(n);window.scrollTo({top:0,behavior:'instant'})}}/>}
}
export function Drawer({title,children,footer,size='medium',onClose,onSubmit,sub,busy=false,className=''}:{title:ReactNode;children:ReactNode;footer?:ReactNode;size?:'medium'|'small'|'large'|'side'|'work';onClose?:()=>void;onSubmit?:(e:FormEvent)=>void;sub?:ReactNode;busy?:boolean;className?:string}){
  const {back}=useApp()
  const ref=useRef<HTMLDivElement>(null)
  const key=useId()
  const exit=()=>{if(!busy)(onClose||back)()}
  const start=useRef(false)
  useEffect(()=>{
    const last=document.activeElement as HTMLElement
    const box=ref.current!
    if(!box.contains(document.activeElement))(box.querySelector<HTMLElement>('[autofocus]')||box).focus({preventScroll:true})
    return ()=>{if(last?.isConnected)last.focus({preventScroll:true})}
  },[])
  function keydown(e:React.KeyboardEvent){
    if(e.key==='Escape'){e.preventDefault();e.stopPropagation();exit()}
    if(e.key!=='Tab')return
    const nodes=[...ref.current!.querySelectorAll<HTMLElement>('button:enabled,textarea:enabled,input:enabled,select:enabled,[href],[tabindex="0"]')].filter(e=>e.offsetWidth>0)
    if(!nodes.length)return
    if(e.shiftKey&&(nodes[0]===document.activeElement||document.activeElement===ref.current)){e.preventDefault();nodes.at(-1)?.focus()}
    if(!e.shiftKey&&nodes.at(-1)===document.activeElement){e.preventDefault();nodes[0]?.focus()}
  }
  const inner=<><header className="modal-head"><div><h2 id={key}>{title}</h2>{sub&&<p>{sub}</p>}</div><IconButton label="关闭" icon={X} onClick={exit} disabled={busy}/></header><div className="modal-body">{children}</div>{footer&&<footer className="modal-footer">{footer}</footer>}</>
  return <div className={'shade '+size} onMouseDown={e=>{start.current=e.target===e.currentTarget}} onClick={e=>{if(start.current&&e.target===e.currentTarget)exit()}}><div ref={ref} className={'modal '+className} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={key} onKeyDown={keydown}>{onSubmit?<form onSubmit={e=>{e.preventDefault();onSubmit(e)}}>{inner}</form>:inner}</div></div>
}
export function SubmitBar({busy,error,label='保存',disabled=false,danger=false,children}:{busy?:boolean;error?:string;label?:string;disabled?:boolean;danger?:boolean;children?:ReactNode}){
  const {back}=useApp()
  return <><ErrorText text={error}/>{children}<div className="footer-right"><Button onClick={back} disabled={busy}>取消</Button><Button variant={danger?'danger':'primary'} busy={busy} type="submit" disabled={disabled}>{label}</Button></div></>
}
export function Confirmation({m}:{m:Panel}){
  const task=useBusy(),{back}=useApp()
  return <Drawer title={m.title} size="small" busy={task.busy} onSubmit={()=>task.run(async()=>{await m.onConfirm?.();back()})} footer={<SubmitBar {...task} label={m.key||'确认'} danger={m.danger}/>}><p className="prose">{m.message}</p></Drawer>
}
export function Upload({kind='image',scope,value,onChange,title,filename}:{kind?:'image'|'video'|'any';scope:'work'|'asset'|'material'|'studio'|'idea';value:string;onChange:(key:string,name:string)=>void;title?:string;filename?:string}){
  const input=useRef<HTMLInputElement>(null)
  const {run,error,busy}=useBusy()
  const accept=kind==='image'?'.jpg,.jpeg,.png,.webp':kind==='video'?'.mp4,.webm':'.png,.jpg,.jpeg,.webp,.mp4,.webm,.pdf'
  return <div><input ref={input} type="file" accept={accept} hidden onChange={e=>{
    const file=e.target.files?.[0];e.target.value='';if(!file)return
    void run(async()=>{const {key}=await api<{key:string}>('upload/'+scope,file);onChange(key,file.name)})
  }}/>
  {value?<div className="uploaded">{/\.(jpg|png|webp)$/i.test(value)?<img src={fileUrl(value)} alt="上传预览"/>:<FileText size={22}/>}<span>{filename||'文件已上传'}</span><Button variant="text" onClick={()=>input.current?.click()} busy={busy}>更换</Button><IconButton label="移除文件" icon={X} onClick={()=>onChange('','')}/></div>:<button type="button" className="uploader" onClick={()=>input.current?.click()} disabled={busy}>{busy?<LoaderCircle size={18} className="spin"/>:kind==='image'?<ImagePlus size={21}/>:<UploadCloud size={21}/>}{busy?'正在上传…':title||'选择文件'}</button>}<ErrorText text={error}/></div>
}

