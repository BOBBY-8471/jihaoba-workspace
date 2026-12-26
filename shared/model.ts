import type { Design, StyleItem, Recommendations, DirectionDraft, ShootingPlan } from './studio.ts'
import type {HarnessSettings,ProductJob,ProductSchedule} from './harness.ts'
import type { Knowledge, Study } from './research.ts'
import {ideaCategories} from './creative.ts'
import type {Creative,IdeaConfig,IdeaJob,IdeaSchedule} from './creative.ts'
import type {MarketConfig,MarketJob,MarketPoint,MarketSchedule} from './market.ts'
export type Space = 'demo' | 'company'
export type View = 'admin' | 'staff'
export const kinds = ['product','idea','insight'] as const
export type Kind = typeof kinds[number]
export const kindName: Record<Kind, string> = { product: '商品', idea: '创意', insight: '情报' }
export const deptName: Record<Kind | 'live', string> = {
  product: '企业商品部', idea: '营销创意部', insight: '市场需求部', live: '直播运营部'
}
export const categories = {
  product: ['4A','5A','6A','7A','8A','个性号码'],
  idea: ideaCategories,
  insight: ['高频问题','客户咨询','购买疑虑','行业资讯','平台热点','竞品观察','价格需求','使用场景','内容偏好','销售反馈','直播反馈','其他'],
  material: ['企业资料','业务知识','品牌资产','图片素材','视频素材','文案素材','客户素材','创作参考','运营经验'],
}
export const formatName = { image: '图文', video: '视频' }
export type Format = keyof typeof formatName
export const platforms: Record<Format, string[]> = {
  image: ['小红书','抖音','闲鱼','朋友圈','微信公众号'],
  video: ['抖音','小红书','视频号'],
}
export const angles: Record<Kind,string[]> = {
  product: ['AI 自主策划','商品展示','商品对比','商品合集','价格营销','场景营销','预算推荐','人群推荐','商品卖点','促销营销','自定义营销'],
  idea: ['AI 自主策划','互动竞猜','趣味问答','节日营销','情感故事','投票挑战','自定义营销'],
  insight: ['AI 自主策划','新手指南','知识科普','问题解答','场景分析','对比解读','自定义营销'],
}
export const rights = {
  addProduct: '添加与导入商品', editProduct: '编辑商品资料', stock: '出库与推广管理', live: '使用直播中心',
}
export type Grant = keyof typeof rights
export const roles = ['管理员','运营','销售','员工','主播'] as const
export type Role = typeof roles[number]
export const defaultGrants: Record<Role,Grant[]> = {
  管理员: ['addProduct','editProduct','stock','live'], 运营: ['addProduct','editProduct','stock'], 员工: [], 销售: [], 主播: ['live'],
}
export type Person = { id:string; name:string; photo:string }
export interface Member extends Person {
  account:string; roles:Role[]; grants:Grant[]; enabled:boolean; createdAt:number; updatedAt:number
}
export interface Base {
  id:string; createdAt:number; updatedAt:number; creator:string
}
export interface Asset extends Base {
  kind:Kind; title:string; category:string; description:string; state:'active'|'paused'|'out'
  // Product prices are stored as integer fen.
  price:number; rent:number; rentKnown?:boolean; region:string; carrier:string; photo:string
  // Optional for existing databases. An unknown operator is never a real brand.
  carrierPending?:boolean; regionPending?:boolean; tariffText?:string
  origin?:{file:string;sheet:string;row:number;category:string;cachedRegion:boolean}
  formats:Format[]; source:string; value:'高'|'中'|'低'; topic:string; evidence:string
  creative?:Creative
}
export type AssetInput = Omit<Asset,keyof Base>
export const blankAsset = (kind:Kind):AssetInput => ({
  kind, title:'',category:categories[kind][0],description:'',state:'active',price:0,rent:0,region:'',carrier:'',photo:'',
  formats:['image','video'],source:'',value:'中',topic:'',evidence:''
})
export interface Plan extends Base {
  kind:Kind; title:string; sources:string[]; basis:string; audience:string; strategy:string; platforms:string[]; priority:'高'|'中'|'低'
}
export interface Material extends Base {
  title:string; category:string; description:string; file:string; filename:string
}
export const statusName = {
  review:'待审核', returned:'已退回', making:'正在生成', open:'待领取', held:'已领取', editing:'修改中', published:'已发布', failed:'生成失败', invalid:'已失效'
}
export type WorkStatus = keyof typeof statusName
export interface Feedback {
  views:number; likes:number; inquiries:number; deals:number; memo:string
}
export interface Work extends Base {
  kind:Kind; sources:string[]; planId:string; format:Format; platform:string; angle:string; brief:string
  title:string; body:string; tags:string; cover:string; files:string[]; variant:number
  status:WorkStatus; assignee:string; claimedAt:number; publishedAt:number; publishedBy:string
  generatedAt:number; startedAt:number; reason:string; revision:string; url:string; channelAccount:string; feedback:Feedback|null
  agentId:string; sample:boolean
  design?:Design; productIds?:string[]; shooting?:ShootingPlan; signature?:string; reviewNeeded?:boolean
  productFacts?:Pick<Asset,'id'|'title'|'category'|'price'|'rent'|'rentKnown'|'tariffText'|'carrier'|'region'|'description'>[]
}
export interface Produce {
  kind:Kind; sources:string[]; planId:string; outputs:{format:Format; platform:string}[]
  angle:string; brief:string; quantity:number; split:boolean
  design?:Design; productIds?:string[]; reviewNeeded?:boolean; versions?:Record<string,number>; draftId?:string
}
export interface Agent extends Base {
  kind:Kind|'live'; job:'planner'|'image'|'video'|'live'; title:string; goal:string; input:string; output:string
  enabled:boolean; instructions:string; skills:string[]; tools:string[]
}
export interface Skill extends Base {
  title:string; details:string; category:string; tools:string[]; enabled:boolean; version:number
}
export interface Schedule extends Base {
  type:'live'|'auto'; title:string; at:string; platform:string; hostId:string; description:string; duration:number; target:string
}
export interface Activity {
  id:string; at:number; actor:string; action:string; target:string; label:string; detail:string
}
export interface Notice {id:string; at:number; title:string; content:string; target:string; read:boolean}
export interface State {
  harnessSettings:HarnessSettings[]; productJobs:Omit<ProductJob,'trace'>[];productSchedules:ProductSchedule[]
  space:Space; view:View; me:Member; companyExists:boolean; now:number; revision:number
  people:Person[]; members:Member[]; assets:Asset[]; plans:Plan[]; works:Work[]; materials:Material[]
  knowledge:Knowledge[]; studies:Study[]
  ideaConfig:IdeaConfig[]; ideaJobs:IdeaJob[]; ideaSchedules:IdeaSchedule[]
  ideaTarget?:{goal:number;reserveDays:number}
  marketConfig:MarketConfig[]; marketJobs:MarketJob[]; marketPoints:MarketPoint[]; marketSchedules:MarketSchedule[]
  styles:StyleItem[]; recommendations:Recommendations[]; drafts:DirectionDraft[]
  agents:Agent[]; skills:Skill[]; schedules:Schedule[]; events:Activity[]; notices:Notice[]
}
export type Collection = 'harnessSettings'|'productJobs'|'productSchedules'|'styles'|'recommendations'|'drafts'|'assets'|'plans'|'materials'|'works'|'agents'|'skills'|'schedules'|'knowledge'|'studies'|'ideaConfig'|'ideaJobs'|'ideaSchedules'|'marketConfig'|'marketJobs'|'marketPoints'|'marketSchedules'
export type Item<C extends Collection> = C extends 'productJobs'?ProductJob:State[C][number]
export const DAY = 86400000
export function dayKey(time:number) {return new Date(time+8*3600000).toISOString().slice(0,10)}
export function clock(time:number) {return new Date(time+8*3600000).toISOString().slice(11,16)}
export const stamp = (time:number) => dayKey(time)+' '+clock(time)
export function relative(time:number, now:number) {
  if (!time) return '—'
  if (dayKey(now)===dayKey(time)) return '今天 '+clock(time)
  if (dayKey(now-DAY)===dayKey(time)) return '昨天 '+clock(time)
  return dayKey(time).slice(5).replace('-','/')+' '+clock(time)
}
export function cnDate(time:number) {
  const d = new Date(time+8*3600000)
  return d.getUTCFullYear()+'年'+(d.getUTCMonth()+1)+'月'+d.getUTCDate()+'日 星期'+'日一二三四五六'[d.getUTCDay()]
}
export const yuan = (fen:number) => (fen/100).toLocaleString('zh-CN',{maximumFractionDigits:2})
export const sourceLabel = (a:Pick<Asset,'kind'|'state'>) => a.state==='active'?(a.kind==='product'?'在库':'可用'):a.state==='paused'?(a.kind==='idea'?'待确认':'暂停推广'):(a.kind==='product'?'已出库':'已归档')
export function mask(value:string) {
  return value.replace(/^(1\d{2})\d{4}(\d{4})$/,'$1****$2')
}
export const isAdmin=(m:Member)=>m.roles.includes('管理员')
export const can=(m:Member,g:Grant)=>isAdmin(m)||m.grants.includes(g)
export const canReadNumber=(m:Member)=>can(m,'editProduct')||can(m,'addProduct')
export const author=(s:State,id:string)=>s.people.find(m=>m.id===id)?.name ?? (id==='system'?'系统':'未指定')
export const makerId=(kind:Kind,format:Format) => kind+'-'+format
export const assetLabel=(asset:Pick<Asset,'kind'|'title'>)=>asset.kind==='product'?mask(asset.title):asset.title
export const fileUrl=(key:string)=>/^(sample|studio)\//.test(key)?'/'+key:key?'/api/file/'+encodeURIComponent(key):''

