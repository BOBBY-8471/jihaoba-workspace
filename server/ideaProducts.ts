import type {Asset} from '../shared/model.ts'
import type {IdeaRequest} from '../shared/creative.ts'
import {analyzeNumber} from '../shared/phone.ts'
import {ideaBand} from '../shared/creative.ts'
import {redact} from './researchFacts.ts'

const wan=1_000_000 // prices are stored in fen
const numeral=(s:string)=>{
  if(/^[\d.]+$/.test(s))return Number(s)
  let total=0,current=0
  for(const ch of s.replace(/两/g,'二')){
    const n='零一二三四五六七八九'.indexOf(ch)
    if(n>=0)current=n
    else{
      total+=(current||1)*({十:10,百:100,千:1000}[ch]||0)
      current=0
    }
  }
  return total+current
}
const normalize=(s:string)=>s.replace(/，/g,'、').normalize('NFKC')
  .replace(/([零一二两三四五六七八九十百千]+)万([零一二两三四五六七八九十百千]*[千百十][零一二两三四五六七八九十百千]*)(?:元|块)?/g,
    (_,a:string,b:string)=>String(numeral(a)*10000+numeral(b))+'元')
  .replace(/(\d+)万(\d)千(?:元|块)?/g,(_,a:string,b:string)=>String(Number(a)*10000+Number(b)*1000)+'元')
  .replace(/([一二两三四五六七八九十百千]+)万([一二两三四五六七八九])(?![个千百十万第])/g,(_,a:string,b:string)=>String(numeral(a)+numeral(b)/10)+'万')
  .replace(/(\d),(?=\d{3}(?!\d))/g,'$1').replace(/\s+/g,'')
export function amounts(text:string){
  const values:number[]=[]
  for(const match of normalize(text).matchAll(/(\d+(?:\.\d+)?|[零一二两三四五六七八九十百千]+)(万(?:元|块)?|千元|元|块钱)/g)){
    const value=numeral(match[1])*(match[2].startsWith('万')?wan:match[2]==='千元'?100_000:100)
    if(value>0)values.push(Math.round(value))
  }
  return values
}
// Interpret explicit price boundaries only. A bare grade, several budgets or a
// hypothetical example do not imply a price filter on inventory.
export function priceScope(text:string){
  const s=normalize(text).replace(/[零一二两三四五六七八九十百千]+(?=万|元|(?:到|至|~|–|—|-)(?:[一二两三四五六七八九十百千]+|[\d.]+)(?:万|元))/g,t=>String(numeral(t)))
  const fen=(value:string,unit:string)=>Math.round(Number(value)*(unit.startsWith('万')?wan:100))
  const between=s.match(/(\d+(?:\.\d+)?)(万元?|元)?(?:到|至|~|–|—|-)(\d+(?:\.\d+)?)(万元?|元)/)
  if(between)return {min:fen(between[1],between[2]||between[4]),max:fen(between[3],between[4])}
  const above=s.match(/(\d+(?:\.\d+)?)(万元?|元)(?:及?以上|起步)|(?:不低于|至少)(\d+(?:\.\d+)?)(万元?|元)/)
  const below=s.match(/(\d+(?:\.\d+)?)(万元?|元)(?:及?以下|以内)|(?:不高于|至多|不超过)(\d+(?:\.\d+)?)(万元?|元)/)
  const read=(m:RegExpMatchArray)=>fen(m[1]||m[3],m[2]||m[4])
  if(above||below)return {min:above?read(above):1,max:below?read(below):Infinity}
}

export function summarize(a:Asset){
  const f=analyzeNumber(a.title)
  const digits=f.masked?[]:Array.from(new Set(a.title),d=>({digit:d,n:a.title.split(d).length-1})).sort((x,y)=>y.n-x.n)
  const patterns=f.patterns.filter(v=>v.name!=='分段记忆').map(v=>v.name)
  const grade=/^[4-8]A$|^个性号码$/.test(a.category)?a.category:''
  const region=!a.regionPending&&/^[\u3400-\u9fff ·]{2,16}$/.test(a.region)?redact(a.region):''
  const carrier=!a.carrierPending&&/^(中国)?(移动|电信|联通|广电)$/.test(a.carrier)?a.carrier:''
  const price=a.price>0?a.price:0
  const features=[
    ...patterns,
    f.masked?'只按可见位判断，连号长度可能更长':'全号共'+digits.length+'种数字',
    ...digits.filter(x=>x.n>=4).map(x=>'全号共'+x.n+'个'+x.digit)
  ].filter(Boolean).join('，')
  const info=[price?'商品标价'+price/100+'元':'标价待核',grade,region,carrier,'尾号'+a.title.slice(-4),features].filter(Boolean).join('，')
  // Do not pass the asset itself to a model. Digits and the original number
  // are local-only and are used for deterministic checks.
  return {id:a.id,version:a.updatedAt,info,features,price,grade,carrier,region,band:ideaBand(price),
    digits,patterns,number:a.title,shape:f.primary,masked:f.masked,ref:''}
}
export type PhoneSample=ReturnType<typeof summarize>

export function pickPhones(inventory:Asset[],r:IdeaRequest,hint:string,ideas:Asset[]){
  if(r.product==='无需商品')return []
  const required=r.mode==='商品特征'||r.product==='结合商品库'
  const scope=required?priceScope(r.subject+' '+r.focus):undefined
  const eligible=inventory.filter(a=>!scope||a.price>=scope.min&&a.price<=scope.max)
  const recent=ideas.slice(0,40).flatMap(a=>a.creative?.products.map(p=>p.id)||[])
  const bands=ideas.slice(0,40).flatMap(a=>a.creative?.priceBands||[])
  const pool=eligible.map(a=>{
    const x=summarize(a)
    const relevance=[x.grade,x.region,x.carrier,x.shape,x.number.slice(-4)].filter(v=>v&&hint.includes(v)).length
    const hidden=(x.digits[0]?.n||0)-(a.title.match(/(\d)\1*$/)?.[0].length||0)>=3
    const priority=(x.price>=5*wan?3:x.price>=wan?2:0)+Number(hidden)*2+Number(x.grade==='个性号码')
    const base=relevance*10+priority-(recent.includes(a.id)?6:0)-Math.min(3,bands.filter(b=>b===x.band).length*.45)
    return {x,base}
  })
  const size=required?16:r.channel==='web'?4:r.count>=10?14:8
  const chosen:PhoneSample[]=[]
  while(pool.length&&chosen.length<size){
    const rank=({x,base}:typeof pool[number])=>base-chosen.filter(y=>y.band===x.band).length*2.5-
      chosen.filter(y=>y.shape===x.shape).length*2-chosen.filter(y=>y.grade===x.grade).length*.6
    const best=pool.reduce((i,v,k)=>rank(v)>rank(pool[i])?k:i,0)
    const {x}=pool.splice(best,1)[0]
    chosen.push({...x,ref:'P'+(chosen.length+1)})
  }
  return chosen
}

// A fact such as "middle six" is different from "six at the end". A
// masked suffix also cannot prove the total number of appearances.
export function matchFeatures(text:string,products:PhoneSample[]){
  // Normalize Chinese digit names only in structural descriptions, never in a price.
  const s=normalize(text).replace(/([三四五六七八九3-9](?:个|连))([零一二三四五六七八九])(?![十百千万个元])/g,
    (_,prefix:string,digit:string)=>prefix+numeral(digit))
    .replace(/(?<!全号|全号共|整串|整串共)([三四五六七八九3-9])个([0-9])(?:排开|连在一起|连着排|排成一排|连续出现|挨在一起|连成一串)/g,'$1连$2')
  const count=(p:PhoneSample,d:string)=>p.digits.find(x=>x.digit===d)?.n||0
  for(const m of s.matchAll(/(\d)(?:和|与|、)(\d)(?:各|均|都)(?:有|出现|出现了)?([一二两三四五六七八九十1-9])(?:次|个)/g)){
    if(!products.some(p=>count(p,m[1])===numeral(m[3])&&count(p,m[2])===numeral(m[3])))return false
  }
  for(const m of s.matchAll(/(\d)(?:一共|共)?出现(?:了)?([一二两三四五六七八九十1-9])(?:次|个)/g)){
    if(!products.some(p=>count(p,m[1])===numeral(m[2])))return false
  }
  for(const m of s.matchAll(/(\d)比(\d)(?:还|更)?(多|少)/g)){
    if(!products.some(p=>count(p,m[1])>0&&count(p,m[2])>0&&
      (m[3]==='多'?count(p,m[1])>count(p,m[2]):count(p,m[1])<count(p,m[2]))))return false
  }
  for(const m of s.matchAll(/(中间|中段|尾部|末尾|尾号|结尾)?(?:却|竟|又|还|也|反而|已经|明明|其实|更|只)?(?:藏着|藏有|藏了|有|还有|排着|是|带有|出现|出现了|为)?([三四五六七八九十3-9])连(?:号)?([0-9])?/g)){
    const n=numeral(m[2]),part=m[1],kind='零一二三四五六七八九十'[n]+'连'+(m[3]||'')
    if(!products.some(p=>p.patterns.some(v=>v.includes(kind)&&(!part||v.startsWith('中间')===part.startsWith('中')))&&
      (!p.masked||s.slice(Math.max(0,m.index-5),m.index).includes('至少'))))return false
  }
  for(const m of s.matchAll(/(中间|中段|尾号|尾部|全号|整串)?(?:却|藏着|藏了|有|共有|只剩|一共|共|是|只有)*([三四五六七八九十3-9])个([0-9])(?!\d)/g)){
    const n=numeral(m[2]),digit=m[3]
    if(!products.some(p=>{
      if(m[1]?.startsWith('中'))return p.patterns.some(v=>v==='中间'+'零一二三四五六七八九十'[n]+'连'+digit)
      if(m[1]?.startsWith('尾'))return p.number.endsWith(digit.repeat(n))
      return p.digits.some(d=>d.digit===digit&&d.n===n)
    }))return false
  }
  for(const m of s.matchAll(/([一二两三四五六七八九十1-9])种(?:不同的?)?数字/g)){
    if(!products.some(p=>p.digits.length===numeral(m[1])))return false
  }
  for(const m of s.matchAll(/(?:尾号|尾数|尾部|结尾)(?:却)?(?:为|是|为例|含|藏着|有|落在|只留了)?(\d{2,8})/g)){
    if(!products.some(p=>p.number.endsWith(m[1])))return false
  }
  for(const m of s.matchAll(/(?:没有|不含|不带|找不到)(?:一?个|数字)?([0-9])/g)){
    if(!products.some(p=>!p.masked&&!p.number.includes(m[1])))return false
  }
  for(const m of s.matchAll(/(?:[4-8]A|(?:中国)?(?:移动|联通|电信|广电))/gi)){
    if(!products.some(p=>[p.grade,p.carrier.replace('中国','')].includes(m[0].toUpperCase().replace('中国',''))))return false
  }
  for(const tag of ['顺子','交替重复','三位重复','双对','多段连号']){
    if(s.includes(tag)&&!products.some(p=>p.patterns.some(v=>v.includes(tag))))return false
  }
  return true
}

// Check every explicit amount and the subject attached to it. A correct
// price on one row never justifies a different row's number pattern.
export function priceIssue(text:string,products:PhoneSample[]){
  const diffs=products.flatMap(x=>products.map(y=>Math.abs(x.price-y.price))).filter(n=>n>0)
  const raw=normalize(text)
  for(const m of raw.matchAll(/(?:尾号|尾部|末尾|结尾)(?:是|为)?(\d{2,8})[^。？！]{0,14}(?:是|像是|像|算是|以)[“"‘]?(\d)[”"’]?(?:收尾|结尾)/g)){
    if(!m[1].endsWith(m[2])&&!/不是|并非|并不/.test(m[0]))return '尾号末位与收尾描述不符'
  }
  for(const m of raw.matchAll(/(?:同样|同在|同属|同为|都是|都在|两件|两串|两款|两个号码)(?:是|为|在|约)?([\d.一二两三四五六七八九十百千]+)万(?:元)?(?:上下|左右|档|区间|价位)?/g)){
    const price=numeral(m[1])*wan
    const approximate=/约|上下|左右|档|区间|价位/.test(m[0])
    if(products.length>1&&products.some(p=>!p.price||(approximate?ideaBand(p.price)!==ideaBand(price):p.price!==price)))return '同一预算档与所引商品实际标价不符'
  }
  if(products.length>1&&/(?:同价|同样的价格|(?:标价|价格)(?:都)?(?:相同|一样))/.test(raw)&&new Set(products.map(p=>p.price)).size>1)return '所引商品标价不同'
  for(const m of raw.matchAll(/尾号(\d{2,8})(?:的?这?(?:几|四|[2-8])位)?(?:[、,]?)(?:其?中|里|里面)?(?:一共|共有|含有|藏着|藏了|有|共|含)([一二两三四五六七八1-8])个(\d)/g)){
    if(m[1].split(m[3]).length-1!==numeral(m[2]))return '尾号中的数字数量不符'
  }
  if(products.length>1&&/多出(?:来)?的?[几一二两三四五六七八九\d]*个[0-9]/.test(raw)){
    const digit=raw.match(/多出(?:来)?的?[几一二两三四五六七八九\d]*个([0-9])/)![1]
    if(new Set(products.map(p=>p.number.split(digit).length)).size===1)return '所引商品该数字的数量相同'
  }
  if(products.length===2&&/只能(?:买|选|拿|挑)一/.test(raw)){
    const budget=raw.match(/(?:预算(?:为|是|有)?|有)([\d.零一二两三四五六七八九十百千]+万?元?)/)
    const cap=budget&&amounts(budget[1])[0]
    if(cap&&products.every(p=>p.price>0)&&products[0].price+products[1].price<=cap)return '预算足以覆盖两件商品'
  }
  if(/(?:价格|报价|价钱|标价|元|万元)/.test(raw)&&/差(?:了|出|着)?[一二两三四五1-5]个零/.test(raw))return '用零的个数替代价差容易误导，请标明原价'
  let invalidDelta=false
  const facts=raw.replace(/(\d+|[一二两三四五六七八九十百]+)万(?:多|余)(?:元|块)?/g,(t,num:string)=>{
    const base=numeral(num)*wan
    return products.some(p=>p.price>base&&p.price<base+wan)?'对应价位':t
  }).replace(/(\d+(?:\.\d+)?|[零一二两三四五六七八九十百]+)万(?:元|块)?(?:上下|左右)?(?=档|级|预算|以内|区间|价位|以上)/g,'预算档')
    .replace(/(?:相差|价差|差价|只差|差出|差了|差距为|贵了?|高出|低了?|便宜了?|省下|少花|多出(?:的)?|多花)(?:约|近|了)?(\d+(?:\.\d+)?|[零一二两三四五六七八九十百千]+)(万|千|百)?(多|余)?(元)?/g,
    (token,s:string,unit:string,approx:string,yuan:string)=>{
      if(!unit&&!yuan&&!/[千百]/.test(s)&&s.length<4)return token
      const fen=numeral(s)*(unit==='万'?wan:unit==='千'?100000:unit==='百'?10000:100)
      if(!diffs.some(d=>d===fen||approx&&d>fen&&d<fen+(unit==='万'?wan:unit==='千'?100000:10000)))invalidDelta=true
      return '价差'
    }).replace(/(?:可用|总)?预算(?:为|是|仅有|有|上限|约|卡在|不到|接近|达到)?[\d.零一二两三四五六七八九十百千]+万?元?/g,'预算')
  if(invalidDelta)return '差价与所引商品标价不符'
  if(amounts(facts).some(n=>!products.some(p=>p.price===n)))return '金额与所引商品标价不符，请使用原始标价'
  if(!matchFeatures(facts,products))return '号码特征、等级或运营商与商品依据不符'
  for(const line of facts.split(/[。!?；;\n]/)){
    const all=amounts(line)
    const variants=all.length>1?line.split(/[、,]/):[line]
    for(const clause of variants){
      const numbers=amounts(clause)
      if(numbers.length!==1||/和|还是|比|与|对比|两个|同样|二选一|相比/.test(clause))continue
      const matches=products.filter(p=>p.price===numbers[0])
      if(!matchFeatures(clause,matches))return '同一句中的标价与商品特征不属于同一件商品'
    }
  }
  return ''
}
