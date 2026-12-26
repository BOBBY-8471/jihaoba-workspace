import {catalog,priceStats,productCode} from '../shared/catalog.ts'
import {analyzeNumber,dataWarnings,phonePattern} from '../shared/phone.ts'
import {city,grade,rentLabel} from '../shared/promotion.ts'
import {assetLabel,yuan} from '../shared/model.ts'
import type {Asset} from '../shared/model.ts'
import type {Fact,ResearchTarget} from '../shared/research.ts'
import {ensure} from './database.ts'
import {buyerReference,researchPriceLabel} from '../shared/buyerFit.ts'

export function redact(text:string){
  return text.replace(/[０-９]/g,d=>d.normalize('NFKC')).replace(/1(?:[\s·-]*\d){10}/g,'[号码已隐藏]')
    .replace(/sk-[\w.-]{6,}|[\w.-]+@[\w.-]+\.\w+|\d{17}[\dXx]/gi,'[隐去]')
    .replace(/[^，。；\n]*(?:底价|结算|成本价|回收成本|回收价|收购价|拿货价|渠道价|供货价|采购价|进货价|佣金|利润|毛利|身份证|微信号)[^，。；\n]*/g,'')
}
function identity(a:Asset){
  const f=analyzeNumber(a.title)
  return [a.regionPending?'归属地待核实':redact(a.region),'企业分类 '+grade(a),'数字结构 '+f.primary].join(' · ')
}
const amount=(a:Asset)=>'标价 '+yuan(a.price)+' 元'
function plan(a:Asset){
  if(a.rentKnown!==false)return '表列套餐 '+rentLabel(a)
  const txt=redact(a.tariffText||'').slice(0,40)
  return txt?'套餐原文「'+txt+'」，条件待核实':'套餐未核实'
}
function overview(a:Asset){
  return [identity(a),amount(a),plan(a),a.carrier||'运营商待核实'].join('，')
}
// Broad asking-price context for this selection only. No item is assigned a
// channel, price class or priority. Never include a quote or a settlement cost.
function priceContext(items:Asset[]){
  const bands=new Set(items.map(a=>researchPriceLabel(a.price)))
  return '所选号码的标价分组为'+[...bands].join('、')+'。仅作研究参考，实际售价和买家预算均未确认。'
}
function histogram(items:Asset[],key:(a:Asset)=>string){
  const counts=new Map<string,number>()
  for(const a of items)counts.set(key(a),(counts.get(key(a))||0)+1)
  const all=[...counts].sort((a,b)=>b[1]-a[1])
  const first=all.slice(0,6).map(([name,n])=>name+' '+n+' 件')
  if(all.length>first.length)first.push('其余 '+(all.length-first.length)+' 类')
  return first.join('、')
}
const byPrice=(a:Asset,b:Asset)=>a.price-b.price||a.id.localeCompare(b.id)
function nearest(a:Asset,items:Asset[]){
  const f=analyzeNumber(a.title)
  const score=(b:Asset)=>{
    const bf=analyzeNumber(b.title)
    if(a.category==='个性号码'&&b.category==='个性号码'&&f.primary!==bf.primary&&
      !(f.primary.startsWith('中间')&&bf.primary.startsWith('中间')))return -1
    return Number(!a.regionPending&&!b.regionPending&&city(a.region)===city(b.region))*4+
      Number(f.primary===bf.primary&&f.primary!=='分段记忆')*7+
      Number(a.category===b.category)*4+Number(f.digit===bf.digit)*2+
      Number(a.price===b.price)*2+Number(a.title.slice(-4)===b.title.slice(-4))*2
  }
  return items.filter(b=>b.id!==a.id).map(b=>({b,n:score(b)})).filter(x=>x.n>=7)
    .sort((x,y)=>y.n-x.n||Math.abs(a.price-x.b.price)-Math.abs(a.price-y.b.price)||byPrice(x.b,y.b))[0]?.b
}
function tariffPair(items:Asset[]){
  const known=items.filter(a=>a.rentKnown!==false)
  let best:[Asset,Asset]|undefined,highest=-1
  for(const a of known)for(const b of known){
    if(a.rent>=b.rent)continue
    const score=Number(a.price===b.price)*10+Number(a.category===b.category)*4+
      Number(a.title.slice(-4)===b.title.slice(-4))*5+
      Number(!a.regionPending&&!b.regionPending&&city(a.region)===city(b.region))*3+(b.rent-a.rent)/b.rent
    if(score>highest){best=[a,b];highest=score}
  }
  return best
}
export function buildFacts(target:ResearchTarget,assets:Asset[]){
  const eligible=assets.filter(a=>a.kind==='product'&&a.state==='active'&&phonePattern.test(a.title))
  const byId=new Map(eligible.map(a=>[a.id,a]))
  const get=(id:string)=>{
    const a=byId.get(id)
    ensure(a,'只能研究在库且允许推广的手机号码，请刷新后重新选择',409)
    return a
  }
  const group=target.mode==='group'?catalog(eligible).get(target.id):undefined
  if(target.mode==='group')ensure(group,'该分组已无可研究的在库号码',409)
  const members=target.mode==='compare'?target.ids.map(get).sort(byPrice):group?.items.sort(byPrice)||[get(target.id)]
  const first=members[0],last=members.at(-1)!
  const facts:Fact[]=[],clues:string[]=[]
  const add=(topic:string,detail:string,list=members,clue='',question='')=>{
    const code='F'+(facts.length+1)
    facts.push({code,topic,detail,productIds:list.map(a=>a.id),question})
    if(question&&clue)clues.push(code+' '+topic+'｜'+clue)
  }
  const kinds=[...new Set(members.map(a=>analyzeNumber(a.title).primary))]
  const sameCity=members.every(a=>!a.regionPending&&city(a.region)===city(first.region))
  const contrastName=[sameCity?redact(city(first.region)):'',kinds.length===1?kinds[0]:'',members.length+' 件对比'].filter(Boolean).join(' · ')
  const name=group?.name||(target.mode==='compare'?contrastName:assetLabel(first)+' · '+productCode(first.id))
  const rule=group?.rule||(target.mode==='compare'?'手动选定的 '+members.length+' 件在库号码':'仅此号码，'+identity(first))
  const stats=priceStats(members)
  const sample=(a:Asset)=>'样本 '+(members.indexOf(a)+1)+'（'+productCode(a.id)+'）'
  let peer:Asset|undefined
  if(target.mode==='single'){
    const f=analyzeNumber(first.title)
    const tags=f.patterns.map(p=>p.name).join('、')
    const structureQuestion=f.primary.startsWith('中间')?
      '您看重的是号码中间的'+f.primary.slice(2)+'，还是希望连续数字一直排到末尾？':
      f.length>=4?'考虑换成'+f.primary+'时，您更喜欢这个数字本身，还是它在尾部重复的读法？':
      f.primary==='交替重复'?'您更喜欢交替重复的节奏，还是更看重其中某组数字对自己的意义？':
      '如果把号码用作长期商务联系方式，您想保留怎样的数字组合或读法？'
    add('号码结构',grade(first)+'，可见结构为'+tags+'。'+(f.masked?'中间四位已隐藏，无法推断隐藏部分。':'尾部最后一段为 '+f.length+' 个 '+f.digit+'。'),
      members,'数字特征为'+tags+'。企业分类为'+grade(first)+(f.masked?'，只能依据可见数字':''),structureQuestion)
    add('预算与使用条件',amount(first)+'，'+plan(first)+'。'+(first.carrier||'运营商待核实')+'。',members,
      priceContext(members)+(first.rentKnown===false?'月租金额待核实':'有表列月租，需与标价分开考量')+'。'+(first.carrier||'运营商待核实'),
      '确认购号预算前，您希望先核对哪些报价、转让资格或过户条件？')
    if(!first.regionPending)add('本地使用',redact(first.region)+'，'+f.primary+'。'+amount(first)+'。',members,'号码归属地为'+redact(first.region)+'，号型为'+f.primary,
      '您会先限定'+redact(city(first.region))+'归属地再选号，还是先找喜欢的数字结构？')
    peer=nearest(first,eligible)
    if(peer){
      const relation=(x:number,y:number)=>x===y?'相同':x>y?'更高':'更低'
      const charge=first.rentKnown!==false&&peer.rentKnown!==false?'，本号表列月租'+relation(first.rent,peer.rent):'，套餐条件尚不能直接比较'
      const same=!first.regionPending&&!peer.regionPending?city(first.region)===city(peer.region)?'同城':'跨城市':'地区需核实'
      const pattern=f.primary===analyzeNumber(peer.title).primary?'相同号型':'号型有差异'
      const diff='本号标价'+relation(first.price,peer.price)+charge+'。'
      const priceSame=first.price===peer.price
      const validRent=first.rentKnown!==false&&peer.rentKnown!==false
      const question=pattern==='相同号型'?
        '同样是'+f.primary+'，您还会看重整串数字的搭配、读法，还是归属地？':
        '比较'+f.primary+'和'+analyzeNumber(peer.title).primary+'，哪种排列更符合您的个人偏好或商务使用习惯？'
      add('同类取舍','本号为'+overview(first)+'。对照号（'+productCode(peer.id)+'）为'+overview(peer)+'。相比之下，'+diff,[first,peer],
        '本库另一件样本与本号'+same+'，'+pattern+'，对照号为'+analyzeNumber(peer.title).primary+'，'+(priceSame?'标价相同':'购号标价有差异')+
          (validRent&&first.rent!==peer.rent?'，表列月租不同，未核对套餐内容':'')+'。只讨论需要核对的差异',question)
    }
    const notes=redact(first.description).trim().slice(0,150)
    if(notes)add('办理提示','企业录入的说明（须核对）「'+notes+'」')
  }else{
    const scope=group?rule+'，在库共 '+members.length+' 件':rule
    const range=members.length===1?amount(first)+'，样本仅一件，不能推断整体趋势。':
      first.price===last.price?'标价均为 '+yuan(first.price)+' 元。':
      '标价 '+yuan(stats.min)+' 至 '+yuan(stats.max)+' 元，中位数 '+yuan(stats.median)+' 元。'
    add('选购范围',scope+'。'+range,members,
      priceContext(members)+(members.length===1?'只有单件，不能推断趋势':first.price===last.price?'全部同标价':'组内存在不同标价，可按预算筛选'),
      members.length===1?'这件符合当前条件的号码，还有哪些需要核实的地方？':first.price===last.price?'购号标价相同时，您更在意数字偏好、商务辨识还是交易条件？':'在您的预算内，哪些数字和排列值得保留，哪些可以灵活选择？')
    const structures='企业分类分布为'+histogram(members,grade)+'。数字结构分布为'+histogram(members,a=>analyzeNumber(a.title).primary)+'。'
    add('结构与等级',structures,members,structures.replace(/\s*\d+ 件/g,'').replace(/、其余 \d+ 类/g,''),
      kinds.length===1?'如果保留'+kinds[0]+'的结构，您对号码其他部分的读法有什么偏好？':
        '以'+kinds.slice(0,2).join('和')+'为例，您更重视特定数字，还是排列方式？')
    if(first.price!==last.price){
      add('预算取舍',sample(first)+'为'+overview(first)+'。'+sample(last)+'为'+overview(last)+'。两者标价相差 '+yuan(last.price-first.price)+' 元。',[first,last],
        '两件不同标价样本分别为'+identity(first)+'（'+researchPriceLabel(first.price)+'）和'+identity(last)+'（'+researchPriceLabel(last.price)+'）',
        '比较这两档标价，您愿意为特定号型、数字偏好或归属地调整预算吗？')
    }
    const pair=tariffPair(members)
    if(pair){
      const [a,b]=pair
      add(a.price===b.price?'同价不同套餐':'月租比较',sample(a)+'为'+overview(a)+'。'+sample(b)+'为'+overview(b)+'。表列套餐每月相差 '+yuan(b.rent-a.rent)+' 元，不含其他办理条件。',pair,
        '两个样本'+(a.price===b.price?'购号标价相同':'标价不同')+'，表列月租有差异，未核实合约与其他费用。',
        (a.price===b.price?'同样标价 '+yuan(a.price)+' 元，':'')+'表列月租相差 '+yuan(b.rent-a.rent)+' 元。核实合约、低消与权益后，哪种方案符合您的使用习惯？')
    }
    if(members.some(a=>!a.regionPending)){
      const regions=histogram(members,a=>a.regionPending?'待核实':redact(a.region))
      add('地域选择','归属地分布为'+regions+'。',members,regions.replace(/\s*\d+ 件/g,'').replace(/、其余 \d+ 类/g,''),
        '号码归属地是您的必要条件，还是可以在预算和号型之间灵活选择？')
    }
    if(members.some(a=>a.carrier)){
      const carriers=histogram(members,a=>a.carrier||'待核实')
      add('运营商选择','已登记的运营商分布为'+carriers+'。',members,carriers.replace(/\s*\d+ 件/g,''),
        '您是否要保留现用运营商？请先确认归属地、可办套餐和具体办理条件。')
    }
    if(target.mode==='compare'||members.length<=4)members.forEach(a=>add(sample(a),overview(a),[a],''))
  }
  const shape=kinds.length===1?kinds[0]:kinds.slice(0,3).join('、')+(kinds.length>3?'等号型':'')
  const match='本次可核对的数字结构包括'+shape+'。仅反映当前选择，未核实货源归属、合作方式及转让资格。'
  add('资源匹配',match,members,match,'买家比较相似号码时，哪些数字特征希望保留，哪些可以用相近结构替代？')
  const pending=new Set(members.flatMap(a=>dataWarnings(a)))
  if(pending.size)add('待核验资料','本次涉及的待核验项包括'+[...pending].join('、')+'。')
  const versions=Object.fromEntries([...members,...(peer?[peer]:[])].map(a=>[a.id,a.updatedAt]))
  return {name,rule,facts,clues,versions,members:members.map(a=>a.id),reference:buyerReference(members)}
}
