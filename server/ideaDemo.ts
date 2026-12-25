import {blankAsset} from '../shared/model.ts'
import {emptyAnalysis} from '../shared/creative.ts'
import type {Creative} from '../shared/creative.ts'
import type {Store} from './database.ts'

// Editorial examples are isolated to the demo and never presented as model runs or customer evidence.
const examples:(Pick<Creative,'categories'|'audience'|'purpose'|'mechanism'|'foundation'|'hook'|'value'|'directions'>&{title:string;description:string})[]=[
  {
    title:'两位合伙人，一人想让人过目不忘，一人想藏点私心',
    description:'假设两人给新公司选手机号。一人投醒目的连号，另一人只想把第一次签单的日子留在号码里。哪种故事更配这家公司？',
    categories:['商业节点','选择站队'],audience:'企业主及创业者',purpose:'精准获客',foundation:'虚构情景',
    mechanism:'创业记忆与辨识度的分歧',hook:'有过创业经历的人会想到，第一笔订单和现在的招牌，哪个更舍不得放下？',
    value:'让准备开业或升级商务用号的买家比较数字偏好。',directions:['周年纪念里，谁还记得第一笔订单？']
  },
  {
    title:'多出来的预算，买更长的连号还是等更喜欢的数字？',
    description:'假设两笔预算都足够买到满意的号码。愿意为一眼就能认出来的排列加钱，还是为一个别人看不懂的细节多等一阵？',
    categories:['消费升级','消费冲突'],audience:'靓号升级客户',purpose:'老客升级',foundation:'假设预算',
    mechanism:'升级选择',hook:'已经用过连号的人也许会把偏爱的数字放到等级前面。',
    value:'帮助已有靓号的买家发现不同的升级方向。',directions:[]
  },
  {
    title:'少数派尾号俱乐部',
    description:'一组不靠长连号取胜的排列。有人偏爱成对出现的数字，也有人就喜欢最后一位打破规律。',
    categories:['系列栏目','数字美学'],audience:'高净值个人消费者',purpose:'品牌传播',foundation:'自主构思',
    mechanism:'小众偏好',hook:'懂得欣赏特殊排列的人，可以在意想不到的一位数字上找到同好。',
    value:'让寻找个性号码的买家看到主流连号之外的选项。',directions:['把最后一位遮住，你希望它怎么收尾？']
  }
]
export function seedIdeaExamples(db:Store,now:number){
  if(db.space!=='demo'||db.db.prepare("SELECT 1 FROM meta WHERE k='creativeExamples'").get())return
  db.write(()=>{
    examples.forEach(({title,description,...analysis},i)=>{
      const id='idea-example-'+i,at=now-(i+1)*3600000
      if(db.find('assets',id)||db.all('assets').some(a=>a.kind==='idea'&&a.title===title))return
      db.put('assets',{...blankAsset('idea'),id,createdAt:at,updatedAt:at,creator:'system',title,description,
        category:analysis.categories[0],source:'演示灵感',topic:analysis.directions[0]||'',
        creative:{...emptyAnalysis(),...analysis,origin:'人工灵感',jobId:'',parentId:'',link:'',note:'',feedback:[]}})
    })
    db.db.exec("INSERT OR IGNORE INTO meta VALUES('creativeExamples',1)")
  })
}
