import {creativeOf} from '../shared/creative.ts'
import type {IdeaRequest} from '../shared/creative.ts'
import type {Asset} from '../shared/model.ts'

type Angle={name:string;guide:string;similar:RegExp}
// Editorial prompts only. No prewritten titles, prices or suggested answers.
const ideas:Angle[]=[
  {name:'认知反差',guide:'挑一个最容易被看错的真实商品细节，揭示反直觉的一面。',similar:/反差|意外|反直觉/},
  {name:'社会话题',guide:'让一位有生意经验的人重新判断自己对陌生人的第一印象。保持开放。',similar:/印象|身份|高看|偏见/},
  {name:'消费冲突',guide:'把一笔能做两件很不一样的事的钱放在桌上，给两种消费观同样的发言权。',similar:/消费取舍|跨品类|消费观/},
  {name:'互动竞猜',guide:'给靓号老玩家一道有悬念、能揭晓答案的题。',similar:/竞猜|盲选|排序|猜猜|猜价/},
  {name:'情感冲突',guide:'想象一段和家人谈钱时不好开口的对话，直说最有火花的一句。',similar:/夫妻|家庭|伴侣|爸妈|家人/},
  {name:'系列栏目',guide:'用一个简洁、能长期更新的栏目名吸引对精品号码感兴趣的买家。',similar:/栏目|图鉴|榜单|每周|每日/},
  {name:'预算挑战',guide:'从真实买家的购买力出发，发现预算场景里的意外选项。可设假想预算。',similar:/预算|价格门槛/},
  {name:'数字美学',guide:'在整串数字的排列里发现一处被低估的美，让人想多看一眼。',similar:/极简|审美|对称|镜像/},
  {name:'选择站队',guide:'给一个很难拒绝的假设好处，再附一个有分量的放弃条件。',similar:/放弃|代价|二选一|站队/},
  {name:'高端礼赠',guide:'从收礼人的感受切入，设计一份有私人含义的数字惊喜。',similar:/礼赠|礼物|送礼|生日礼/},
  {name:'消费升级',guide:'给已经拥有靓号的人一个想看新号码的理由，可以是审美方向的转变。',similar:/升级|老玩家|已有靓号/},
  {name:'游戏挑战',guide:'让人忍不住找隐藏的规律或做一个有输赢的判断。',similar:/挑战|找规律|通关/},
  {name:'商务身份',guide:'从合作伙伴之间的偏好和反差中，挖掘有意思的商务社交话题。',similar:/社交|合伙|合作伙伴|气场/},
  {name:'情感纪念',guide:'在重要日子与数字的巧合里发掘一个触动人心的瞬间。',similar:/纪念|周年|日子/},
  {name:'审美投票',guide:'选两种各有拥护者的数字排列，让偏好不同的人自然分成两派。',similar:/投票|阵营|更喜欢/},
  {name:'品质生活',guide:'从老玩家的兴趣、收藏与悦己角度提出一个圈内人才懂的乐趣。',similar:/圈子|收藏|悦己/},
  {name:'价值认知',guide:'让人换个时间尺度看待为喜欢的数字付费这件事。',similar:/长期|年均|时间尺度/}
]
export function angleHints(r:IdeaRequest,previous:Asset[],batch:Asset[],size:number){
  if(r.channel==='web'||r.seedId||r.categories.length||r.mode==='营销节点')return []
  const conflicts=r.mode==='指定方向'&&/冲突|分歧|对立|争议/.test(r.focus)
  if(r.mode==='指定方向'&&!conflicts)return []
  const options=conflicts?ideas.filter(x=>/消费|家庭|情感|社会|礼赠|站队|身份|价值|品质/.test(x.name)):ideas
  const frequency=(x:Angle,rows:Asset[])=>rows.reduce((n,a)=>{
    const c=creativeOf(a)
    const match=c.categories[0]===x.name||x.similar.test((c.mechanism||'')+' '+a.title)
    return match?n+(a.state==='out'&&c.feedback.length?3:1):n
  },0)
  const ranked=options.map((angle,i)=>({angle,score:i+frequency(angle,batch)*options.length*2+frequency(angle,previous.slice(0,40))*3}))
  return ranked.sort((a,b)=>a.score-b.score).slice(0,size).map(({angle})=>angle.name+' · '+angle.guide)
}
