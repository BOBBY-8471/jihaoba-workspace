import {z} from 'zod'
import {isAdmin,canReadNumber,assetLabel} from '../shared/model.ts'
import type {Asset,Base} from '../shared/model.ts'
import {factConflict,recommend,styleCompatible,unique,multipleCarriers} from '../shared/studio.ts'
import type {Design,StyleItem} from '../shared/studio.ts'
import {ensure,uid} from './database.ts'
import type {Store,Session} from './database.ts'
import {builtinFiles} from './styles.ts'
import * as v from './validation.ts'

export function usableImage(db:Store,s:Session,file:string){
  if(builtinFiles.has(file))return true
  if(!/^(?:sample\/(?:\d+(?:\.page)?|history-[a-z]+)|[\w-]+)\.(jpg|png|webp)$/.test(file))return false
  if(file.startsWith('sample/'))return db.space==='demo'&&db.all('works').some(w=>w.cover===file||w.files.includes(file))
  const f=db.db.prepare('SELECT owner,scope FROM files WHERE name=?').get(file) as {owner:string;scope:string}|undefined
  if(!f)return false
  const full=isAdmin(s.member)&&s.view==='admin'
  if(f.scope==='material')return full&&db.all('materials').some(m=>m.file===file)
  if(f.scope==='studio')return f.owner===s.member.id||full||db.all('styles').some(i=>i.status==='enabled'&&[i.file,...i.images].includes(file))||
    db.all('works').some(w=>w.assignee===s.member.id&&w.design&&(w.design.background===file||w.design.refs.some(ref=>ref.file===file)))
  if(f.scope==='work')return db.all('works').some(w=>(w.cover===file||w.files.includes(file))&&(full||w.status==='published'||w.assignee===s.member.id))
  return f.scope==='asset'&&db.all('assets').some(a=>a.photo===file)
}
export function validateDesign(db:Store,s:Session,d:Design,ps:Asset[],final=false){
  if(d.number==='完整号码'&&ps.length)ensure(canReadNumber(s.member),'无权查看完整号码，请使用脱敏展示。',403)
  if(d.styleId){
    const style=db.need('styles',d.styleId)
    ensure(style.status==='enabled','所选风格未启用，请更换风格')
    if(ps.length)ensure(styleCompatible(style,ps),'风格限定的运营商与所选商品不符，请更换风格')
  }
  for(const file of unique([d.background,d.logo,...d.refs.map(r=>r.file)])){
    if(!file)continue
    ensure(usableImage(db,s,file),'图片已移除或无权使用，请重新选择',403)
    const limited=db.all('styles').filter(i=>i.file===file&&i.carrier&&i.status==='enabled'&&(i.category==='品牌素材'||i.id==='style-'+file.split('/').at(-1)?.split('.')[0]))
    if(ps.length&&limited.length)ensure(limited.some(i=>styleCompatible(i,ps)),'品牌素材与当前运营商不一致')
  }
  if(d.brandMode==='Logo 展示'&&d.fields.includes('运营商')){
    ensure(d.logo&&db.all('styles').some(i=>i.file===d.logo&&i.category==='品牌素材'&&i.status==='enabled'&&!!i.carrier&&styleCompatible(i,ps)),'请选择与商品运营商一致、已启用的企业品牌素材')
  }
  const conflict=factConflict(d,ps)
  ensure(!conflict,conflict)
  if(final){
    if(ps.length>1)ensure([10,11,17].includes(d.layout),'请选择双号码对比、多号码合集或多运营商对比排版')
    if([10,11,17].includes(d.layout)||d.number==='多号码展示'||d.brandMode==='对比展示')ensure(ps.length>=2,'对比与合集需要至少两个在库商品')
    if(d.layout===10)ensure(ps.length===2,'双号码对比只支持两个商品')
    if(d.layout===17)ensure(multipleCarriers(ps),'多运营商对比需要选择不同运营商的商品')
    ensure(ps.length<=6,'单张海报最多展示 6 个号码，请减少商品数量')
    if(d.number==='完整号码')ensure(ps.every(p=>!p.title.includes('*')),'原始资料为脱敏号码，无法恢复完整号码')
    ensure(d.title||ps.length,'请填写创作标题')
    ensure(d.fields.includes('主标题')&&d.title||ps.length&&d.fields.includes('手机号码')||d.fields.includes('副标题')&&d.subtitle,'画面至少保留一个标题或商品号码')
  }
}
export const studioActions=new Set(['style','favorite','recommend','draft','dropDraft','deleteStyle'])
export function studioAct(db:Store,s:Session,action:string,data:unknown,now:number){
  const user=s.member.id
  const admin=isAdmin(s.member)&&s.view==='admin'
  const base=(old?:Base):Base=>({id:old?.id||uid(),creator:old?.creator||user,createdAt:old?.createdAt||now,updatedAt:Math.max(now,(old?.updatedAt||0)+1)})
  const fresh=(old:Base,t?:number)=>ensure(old.updatedAt===t,'记录已更新，请刷新后重试',409)
  if(action==='recommend'){
    const {id}=z.object({id:v.id}).parse(data)
    const a=db.need('assets',id)
    ensure(a.state==='active','资料已暂停、出库或归档，不能生成推荐',409)
    ensure(db.need('agents',a.kind+'-planner').enabled,'对应的营销策划岗位已停用')
    const old=db.find('recommendations',id),round=old?old.round+1:0
    const styles=db.all('styles').filter(i=>admin||!i.originalId)
    const matches=recommend(styles,a,db.all('works'),now,round)
    ensure(matches.length,'暂无可用的适配风格，请先在风格空间启用风格')
    db.put('recommendations',{...base(old),id,round,styleIds:matches.map(m=>m.style.id)})
    db.log(user,'推荐方案',id,assetLabel(a),'本地规则 · '+matches.length+' 个方向')
    return {id,count:matches.length}
  }
  if(action==='draft'){
    const {id,updatedAt,...input}=v.draftForm.parse(data)
    const old=id?db.need('drafts',id):undefined
    if(old){ensure(old.creator===user,'只能修改自己的草稿',403);fresh(old,updatedAt)}
    const ps:Asset[]=[]
    for(const key of unique([...input.sourceIds,...input.productIds])){
      const a=db.need('assets',key)
      ensure(a.state==='active','关联资料已不可用于推广',409)
      if(a.kind==='product')ps.push(a)
    }
    validateDesign(db,s,input.design,ps)
    const item=db.put('drafts',{...base(old),...input})
    return {id:item.id}
  }
  if(action==='dropDraft'){
    const {id}=z.object({id:v.id}).parse(data)
    ensure(db.need('drafts',id).creator===user,'只能移除自己的草稿',403)
    db.remove('drafts',id)
    return {}
  }
  ensure(admin,'请使用管理端维护风格空间',403)
  if(action==='style'){
    const {id,fields,updatedAt}=v.styleForm.parse(data)
    const old=id?db.need('styles',id):undefined
    if(old){fresh(old,updatedAt);ensure(old.type===fields.type,'不能转换素材类型')}
    if(fields.type==='prompt')ensure(fields.prompt,'请填写画面要求')
    else ensure(fields.file,'请上传或选择一张预览图')
    if(fields.category==='品牌素材')ensure(fields.carrier&&fields.file&&!builtinFiles.has(fields.file),'请指定运营商并上传对应的品牌素材')
    for(const file of [fields.file,...fields.images].filter(Boolean))ensure(usableImage(db,s,file),'请选择已上传的图片',403)
    if(fields.originalId)ensure(db.need('materials',fields.originalId).file===fields.file,'企业素材已变更')
    if(fields.design){
      for(const file of [fields.design.background,fields.design.logo,...fields.design.refs.map(r=>r.file)].filter(Boolean))ensure(usableImage(db,s,file),'搭配引用的图片不可用',403)
    }
    const item:StyleItem={...base(old),...fields,favorites:old?.favorites||[]}
    db.put('styles',item)
    db.log(user,old?'更新风格资产':'添加风格资产',item.id,item.title,item.category)
    return {id:item.id}
  }
  const {id,updatedAt}=z.object({id:v.id,updatedAt:z.number().optional()}).parse(data)
  const item=db.need('styles',id)
  if(action==='favorite'){
    const favorites=item.favorites.includes(user)?item.favorites.filter(i=>i!==user):[...item.favorites,user]
    db.put('styles',{...item,favorites})
    return {id}
  }
  fresh(item,updatedAt)
  ensure(item.creator!=='system','内置风格可停用并保留，不能删除')
  ensure(!db.all('works').some(w=>w.design?.styleId===id)&&!db.all('drafts').some(d=>d.design.styleId===id),'已有作品或草稿引用，请改用停用状态')
  db.remove('styles',id)
  db.log(user,'移除风格资产',id,item.title)
  return {}
}

