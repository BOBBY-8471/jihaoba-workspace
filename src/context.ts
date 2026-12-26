import {createContext, useContext, useEffect, useState} from 'react'
import type {Kind, Format, State, Role} from '../shared/model'
import type { Design,StyleItem } from '../shared/studio'
import type { ResearchTarget } from '../shared/research'
import type { IdeaRequest } from '../shared/creative'
export type Page='studio'|'home'|'analytics'|'product'|'idea'|'insight'|'images'|'videos'|'live'|'agents'|'materials'|'auto'|'settings'|'library'|'marketing'|'mine'
export const titles:Record<Page,string>={studio:'风格空间',home:'工作台',analytics:'运营分析',product:'商品库',idea:'创意库',insight:'市场需求库',images:'图文作品',videos:'视频作品',live:'直播中心',agents:'数字员工',materials:'企业素材',auto:'自动化中心',settings:'系统设置',library:'作品库',marketing:'营销中心',mine:'我的'}
export type ModalType='quick'|'styleEdit'|'studio'|'styleView'|'reviewAction'|'asset'|'assetForm'|'import'|'stock'|'plan'|'planForm'|'material'|'materialForm'|'produce'|'work'|'manual'|'publish'|'feedback'|'revise'|'copyedit'|'withdraw'|'agent'|'skill'|'member'|'profile'|'setup'|'history'|'search'|'notifications'|'help'|'loginAs'|'schedule'|'scheduleForm'|'confirm'
export type Panel={type:ModalType|'knowledge'|'study'|'studyPreview'|'ideaRun'|'ideaTask'|'ideaSchedule'|'ideaCategories'|'ideaRecords'|'marketDetail'|'marketForm'|'marketMerge'|'marketTask'|'marketCategories';ideaRequest?:IdeaRequest;supply?:import('../shared/creative').SupplyPolicy;target?:ResearchTarget;design?:Design;style?:StyleItem;productIds?:string[];outputs?:{format:Format;platform:string}[];draftId?:string;angle?:string;id?:string;kind?:Kind;ids?:string[];planId?:string;format?:Format;key?:string;title?:string;message?:string;danger?:boolean;onConfirm?:()=>Promise<void>}
export type DemoProfile={name:string;account:string;photo:string;roles:Role[]}
export type SignIn={login:true;companyExists:boolean;demos:DemoProfile[]}
export type Result={id?:string;ids?:string[];count?:number;affected?:number}
export type FeedbackType='ok'|'error'|'info'
export interface App {
  state:State;page:Page;query:URLSearchParams
  go:(page:Page,params?:Record<string,string>)=>void
  show:(m:Panel)=>void;back:()=>void;clear:()=>void
  act:(action:string,data?:unknown)=>Promise<Result>
  refresh:()=>Promise<void>
  auth:(action:string,data?:unknown)=>Promise<void>
  toast:(message:string,type?:FeedbackType)=>void
  confirm:(title:string,message:string,onConfirm:()=>Promise<void>,danger?:boolean)=>void
}
export const AppContext=createContext<App|null>(null)
export const useApp=()=>useContext(AppContext)!
export class ApiError extends Error{
  status:number
  constructor(message:string,status:number){super(message);this.status=status}
}
export async function api<T>(url:string,body?:unknown,signal?:AbortSignal):Promise<T>{
  const upload=body instanceof File||body instanceof Blob
  const res=await fetch('/api/'+url,{
    signal,headers:{'X-Workbench':'1',...(body!==undefined?{'Content-Type':upload?'application/octet-stream':'application/json'}:{})},
    method:body===undefined?'GET':'POST',body:upload?body:JSON.stringify(body),cache:'no-store',
  })
  if(res.status===204)return null as T
  const json=await res.json()
  if(!res.ok)throw new ApiError(json.error||'操作失败，请重试',res.status)
  return json as T
}
export function message(e:unknown){return e instanceof ApiError?e.message:'未能连接本机服务，请检查工作台是否已启动'}
export function useBusy(){
  const [busy,set]=useState(false)
  const [error,setError]=useState('')
  async function run(task:()=>Promise<unknown>){
    if(busy)return
    set(true);setError('')
    try{await task()}catch(e){setError(e instanceof ApiError?e.message:e instanceof Error&&e.message.includes('Failed to fetch')?message(e):e instanceof Error?e.message:'操作失败，请重试')}finally{set(false)}
  }
  return {busy,error,run,setError}
}
export const toQuery=(page:Page,params?:Record<string,string>)=>'#/'+page+(params&&Object.keys(params).length?'?'+new URLSearchParams(params):'')
export function getRoute(){
  const [path,search]=location.hash.replace(/^#\/?/,'').split('?')
  return {page:(Object.hasOwn(titles,path)?path:'home') as Page,query:new URLSearchParams(search)}
}
export function useOutside(ref:React.RefObject<HTMLElement|null>,fn:()=>void,active=true){
  useEffect(()=>{
    if(!active)return
    function close(e:PointerEvent){if(!ref.current?.contains(e.target as Node))fn()}
    function key(e:KeyboardEvent){if(e.key==='Escape')fn()}
    document.addEventListener('pointerdown',close)
    document.addEventListener('keydown',key)
    return ()=>{document.removeEventListener('pointerdown',close);document.removeEventListener('keydown',key)}
  },[fn,active,ref])
}

