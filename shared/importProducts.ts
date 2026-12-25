import {blankAsset,mask,yuan} from './model.ts'
import type {Asset,AssetInput} from './model.ts'
import {carriers,normalizeCarrier,rentLabel} from './promotion.ts'
import {analyzeNumber,dataWarnings,phonePattern} from './phone.ts'

export const headers=['手机号码','运营商','归属地','号码分类','套餐资费','靓号价格','套餐条件']
const aliases:Record<string,string>={手机号:'手机号码',商品号码:'手机号码',号码:'手机号码',号型:'号码分类',分类:'号码分类',归类:'号码分类',号码等级:'号码分类',等级:'号码分类',月租:'套餐资费',套餐:'套餐资费',售价:'靓号价格',价格:'靓号价格',运营商品牌:'运营商',合约条件:'套餐条件'}
export const normalizeNumber=(n:string)=>n.toUpperCase().trim().replace(/＊/g,'*').replace(/[\s\-]/g,'')
export function money(n:string){
  const x=n.trim().replace(/(?:\/月|每月|[,¥￥\s元])/g,'')
  if(!/^\d{1,9}(?:\.\d{1,2})?$/.test(x))throw new Error('金额请填写非负数字，最多保留两位小数')
  return Math.round(Number(x)*100)
}
export function tariff(raw:string){
  const str=raw.trim()
  if(!str)return {rent:0,rentKnown:false,tariffText:''}
  if(/^[¥￥\d\s.,]+(?:元)?(?:\/月|每月)?$/.test(str))return {rent:money(str),rentKnown:true,tariffText:''}
  if(str.length>160||!/[一-龥]/.test(str)||/^[=+\-@#]/.test(str))throw new Error('请核实套餐金额或文字条件')
  return {rent:0,rentKnown:false,tariffText:str}
}

export interface SheetInfo {
  file:string;sheet:string;merges:string[];formulas:string[]
}
export type ImportKind='新增'|'调价'|'资料变化'|'无变化'|'重复'|'需修正'
export type ImportRow={line:number;asset:AssetInput;id?:string;updatedAt?:number;kind:ImportKind;changes:string[];warnings:string[];error:string}
export type ImportPreview={rows:ImportRow[];missing:Asset[];info:SheetInfo}
export const actionable=(r:ImportRow)=>['新增','调价','资料变化'].includes(r.kind)
const clean=(v:unknown)=>String(v??'').trim()
function headerName(v:unknown){
  const k=clean(v).replace(/[（(]元(?:\/月)?[）)]|\/月|\s/g,'')
  return aliases[k]||k
}
function columnIndex(s:string){return [...s].reduce((n,c)=>n*26+c.charCodeAt(0)-64,0)-1}
function differences(old:Asset,v:AssetInput){
  const changes:string[]=[]
  const diff=(label:string,a:string,b:string)=>{if(a!==b)changes.push(label+' '+(a||'空')+' → '+(b||'空'))}
  diff('标价','¥'+yuan(old.price),'¥'+yuan(v.price))
  diff('分类',old.category,v.category)
  diff('归属地',old.region,v.region)
  diff('运营商',old.carrier,v.carrier)
  diff('套餐',rentLabel(old),rentLabel(v))
  diff('办理条件',old.description,v.description)
  diff('归属地核验',old.regionPending?'待核实':'已录入',v.regionPending?'待核实':'已录入')
  return changes
}

/** Read only the approved columns. Missing rows are advisory, never an inventory transition. */
export function previewProducts(table:unknown[][],info:SheetInfo,existing:Asset[]):ImportPreview{
  const header=table.slice(0,20).findIndex(row=>row.map(headerName).includes('手机号码'))
  if(header<0)throw new Error('未找到号码表头。请选择含「号码」或「手机号码」列的工作表。')
  const names=table[header].map(headerName)
  const required=['手机号码','归属地','号码分类','靓号价格']
  const missingCols=required.filter(k=>!names.includes(k))
  if(missingCols.length)throw new Error('缺少列：'+missingCols.join('、'))
  if(headers.some(k=>names.filter(n=>n===k).length>1))throw new Error('表头包含重复列，请检查。')
  const col=(n:string)=>names.indexOf(n)
  const raw=(i:number,n:string)=>clean(table[i]?.[col(n)])
  // Only propagate classifications inside an actual vertical merge.
  const merged=new Map<number,string>()
  for(const ref of info.merges){
    const m=ref.match(/^([A-Z]+)(\d+):\1(\d+)$/)
    if(!m||columnIndex(m[1])!==col('号码分类')||+m[2]<=header+1)continue
    for(let i=+m[2];i<Math.min(+m[3],table.length);i++)merged.set(i,raw(+m[2]-1,'号码分类'))
  }
  const cached=new Set(info.formulas.flatMap(addr=>{
    const m=addr.match(/^([A-Z]+)(\d+)$/)
    return m&&columnIndex(m[1])===col('归属地')?[+m[2]]:[]
  }))
  const products=existing.filter(a=>a.kind==='product'&&phonePattern.test(a.title))
  const byNumber=new Map(products.map(a=>[normalizeNumber(a.title),a]))
  const maskedNumbers=new Set(products.map(a=>mask(a.title)))
  const rows:ImportRow[]=[],seen=new Map<string,ImportRow>()
  for(let i=header+1;i<table.length;i++){
    if(!headers.some(n=>raw(i,n)))continue
    if(rows.length>=500)throw new Error('一次最多导入 500 件商品，请拆分文件')
    const line=i+1
    const title=normalizeNumber(raw(i,'手机号码'))
    const old=byNumber.get(title)
    const original=raw(i,'号码分类')||merged.get(i)||''
    const category=original.toUpperCase().replace(/(级号码|级|号码)$/,'').replace(/^个性号?$/,'个性号码')
    const region=raw(i,'归属地')
    const carrier=normalizeCarrier(raw(i,'运营商').replace(/^(待核实|未知|未填写)$/,'')||old?.carrier||'')
    const description=raw(i,'套餐条件')||old?.description||''
    const origin={file:info.file,sheet:info.sheet,row:line,category:original,cachedRegion:cached.has(line)}
    const asset:AssetInput={...blankAsset('product'),title,category,region,carrier,description,carrierPending:!carrier,
      regionPending:origin.cachedRegion&&(!old||old.region!==region||!!old.regionPending),origin}
    const row:ImportRow={line,asset,id:old?.id,updatedAt:old?.updatedAt,kind:'新增',error:'',changes:[],warnings:[]}
    rows.push(row)
    try{
      if(!phonePattern.test(title))throw new Error('需填写 11 位手机号，中间四位可用 ****')
      const duplicate=seen.get(title)
      if(duplicate){
        duplicate.kind=row.kind='重复'
        duplicate.error='与第 '+line+' 行号码重复'
        throw new Error('与第 '+duplicate.line+' 行号码重复')
      }
      seen.set(title,row)
      if(title.includes('*')&&maskedNumbers.has(title))throw new Error('脱敏号码不能用来判定同一件商品，请用完整号码核对')
      if(!/^(?:[4-8]A|个性号码)$/.test(category)||original.length>32)throw new Error('需填写 4A～8A 或个性号')
      if(!region||/^[=#]/.test(region))throw new Error('归属地缺失或公式无有效缓存，请核对')
      if(carrier&&!carriers.includes(carrier))throw new Error('运营商无法识别，请核实或留空')
      if(region.length>40||description.length>4000)throw new Error('资料长度超出限制')
      asset.price=money(raw(i,'靓号价格'))
      const text=raw(i,'套餐资费')
      Object.assign(asset,!text&&old?{rent:old.rent,rentKnown:old.rentKnown,tariffText:old.tariffText}:tariff(text))
      row.warnings=dataWarnings({...asset,id:'',createdAt:0,updatedAt:0,creator:''},analyzeNumber(title))
      if(!old&&byNumber.has(mask(title)))row.warnings.push('库存有相同首尾的带星号商品，请核对，系统不会自动合并')
      if(old){
        row.changes=differences(old,asset)
        row.kind=old.price!==asset.price?'调价':row.changes.length?'资料变化':'无变化'
        if(old.state!=='active')row.warnings.push(old.state==='out'?'仍为已出库':'仍为暂停推广')
      }
    }catch(e){
      if(row.kind!=='重复')row.kind='需修正'
      row.error=e instanceof Error?e.message:'资料错误'
    }
  }
  if(!rows.length)throw new Error('表头下没有号码记录')
  return {rows,missing:products.filter(a=>a.state!=='out'&&!seen.has(normalizeNumber(a.title))),info}
}
