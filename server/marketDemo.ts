import {DAY} from '../shared/model.ts'
import {emptyMarketFields,marketDirections} from '../shared/market.ts'
import type {MarketFields} from '../shared/market.ts'
import type {Store} from './database.ts'

// Illustrative customer psychology supplied in the brief. These are not buyer quotes or research results.
const examples:(Partial<MarketFields>&{direction:number})[]=[
  {direction:0,title:'身边的老板都换了好号码，我也有必要换吗？',topic:'同行参照',stage:'认知',
    voice:'商会聚餐时，几位老朋友报完号码大家就记住了。以前我没在意过，这次轮到我报号码，突然想换一张更好记的商务名片。',audience:'经常参加商务活动的企业经营者',
    scene:'在商会聚会中与同行交换联系方式，第一次留意到彼此的号码差别。',cause:'希望和同行自然融入同一圈子，又能让新伙伴记住自己。',
    need:'想知道同行对号码的重视，会不会影响自己的商务形象。',pain:'担心花钱只是跟风，想不清它能为自己带来什么。',
    fit:'能否让人听一遍就记住，是经营者比较连号和规律号的一种可能理由。',decision:'同行示范可能让原本不打算换号的人开始考虑，但他还需要一个独立于攀比的理由。',
    next:'访谈首次换号的经营者，核对是否有一次具体的商务接触改变了原来的想法。'},
  {direction:2,title:'公司做大了，还用创业时随手办的号码吗？',topic:'企业扩张与融资',stage:'认知',
    voice:'当年跑业务，办张卡就开工了。现在要代表公司见大客户，我在重新印名片时，才想到是不是也该给自己准备一个商务号。',audience:'事业进入稳定期的创业者和中小企业主',
    scene:'公司扩张后，创始人首次以公司负责人身份参加行业活动。',cause:'希望正式的对外形象与新角色相符，也想为事业里程碑留下纪念。',
    need:'考虑为新角色增加一个可长期使用的商务号。',pain:'老号码承载多年关系，还缺一个足以推动改变的理由。',
    fit:'可从个人创业用号转为正式商务联系方式的场景研究新增号码的意愿。',decision:'从亲自跑单到代表企业洽谈，可能是重新考虑联系方式的时机。',
    next:'寻找管理岗位变化、企业扩张前后更换或增购商务号的经历。'},
  {direction:3,title:'我有能力花 20 万买个手机号，它能带来什么？',topic:'不买的理由',stage:'比较',
    voice:'这笔钱我可以花。可表能戴，车能开，一个好号码用上十年，我会在哪些场合觉得这笔钱花得值？',audience:'有支付能力、尚未认同号码附加价值的企业主',
    scene:'第一次看到高价靓号报价，与形象、接待等其他投入比较。',cause:'希望自己的投入兼顾日常实用性、个人满足与长期辨识度。',
    need:'明确高价号码的价值在什么场合能被自己或合作伙伴感知。',pain:'能接受价格，仍然说不出它解决了哪个具体问题。',
    fit:'对应高客单价连号与个性号码的价值判断，无法从报价直接推导商业回报。',decision:'能否说出一个反复出现的实际用途，可能决定客户是否愿意加价。',
    next:'对照实际买家与放弃购买者，了解他们各自如何判断长期使用价值。'},
  {direction:4,title:'五连号已用了好几年，值得再加钱换六连吗？',topic:'5A升级6A',stage:'升级',levels:['5A','6A'],
    voice:'当年买这个五连号已经很满意。最近看到一个更顺眼的六连，前面几位也合心意。我是在追求多一位连号，还是终于碰上了喜欢的整组数字？',audience:'已持有靓号、有再次购买能力的客户',
    scene:'事业进入新阶段，碰到更合心意的排列，或看到朋友升级号码。',cause:'自我奖励、对整组号码的审美偏好，以及再次升级的满足感。',
    need:'比较多一个连号、整体排列更协调和保留现有号码分别意味着什么。',pain:'现有号码用得很好，额外花费的价值仍不明确。',
    fit:'同一等级的号段、归属地与整体排列也会影响是否升级。',decision:'遇到比原号更符合个人审美的组合，可能比多一位连号更能触发购买。',
    next:'寻找实际换号者的经历，区分为连号等级、号段、归属地或偏爱数字加价的动机。'},
  {direction:3,title:'大家都用微信了，花几十万元买手机号还有意义吗？',topic:'微信时代的号码价值',stage:'比较',
    voice:'第一次见面一般都是扫个码，过后在微信里联系。真要花这么多钱，我得先想想，客户还有几次需要记住我的电话？',audience:'在微信和电话之间切换的高端商务人士',
    scene:'经朋友推荐看号时，发现自己的日常联络习惯已经改变。',cause:'希望购买理由经得起现实使用频次和不同商务场合的检验。',
    need:'分清在哪些重要商务关系中，电话号码仍有独立的价值。',pain:'担心高价号码只有展示价值，日常很少使用。',
    fit:'帮助判断号码的辨识度和长期联系价值在什么场合仍然重要。',decision:'若找不到微信以外的真实场景，具备预算的客户也可能放弃。',
    next:'比较转介绍、临时电话和首次见面等场合，寻找买家和持反对意见者的实际经历。'},
  {direction:6,title:'想挑一个内行看得懂，又不太张扬的号码',topic:'低调审美',stage:'比较',levels:['个性号码'],
    voice:'我不追求一眼看过去全是 8。能不能找个报起来顺、整组数字耐看，懂号码的人又会多看一眼的？',audience:'看重个人审美与低调表达的商务人士',
    scene:'看过大量相似连号后，开始留意整组排列、读音与号段。',cause:'希望表达个人品位与独特性，避免显得刻意炫耀。',
    need:'想找到低调、容易辨识且长期使用也喜欢的号码。',pain:'连号等级和标价无法直接回答什么样的排列适合自己。',
    fit:'可研究客户为何愿意为有规律、易转述或有纪念意义的排列付费。',decision:'不喜欢张扬并不等于缺乏购买意愿，恰好遇到符合审美的组合可能改变决定。',
    next:'从购号者的实际描述中核对偏爱某种排列的原因，并寻找与高端消费审美的异同。'}
]

export function seedMarketExamples(db:Store,now:number){
  if(db.space!=='demo'||db.db.prepare("SELECT 1 FROM meta WHERE k='marketExamplesV2'").get())return
  db.write(()=>{
    examples.forEach(({direction,...fields},i)=>{
      const at=now-(i+1)*DAY
      db.put('marketPoints',{...emptyMarketFields(marketDirections[direction].name),...fields,id:'market-motive-'+i,creator:'system',
        createdAt:at,updatedAt:at,origin:'演示示例',discovery:'潜在推理',type:'潜在需求',confidence:'待验证',
        sources:[],jobIds:[],aliases:[],starredBy:[],ignored:false,adjusted:false})
    })
    db.db.exec("INSERT OR IGNORE INTO meta VALUES('marketExamplesV2',1)")
  })
}
