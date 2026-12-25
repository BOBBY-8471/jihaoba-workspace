import type {Asset} from './model.ts'

const municipalities = ['北京','天津','重庆','上海']
const provinces = [...municipalities,'河北','山西','辽宁','吉林','黑龙江','江苏','浙江','安徽','福建','江西','山东','河南','湖北','湖南','广东','海南','四川','贵州','云南','陕西','甘肃','青海','台湾','内蒙古','广西','西藏','宁夏','新疆','香港','澳门']

/** Keep original region text on the asset. Never infer a location from the phone prefix. */
export function locationParts(raw:string){
  const text=raw.trim().replace(/[\s·•/、，,>|-]+/g,'')
  const province=provinces.find(p=>text.startsWith(p))||''
  if(municipalities.includes(province))return {province,city:province}
  const rest=text.slice(province.length).replace(/^(?:省|(?:壮族|回族|维吾尔)?自治区|特别行政区)/,'')
  return {province,city:rest.replace(/市$/,'')||province}
}
export const phonePattern=/^1\d{2}(?:\d{4}|\*{4})\d{4}$/
export const runName=(n:number,digit:string)=>(n===11?'十一':'零一二三四五六七八九十'[n]||n)+'连'+digit
export type NumberPattern={name:string;example:string;type:'连号'|'顺子'|'重复'|'对称'|'寓意'|'多段'}
export interface PhoneFacts {
  phone:boolean;masked:boolean;digit:string;length:number;exact:boolean
  patterns:NumberPattern[];primary:string
}
export function analyzeNumber(value:string):PhoneFacts{
  const phone=phonePattern.test(value),masked=value.includes('*')
  const patterns:NumberPattern[]=[]
  if(!phone)return {phone:false,masked,digit:'',length:0,exact:false,patterns,primary:'其他商品'}
  const suffix=value.match(/(\d)\1*$/)![0]
  const digit=suffix[0],length=suffix.length
  // If the preceding character is masked, there could be more identical digits.
  const exact=value.at(-length-1)!=='*'
  function add(type:NumberPattern['type'],name:string,example:string){
    if(!patterns.some(p=>p.name===name))patterns.push({type,name,example})
  }
  if(length>=3)add('连号',(exact?'':'至少')+runName(length,digit),suffix)
  const segments=value.split(/\*+/)
  let longRuns=0
  for(const segment of segments){
    for(const match of segment.matchAll(/(\d)\1{2,}/g)){
      longRuns++
      if(segment===segments.at(-1)&&match.index+match[0].length===segment.length)continue
      if(masked&&segment===segments[0])continue
      add('多段','中间'+runName(match[0].length,match[1]),match[0])
    }
    for(const dir of [1,-1]){
      let longest=''
      for(let i=0;i<segment.length;){
        let end=i+1
        while(end<segment.length&&+segment[end]-+segment[end-1]===dir)end++
        if(end-i>longest.length)longest=segment.slice(i,end)
        i=end
      }
      if(longest.length>=4)add('顺子',dir===1?'顺子':'倒顺子',longest)
    }
    const alternate=Array.from(segment.matchAll(/(?=((\d)(?!\2)\d)(?:\1)+)/g),m=>{
      let i=m.index+2
      while(segment.slice(i,i+2)===m[1])i+=2
      return segment.slice(m.index,i)
    }).sort((a,b)=>b.length-a.length)[0]
    if(alternate)add('重复','交替重复',alternate)
    const pair=segment.match(/(\d)\1(?!\1)(\d)\2/)
    if(pair)add('重复','双对',pair[0])
    const mirror=segment.match(/(\d)(?!\1)(\d)\2\1/)
    if(mirror)add('对称','对称号',mirror[0])
    const block=segment.match(/(?!(\d)\1\1)(\d{3})\2/)
    if(block)add('重复','三位重复',block[0])
    for(const token of ['1688','168','518','520','1314']){
      if(segment.includes(token)&&!(token==='168'&&segment.includes('1688')))add('寓意','含 '+token,token)
    }
  }
  if(longRuns>=2)add('多段','多段连号','')
  if(!patterns.length)add('重复','分段记忆',value.slice(-4))
  const core=patterns.find(p=>p.type==='连号'&&length>=4)
    ||patterns.find(p=>p.name.startsWith('中间')&&p.example.length>=4)
    ||patterns.find(p=>p.example.length>=4&&p.type!=='寓意')
    ||patterns[0]
  return {phone,masked,digit,length,exact,patterns,primary:core.name}
}
export function dataWarnings(a:Asset,facts=analyzeNumber(a.title)){
  const warnings:string[]=[]
  if(!facts.phone)return warnings
  if(!a.carrier)warnings.push('运营商待核实')
  if(a.regionPending)warnings.push('归属地为公式缓存值，待核实')
  if(!locationParts(a.region).province)warnings.push('省份待补充')
  if(a.rentKnown===false)warnings.push(a.tariffText?'套餐条件待核实':'套餐未填写')
  if(facts.masked)warnings.push('号码已脱敏，结构仅按可见数字识别')
  const n=/^[4-8]A$/.test(a.category)?+a.category[0]:0
  if(facts.exact&&((n&&n!==facts.length)||(!n&&facts.length>=4)))warnings.push('企业分类与尾部连号不同，请核对')
  return warnings
}
