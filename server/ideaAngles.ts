import {creativeOf} from '../shared/creative.ts'
import type {IdeaRequest} from '../shared/creative.ts'
import type {Asset} from '../shared/model.ts'

type Angle={name:string;guide:string;similar:RegExp}
// Editorial prompts only. No prewritten titles, prices or suggested answers.
const ideas:Angle[]=[
  {name:'认知反差',guide:'在购号决定里找一个大家容易忽略的代价或惊喜。',similar:/反差|意外|反直觉/},
  {name:'社会话题',guide:'让一位有生意经验的人重新判断自己对陌生人的第一印象。保持开放。',similar:/印象|身份|高看|偏见/},
  {name:'消费冲突',guide:'把一笔能做两件很不一样的事的钱放在桌上，给两种消费观同样的发言权。',similar:/消费取舍|跨品类|消费观/},
  {name:'互动竞猜',guide:'给靓号老玩家一道有悬念、能揭晓答案的题。',similar:/竞猜|盲选|排序|猜猜|猜价/},
  {name:'情感冲突',guide:'想象一段和家人谈钱时不好开口的对话，直说最有火花的一句。',similar:/夫妻|家庭|伴侣|爸妈|家人/},
  {name:'系列栏目',guide:'直接写其中一期的趣味发现或挑战，栏目名只写入原始构思。',similar:/栏目|图鉴|榜单|每周|每日/},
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
  // Rotate the starting point as the library grows. Repeating a category
  // in the last few entries costs more than an older appearance.
  const offset=(previous.length*7+batch.length*3)%options.length
  const ranked=options.map((angle,i)=>({angle,score:(i+options.length-offset)%options.length+
    frequency(angle,batch)*options.length*2+frequency(angle,previous.slice(0,8))*8+frequency(angle,previous.slice(0,40))*4}))
  const forms=[
    '先报一个令人犹豫的假设预算，再出现意想不到的第三种花法。',
    '让两个熟悉的人当场说出相反判断，一句短对白把冲突说透。',
    '只出一道可立即作答的小题。给足局部线索，在结尾揭晓一个能核验的细节。',
    '从一件看似不舍得做的事写起，最后一行改变读者对当事人的看法。',
    '用第一人称设想一笔选择，先说我会拒绝什么、为什么。',
    '让懂行的人面对一个具体例外，提出能够被反驳的个人主张。',
    '列出三个有具体差异的选项，先淘汰一个，再公布一个足以让人反悔的新条件。',
    '写收礼人或合伙人的一段回话，留给购号者做一个真实可选的决定。',
    '让买家给自己下一条购买规矩，再用一个具体反例考验它。',
    '从一次错过的机会倒叙，给一个没有标准答案的补救选择。',
    '用一个时间跨度很大的假设，具体比较决定前后会在乎什么。',
    '把决定权临时交给另一个人，给双方都想争取的好处，也给必须承担的代价。',
    '让读者在两次不同信息量下各作一次判断。写清中间新增了哪条信息。',
    '替持相反意见的朋友说出最有说服力的理由，再用一句话亮出自己的底线。'
  ]
  return ranked.sort((a,b)=>a.score-b.score).slice(0,size).map(({angle},i)=>
    '第'+(i+1)+'条 · '+angle.name+' · '+angle.guide+' '+forms[(previous.length+batch.length*3+i*3)%forms.length])
}
