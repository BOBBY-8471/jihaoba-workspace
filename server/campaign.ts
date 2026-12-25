import {assetLabel,yuan} from '../shared/model.ts'
import {city,features,grade,rentLabel,tailOf} from '../shared/promotion.ts'
import {chooseCity,displayedNumber,effectiveBrief,layouts,unique} from '../shared/studio.ts'
import type {Asset,Work} from '../shared/model.ts'
import type {Design,ShootingPlan} from '../shared/studio.ts'
import {digest} from './database.ts'
export function campaignCopy(first:Asset,d:Design,ps:Asset[],platform:string,angle:string){
  const p=ps[0],multi=ps.length>1,tail=p?tailOf(p):''
  const title=(d.title||first.topic||assetLabel(first)).trim()
  const items=ps.map((a,i)=>[
    (multi?String.fromCharCode(i+65)+'  ':'')+(d.number==='完整号码'?a.title:assetLabel(a)),
    [a.region,a.carrier,grade(a)==='待确认'?'':a.category].filter(Boolean).join(' · '),
    ['售价 ¥'+yuan(a.price),a.rentKnown===false?'':'套餐 '+rentLabel(a)].filter(Boolean).join('，'),
  ].join('\n')).join('\n\n')
  const intros:Record<string,string>={
    商务联络:'向客户报号码时，试着把尾号 '+tail+' 单独读一遍。对方一次就能复述吗？',
    本地生活:'说到'+(p?city(p.region):'本地')+'，你会想起哪个地点？也试试用一个熟悉的场景记住 '+tail+'。',
    预算选号:'选号时把一次性售价和每月套餐分开看，更容易判断是否适合自己的预算。',
    数字寓意:'有人把 '+tail+' 拆成两组读，也有人把它读成一句祝福。你喜欢哪种读法？',
    互动挑战:'看三秒，再把屏幕遮住。你能按顺序说出这组尾号吗？',
    纪念故事:'一个特别的日期，或是一段只有你知道的回忆。你会把它留在尾号里吗？',
    运营商精选:p?.carrier?'如果你在找'+p.carrier+'的号码，可以先对照归属地，再看月度使用成本。':'请先核实运营商、套餐与办理条件。',
  }
  const intro=first.kind!=='product'?[first.title,first.description||first.topic].filter(Boolean).join('\n'):
    multi?'把几组在库号码放到一起，对照归属地、运营商和使用成本，看看哪组更合适。':
    intros[angle]||'试着分段读出 '+tail+'。'+(p&&features(p.title).length?'这组尾号可以从「'+features(p.title).join('、')+'」的角度来记。':'')
  const ending=ps.length?'具体库存和办理条件请在办理前核实。':first.kind==='idea'?'把你的选择留在评论区，记得保护完整号码。':'实际套餐、活动和办理规则请以当前有效资料为准。'
  const body=[platform==='小红书'?'今天的选号笔记｜'+title:platform==='闲鱼'?'在库号码资料':'',intro,items,ending].filter(Boolean).join('\n\n').slice(0,7900)
  const tags=platform==='闲鱼'?'#手机靓号':unique(['吉号吧','选号指南',...ps.flatMap(a=>[a.carrier,city(a.region)+'靓号']),angle].filter(Boolean)).map(s=>'#'+s).join(' ').slice(0,470)
  return {title,body,tags}
}

export function shootingPlan(w:Work,d:Design,ps:Asset[]):ShootingPlan{
  const ref=d.refs.map(r=>r.file)
  const scene=[chooseCity(d,ps[0]),d.scene].filter(Boolean).join(' · ')||'光线均匀的室内'
  const numbers=ps.map(p=>displayedNumber(p,d.number)).join('、')
  const short=w.platform==='抖音'
  const times=short?['0–3 秒','3–11 秒','11–20 秒','20–25 秒']:['0–5 秒','5–16 秒','16–30 秒','30–38 秒']
  return {
    speech:[w.title,w.body.replace(/^今天的选号笔记.*\n+/,'').replaceAll('****',' 中间四位略过 ').replaceAll('¥','人民币 '),ps.length>1?'你更看重哪个条件？':'你会怎么选？'].join('\n'),
    shots:[
      {time:times[0],view:'中景 · '+scene,action:'人物看向镜头，以「'+w.title+'」开场。',file:d.background},
      {time:times[1],view:'特写 · '+layouts[d.layout-1],action:ps.length?'依次展示 '+numbers+'，读出号码的记忆点。':'用画面呈现选题中的关键词，停留两秒。',file:ref[1]||d.background},
      {time:times[2],view:'俯拍 · 信息卡',action:ps.length?'按顺序介绍已核实的运营商、售价和已填写的套餐，区分单次与每月费用。':'结合资料逐项说明，避免引用未核实的活动信息。',file:ref[2]||ref[0]||d.background},
      {time:times[3],view:'半身近景 · 收尾',action:'回到人物和封面，邀请观众说出自己的选择。',file:d.background}
    ],
    advice:'建议在'+scene+'取景，镜头与视线齐平。用侧前方柔光，先录口播，再补拍手部与手机特写。',
    checklist:unique(['视频封面','手机与支架','收音设备',ps.length?'经核实的商品信息卡':'选题要点卡',...d.elements]).join('、'),
    videoPrompt:effectiveBrief(d,ps)+'\n采用'+d.ratio+'构图，缓慢推进，画面预留字幕区。商品文字由后期校对后叠加。',
    edit:(short?'首 3 秒直接给出问题，每个重点单独切镜。':'开头交代使用场景，关键信息保留足够阅读时间。')+'字幕与口播逐句核对，注意脱敏，结尾定格封面。'
  }
}
export function signature(d:Design,ids:string[],format:string,platform:string,body:string){
  // Only fields affecting the local deliverable count. Toggling reference notes alone cannot clone an existing poster.
  const {title,subtitle,layout,number,fields,effect,visual,secondary,palette,background,brandMode,emphasis,logo,ratio,quantity,variant}=d
  return digest(JSON.stringify({ids:[...ids].sort(),format,platform,body,title,subtitle,layout,number,fields:[...fields].sort(),effect,visual,secondary,palette,background,
    brandMode,emphasis,logo,ratio,quantity:format==='image'?quantity:1,variant:variant%5,script:format==='video'?[d.scene,d.prompt,d.elements]:null}))
}

