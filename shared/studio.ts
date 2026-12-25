import { assetLabel, categories, mask, yuan } from './model.ts'
import type { Asset, Base, Work, Kind, Format } from './model.ts'
import { carrierShort, carriers, city, features, grade, linkedIds, normalizeCarrier, rentLabel, tailOf, daysSince } from './promotion.ts'

export const layouts=[
  '中央大数字','上标题下号码','上图下文','上文下图','左图右文','左文右图','超大尾号','地标融合','价格卡片',
  '双号码对比','多号码合集','杂志封面','对话气泡','手机屏幕','纯文字大字报','运营商商品卡','多运营商对比','AI 自由构图'
]
export const layoutId=(n:number)=>'L'+String(n).padStart(2,'0')
export const visuals=['真实摄影','商业摄影','商务高级','黑金商务','卡通插画','3D 立体','小红书生活风','极简主义','国潮风','港式复古','杂志设计','手绘涂鸦','电商促销','品牌宣传','电影质感','AI 自由发挥']
export const scenes:Record<string,string[]>={
  广州:['珠江新城','广州塔','琶洲','猎德大桥','广式茶楼','西关骑楼'],深圳:['深圳湾','南山科技园','城市写字楼'],
  长沙:['橘子洲','湘江','岳麓山','五一广场'],杭州:['西湖','钱江新城','江南街巷'],成都:['宽窄巷子','春熙路','茶馆','熊猫元素'],
  重庆:['洪崖洞','山城街道','江景'],北京:['国贸','传统建筑','胡同'],上海:['外滩','陆家嘴','梧桐街道'],佛山:['制造业园区','岭南天地']
}
export const elements:Record<string,string[]>={
  地域城市:['城市地标','天际线','街景','夜景'],商务办公:['写字楼','办公室','西装','商务名片'],财富元素:['金币','金条','红包','招财猫','钞票'],
  通信元素:['手机卡','手机','通信场景','营业厅'],汽车元素:['汽车','跑车','内饰','公路'],自然景观:['雪山','日出','海洋','山峰'],
  手机元素:['手机屏幕','来电界面'],情感元素:['玫瑰','爱心','情侣','礼物'],传统文化:['舞狮','祥云','书法','传统纹样'],
  节日元素:['灯笼','烟花','春节','开工'],生活场景:['茶楼','早茶','咖啡店','街头'],数字元素:['数字','立体数字','数字艺术'],
  人物元素:['商务人士','年轻人','创业者'],简约背景:['纯色','纹理','渐变']
}
export const brandModes=['不展示','仅文字','运营商标签','品牌配色','Logo 展示','对比展示']
export const numbers=['完整号码','脱敏号码','仅尾号','尾号突出','分段展示','多号码展示']
export const infoFields=['手机号码','运营商','归属地','号码等级','套餐资费','靓号价格','合约条件','主标题','副标题','企业 Logo','品牌水印','咨询引导']
export const effects=['普通文字','重点高亮','立体数字','金属数字','卡通数字','艺术字体']
export const ratios=['1:1','3:4','4:5','9:16','16:9']
export const refRoles=['整体风格','背景','构图','色彩','排版','元素','品牌']
export const resourceTypes=['背景图片','前景素材','地域素材','品牌素材','参考图片','优秀成品','排版模板','风格组合','常用要求']
export const unique=<T>(a:T[])=>[...new Set(a)]
export type Reference={file:string;role:string}
export interface Design {
  styleId:string; styleName:string; visual:string; secondary:string; elements:string[]; regionMode:string; region:string; scene:string
  brandMode:string; emphasis:string; logo:string; number:string; fields:string[]; effect:string; layout:number; palette:string
  refs:Reference[]; prompt:string; original:string; mode:string; negative:string; method:string; ratio:string; quantity:number
  use:string; lettering:string; title:string; subtitle:string; background:string; variant:number
}
export interface StyleItem extends Base {
  type:'style'|'resource'|'prompt'; title:string; file:string; images:string[]; category:string; subject:string; visual:string
  region:string; scene:string; carrier:string; elements:string[]; matches:string[]; layouts:number[]; palette:string
  prompt:string; status:'enabled'|'pending'|'disabled'; ratio:string; favorites:string[]; design?:Design; originalId?:string
}
export interface Recommendations extends Base {styleIds:string[]; round:number}
export interface DirectionDraft extends Base {
  sourceIds:string[]; kind:Kind; design:Design; productIds:string[]; outputs:{format:Format;platform:string}[];planId:string
}
export type ShootingPlan={speech:string; shots:{time:string; view:string; action:string; file:string}[]; advice:string; checklist:string; videoPrompt:string; edit:string}
export function emptyStyle():Omit<StyleItem,keyof Base|'favorites'>{
  return {type:'style',title:'',file:'',images:[],category:'风格组合',subject:'通用',visual:'极简主义',region:'',scene:'',carrier:'',
    elements:[],matches:[],layouts:[1],palette:'',prompt:'',status:'enabled',ratio:'3:4'}
}
export const styleCompatible=(item:StyleItem,products:Asset[])=>!item.carrier||!!products.length&&products.every(a=>normalizeCarrier(a.carrier)===item.carrier)
export const multipleCarriers=(products:Asset[])=>new Set(products.map(a=>a.carrier).filter(Boolean)).size>1
export function chooseCity(d:Design,product?:Asset) {
  return d.regionMode==='不限制地域'?'':d.regionMode==='手动选择城市'?city(d.region):city(product?.region||'')
}
export function displayedNumber(a:Pick<Asset,'title'>,mode:string){
  if(mode==='完整号码')return a.title
  if(mode==='仅尾号')return tailOf(a)
  if(mode==='分段展示')return mask(a.title).replace(/^(.{3})(.{4})(.{4})$/,'$1 $2 $3')
  return mask(a.title)
}
export const moneyFacts=(a:Asset)=>['靓号价格 ¥'+yuan(a.price),a.rentKnown===false?'':'套餐 '+rentLabel(a)].filter(Boolean).join(' · ')
export function marketingTitle(a:Asset|undefined,style?:StyleItem,ps:Asset[]=[]){
  if(!a)return ''
  if(a.kind!=='product')return a.topic||a.title
  const area=city(a.region),carrier=carrierShort(a.carrier),tail=tailOf(a)
  if(ps.length>1){
    const same=ps.every(x=>tailOf(x)===tail),place=ps.every(x=>city(x.region)===area)?area:''
    return (same?place+'同尾号 '+tail:place+'号码精选')+'，'+ps.length+' 种选择怎么选？'
  }
  const brand=a.carrier?carrier:''
  const head=area+brand+' '+tail
  if(style?.subject==='价格')return head+'，售价和套餐分开看'
  if(style?.subject==='情感')return tail+'，把重要的一天留在号码里'
  if(style?.subject==='互动')return '给你 3 秒，记得住 '+tail+' 吗？'
  if(style?.subject==='商务')return head+'，给客户一个好记的号码'
  if(style?.subject==='地域')return area+'生活里的数字灵感 · '+tail
  if(style?.subject==='财富')return tail+'，你会怎么读这组数字？'
  if(style?.carrier)return head+'，'+(grade(a)==='待确认'?'本地号码':a.category)+'选号笔记'
  return head+' 的选号笔记'
}
export function buildDesign(a?:Asset,style?:StyleItem,ps:Asset[]=[]):Design{
  const p=ps[0]||(a?.kind==='product'?a:undefined)
  const multiple=ps.length>1
  const main=style?.file||'studio/minimal.webp'
  const d:Design={
    styleId:style?.id||'',styleName:style?.title||'自主搭配',visual:style?.visual||'极简主义',secondary:'',
    elements:style?.elements||['数字','渐变'],regionMode:p?'自动读取商品归属地':style?.region?'手动选择城市':'不限制地域',
    region:style?.region||city(p?.region||''),scene:style?.scene||'',brandMode:multiple?'对比展示':p?.carrier?style?.carrier?'品牌配色':'运营商标签':'不展示',
    emphasis:'标准',logo:'',number:multiple?'多号码展示':p?'尾号突出':'脱敏号码',
    fields:p?['手机号码','归属地','主标题','运营商','号码等级',...(multiple||style?.subject==='价格'||style?.carrier?['套餐资费','靓号价格']:[])]:['主标题','副标题'],
    effect:'重点高亮',layout:multiple?(ps.length===2?10:multipleCarriers(ps)?17:11):style?.layouts[0]||1,palette:style?.palette||'',
    refs:style?[main,...style.images].slice(0,6).map((file,i)=>({file,role:i?'整体风格':'背景'})):[],
    prompt:style?.prompt||'',original:'',mode:'补充模式',negative:'',method:'已有素材合成',ratio:style?.ratio||'3:4',quantity:1,
    use:'封面',lettering:'模板排版',title:marketingTitle(a,style,ps),subtitle:a&&a.kind!=='product'?a.title:'',background:main,variant:0
  }
  if(style?.design){
    const saved=style.design
    return {...saved,styleId:style.id,styleName:style.title,title:d.title,subtitle:d.subtitle,logo:style.carrier?saved.logo:'',
      number:saved.number==='完整号码'?'脱敏号码':saved.number,brandMode:!p?'不展示':saved.brandMode==='Logo 展示'&&!style.carrier?'仅文字':saved.brandMode,
      fields:!p?d.fields:saved.fields,layout:multiple?d.layout:saved.layout,regionMode:p?'自动读取商品归属地':saved.regionMode}
  }
  return d
}
export function describe(d:Design,ps:Asset[]){
  const chosen=[
    [chooseCity(d,ps[0]),d.scene].filter(Boolean).join(' · '),
    [...d.elements,d.visual,d.secondary,d.palette].filter(Boolean).join('、'),
    layouts[d.layout-1]+'，'+d.ratio+' '+d.use,
    d.fields.includes('手机号码')&&ps.length?d.number+'，'+d.effect:'',
    d.brandMode!=='不展示'&&d.fields.includes('运营商')&&ps.length?d.brandMode+'（'+d.emphasis+'）':'',
    d.fields.length?'画面信息包含'+d.fields.filter(x=>d.brandMode!=='不展示'||x!=='运营商').join('、'):'',
    d.refs.length?'参考图按选择顺序用于'+d.refs.map(x=>x.role).join('、'):''
  ].filter(Boolean).join('。')
  return [chosen&&chosen+'。',d.negative?'避免出现'+d.negative+'。':''].filter(Boolean).join('')
}
export function effectiveBrief(d:Design,ps:Asset[]){
  return [d.mode==='补充模式'&&!d.prompt.includes(describe(d,ps))?describe(d,ps):'',d.prompt,
    d.mode==='自由模式'&&d.negative?'排除 '+d.negative:''].filter(Boolean).join('\n')
}
export function factConflict(d:Design,ps:Asset[]){
  if(!ps.length)return ''
  const text=[d.title,d.subtitle,d.prompt].join('\n').replace(/(?:不要|不出现|避免|排除|去掉|禁止|不使用)[^，。；、\n]*/g,'')
  const names=unique(ps.map(a=>normalizeCarrier(a.carrier)))
  for(const name of carriers.slice(0,4)){
    if(!names.includes(name)&&(text.includes(name)||new RegExp('(?:改成|改为|换成|写成|展示|显示|运营商[：:为]?|使用|^|[\\s，、])'+carrierShort(name)+'(?:号码|靓号|品牌|标志|卡|标签|$|[\\s，。])').test(text))){
      return '画面要求中的'+name+'与商品资料不一致，请调整要求或先核实商品资料。'
    }
  }
  for(const m of text.matchAll(/(?:归属地|号码归属)\s*(?:改成|改为|为|是|[：:])\s*([\u4e00-\u9fa5]{2,8})/g)){
    if(!ps.some(p=>m[1].includes(city(p.region))||p.region.includes(m[1])))return '归属地与已选商品不符，请使用实际商品信息。'
  }
  for(const [match] of text.matchAll(/1\d{2}(?:\d{4}|\*{4})\d{4}/g)){
    if(!ps.some(p=>p.title===match||assetLabel(p)===match))return '画面要求中有未关联的手机号码，请核对。'
    if(d.number!=='完整号码'&&!match.includes('*'))return '标题或要求中出现完整手机号，请先脱敏或明确选择完整号码。'
  }
  for(const m of text.matchAll(/(尾号|月租|套餐资费|靓号价格|售价|价格|号码等级|号码分类)\s*(?:改成|改为|为|是|[：:])?\s*[¥￥]?\s*([\d,]+(?:\.\d{1,2})?A?|个性号码)/g)){
    const value=m[2].replaceAll(',',''),key=m[1]
    if(key==='尾号'&&value.length!==4)continue
    if(!ps.some(p=>key==='尾号'?tailOf(p)===value:key.startsWith('号码')?p.category===value:
      key==='月租'||key==='套餐资费'?p.rentKnown!==false&&p.rent===Math.round(Number(value)*100):p.price===Math.round(Number(value)*100)))return key+'与已选商品不一致，请核对后再制作。'
  }
  return ''
}
export function styleUsage(works:Work[],item:StyleItem,sourceId?:string){
  const matches=works.filter(w=>w.design&&(!sourceId||linkedIds(w).includes(sourceId))&&(w.design.styleId===item.id||w.design.background===item.file||w.design.refs.some(r=>r.file===item.file)))
  return {count:matches.length,last:matches.reduce((n,w)=>Math.max(n,w.publishedAt||w.generatedAt||w.createdAt),0),matches}
}
export function supports(item:StyleItem,a:Asset){
  if(item.status!=='enabled'||item.type!=='style'||!item.file)return false
  if(a.kind!=='product')return !item.carrier&&(!item.region||a.title.includes(item.region)||a.description.includes(item.region))
  return (!item.region||city(item.region)===city(a.region))&&styleCompatible(item,[a])
}
export type Suggestion={style:StyleItem; score:number; reason:string; title:string; direction:string; related:Work[]}
export function matchStyle(item:StyleItem,a:Asset,works:Work[],now:number):Suggestion{
  const prod=a.kind==='product',tail=tailOf(a),place=city(a.region)
  const hints=prod?[tail,...features(a.title),a.category]:[a.title,a.category,a.description,a.topic]
  const hit=item.matches.find(t=>hints.some(h=>h.includes(t)))
  const usage=styleUsage(works,item,a.id),used=daysSince(usage.last,now)
  const area=place&&city(item.region)===place
  const groups=prod?
    [a.price<=50000?'价格':'商务',a.rentKnown!==false&&a.rent<=3900?'价格':'地域',area?'地域':'数字',
      tail==='8848'?({深圳:'商务',广州:'地域',长沙:'互动',成都:'自然',杭州:'数字',北京:'互动'} as Record<string,string>)[place]||'数字':'',
      hit?item.subject:'',item.carrier?'品牌':'']:
    [/节日|春节|年末|开工|新年/.test(hints.join(''))?'节日':'',/情感|纪念|生日/.test(hints.join(''))?'情感':'',
      /商务|工作/.test(hints.join(''))?'商务':'',/价|月租|成本|资费/.test(hints.join(''))?'价格':'',a.kind==='idea'?'互动':'知识','数字']
  const direction=groups.indexOf(item.subject)
  const similar=works.filter(w=>w.design&&linkedIds(w).includes(a.id)&&daysSince(w.publishedAt||w.createdAt,now)<21&&
    (w.design.visual===item.visual||item.layouts.includes(w.design.layout)||!!item.scene&&item.scene===w.design.scene))
  const repeat=Math.min(10,(used<7?10:used<14?7:used<21?4:0)+Math.min(similar.length,3))
  const factors=[
    [20,hit?1:item.matches.length?.45:.85],
    [20,1],[15,1],
    [15,direction<0?.52:direction===0?1:.9],
    [10,prod?(item.subject==='价格'&&a.price<=50000||item.subject==='商务'&&a.price>=50000?1:.78):0],
    [10,item.layouts.some(n=>prod?[1,7,8,9,16,12].includes(n):[2,3,4,13,15].includes(n))?1:.75],
    [10,1-repeat/10]
  ].filter((_,i)=>prod||![1,2,4].includes(i))
  const score=Math.round(factors.reduce((n,[weight,value])=>n+weight*value,0)/factors.reduce((n,[weight])=>n+weight,0)*100)
  const angle:Record<string,string>={商务:'商务联络',地域:'本地生活',财富:'数字寓意',价格:'预算选号',情感:'纪念故事',自然:'户外生活',品牌:'运营商精选',互动:'互动挑战',数字:'数字美学',知识:'选号指南',节日:'节日营销'}
  const focus:Record<string,string>={商务:'用商务名片场景强调报号和记忆',地域:'用本地场景增强亲切感',财富:'把数字组合做成视觉记忆点',价格:'分开展示售价与每月支出',情感:'用日期和回忆引出数字故事',自然:'用自然光影搭配简洁的数字',品牌:'突出经核实的运营商和商品信息',互动:'用提问引导读者参与选择',数字:'突出数字节奏和排列规律',知识:'分层呈现需要核实的办理信息',节日:'用节日元素呼应选题'}
  const reason=[area?item.scene||place:'',item.carrier?carrierShort(item.carrier)+'适配':'',hit?hit+'匹配':'',
    focus[item.subject]||'采用'+item.visual+'呈现主题',repeat?'近期有相似画面，已降低排序':''].filter(Boolean).join('，')
  return {style:item,score,reason,title:marketingTitle(a,item),direction:angle[item.subject]||item.subject,related:usage.matches.filter(w=>w.design?.styleId===item.id)}
}
export function recommend(styles:StyleItem[],a:Asset,works:Work[],now:number,round=0){
  const sorted=styles.filter(i=>supports(i,a)).map(i=>matchStyle(i,a,works,now)).sort((x,y)=>y.score-x.score)
  const picked:Suggestion[]=[]
  const take=(fn:(s:Suggestion)=>boolean)=>{
    const hit=sorted.find(s=>!picked.includes(s)&&fn(s))
    if(hit)picked.push(hit)
  }
  if(!round&&a.kind==='product'){
    const local=city(a.region),tail=tailOf(a)
    if(tail==='8848'){
      const focus:Record<string,string>={长沙:'互动',广州:'地域',深圳:'商务',成都:'自然',杭州:'数字',北京:'互动'}
      take(s=>s.style.subject===focus[local])
    }
    take(s=>!!s.style.region)
    take(s=>!!s.style.carrier)
    take(s=>s.style.subject==='价格'&&a.price<=50000||s.style.matches.includes(tailOf(a)))
  }
  if(round&&sorted.length>5)sorted.push(...sorted.splice(0,(round*3)%(sorted.length-2)))
  for(const s of sorted){
    if(picked.length>=5)break
    if(!picked.some(x=>x.style.subject===s.style.subject||x.style.visual===s.style.visual))picked.push(s)
  }
  for(const s of sorted)if(picked.length<5&&!picked.includes(s))picked.push(s)
  return picked.sort((x,y)=>y.score-x.score)
}

