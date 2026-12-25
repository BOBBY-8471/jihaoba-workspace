import { carriers, normalizeCarrier } from '../shared/promotion.ts'
import { brandModes, numbers, infoFields, effects, ratios, refRoles, resourceTypes } from '../shared/studio.ts'
import { z } from 'zod'
import { roles, kinds, rights, categories } from '../shared/model.ts'

export const str=(max=200)=>z.string().trim().max(max)
export const required=(max=200)=>str(max).min(1,'请填写必填项')
export const id=required(64)
export const account=required(48).regex(/^[a-zA-Z\d_.@-]{3,48}$/,'账号为 3–48 位字母、数字、点、@、横线或下划线')
export const password=z.string().min(8,'密码至少 8 位').max(128).refine(s=>!!s.trim(),'请输入有效密码')
export const memberFields=z.object({name:required(24),account,password})
export const file=str(100).regex(/^([\w.-]+)?$/)
export const kind=z.enum(kinds)
export const format=z.enum(['image','video'])
export const value=z.enum(['高','中','低'])
export const unique=<T extends z.ZodType>(type:T,limit=50)=>z.array(type).max(limit).refine(v=>new Set(v).size===v.length,'请勿重复选择')
const expense=z.number().int().nonnegative().max(99999999999)
export const assetFields=z.object({
  title:required(100),kind,category:required(32),description:str(4000),state:z.enum(['active','paused','out']),
  price:expense,rent:expense,rentKnown:z.boolean().optional(),region:str(40),carrier:str(24).transform(normalizeCarrier),photo:file,
  carrierPending:z.boolean().optional(),regionPending:z.boolean().optional(),tariffText:str(160).optional(),
  origin:z.object({file:required(255),sheet:required(80),row:z.number().int().positive(),category:required(32),cachedRegion:z.boolean()}).optional(),
  formats:z.array(format).min(1).max(2),source:str(500),value,topic:str(240),evidence:str(2000)
}).superRefine((a,ctx)=>{
  if(a.kind==='product'){
    if(!categories.product.includes(a.category))ctx.addIssue({code:'custom',message:'请选择企业提供的号码分类（4A～8A 或个性号码）'})
    if(a.carrier?!carriers.includes(a.carrier)||a.carrierPending:!a.carrierPending)ctx.addIssue({code:'custom',message:'请选择真实运营商或标记待核实'})
    if(a.tariffText&&(a.rentKnown!==false||a.rent!==0))ctx.addIssue({code:'custom',message:'文字套餐不能同时填入月租金额'})
    if(!a.region)ctx.addIssue({code:'custom',message:'请填写商品归属地'})
  }
  if(a.kind==='product'&&!/^(?:1[0-9]{2}(?:[0-9]{4}|\*{4})[0-9]{4}|[\u4e00-\u9fa5][a-zA-Z][·\- ]?[a-zA-Z0-9*]{5,6})$/.test(a.title)){
    ctx.addIssue({code:'custom',path:['title'],message:'请填写 11 位手机号（中间可用 **** 脱敏）或车牌号'})
  }
})
const change={id:id.optional(),updatedAt:z.number().optional()}
export const assetForm=z.object({...change,fields:assetFields})
export const planForm=z.object({...change,fields:z.object({
  title:required(120),kind,sources:unique(id,20).refine(v=>v.length>0,'请选择关联资料'),basis:str(2000),
  audience:str(500),strategy:required(4000),platforms:unique(required(20),8),priority:value,
})})
export const materialForm=z.object({...change,fields:z.object({
  title:required(100),category:z.enum(categories.material),description:str(10000),file,filename:str(160)
})})
export const userForm=z.object({...change,name:required(24),account,roles:unique(z.enum(roles),5).refine(r=>r.length>0,'请分配至少一个角色'),
  grants:unique(z.enum(Object.keys(rights) as (keyof typeof rights)[]),4),enabled:z.boolean(),password:password.optional()})
export const scheduleForm=z.object({...change,fields:z.object({
  title:required(100),type:z.enum(['live','auto']),at:required(32),platform:required(30),target:str(100),
  hostId:str(64),duration:z.number().int().min(1).max(1440),description:str(3000),
})})
export const agentForm=z.object({id,updatedAt:z.number(),instructions:required(4000),skills:unique(id),enabled:z.boolean()})
export const skillForm=z.object({id,updatedAt:z.number(),details:required(2000),enabled:z.boolean()})
export const output=z.object({platform:required(24),format})
const builtFile=str(110).regex(/^(?:(?:studio|sample)\/)?[\w.-]*$/)
const layout=z.number().int().min(1).max(18)
export const design=z.object({
  styleId:str(64),styleName:str(100),visual:str(60),secondary:str(60),elements:unique(required(40),70),
  regionMode:z.enum(['自动读取商品归属地','手动选择城市','不限制地域']),region:str(40),scene:str(60),
  brandMode:z.enum(brandModes),emphasis:z.enum(['轻度','标准','突出']),logo:builtFile,number:z.enum(numbers),
  fields:unique(z.enum(infoFields),12),effect:z.enum(effects),layout,palette:str(60),
  refs:z.array(z.object({file:builtFile,role:z.enum(refRoles)})).max(12),prompt:str(6000),original:str(6000),
  mode:z.enum(['自由模式','补充模式']),negative:str(1000),method:z.enum(['已有素材合成','AI 生成背景','AI 完整生图']),
  ratio:z.enum(ratios),quantity:z.number().int().min(1).max(12),use:z.enum(['封面','正文配图','商品海报','视频封面']),
  lettering:z.enum(['模板排版','AI 生成','混合处理']),title:str(200),subtitle:str(240),background:builtFile,variant:z.number().int().min(0).max(9999)
})
export const styleForm=z.object({...change,fields:z.object({
  type:z.enum(['resource','style','prompt']),title:required(100),file:builtFile,images:unique(builtFile,12),
  category:z.enum(resourceTypes),subject:required(30),visual:required(60),region:str(40),scene:str(60),carrier:str(24),
  elements:unique(required(40),70),matches:unique(required(32),40),layouts:unique(layout,18).refine(xs=>xs.length>0,'请至少选择一种排版'),
  palette:str(60),prompt:str(6000),status:z.enum(['enabled','pending','disabled']),ratio:z.enum(ratios),design:design.optional(),originalId:str(64).optional()
})})
export const draftForm=z.object({...change,kind,sourceIds:unique(id,20),productIds:unique(id,20),design,outputs:z.array(output).max(8),planId:str(64)})
export const previewForm=z.object({ids:unique(id,20),design})
export const produceForm=z.object({kind,customTitle:str(100).optional(),sources:unique(id,20),planId:str(64),
  outputs:z.array(output).min(1,'请选择平台').max(8),angle:required(50),brief:str(1000),quantity:z.number().int().min(1).max(10),split:z.boolean(),design:design.optional(),productIds:unique(id,20).optional(),draftId:id.optional(),versions:z.record(id,z.number()).optional()})
export const workText={title:required(200),body:required(8000),tags:str(480)}
export const manualForm=z.object({kind,sources:unique(id,20),planId:str(64),...workText,platform:required(24),format,
  angle:required(50),cover:file,files:unique(file,12).refine(v=>v.length>0,'请上传作品文件')})
export const publishForm=z.object({id,updatedAt:z.number(),channelAccount:str(100),url:str(1000).refine(v=>!v||/^https?:\/\/\S+$/i.test(v),'发布链接需要以 http:// 或 https:// 开头')})
export const feedbackForm=z.object({id,updatedAt:z.number(),views:expense,likes:expense,inquiries:expense,deals:expense,memo:str(1500)})

