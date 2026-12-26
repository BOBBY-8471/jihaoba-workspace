import {test} from 'node:test'
import type {TestContext} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {join,resolve,dirname,basename} from 'node:path'
import {tmpdir} from 'node:os'
import {setTimeout as wait} from 'node:timers/promises'
import {once} from 'node:events'
import {blankAsset,dayKey} from '../shared/model.ts'
import type {Asset,State} from '../shared/model.ts'
import {activeJob,blankRequest,creativeOf,ideaCategories,ideaKnowledge,matchesIdeaPrice} from '../shared/creative.ts'
import type {IdeaJob,IdeaRequest} from '../shared/creative.ts'
import {Store,Problem} from '../server/database.ts'
import {createCompany} from '../server/seed.ts'
import {act,snapshot} from '../server/service.ts'
import {ideaRunner} from '../server/ideaRunner.ts'
import {checkSources} from '../server/production.ts'
import {pageExcerpt,timeScope} from '../server/ideaWeb.ts'
import {exactDuplicate,scoreIdea} from '../server/ideaResearch.ts'
import {amounts,pickPhones,priceIssue,priceScope} from '../server/ideaProducts.ts'
import {excludedConcept,publicRisk} from '../server/ideaGuard.ts'
import {nextRun,requestSchema} from '../server/ideaService.ts'
import {createApp} from '../server/http.ts'
import type {IdeaTools} from '../server/ideaTools.ts'
import {createKeyStore} from '../server/ideaWebKeys.ts'
import {upgradeIdeaTeam} from '../server/organization.ts'
import {defaultSupply} from '../shared/creative.ts'
import {ideaLibrary,ideaRelations} from '../shared/ideaLibrary.ts'
import {choices,dailyAllowance,rankSeeds} from '../server/ideaSupply.ts'
import {cardIssue} from '../server/ideaCards.ts'

function scratch(){
  const dir=mkdtempSync(join(tmpdir(),'mh-creative-'))
  return {dir,remove:()=>{
    if(dirname(resolve(dir))===resolve(tmpdir())&&basename(dir).startsWith('mh-creative-'))rmSync(dir,{recursive:true,force:true,maxRetries:3})
  }}
}
const idea={
  dependency:'无需商品',brief:{concept:'纪念年份',plan:'同场对照两类数字',action:'比较纪念年份',assumption:'',match:'',difference:'',contributions:[]},
  title:'春节开工，第一笔生意的年份会藏进手机号吗？',description:'新春开工，比较创业年份与一眼能认出的连号，哪一个更能代表自己？',
  categories:['商业节点'],audience:'企业主及创业者',purpose:'精准获客',mechanism:'情感选择',foundation:'自主构思',
  scene:'',motivation:'',concern:'',hook:'让创业者在个人里程碑和醒目程度之间表态',value:'让在意个性数字的企业主产生选号兴趣',
  directions:['合伙人更愿意纪念创业年份还是第一次盈利？','周年礼物的数字暗号'],products:[] as string[],suggestion:''
}
const review={same:0,kind:'全新',retained:true,expression:'题文一致，能看出选择的对象。',
  valueScores:{吸引力:9,新颖度:9,业务相关:9,客群适配:8,制作可行:9},
  copyScores:{标题吸引力:8,标题清晰度:9,正文可读性:9,内容具体:9,题文一致:9},reject:false,reason:'对开业纪念和号码审美形成鲜明的选择。',scores:{业务关联:9,客户吸引力:9,趣味传播:9,商业价值:9,新颖程度:8,品牌调性:9,延伸空间:8}}
const manual=(title='春节')=>({title,description:'',photo:'',link:'',note:'',source:'',topic:'',categories:[] as string[],audience:'',purpose:'',formats:['image','video']})
const one=(r:Partial<IdeaRequest>={}):IdeaRequest=>({...blankRequest(),count:1,...r})
type Call=Parameters<IdeaTools['generate']>[0]
const response=(result:unknown)=>({input:100,output:40,result})
const source='https://example.org/phone'
function fixture(t:TestContext){
  const {dir,remove}=scratch(),db=new Store('company',dir)
  const owner=createCompany(db,{account:'idea-admin',name:'验收',password:'local-example'})
  const admin={member:owner,key:'test',view:'admin' as const}
  const staff={...admin,member:{...owner,id:'other',roles:['员工' as const]},view:'staff' as const}
  const calls:Call[]=[],searches:string[]=[],reads:string[]=[]
  let answer:unknown={ideas:[idea]}
  const tools:IdeaTools={model:'test-model',ready:async()=>{},
    generate:async call=>{
      calls.push(call)
      if(call.purpose==='plan')return response({query:'手机靓号选号'+(searches.length+1),direction:'查找选号页面的业务联络场景'})
      if(call.purpose==='select')return response({picks:[1]})
      if(call.purpose==='review')return response(review)
      if(call.purpose==='evidence')return response({supported:true,reason:'原文说明筛选条件',quotes:[{ref:'W1',quote:'工作手机号码可以按个人偏好、归属地和业务场景进行筛选'}],eventDate:''})
      return response(answer)
    },
    search:async q=>{
      searches.push(q)
      return [{title:'公开选号页',url:source+'?utm_source=sample',snippet:'摘要独有的内容',publishedAt:'2026-12-10'},
        {url:'http://127.0.0.1/internal'},{url:'javascript:alert(1)'},{url:'https://example.org/query?token=private'}]
    },
    fetch:async u=>{reads.push(u);return '这是一份公开选号帮助资料。工作手机号码可以按个人偏好、归属地和业务场景进行筛选，办理前确认条件。'}
  }
  const runner=ideaRunner([db],tools)
  t.after(()=>{runner.close();db.close();remove()})
  const action=(name:string,input:unknown)=>db.write(()=>act(db,admin,name,input)) as {id:string}
  const create=(r:Partial<IdeaRequest>={},paid=true)=>runner.enqueue(db,admin,{request:one(r),paid}).id
  const done=async(id:string)=>{
    for(let i=0;i<250;i++){
      const job=db.need('ideaJobs',id)
      if(!activeJob(job))return job
      await wait(12)
    }
    throw Error('测试任务超时')
  }
  return {db,admin,staff,action,runner,tools,calls,searches,reads,create,done,respond:(next:unknown)=>{answer=next}}
}

test('人工灵感只填一个词即可，保留链接、分类、反馈并防止旧版覆盖',t=>{
  const {action,db,staff,admin}=fixture(t)
  assert.ok(['消费冲突','社会话题','社会热点','名人研究'].every(tag=>ideaCategories.includes(tag)))
  assert.equal(db.all('assets').length,0)
  action('ideaCategory',{name:'商务副号',remove:false,updatedAt:0})
  const fields={...manual(),link:'https://example.org/brief',categories:['节日营销','商务副号']}
  const {id}=action('saveIdea',{fields})
  const old=db.need('assets',id)
  assert.equal(old.title,'春节')
  assert.deepEqual(creativeOf(old).categories,fields.categories)
  assert.equal(old.creative?.link,fields.link)
  assert.throws(()=>action('saveIdea',{fields:{...manual(),photo:'unknown.jpg'}}),/自己的创意/)
  assert.throws(()=>action('saveIdea',{fields:{...fields,link:'javascript:bad()'}}))
  assert.throws(()=>action('ideaCategory',{name:'商务副号',remove:true,updatedAt:db.all('ideaConfig')[0].updatedAt}),/仍被/)
  assert.throws(()=>act(db,staff,'saveIdea',{id,updatedAt:old.updatedAt,fields}),/自己/)
  action('ideaFeedback',{id,updatedAt:old.updatedAt,text:'不要用炫耀价格吸引围观'})
  assert.throws(()=>action('saveIdea',{id,updatedAt:old.updatedAt,fields}),/更新/)
  assert.equal(snapshot(db,admin,true).assets[0].creative?.feedback.length,1)
  assert.equal(snapshot(db,staff,true).assets[0].creative?.feedback.length,0)
  const fresh=db.need('assets',id)
  action('ideaDelete',{id,updatedAt:fresh.updatedAt})
  assert.equal(db.find('assets',id),undefined)
})

test('春节完善保留原始创意，沉淀客群、目的、吸引机制、反馈和延伸，采纳前隔离制作',async t=>{
  const {action,db,create,done,calls,admin,staff}=fixture(t)
  const {id}=action('saveIdea',{fields:manual()})
  action('ideaFeedback',{id,updatedAt:db.need('assets',id).updatedAt,text:'考虑老客户迁移和新店分线'})
  const job=await done(create({mode:'完善灵感',seedId:id,audience:idea.audience,purpose:'精准获客'}))
  assert.equal(job.status,'done')
  assert.equal(job.resultIds.length,1)
  assert.equal(job.inputTokens,200)
  const prompt=JSON.stringify(calls[0].input)
  assert.ok(prompt.includes(ideaKnowledge.brand)&&prompt.includes('老客户迁移')&&prompt.includes('春节'))
  assert.equal(db.need('assets',id).title,'春节')
  const item=db.need('assets',job.resultIds[0])
  assert.equal(item.state,'paused')
  assert.equal(item.creative?.parentId,id)
  assert.equal(item.creative?.purpose,'精准获客')
  assert.equal(item.creative?.audience,idea.audience)
  assert.equal(item.creative?.hook,idea.hook)
  assert.equal(item.creative?.scene,'')
  assert.equal(item.creative?.score,88.5)
  assert.equal(item.creative?.directions.length,2)
  assert.equal(item.creative?.grade,'优先推荐')
  assert.equal(snapshot(db,staff,true).assets.length,1)
  assert.equal(snapshot(db,staff,true).ideaJobs.length,0)
  assert.equal(snapshot(db,admin,true).ideaJobs[0].trace,undefined)
  assert.throws(()=>checkSources(db,'idea',[item.id],true),/采纳/)
  assert.throws(()=>action('stock',{ids:[item.id],state:'active'}),/创意库/)
  action('ideaStatus',{id:item.id,updatedAt:item.updatedAt,state:'active'})
  assert.equal(checkSources(db,'idea',[item.id])[0].state,'active')
  assert.throws(()=>action('ideaDelete',{id,updatedAt:db.need('assets',id).updatedAt}),/引用/)
  action('ideaStatus',{id:item.id,updatedAt:db.need('assets',item.id).updatedAt,state:'out'})
  assert.throws(()=>checkSources(db,'idea',[item.id]),/归档/)
})

test('不采纳同时归档及记录原因，下一轮能看到意见，恢复后保留反馈',async t=>{
  const {db,create,done,action,calls}=fixture(t)
  const j=await done(create())
  const a=db.need('assets',j.resultIds[0])
  const text='不做泛娱乐互动，客户希望保留原号接老客户'
  action('ideaFeedback',{id:a.id,updatedAt:a.updatedAt,reject:true,text})
  const out=db.need('assets',a.id)
  assert.equal(out.state,'out')
  assert.equal(out.creative?.feedback[0].text,'未采纳。'+text)
  assert.throws(()=>action('ideaFeedback',{id:a.id,updatedAt:out.updatedAt,reject:true,text}),/待确认/)
  await done(create())
  assert.ok(JSON.stringify(calls.filter(c=>c.purpose==='create').at(-1)!.input).includes(text))
  action('ideaStatus',{id:a.id,updatedAt:out.updatedAt,state:'active'})
  assert.equal(db.need('assets',a.id).creative?.feedback.length,1)
})

test('允许趣味互动。禁用的创意、收益和虚假业务承诺不入库',async t=>{
  const {db,create,done,respond}=fixture(t)
  respond({ideas:[{...idea,purpose:'娱乐互动',title:'哪串手机号是审美冠军？',value:'让喜爱手机号码的人交流各自的数字偏好，参与投票'}]})
  const first=await done(create())
  assert.equal(db.need('assets',first.resultIds[0]).creative?.grade,'优先推荐')
  for(const description of ['这个号码稳赚不赔而且保证成交，适合企业家。','手机号码可随时自定义尾号，让客户随时换一组。','买手机靓号是不是交了智商税？','报手机号时，客户一听尾号250就笑了。']){
    respond({ideas:[{...idea,description}]})
    const j=await done(create())
    assert.deepEqual(j.resultIds,[])
    assert.ok(j.trace?.skipped.length)
  }
  respond({ideas:[{...idea,audience:'全国手机靓号同行及渠道商'}]})
  assert.deepEqual((await done(create())).resultIds,[])
  assert.ok(!requestSchema.safeParse(one({audience:'靓号渠道商'})).success)
  assert.equal(db.all('assets').length,1)
})

test('同名、同玩法与跨任务去重，节日年度更新与不同主题区分',async t=>{
  const {db,create,done,respond,tools}=fixture(t)
  const first=await done(create())
  const row=db.need('assets',first.resultIds[0])
  assert.ok(exactDuplicate({...row,title:'2027年'+row.title,description:'另一段描述'},[row]))
  assert.equal(exactDuplicate({...row,title:'中秋家庭数字相册',description:'将家人的旧物按时间整理'},[row]),undefined)
  const second=await done(create())
  assert.equal(second.resultIds.length,0)
  assert.match(second.trace!.skipped[0].reason,/重复/)
  respond({ideas:[{...idea,title:'开业纪念年和手机连号谁更打动你？',description:'面对第一次创业的年份，企业主如何看待醒目的连号？'}]})
  const gen=tools.generate
  tools.generate=async(c,s)=>c.purpose==='review'?response({...review,same:1,reason:'开业年份与连号的取舍相同'}):gen(c,s)
  const similar=await done(create())
  assert.equal(similar.resultIds.length,0)
  assert.match(similar.trace!.skipped[0].reason,/开业年份/)
})

test('仅在库手机的脱敏特征进入模型，取用真实商品并在变更后阻止采纳',async t=>{
  const {db,action,create,done,respond,calls}=fixture(t)
  const item:Asset={...blankAsset('product'),id:'mobile',creator:'system',title:'13855556688',category:'个性号码',region:'广州',carrier:'中国移动',
    price:2333300,rent:2900,description:'底价和采购备注',createdAt:10,updatedAt:10}
  db.write(()=>{
    db.put('assets',item)
    db.put('assets',{...item,id:'out',state:'out',title:'13600004444',region:'深圳'})
    db.put('assets',{...item,id:'plate',title:'粤B·**668',region:'车牌样本'})
  })
  respond({ideas:[{...idea,title:'尾号6688，也能做开业纪念吗？',foundation:'商品标价',products:['P1']}]})
  const j=await done(create({product:'结合商品库'}))
  const input=JSON.stringify(calls[0].input)
  assert.doesNotMatch(input,/13855556688|13600004444|车牌样本|底价和采购备注|深圳/)
  assert.match(input,/尾号6688/)
  const a=db.need('assets',j.resultIds[0])
  const [ref]=a.creative!.products
  assert.equal(ref.id,item.id)
  assert.equal(ref.version,item.updatedAt)
  assert.match(ref.features!,/中间四连5/)
  assert.doesNotMatch(ref.features!,/13855556688|采购备注|底价/)
  db.write(()=>db.put('assets',{...item,price:320000,updatedAt:11}))
  assert.throws(()=>action('ideaStatus',{id:a.id,updatedAt:a.updatedAt,state:'active'}),/关联商品/)
  db.write(()=>db.put('assets',{...a,state:'active'}))
  assert.throws(()=>checkSources(db,'idea',[a.id]),/关联商品/)
  db.write(()=>db.put('assets',{...item,state:'out',updatedAt:12}))
  assert.throws(()=>create({mode:'商品特征'}),/没有可用/)
})

test('按实际客群吸引力评分，允许场景、顾虑和延伸留空',async t=>{
  const {respond,done,create,db,tools}=fixture(t)
  respond({ideas:[{...idea,audience:'靓号升级客户',directions:[]}]})
  const gen=tools.generate
  tools.generate=async(c,s)=>c.purpose==='review'?response({...review,valueScores:{...review.valueScores,吸引力:4},reason:'没有体现已有靓号客户在意的差异。'}):gen(c,s)
  const job=await done(create({audience:'靓号升级客户'}))
  const row=db.need('assets',job.resultIds[0])
  assert.equal(row.creative?.grade,'建议优化')
  assert.match(row.creative!.reason,/已有靓号/)
  assert.deepEqual(row.creative!.directions,[])
})

test('外部任务的自定义客群和要求禁止填入联系方式，预览空间不继承服务端配置',()=>{
  const request=one({provider:'deepseek'})
  for(const field of ['audience','focus','subject']){
    assert.ok(!requestSchema.safeParse({...request,[field]:'联系 138 0000 4321'}).success)
    assert.ok(!requestSchema.safeParse({...request,[field]:'sample@example.com'}).success)
  }
  const preview=createKeyStore(null,()=>{throw Error('不能读取全局配置')})
  assert.deepEqual(preview.status(),{key:false,keySource:'none'})
})

const borrowed={...idea,references:['W1'],finding:'原页面允许按个人偏好筛选工作手机号码。',transfer:'让创业者选择喜欢的号码排列，比较两种纪念偏好。'}

test('一次最多 20 条，分批构思，保留每条候选、实际审核、双评分及历史权重与分布',async t=>{
  const {calls,create,done,tools,db}=fixture(t)
  const generate=tools.generate
  let i=0
  tools.generate=async(call,s)=>{
    if(call.purpose!=='create')return generate(call,s)
    calls.push(call)
    const n=(call.input as {任务:{本批最多:number}}).任务.本批最多
    return response({ideas:Array.from({length:n},()=>{
      const label=String.fromCodePoint(0x5010+(i++)*8).repeat(5)
      return {...idea,title:label+'手机号码'+label,description:label+'讨论手机靓号的审美与偏爱'+label,mechanism:'反差'+label}
    })})
  }
  assert.equal(scoreIdea(review.scores).score,88.5)
  assert.equal(scoreIdea({...review.scores,品牌调性:3}).grade,'不建议采用')
  assert.equal(scoreIdea({...review.scores,商业价值:2}).grade,'建议优化')
  assert.equal(requestSchema.safeParse(one({count:21})).success,false)
  const job=await done(create({count:20}))
  assert.equal(job.resultIds.length,20)
  assert.equal(job.trace!.candidates!.length,20)
  assert.ok(job.trace!.candidates!.every(x=>x.result==='已入库'&&x.score===88.5))
  const batches=calls.filter(c=>c.purpose==='create')
  assert.ok(batches.length>=4&&JSON.stringify(batches[1].input).includes('本轮分布'))
  assert.equal(db.need('assets',job.resultIds[0]).creative?.audit?.valueScores.吸引力,9)
  assert.equal(db.need('assets',job.resultIds[0]).creative?.audit?.copy,87)
})

test('明确否决的展示、发布会、展览同义包装，即便绑定商品也要拦截，仍允许正常礼赠',async t=>{
  const {create,done,respond,db}=fixture(t)
  const item={...blankAsset('product'),id:'stock',title:'13811112222',price:100000000,creator:'system',createdAt:1,updatedAt:1}
  db.write(()=>db.put('assets',item))
  for(const title of ['手机号码珠宝级展示','如果手机靓号也有高级定制发布会','百万手机号码私人展览馆','靓号的高定首秀','私人靓号博物馆','把号码放在钻石展柜里陈列','像陈列珠宝一样摆放手机靓号','高端定制靓号发布会','私享靓号主题展']){
    assert.equal(excludedConcept(title),true,title)
    respond({ideas:[{...idea,title,foundation:'商品标价',products:['P1']}]})
    const j=await done(create({mode:'商品特征'}))
    assert.equal(j.resultIds.length,0)
    assert.match(j.trace!.skipped[0].reason,/排除/)
  }
  for(const title of ['伴侣想买珠宝，我想换个连号','腕表和靓号你更舍得买哪个？','藏在手机号码里的中轴线','同样的预算，钻戒还是号码？'])assert.equal(publicRisk(title),'')
  for(const title of ['手机号五个8，余额只有88','手机六连8，接电话的是个普通上班族','花50万是有钱还是有病'])assert.match(publicRisk(title),/贬低/)
})

test('春节可以作为独立资产，完善单词不覆盖母题，也不要求场景和延伸',async t=>{
  const {create,done,action,respond,db}=fixture(t)
  const seedId=action('saveIdea',{fields:manual('春节')}).id
  respond({ideas:[{...idea,title:'春节',categories:['节日营销'],directions:[],audience:'',purpose:''}]})
  const j=await done(create({mode:'完善灵感',seedId}))
  assert.equal(j.resultIds.length,1)
  const c=db.need('assets',j.resultIds[0]).creative!
  assert.equal(c.parentId,seedId)
  assert.equal(db.need('assets',seedId).description,'')
  assert.deepEqual([c.scene,c.motivation,c.concern,c.audience,c.purpose],['','','','',''])
  assert.deepEqual(c.directions,[])
  const dup=await done(create({mode:'完善灵感',seedId}))
  assert.equal(dup.resultIds.length,0)
})

test('真实标价与 5A 分开选择，区域和总数不从隐藏部分推断，差额和商品错配受限',()=>{
  const make=(title:string,amount:number,category:string)=>({...blankAsset('product'),id:'test-'+amount,title,category,price:amount*100,creator:'system',createdAt:1,updatedAt:1})
  const inventory=[make('13999399999',16800,'5A'),make('13527124567',29000,'个性号码'),make('13111112222',80000,'4A'),make('137****8888',280000,'6A')]
  const pick=(focus:string)=>pickPhones(inventory,one({mode:'商品特征',focus}),focus,[])
  assert.deepEqual(pick('5万元以上').map(p=>p.grade).sort(),['4A','6A'])
  const small=pick('1万至3万元左右')
  assert.equal(small.length,2)
  assert.ok(small.some(x=>x.info.includes('全号共8个9')))
  assert.equal(priceScope('5A以上'),undefined)
  assert.deepEqual(priceScope('1～3万元'),{min:1000000,max:3000000})
  assert.deepEqual(priceScope('一至三万元'),{min:1000000,max:3000000})
  assert.deepEqual(priceScope('16,800元到三万元'),{min:1680000,max:3000000})
  assert.deepEqual(priceScope('至少五万元，不超过三十万元'),{min:5000000,max:30000000})
  assert.equal(pick('五万元以上').length,2)
  assert.equal(pick('五万至一万').length,0)
  assert.equal(priceIssue('这串号码里有八个九',small),'')
  assert.match(priceIssue('这串号码里有七个九',small),/特征/)
  assert.deepEqual(amounts('两万元，5.2万，一块腕表和16,800元'),[2000000,5200000,1680000])
  assert.equal(priceIssue('标价1.68万，整串8个9',small),'')
  assert.match(priceIssue('标价1.68万，尾号4567的顺子',small),/同一件/)
  assert.match(priceIssue('三连9和六连2，只差一千六',small),/差价/)
  assert.match(priceIssue('号码里藏了八连9',small),/特征/)
  assert.match(priceIssue('中间藏了八个9',small),/特征/)
  assert.match(priceIssue('全号共6个8',pick('5万元以上')),/特征/)
  assert.ok(pick('5万元以上').some(x=>x.info.includes('至少四连8')))
  assert.equal(priceIssue('标价16800元和29000元，相差12200元',small),'')
})

test('创意库按有效商品标价筛选，过滤假设预算、新闻金额、已变动商品和等级推断',()=>{
  const base={creator:'system',createdAt:1,updatedAt:1}
  const p={...blankAsset('product'),...base,id:'p',price:5_000_000,category:'4A'}
  const draft={...blankAsset('idea'),...base,id:'i',title:'假设预算100万元'}
  const a:Asset={...draft,creative:{...creativeOf(draft),priceBands:['100 万元以上'],dependency:'必须关联',products:[{id:'p',version:1}]}}
  const matches=(choice:string,product:Asset=p)=>matchesIdeaPrice(a,choice,id=>id===product.id?product:undefined)
  assert.equal(matches('core'),true)
  assert.equal(matches('3'),true)
  assert.equal(matches('2'),false)
  assert.equal(matches('6'),false)
  assert.equal(matches('linked',{...p,price:0}),false)
  assert.equal(matches('core',{...p,category:'5A',price:2_000_000}),false)
  assert.equal(matches('core',{...p,state:'out'}),false)
  assert.equal(matches('core',{...p,updatedAt:2}),false)
  assert.equal(matchesIdeaPrice({...draft,title:'手机靓号拍卖落槌百万'},'core',()=>p),false)
})

test('逐项核对成对计数、比较、种数与数量级，不能把两件商品拼成一件',()=>{
  const make=(id:string,title:string)=>({...blankAsset('product'),id,title,price:7800000,creator:'system',createdAt:1,updatedAt:1})
  const sample=pickPhones([make('a','13666678888'),make('b','13000000778')],one({mode:'商品特征'}),'',[])
  const pair=sample.filter(p=>p.id==='a')
  assert.equal(priceIssue('6和8各出现四次，全号共5种数字',pair),'')
  assert.match(priceIssue('6和8各出现五次',sample),/特征/)
  assert.match(priceIssue('0比8还多',pair),/特征/)
  assert.equal(priceIssue('0比8还多',sample),'')
  assert.match(priceIssue('8出现3次',sample),/特征/)
  assert.match(priceIssue('全号共2种数字',sample),/特征/)
  assert.match(priceIssue('0和8各出现4次',sample),/特征/)
  assert.match(priceIssue('两个号码的标价就差一个零',sample),/价差/)
  assert.equal(priceIssue('中间六连0，尾号却是0778',sample),'')
  assert.match(priceIssue('尾号六连0',sample),/特征/)
  const zeros=pickPhones([make('c','13075200000')],one({mode:'商品特征'}),'',[])
  assert.equal(priceIssue('尾号五个零排开，全号共六个零，五个零连在一起',zeros),'')
  assert.match(priceIssue('全号共五个零',zeros),/特征/)
})

test('假设预算和虚构情景可传播，真实报价、假新闻、未核实的地域结论不能混入',async t=>{
  const {create,done,respond,db}=fixture(t)
  const run=async(title:string,description:string,foundation='假设预算')=>{
    respond({ideas:[{...idea,title,description,foundation}]})
    return done(create({product:'无需商品'}))
  }
  const j=await run('十万元的消费分歧','假设你有十万元预算，会买一块腕表还是一串手机靓号？')
  const c=db.need('assets',j.resultIds[0]).creative!
  assert.equal(c.foundation,'假设预算')
  assert.deepEqual(c.priceBands,['10–30 万元'])
  assert.equal((await run('礼物的反转','虚构情景：收到纪念手机号，伴侣却更想要一次旅行。','虚构情景')).resultIds.length,1)
  assert.equal((await run('假报价','假设该手机号码标价123万元，实际已售出。')).resultIds.length,0)
  assert.equal((await run('手机号拍出225万元','据报道，这个手机号码在司法拍卖上拍出高价。')).resultIds.length,0)
  assert.equal((await run('广东人偏爱8','广东人偏爱手机号中的数字8。','自主构思')).resultIds.length,0)
  assert.equal((await run('红包里的6和8','春节红包里6和8出现频率很高，所以尾号也要选6和8。','自主构思')).resultIds.length,0)
  assert.equal((await run('老玩家的偏好','不少老玩家偏爱尾号连号。','自主构思')).resultIds.length,0)
  assert.match(publicRisk('给现有号码中间夹进一个8'),/拼装/)
  assert.match(publicRisk('老号升级还是换新车'),/手机业务/)
  assert.equal((await run('意外的生日礼物','伴侣生日收到手机号码，当场决定换掉旧号。','虚构情景')).resultIds.length,0)
})

test('真实新闻依赖逐字日期证据，区分历史落槌和已付款，不得挪用发布时间',async t=>{
  const {create,done,respond,db,tools}=fixture(t)
  const quote='2020年8月16日，手机靓号竞拍结束，以225万元落槌。'
  tools.fetch=async()=>'发布时间：2026年12月10日。'+quote
  const original=tools.generate
  let date='2026-12-10',stage='落槌',dateQuote='发布时间：2026年12月10日。'
  tools.generate=async(call,s)=>call.purpose==='evidence'?
    response({supported:true,reliable:true,reason:'属于公开拍卖',eventDate:date,stage,dateQuote,quotes:[{ref:'W1',quote}]}):original(call,s)
  const run=async(title='五连号225万元落槌')=>{
    respond({ideas:[{...borrowed,title,description:'手机靓号拍卖产生公开竞价，讨论这个数字为何引起兴趣。',finding:quote,transfer:'从拍卖现场的出价引发手机靓号消费讨论。'}]})
    return done(create({channel:'web',mode:'社会热点研究',depth:'快速',product:'无需商品'}))
  }
  assert.equal((await run()).resultIds.length,0)
  dateQuote='12月10日电，记者获悉一部手机靓号以225万元落槌。'
  tools.fetch=async()=>dateQuote+quote
  assert.equal((await run()).resultIds.length,0)
  date='2020-08-16';dateQuote=quote;stage='履约'
  assert.equal((await run()).resultIds.length,0)
  stage='落槌'
  assert.equal((await run('五连号已付清225万元')).resultIds.length,0)
  assert.equal((await run('五连号275万元落槌')).resultIds.length,0)
  assert.equal((await run('最新拍卖225万元落槌')).resultIds.length,0)
  const j=await run()
  const first=db.need('assets',j.resultIds[0])
  assert.deepEqual(first.creative?.event,{date,stage,dateQuote,recency:'历史事件',fulfillment:'未确认实际履约'})
  const alternate={...first,title:'谁会参加这场靓号拍卖',description:'一次公开竞价的最后一轮，围观者给出怎样的判断？'}
  assert.equal(exactDuplicate(alternate,[first])?.id,first.id)
  const event={...first.creative!.event!,date:'2020-09-01'}
  assert.equal(exactDuplicate({...alternate,creative:{...first.creative!,event}},[first]),undefined)
})

test('名人研究拦截私人号码检索，可靠性不足留作待研究，不采纳传闻',async t=>{
  const {create,done,respond,tools,searches,db}=fixture(t)
  const gen=tools.generate
  let query='明星 私人电话 号码泄露',reliable=false
  tools.generate=async(call,s)=>call.purpose==='plan'?response({direction:'数字公开故事',query}):call.purpose==='evidence'?
    response({supported:true,reliable,reason:'需要原始采访',eventDate:'',quotes:[{ref:'W1',quote:'在公开专访里他说自己从小就喜欢数字7。'}]}):gen(call,s)
  const run=()=>done(create({channel:'web',mode:'名人话题研究',depth:'快速'}))
  await run()
  assert.equal(searches.length,0)
  query='运动员 球衣 数字 专访'
  tools.fetch=async()=>'运动员的球衣号码故事：在公开专访里他说自己从小就喜欢数字7。'
  respond({ideas:[{...borrowed,title:'球衣上的7，手机号码里的7',finding:'本人在专访中公开表示喜欢数字7。',transfer:'把对球衣数字的偏爱转化成手机靓号的审美话题。'}]})
  const pending=await run()
  assert.equal(pending.resultIds.length,0)
  assert.match(pending.trace!.pending![0],/待研究/)
  reliable=true
  respond({ideas:[{...borrowed,title:'喜欢7的运动员与手机号码',finding:'活动选定7月7日也与这个偏好有关。',transfer:'把公开的数字故事转化为手机靓号偏好讨论。'}]})
  const guess=await run()
  assert.equal(guess.resultIds.length,0)
  assert.match(guess.trace!.skipped[0].reason,/选择动机/)
  respond({ideas:[{...borrowed,title:'球衣上的7，手机号码里的7',finding:'本人在专访中公开表示喜欢数字7。',transfer:'把对球衣数字的偏爱转化成手机靓号的审美话题。'}]})
  const accepted=await run()
  const c=db.need('assets',accepted.resultIds[0]).creative!
  assert.equal(c.categories[0],'名人研究')
  assert.ok(c.finding&&c.transfer!==c.finding)
})
test('Harness 多轮检索，只引用实际读到的正文，保留研究依据和 AI 迁移的区别',async t=>{
  const {db,create,done,reads,searches,respond}=fixture(t)
  respond({ideas:[borrowed]})
  const request={channel:'web',mode:'同行研究',depth:'标准',budget:1} as const
  assert.throws(()=>create(request,false),/费用/)
  const j=await done(create(request,true))
  assert.equal(j.status,'done')
  assert.equal(j.reads,1)
  assert.equal(j.searches,2)
  assert.equal(searches.length,2)
  assert.deepEqual(reads,[source])
  assert.equal(j.trace!.results.length,1)
  assert.ok(j.modelCost>0&&Math.abs(j.estimate-j.modelCost-.015)<1e-7)
  const meta=db.need('assets',j.resultIds[0]).creative!
  assert.equal(meta.sources[0].url,source)
  assert.ok(meta.sources[0].excerpt.includes(meta.sources[0].quote!))
  assert.match(meta.sources[0].excerpt,/工作手机号码/)
  assert.doesNotMatch(meta.sources[0].excerpt,/摘要独有/)
  assert.equal(meta.transfer,borrowed.transfer)
  assert.ok(j.trace!.events.some(e=>e.step==='web_search'))
  assert.ok(j.trace!.events.some(e=>e.step==='web_fetch'))
})

test('联网研究逐字核对摘录，拒绝编造的原文和错误归因',async t=>{
  const {tools,create,respond,done,db}=fixture(t)
  respond({ideas:[borrowed]})
  const original=tools.generate
  const research={channel:'web',mode:'同行研究',depth:'快速'} as const
  for(const supported of [true,false]){
    tools.generate=async(call,signal)=>call.purpose==='evidence'?
      response({supported,reason:'没有观察到承诺的做法',quotes:[{ref:'W1',quote:'办理完毕提供免费配送服务'}],eventDate:''}):original(call,signal)
    const job=await done(create(research,true))
    assert.equal(job.status,'done')
    assert.match(job.trace!.skipped[0].reason,supported?/逐字/:/依据不足/)
    assert.equal(db.all('assets').length,0)
  }
})

test('营销节点在范围内且值可核对，范围外、错年与缺少日期时不入库',async t=>{
  const {tools,create,respond,done,db}=fixture(t)
  respond({ideas:[borrowed]})
  const original=tools.generate
  tools.fetch=async()=>'2027年元旦放假安排为1月1日至3日，假期提前安排好手机号码值守与服务。'
  const range={channel:'web',mode:'营销节点研究',range:'自定义',from:'2026-12-25',to:'2027-01-20',depth:'快速'} as const
  for(const eventDate of ['','2026-01-01','2027-01-15','2027-01-01']){
    tools.generate=async(call,signal)=>call.purpose==='evidence'?
      response({supported:true,reason:'日期有正文',quotes:[{ref:'W1',quote:'2027年元旦放假安排为1月1日至3日'}],eventDate}):original(call,signal)
    const job=await done(create(range,true))
    if(eventDate==='2027-01-01')assert.equal(db.need('assets',job.resultIds[0]).creative!.eventDate,eventDate)
    else assert.equal(job.resultIds.length,0)
  }
})

test('修订客户分析同步延伸方向并保留原文及历史评估，禁止伪造研究来源',async t=>{
  const {create,done,respond,db,action,staff}=fixture(t)
  respond({ideas:[borrowed]})
  const j=await done(create({channel:'web',mode:'同行研究',depth:'快速'},true))
  const a=db.need('assets',j.resultIds[0])
  const fields={...manual(a.title),description:a.description,source:'自称品牌官网',categories:a.creative!.categories,
    audience:idea.audience,purpose:idea.purpose,analysis:{...idea,scene:'在增设第二家门店前，老板和店长决定接听分工',directions:['转给店长之前，哪些熟客需要单独通知？'],transfer:'不应保存',sources:[]}}
  assert.throws(()=>act(db,staff,'saveIdea',{id:a.id,updatedAt:a.updatedAt,fields}),/自己/)
  action('saveIdea',{id:a.id,updatedAt:a.updatedAt,fields})
  const revised=db.need('assets',a.id)
  assert.equal(revised.creative?.scene,fields.analysis.scene)
  assert.equal(revised.topic,fields.analysis.directions[0])
  assert.equal(revised.creative?.grade,'')
  assert.match(revised.creative!.reason,/原评估/)
  assert.equal(revised.source,a.source)
  assert.equal(revised.creative?.transfer,borrowed.transfer)
  assert.deepEqual(revised.creative?.sources,a.creative?.sources)
  assert.equal(db.need('ideaJobs',j.id).trace?.saved[0].reason,review.reason)
})

test('公开网址在搜索无命中时仍由 Harness 阅读，带有追踪参数的地址会清理',async t=>{
  const {create,done,respond,tools,reads}=fixture(t)
  respond({ideas:[borrowed]})
  tools.search=async()=>[]
  const j=await done(create({channel:'web',mode:'同行研究',subject:source+'?utm_source=internal',depth:'快速'},true))
  assert.equal(j.status,'done')
  assert.deepEqual(reads,[source])
  assert.ok(j.trace!.events.some(e=>e.step==='指定网页'))
  const noUrl=await done(create({channel:'web',mode:'同行研究',subject:'国内手机靓号',depth:'快速'},true))
  assert.equal(noUrl.status,'failed')
  assert.equal(reads.length,1)
})
test('联网失败、只有搜索摘要、虚构来源或无关正文时不生成结果',async t=>{
  const {db,create,done,tools,respond,calls}=fixture(t)
  respond({ideas:[borrowed]})
  const r={channel:'web',mode:'同行研究',depth:'快速'} as const
  const search=tools.search,reader=tools.fetch
  tools.search=async()=>{throw Error('模拟网络异常，不应转述私密接口内容')}
  const failed=await done(create(r,true))
  assert.equal(failed.status,'failed')
  assert.doesNotMatch(JSON.stringify(failed),/私密接口内容/)
  tools.search=search
  tools.fetch=async()=>'请先登录，输入验证码。'
  const blocked=await done(create(r,true))
  assert.equal(blocked.status,'failed')
  assert.equal(calls.filter(c=>c.purpose==='create').length,0)
  tools.fetch=reader
  respond({ideas:[{...borrowed,references:['W9']}]})
  const fake=await done(create(r,true))
  assert.equal(fake.status,'failed')
  assert.equal(db.all('assets').length,0)
  assert.equal(db.all('ideaJobs').length,3)
})

test('短字段相邻提取并隐藏跨行号码，时间范围可检验',()=>{
  const body='线上选号\n个人偏好：\n尾号6尾号8尾号9\n号段选择：\n承诺低消：\n有无\n预存金额：\n50以下100以下\n138\n9876\n4321'
  const excerpt=pageExcerpt(body,'联通选号靓号')
  assert.match(excerpt,/个人偏好/)
  assert.match(excerpt,/承诺低消/)
  assert.doesNotMatch(excerpt,/9876|4321/)
  assert.equal(pageExcerpt('Access denied 请先登录操作，谢谢！','靓号'),'')
  const when=Date.parse('2026-12-25T23:40:00+08:00')
  assert.deepEqual(timeScope(one({range:'未来30天'}),when),['2026-12-25','2027-01-24'])
  assert.deepEqual(timeScope(one({range:'近7天'}),when),['2026-12-19','2026-12-25'])
  assert.ok(!requestSchema.safeParse(one({channel:'web',mode:'自主研究',range:'自定义',from:'2026-02-30',to:'2026-03-01'})).success)
  assert.ok(!requestSchema.safeParse(one({channel:'think',mode:'同行研究'})).success)
})

test('按预算限制检索和逐次模型预留，超出上限前停止调用',async t=>{
  const {calls,create,done,respond}=fixture(t)
  respond({ideas:[borrowed]})
  const j=await done(create({channel:'web',mode:'跨行业研究',depth:'深度',searchRate:.04,fetchRate:.04,budget:.14},true))
  assert.equal(j.searches,1)
  assert.equal(j.reads,1)
  assert.ok(j.estimate<=.14&&Math.abs(j.estimate-j.modelCost-.08)<1e-7)
  assert.ok(j.trace!.events.some(x=>x.step==='预算控制'))
  const count=calls.length
  assert.throws(()=>create({provider:'deepseek'},false),/确认/)
  const tiny=await done(create({provider:'deepseek',budget:.0001},true))
  assert.equal(tiny.status,'failed')
  assert.match(tiny.error,/预算/)
  assert.equal(calls.length,count)
})

test('取消后模型晚到的结果不会落库，同一任务不重复排队',async t=>{
  const {runner,db,tools,create,admin}=fixture(t)
  let markStarted!:()=>void,release!:()=>void
  const started=new Promise<void>(resolve=>{markStarted=resolve})
  const finish=new Promise<void>(resolve=>{release=resolve})
  tools.generate=async()=>{
    markStarted()
    await finish
    return response({ideas:[idea]})
  }
  const id=create()
  assert.throws(()=>create(),/相同/)
  await started
  runner.cancel(db,admin,id)
  release()
  await wait(40)
  assert.equal(db.need('ideaJobs',id).status,'cancelled')
  assert.equal(db.all('assets').length,0)
})
test('付费服务断开后取消执行中和排队的付费任务，保留已发请求的费用估计',async t=>{
  const {runner,db,tools,create}=fixture(t)
  let started!:()=>void,finish!:()=>void
  const dispatched=new Promise<void>(resolve=>{started=resolve})
  const responsePending=new Promise<void>(resolve=>{finish=resolve})
  tools.generate=async()=>{
    started();await responsePending
    return response({ideas:[idea]})
  }
  const first=create({provider:'deepseek',budget:.1},true)
  const second=create({provider:'deepseek',budget:.1,focus:'另一方向'},true)
  await dispatched
  runner.disconnect(db)
  finish()
  await wait(40)
  assert.equal(db.need('ideaJobs',first).status,'cancelled')
  assert.ok(db.need('ideaJobs',first).modelCost>0)
  assert.equal(db.need('ideaJobs',second).status,'cancelled')
  assert.equal(db.need('ideaJobs',second).modelCost,0)
  assert.equal(db.all('assets').length,0)
})
test('研究中修改企业信息会拦截旧结果，技能开关可控制发起权限',async t=>{
  const {db,action,tools,create,done}=fixture(t)
  const run=tools.generate
  tools.generate=async(...args)=>{
    if(args[0].purpose==='create')action('knowledge',{...ideaKnowledge,brand:'另一企业',updatedAt:0})
    return run(...args)
  }
  const blocked=await done(create())
  assert.equal(blocked.status,'failed')
  assert.match(blocked.error,/变更/)
  assert.equal(db.all('assets').length,0)
  const skill=db.all('skills').find(s=>s.title==='创意评估')!
  action('skill',{...skill,enabled:false})
  assert.throws(()=>create(),/创意评估/)
})
test('旧版升级保持定制技能和原有禁用状态，多次启动不重复创建',t=>{
  const {db}=fixture(t)
  db.write(()=>{
    const a=db.need('agents','idea-planner')
    db.put('agents',{...a,output:'创意营销方案',instructions:'自定义的经营约束',enabled:false})
    db.put('skills',{...db.need('skills','skill-8'),title:'创意发散',details:'个人配置请保留',version:4})
    db.put('skills',{...db.need('skills','skill-9'),title:'热点营销',enabled:false})
  })
  upgradeIdeaTeam(db,20)
  const size=db.all('skills').length
  upgradeIdeaTeam(db,30)
  assert.equal(db.need('skills','skill-8').details,'个人配置请保留')
  assert.equal(db.need('skills','skill-9').enabled,false)
  assert.equal(db.need('agents','idea-planner').instructions,'自定义的经营约束')
  assert.equal(db.need('agents','idea-planner').enabled,false)
  assert.equal(db.all('skills').length,size)
  assert.ok(db.all('skills').some(s=>s.title==='创意自主构思'))
})

test('只升级原版技能，同名的第一版自定义说明、手动禁用和自定义指令保持不变',t=>{
  const {db}=fixture(t)
  const expected=db.need('skills','skill-11')
  db.write(()=>{
    const a=db.need('agents','idea-planner')
    db.put('agents',{...a,instructions:'这是管理者修改的岗位说明。'})
    db.put('skills',{...db.need('skills','skill-8'),version:1,details:'这是管理者自定义的构思方法。'})
    db.put('skills',{...db.need('skills','skill-11'),version:1,enabled:false,details:'保留母题，改变客户、情境、决策取舍或互动机制。仅仅更换尾号和标题不算新方向。'})
  })
  upgradeIdeaTeam(db,100)
  const version=db.version
  upgradeIdeaTeam(db,200)
  assert.equal(db.version,version)
  assert.equal(db.need('agents','idea-planner').instructions,'这是管理者修改的岗位说明。')
  assert.equal(db.need('skills','skill-8').details,'这是管理者自定义的构思方法。')
  const extension=db.need('skills','skill-11')
  assert.equal(extension.version,2)
  assert.equal(extension.enabled,false)
  assert.equal(extension.details,expected.details)
  assert.deepEqual(extension.tools,expected.tools)
})

test('定时研究按北京时间触发、跨日不重跑、保留审核选择，禁用后停止',async t=>{
  const {db,runner,action,done}=fixture(t)
  const when=Date.parse('2026-12-25T23:40:00+08:00')
  assert.equal(dayKey(nextRun({weekdays:[1,2,3,4,5],time:'09:00'},when)),'2026-12-28')
  const fields={title:'每日构思',time:'08:05',weekdays:[0,1,2,3,4,5,6],request:one({budget:1}),enabled:true,review:true}
  assert.throws(()=>action('ideaSchedule',{fields:{...fields,request:one({provider:'deepseek'})}}),/预算/)
  assert.throws(()=>action('ideaSchedule',{fields}),/费用/)
  const {id}=action('ideaSchedule',{fields,paid:true})
  const plan=db.need('ideaSchedules',id)
  runner.tick(plan.nextAt-1)
  assert.equal(db.all('ideaJobs').length,0)
  runner.tick(plan.nextAt)
  runner.tick(plan.nextAt+1)
  const now=db.need('ideaSchedules',id)
  assert.ok(now.nextAt>now.lastAt&&now.lastJob)
  const result=await done(now.lastJob)
  assert.equal(db.all('ideaJobs').length,1)
  assert.equal(db.need('assets',result.resultIds[0]).state,'paused')
  action('ideaSchedule',{id,updatedAt:now.updatedAt,fields:{...fields,enabled:false}})
  runner.tick(now.nextAt)
  assert.equal(db.all('ideaJobs').length,1)
  action('deleteIdeaSchedule',{id,updatedAt:db.need('ideaSchedules',id).updatedAt})
  assert.equal(db.all('ideaSchedules').length,0)
  assert.equal(db.all('ideaJobs').length,1)
})
test('定时跳过重复周期，已获授权的自动收录与待优化状态分开',async t=>{
  const {db,runner,action,done}=fixture(t)
  const fields={title:'每周构思',time:'22:30',weekdays:[4],request:one({budget:1}),enabled:true,review:false}
  const {id}=action('ideaSchedule',{fields,paid:true})
  const due=db.need('ideaSchedules',id).nextAt+30*86400000
  runner.tick(due);runner.tick(due)
  const plan=db.need('ideaSchedules',id)
  assert.ok(plan.nextAt>due)
  const job=await done(plan.lastJob)
  assert.equal(db.all('ideaJobs').length,1)
  assert.equal(db.need('assets',job.resultIds[0]).state,'active')
})

test('旧本机研究计划暂停，已排队的旧任务也不自动改为付费运行',async t=>{
  const {runner,db,calls,admin,action,done}=fixture(t)
  assert.equal(blankRequest().provider,'deepseek')
  assert.equal(requestSchema.safeParse(one({provider:'local'})).success,false)
  const fields={title:'原研究计划',time:'08:05',weekdays:[1],request:one({budget:1}),enabled:true,review:true}
  assert.throws(()=>action('ideaSchedule',{fields}),/确认/)
  const {id}=action('ideaSchedule',{fields,paid:true})
  const plan=db.need('ideaSchedules',id)
  const request=one({provider:'local'})
  db.put('ideaSchedules',{...plan,request})
  const queued=runner.enqueue(db,admin,{request:one(),paid:true})
  db.put('ideaJobs',{...db.need('ideaJobs',queued.id),request})
  runner.tick(plan.nextAt)
  const stopped=await done(queued.id)
  assert.equal(db.need('ideaSchedules',id).enabled,false)
  assert.equal(db.all('ideaJobs').length,1)
  assert.equal(stopped.status,'failed')
  assert.equal(calls.length,0)
})

test('创意研究 HTTP 的身份和空间隔离，任务详情仅管理员可见',async t=>{
  const {dir,remove}=scratch()
  const f=fixture(t)
  const app=await createApp({harness:false,data:dir,creativeTools:f.tools})
  const server=app.app.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(async()=>{
    server.close();server.closeIdleConnections()
    await once(server,'close')
    app.close()
    remove()
  })
  const address=server.address()
  assert.ok(address&&typeof address==='object')
  const url='http://127.0.0.1:'+address.port+'/api/'
  const call=(route:string,cookie='',input?:object)=>fetch(url+route,{method:input?'POST':'GET',headers:{cookie,'X-Workbench':'1','Content-Type':'application/json'},body:input?JSON.stringify(input):undefined})
  const first=await call('state')
  const initial=await first.json() as State
  const cookie=first.headers.get('set-cookie')!.split(';')[0]
  assert.ok(initial.assets.find(a=>a.id==='idea-example-0'))
  const staff=(await call('login','',{account:'xiaoman',quick:true,space:'demo'})).headers.get('set-cookie')!.split(';')[0]
  assert.equal((await call('ideas/run','',{request:one()})).status,401)
  assert.equal((await call('ideas/run',staff,{request:one()})).status,403)
  assert.equal((await call('ideas/connection',staff,{action:'disconnect'})).status,403)
  assert.equal((await call('ideas/run',cookie,{request:one()})).status,400)
  const result=await call('ideas/run',cookie,{request:one(),paid:true})
  const {id}=await result.json() as {id:string}
  assert.ok(id)
  for(let i=0;i<40&&activeJob(app.demo.need('ideaJobs',id));i++)await wait(12)
  const task=await (await call('ideas/tasks/'+id,cookie)).json() as IdeaJob
  assert.equal(task.status,'done')
  assert.ok(task.trace?.events.length)
  assert.equal((await call('ideas/tasks/'+id,staff)).status,403)
  assert.equal((await call('ideas/stop',staff,{id})).status,403)
  const staffState=await (await call('state',staff)).json() as State
  assert.ok(!staffState.assets.some(a=>a.id===task.resultIds[0]))
  const real=await call('setup',cookie,{account:'test-boss',name:'管理员',password:'isolated-test'})
  const company=real.headers.get('set-cookie')!.split(';')[0]
  const clean=await (await call('state',company)).json() as State
  assert.equal(clean.assets.length+clean.ideaJobs.length+clean.ideaSchedules.length,0)
  assert.equal((await call('ideas/tasks/'+id,company)).status,404)
})

test('临时 DeepSeek 仅验证官方模型列表，空间隔离，断开即清空，权限失效时不保留',async t=>{
  const {dir,remove}=scratch()
  t.after(remove)
  const a=createKeyStore(join(dir,'a'),()=>undefined),b=createKeyStore(join(dir,'b'),()=>undefined)
  const value='sk-'+'demo'.repeat(6)
  let times=0
  t.mock.method(globalThis,'fetch',async(url:string,options:RequestInit)=>{
    assert.equal(url,'https://api.deepseek.com/models')
    assert.equal(options.redirect,'error')
    times++
    return Response.json({data:[{id:'deepseek-flash'}]})
  })
  await assert.rejects(a.connect('incomplete',()=>{}),/完整/)
  assert.equal(times,0)
  await assert.rejects(a.connect(value,()=>{throw new Problem('已退出',403)}),/退出/)
  assert.ok(!a.status().key)
  await a.connect(value,()=>{})
  assert.deepEqual(a.status(),{key:true,keySource:'memory'})
  assert.equal(b.status().key,false)
  assert.ok((await a.load())===value)
  assert.equal(JSON.stringify(a).includes(value),false)
  await assert.rejects(a.connect(value,()=>{}),/不能/)
  a.disconnect()
  assert.equal(await a.load(),undefined)
  assert.equal(times,2)
})

test('创意部接入共用 DeepSeek 接口，只有已确认任务能发送脱敏上下文，明细无密钥',async t=>{
  const {dir,remove}=scratch(),app=await createApp({harness:false,data:dir,creativePreview:true})
  const server=app.app.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(async()=>{
    server.close();server.closeIdleConnections()
    await once(server,'close')
    app.close();remove()
  })
  const address=server.address()
  assert.ok(address&&typeof address==='object')
  const url='http://127.0.0.1:'+address.port+'/api/'
  const real=globalThis.fetch
  let cookie=''
  const call=async(route:string,input?:object)=>{
    const result=await real(url+route,{method:input?'POST':'GET',headers:{cookie,'X-Workbench':'1','Content-Type':'application/json'},body:input?JSON.stringify(input):undefined})
    if(result.headers.has('set-cookie'))cookie=result.headers.get('set-cookie')!.split(';')[0]
    return result
  }
  const fake='sk-'+'demo'.repeat(8)
  let chatCalls=0
  t.mock.method(globalThis,'fetch',async(path:string,init:RequestInit)=>{
    assert.equal(init.redirect,'error')
    assert.ok(new Headers(init.headers).get('authorization')==='Bearer '+fake)
    if(path==='https://api.deepseek.com/models')return Response.json({data:[{id:'deepseek-flash'}]})
    assert.equal(path,'https://api.deepseek.com/chat/completions')
    const body=String(init.body),payload=JSON.parse(body)
    assert.equal(payload.model,'deepseek-flash')
    assert.ok(!body.includes(fake))
    assert.doesNotMatch(body,/13855556688|内部结算|内部底价|sample@example.com/)
    if(!chatCalls){assert.match(body,/尾号6688/);assert.match(body,/商品标价23333元/)}
    chatCalls++
    return Response.json({choices:[{message:{content:JSON.stringify(chatCalls===1?{ideas:[idea]}:review)}}],usage:{prompt_tokens:542,completion_tokens:285}})
  })
  const setup=await call('setup',{name:'独立验收',account:'creative-os',password:'local-qa-only'})
  assert.equal(setup.status,200)
  assert.equal((await (await call('deepseek/status')).json() as {temporaryOnly:boolean}).temporaryOnly,true)
  const connected=await call('ideas/connection',{action:'connect',key:fake})
  assert.equal(connected.status,200)
  assert.ok(!(await connected.text()).includes(fake))
  app.company.write(()=>app.company.put('assets',{...blankAsset('product'),id:'example',title:'13855556688',price:2333300,
    creator:'system',createdAt:1,updatedAt:1,description:'内部结算和内部底价，sample@example.com'}))
  const input={request:one({provider:'deepseek',budget:.1})}
  assert.equal((await call('ideas/run',input)).status,400)
  assert.equal(chatCalls,0)
  const run=await call('ideas/run',{...input,paid:true})
  const {id}=await run.json() as {id:string}
  for(let i=0;i<80&&activeJob(app.company.need('ideaJobs',id));i++)await wait(10)
  const job=app.company.need('ideaJobs',id)
  assert.equal(job.status,'done')
  assert.equal(chatCalls,2)
  assert.equal(job.inputTokens,1084)
  assert.equal(job.resultIds.length,1)
  assert.ok(!(await (await call('ideas/tasks/'+id)).text()).includes(fake))
  assert.equal((await call('ideas/connection',{action:'disconnect'})).status,200)
  assert.equal((await call('ideas/run',{...input,paid:true})).status,409)
})

function supplyMock(f:ReturnType<typeof fixture>,picks:number[]=[]){
  const normal=f.tools.generate
  f.tools.generate=async(call,signal)=>{
    if(call.purpose!=='supply')return normal(call,signal)
    f.calls.push(call)
    const data=call.input as {允许策略:string[]}
    return response({strategy:data.允许策略[0],picks,focus:'老客户的选择规则',web:'自主研究',reason:'近期很少覆盖升级客群'})
  }
}
function confirmedSeed(f:ReturnType<typeof fixture>,title:string,days=2){
  const {id}=f.action('saveIdea',{fields:{...manual(title),description:'企业主挑选手机号时，一起聊聊预算与审美。'}})
  const a=f.db.need('assets',id)
  f.action('ideaControl',{id,updatedAt:a.updatedAt,op:'featured',value:true})
  const row=f.db.need('assets',id)
  f.db.write(()=>f.db.put('assets',{...row,createdAt:Date.now()-days*86400000}))
  return id
}
function library(db:Store,now=Date.now()){
  return ideaLibrary(db.all('assets'),db.all('works'),now)
}

test('双层创意保存两套独立五维，表达弱时保留想法且不充当有效供给',async t=>{
  const {create,done,db,tools}=fixture(t),normal=tools.generate
  tools.generate=async(c,s)=>c.purpose==='review'?response({...review,copyScores:{...review.copyScores,标题清晰度:3,题文一致:4}}):normal(c,s)
  const job=await done(create())
  const row=db.need('assets',job.resultIds[0]),c=creativeOf(row)
  assert.equal(c.audit?.value,88.5)
  assert.equal(c.audit?.copy,67)
  assert.equal(c.grade,'建议优化')
  assert.equal(c.brief?.concept,'纪念年份')
  assert.equal(c.audit?.kind,'全新')
  assert.equal(library(db).today.length,1)
  assert.equal(library(db).added.length,0)
  assert.equal(library(db).reserve.length,0)
  assert.equal(job.trace?.candidates?.[0].id,row.id)
  assert.equal(job.trace?.candidates?.[0].audit?.value,c.audit?.value)
})

test('改写逐字段保护、需显式应用、版本不可覆盖、员工无权应用或读取历史',async t=>{
  const f=fixture(t),{create,done,db,action,respond,staff}=f
  const row=db.need('assets',(await done(create())).resultIds[0]),id=row.id
  const title='创业年份和手机连号，哪个更像你？'
  respond({title,description:'不应使用这段测试正文',brief:{...idea.brief,concept:'不能覆盖最初原意'}})
  const args={mode:'营销改写',seedId:id,part:'仅标题'} as const
  const a=await done(create(args)),b=await done(create(args))
  assert.equal(a.revision?.description,row.description)
  assert.equal(a.revision?.title,title)
  assert.equal(a.revision?.brief.concept,idea.brief.concept)
  assert.equal(a.revision?.audit.kind,'表达修订')
  assert.equal(a.resultIds.length,0)
  assert.equal(db.need('assets',id).title,row.title)
  const ref={id,updatedAt:row.updatedAt,jobId:a.id}
  assert.throws(()=>act(db,staff,'applyIdeaRevision',ref),/管理员/)
  action('applyIdeaRevision',ref)
  const next=db.need('assets',id)
  assert.equal(next.title,title)
  assert.equal(next.creative?.versions?.[0].title,row.title)
  assert.equal(next.creative?.versions?.[0].audit?.value,row.creative?.audit?.value)
  assert.equal(library(db).all.length,1)
  assert.equal(library(db).added.length,1)
  assert.throws(()=>action('applyIdeaRevision',{...ref,updatedAt:next.updatedAt}),/没有可应用/)
  assert.throws(()=>action('applyIdeaRevision',{...ref,updatedAt:next.updatedAt,jobId:b.id}),/变化/)
  const description='如果第一次创业的年份和最喜欢的手机尾号摆在一起，你更想留下哪一个？'
  respond({title:'不会覆盖先前标题',description,brief:idea.brief})
  const c=await done(create({...args,part:'仅正文'}))
  assert.equal(c.revision?.title,title)
  action('applyIdeaRevision',{...ref,updatedAt:next.updatedAt,jobId:c.id})
  const last=db.need('assets',id)
  assert.equal(last.creative?.versions?.length,2)
  assert.equal(last.description,description)
  action('ideaStatus',{id,updatedAt:last.updatedAt,state:'active'})
  const seen=snapshot(db,staff,true)
  assert.equal(seen.assets[0].creative?.versions,undefined)
  assert.equal(seen.ideaJobs.length,0)
})

test('融合保留各母题、家族与分别贡献，引用中的第二母题也不能删除',async t=>{
  const f=fixture(t),{db,create,done,respond,action}=f
  const seedId=confirmedSeed(f,'创业的第一年'),partner=confirmedSeed(f,'最喜欢哪种连号？')
  const r={mode:'创意融合',seedId,partnerIds:[partner]} as const
  assert.throws(()=>create({mode:r.mode,seedId,partnerIds:[seedId]}))
  assert.throws(()=>create({mode:r.mode,seedId,autoSeed:true}))
  assert.throws(()=>create({mode:r.mode,seedId}))
  const brief={...idea.brief,contributions:['创业年份','连号选择'],difference:'加入合伙人共同选择'}
  respond({ideas:[{...idea,brief}]})
  const job=await done(create({...r,partnerIds:[partner]}))
  const child=db.need('assets',job.resultIds[0])
  assert.equal(child.creative?.audit?.kind,'创意融合')
  assert.deepEqual(child.creative?.parents,[seedId,partner])
  assert.deepEqual(child.creative?.brief?.contributions,brief.contributions)
  const links=ideaRelations(db.all('assets'))
  assert.deepEqual(new Set(links.roots(child.id)),new Set([seedId,partner]))
  assert.equal(links.children.get(partner)?.[0].id,child.id)
  const ref={id:partner,updatedAt:db.need('assets',partner).updatedAt}
  assert.throws(()=>action('ideaDelete',ref),/引用/)
  action('ideaControl',{...ref,op:'extendable',value:false})
  assert.throws(()=>create({...r,partnerIds:[partner]}),/暂停延伸/)
  assert.ok(!rankSeeds(library(db),[],Date.now()).some(v=>v.a.id===partner))
})

test('价格竞猜不可丢失玩法或先公布答案，改写与普通变体不冒充原创',async t=>{
  const f=fixture(t),{create,done,db,tools,respond}=f
  const seedId=confirmedSeed(f,'手机号码价格竞猜')
  const brief={...idea.brief,difference:'给出不同的选择',contributions:['猜价格']}
  const args={mode:'创意延伸',seedId} as const
  respond({ideas:[{...idea,brief}]})
  const missed=await done(create(args))
  assert.match(missed.trace!.skipped[0].reason,/猜价/)
  const parent=db.need('assets',seedId)
  assert.match(cardIssue('我想猜猜你的心思','你喜欢哪个号码？',brief,[parent],one(args)),/猜价/)
  const standard=tools.generate
  tools.generate=async(c,s)=>c.purpose==='review'?response({...review,kind:'普通变体'}):standard(c,s)
  respond({ideas:[{...idea,title:'你猜哪一个手机靓号更贵？',dependency:'待匹配商品',
    description:'如果只看手机尾号，先猜哪一个更贵？',...{brief:{...brief,match:'还需两个真实标价'}}}]})
  const variant=await done(create(args))
  assert.equal(variant.resultIds.length,0)
  assert.match(variant.trace!.skipped[0].reason,/替换/)
  assert.equal(library(db).added.length,0)
})

test('每天计费与轮数共用台账，供给只有管理员付费授权后执行，次日恢复额度',async t=>{
  const f=fixture(t),{runner,admin,db,staff,calls,done}=f
  supplyMock(f)
  const supply={...defaultSupply(),goal:3,maxRounds:2},request=one({budget:.4})
  const send=()=>runner.enqueue(db,admin,{request,supply,paid:true})
  assert.throws(()=>runner.enqueue(db,staff,{request,supply,paid:true}),/管理员/)
  assert.throws(()=>runner.enqueue(db,admin,{request,supply}),/确认/)
  assert.throws(()=>runner.enqueue(db,admin,{request:one(),supply,paid:true}),/每日/)
  assert.throws(()=>runner.enqueue(db,admin,{request,supply:{...supply,strategies:[]},paid:true}))
  assert.throws(()=>runner.enqueue(db,admin,{request:one({budget:1,mode:'商品特征'}),supply,paid:true}),/固定母题/)
  assert.equal(calls.length,0)
  const {id}=send()
  assert.throws(send,/已有/)
  const a=await done(id),b=await done(a.supply!.next!)
  assert.equal(a.supply?.effective?.length,1)
  assert.ok(b.request.budget<=.4-a.estimate+.0000001)
  assert.equal(b.supply?.round,2)
  assert.match(b.supply?.stop||'',/轮次/)
  assert.equal(b.supply?.gap,3)
  assert.equal(b.supply?.today,1)
  assert.equal(library(db).ready.length,0)
  assert.equal(library(db).adopted.length,0)
  assert.throws(send,/轮次/)
  assert.match(dailyAllowance(db,a.supply!.day,.0001,defaultSupply()).reason,/费用/)
  const tomorrow=dailyAllowance(db,dayKey(Date.now()+86400000),.4,supply)
  assert.deepEqual(tomorrow,{round:1,remaining:.4,reason:''})
})

test('达到有效目标即停，人工通过后可供制作，实际使用不重复补货，恢复不伪造今日采纳',async t=>{
  const f=fixture(t),{db,runner,admin,action,done,calls}=f
  supplyMock(f)
  const supply={...defaultSupply(),goal:1},request=one({budget:.4})
  const send=()=>runner.enqueue(db,admin,{request,supply,paid:true})
  const j=await done(send().id)
  assert.equal(j.supply?.next,undefined)
  assert.equal(j.supply?.gap,1)
  const id=j.resultIds[0],ref=()=>({id,updatedAt:db.need('assets',id).updatedAt})
  action('ideaStatus',{...ref(),state:'active'})
  assert.equal(library(db).ready.length,1)
  assert.equal(library(db).adopted.length,1)
  const stamp=db.need('assets',id).creative?.adoptedAt
  action('ideaStatus',{...ref(),state:'out'})
  action('ideaStatus',{...ref(),state:'active'})
  assert.equal(db.need('assets',id).creative?.adoptedAt,stamp)
  const backup=confirmedSeed(f,'第二天的历史创意')
  action('ideaControl',{...ref(),op:'used',value:true})
  const n=calls.length
  const again=await done(send().id)
  assert.equal(calls.length,n)
  assert.equal(again.estimate,0)
  assert.deepEqual(again.supply?.drawn,[])
  assert.equal(again.supply?.gap,0)
  assert.equal(again.supply?.consumed,1)
  assert.equal(library(db).backup[0].id,backup)
  assert.equal(library(db).weekly,1)
})

test('储备优先临期，调取和放回均不计使用，已使用、过期、未匹配不可充数',async t=>{
  const f=fixture(t),{db,action,done,admin,runner}=f
  supplyMock(f)
  f.respond({ideas:[]})
  const now=Date.now(),fresh=confirmedSeed(f,'五年没换手机号码的理由'),exp=confirmedSeed(f,'元旦送个手机靓号')
  const stale=confirmedSeed(f,'中秋号码礼物'),used=confirmedSeed(f,'选号纪念'),missing=confirmedSeed(f,'两个标价谁更高？')
  const control=(id:string,op:string,value=true,date?:string)=>action('ideaControl',{id,updatedAt:db.need('assets',id).updatedAt,op,value,date})
  assert.throws(()=>control(exp,'expiry',true,'2026-02-31'),/日期/)
  control(exp,'expiry',true,dayKey(now))
  control(stale,'expiry',true,dayKey(now-86400000))
  control(used,'used')
  const a=db.need('assets',missing)
  db.write(()=>db.put('assets',{...a,creative:{...creativeOf(a),dependency:'待匹配商品'}}))
  assert.throws(()=>checkSources(db,'idea',[missing]),/待匹配/)
  assert.throws(()=>checkSources(db,'idea',[stale]),/有效期/)
  assert.throws(()=>control(stale,'used'),/有效期/)
  assert.equal(library(db).backup.length,2)
  const supply={...defaultSupply(),goal:2,refill:false}
  const j=await done(runner.enqueue(db,admin,{request:one({budget:1}),paid:true,supply}).id)
  assert.deepEqual(j.supply?.drawn,[exp])
  assert.equal(j.supply?.gap,0)
  assert.equal(library(db).ready.length,1)
  assert.equal(library(db).usedToday.length,1)
  assert.equal(library(db).backup[0].id,fresh)
  control(exp,'release')
  assert.equal(library(db).backup.length,2)
  assert.equal(library(db,now+86400000).backup.length,1)
  control(exp,'used')
  assert.throws(()=>control(exp,'release'),/未使用/)
  control(exp,'used',false)
  assert.equal(library(db).backup.length,2)
})

test('待匹配的创意允许保留，未提供商品不得编造答案或加入可用储备',async t=>{
  const f=fixture(t),{create,done,action,db,respond}=f
  const proposal={...idea,dependency:'待匹配商品',brief:{...idea.brief,match:'一组两件，需逐件核实真实标价'},
    title:'猜一猜，手机尾号里两组数字哪个更贵？',description:'如果把两种排列放在一起，你觉得哪个更贵？先押一个，拿到实物再一起看。'}
  respond({ideas:[proposal]})
  const j=await done(create({product:'无需商品'})),id=j.resultIds[0]
  const a=db.need('assets',id)
  action('ideaStatus',{id,updatedAt:a.updatedAt,state:'active'})
  assert.equal(library(db).added.length,0)
  assert.equal(library(db).ready.length,0)
  assert.equal(library(db).reserve.length,0)
  assert.throws(()=>checkSources(db,'idea',[id]),/待匹配/)
  respond({ideas:[{...proposal,title:'你觉得哪条手机号贵？',description:'答案是第一串更贵。'}]})
  assert.match((await done(create())).trace!.skipped[0].reason,/待匹配/)
})

test('自动选择互补母题、排除暂停项、规划和供给均遵守策略开关',async t=>{
  const f=fixture(t),{create,done,db,respond,action}=f
  supplyMock(f,[1,2])
  const a=confirmedSeed(f,'开业年份'),b=confirmedSeed(f,'手机连号偏好'),c=confirmedSeed(f,'不再延伸')
  action('ideaControl',{id:c,updatedAt:db.need('assets',c).updatedAt,op:'extendable',value:false})
  respond({ideas:[{...idea,brief:{...idea.brief,difference:'以两位股东的分歧做出选择',contributions:['开业节点','连号偏好']}}]})
  const j=await done(create({mode:'创意融合',autoSeed:true}))
  assert.equal(j.status,'done',j.error)
  assert.deepEqual(new Set([j.request.seedId,...j.request.partnerIds||[]]),new Set([a,b]))
  assert.equal(j.origin,'AI 融合')
  const policy=defaultSupply()
  assert.deepEqual(choices(policy,[],3,false),['自主创新','外部灵感研究'])
  assert.deepEqual(choices(policy,[],3,true),['优秀创意延伸','创意交叉融合'])
  assert.deepEqual(choices({...policy,strategies:['创意交叉融合']},[],1,false),[])
  assert.deepEqual(choices({...policy,strategies:['优秀创意延伸']},[],1,false),['优秀创意延伸'])
})

test('定时供给只允许一份启用计划，必须审核，停用后在途请求不继续生成',async t=>{
  const f=fixture(t),{db,runner,action,done,tools,staff}=f
  supplyMock(f)
  const fields={title:'测试供给',time:'09:00',weekdays:[0,1,2,3,4,5,6],request:one({budget:1}),enabled:true,review:true,supply:{...defaultSupply(),goal:7}}
  assert.throws(()=>action('ideaSchedule',{fields:{...fields,review:false},paid:true}),/人工确认/)
  const {id}=action('ideaSchedule',{fields,paid:true})
  assert.throws(()=>action('ideaSchedule',{fields,paid:true}),/已启用/)
  const staffSnapshot=snapshot(db,staff,true)
  assert.deepEqual(staffSnapshot.ideaTarget,{goal:7,reserveDays:7})
  assert.deepEqual(staffSnapshot.ideaSchedules,[])
  const original=tools.generate
  tools.generate=async(c,s)=>{
    if(c.purpose==='supply'){
      const live=db.need('ideaSchedules',id)
      action('ideaSchedule',{id,updatedAt:live.updatedAt,fields:{...fields,enabled:false}})
    }
    return original(c,s)
  }
  const plan=db.need('ideaSchedules',id)
  db.write(()=>db.put('ideaSchedules',{...plan,nextAt:Date.now()-1}))
  runner.tick()
  const j=await done(db.need('ideaSchedules',id).lastJob)
  assert.equal(j.status,'failed')
  assert.match(j.error,/停用/)
  assert.equal(db.all('ideaJobs').length,1)
  assert.equal(library(db).all.length,0)
})

test('缺少母题和预算不足都能安全结束，不付费无限重试，取消也不补轮',async t=>{
  const f=fixture(t),{db,admin,runner,done,calls}=f
  supplyMock(f)
  const policy=defaultSupply()
  const empty=await done(runner.enqueue(db,admin,{request:one({budget:1}),supply:{...policy,strategies:['创意交叉融合']},paid:true}).id)
  assert.match(empty.supply!.stop!,/母题/)
  assert.equal(calls.length,0)
  const tiny=await done(runner.enqueue(db,admin,{request:one({budget:.0001}),supply:policy,paid:true}).id)
  assert.equal(tiny.status,'failed')
  assert.match(tiny.supply!.stop!,/预算/)
  assert.equal(calls.length,0)
  const {id}=runner.enqueue(db,admin,{request:one({budget:1}),supply:policy,paid:true})
  runner.cancel(db,admin,id)
  assert.equal((await done(id)).status,'cancelled')
  assert.equal(calls.length,0)
  assert.equal(db.all('ideaJobs').length,3)
})

test('规划漏选或重复选母题时可在预算内修正一次，不能暗自拼一组代替',async t=>{
  const f=fixture(t),{db,tools,create,done,respond}=f
  confirmedSeed(f,'喜欢怎样的手机尾号？')
  confirmedSeed(f,'开业那天你还记得吗？')
  const base=tools.generate
  let tries=0
  tools.generate=async(c,s)=>{
    if(c.purpose!=='supply')return base(c,s)
    tries++
    const picks=tries===1?[1,1]:tries===2?[1,2]:[]
    return response({strategy:'创意交叉融合',picks,web:'自主研究',focus:'开业纪念',reason:'避免只换人物'})
  }
  respond({ideas:[{...idea,brief:{...idea.brief,contributions:['纪念','号码偏好'],difference:'选出创业者喜欢的组合'}}]})
  const first=await done(create({mode:'创意融合',autoSeed:true,budget:1}))
  assert.equal(first.status,'done',first.error)
  assert.equal(first.resultIds.length,1)
  assert.equal(tries,2)
  const second=await done(create({mode:'创意融合',autoSeed:true,budget:1}))
  assert.equal(second.status,'failed')
  assert.equal(tries,4)
  assert.equal(second.request.seedId,'')
  assert.equal(library(db).today.length,1)
})

test('仅有标题与正文的人工灵感也能改写，多余空字段不会触发重复拦截',async t=>{
  const {create,done,action,respond,db}=fixture(t)
  const {id}=action('saveIdea',{fields:{...manual('一段手机尾号'),description:'邀请客户说出自己对靓号的偏好。'}})
  respond({title:'换手机号，最舍不得的是哪四位？',description:'如果有一天你需要换一个手机号码，有没有一段尾号，希望还能跟着你一起走？',brief:idea.brief})
  const j=await done(create({mode:'营销改写',seedId:id}))
  assert.ok(j.revision,j.trace!.skipped[0]?.reason)
  const before=library(db)
  action('applyIdeaRevision',{id,updatedAt:db.need('assets',id).updatedAt,jobId:j.id})
  assert.equal(library(db).all.length,before.all.length)
  assert.equal(library(db).added.length,0)
})

test('全号数字的个数和尾号中的个数分别核实，真实商品猜价先给线索再给答案',async t=>{
  const {db,create,done,respond}=fixture(t)
  const products=['13777777779','13966667777'].map((title,i)=>({...blankAsset('product'),title,price:(i+1)*10000000,
    category:'4A',id:'detail-'+i,createdAt:1,updatedAt:1,creator:'system'}))
  db.write(()=>products.forEach(p=>db.put('assets',p)))
  const samples=pickPhones(products,one({mode:'商品特征'}),'',[])
  assert.equal(priceIssue('尾号7779，全号共8个7',samples),'')
  assert.ok(priceIssue('尾号7779有四个7',samples))
  const run=async(title:string,description:string)=>{
    respond({ideas:[{...idea,products:['P1','P2'],foundation:'商品标价',title,description}]})
    return done(create({mode:'商品特征',product:'结合商品库'}))
  }
  assert.match((await run('两个手机号都带四连7，猜哪个标价更高？','尾号7779和尾号7777，看看哪一件更贵？')).trace!.skipped[0].reason,/逐件/)
  assert.match((await run('手机靓号价格竞猜','尾号7779标价10万元，尾号7777标价20万元。再猜哪个标价更高？')).trace!.skipped[0].reason,/先公布/)
  assert.match((await run('手机号码尾号7779和尾号7777','示意排列，非在售号码。')).trace!.skipped[0].reason,/实物/)
})

test('供给中途触达费用上限，只保留已完成独立审核的创意并停止补充',async t=>{
  const f=fixture(t),{tools,runner,admin,db,done,respond}=f
  supplyMock(f)
  const original=tools.generate
  let reviews=0
  tools.generate=async(c,s)=>{
    const answer=await original(c,s)
    if(c.purpose==='review'){
      reviews++
      // Simulate metered input close to the daily limit.
      return {...answer,input:47000,output:100}
    }
    return answer
  }
  respond({ideas:[idea,{...idea,title:'选手机号码时最看重哪段？',description:'如果只能保留一段熟悉的排列，你会选择哪一段？'}]})
  const j=await done(runner.enqueue(db,admin,{request:one({count:2,budget:.1}),supply:defaultSupply(),paid:true}).id)
  assert.equal(j.status,'done',j.error)
  assert.equal(j.resultIds.length,1)
  assert.equal(j.supply?.today,1)
  assert.match(j.supply!.stop!,/预算/)
  assert.equal(j.supply?.next,undefined)
  assert.match(j.trace!.skipped.at(-1)!.reason,/未完成审核/)
  assert.equal(reviews,1)
  assert.ok(j.estimate<.1)
})

test('多条构思采用营销编辑后另做独立审核，保留原创意和事实，错误编辑不替换安全原稿',async t=>{
  const f=fixture(t),{create,done,tools,respond,db}=f
  const raw={...idea,title:'两道选择题',description:'假设你打算换个手机靓号，创业那一年和四连尾号里，你会偏爱哪一个？'}
  const title='给自己换个手机号，选创业年份还是四连尾号？'
  let calls=0
  const normal=tools.generate
  tools.generate=async(c,s)=>{
    if(c.purpose==='create'&&calls)return response({ideas:[]})
    if(c.purpose!=='copy')return normal(c,s)
    calls++
    assert.doesNotMatch(JSON.stringify(c.input),/内部报价|完整客户数据/)
    return response({copy:[{title,description:raw.description},{title:'一串手机号实际成交了55万元',description:'这是一笔虚构的成交，我把它写成实物出售的标价。'}]})
  }
  const other={...idea,title:'给家人的礼物该由谁决定？',description:'如果给家人准备一个纪念手机号，应该让他们提前挑选，还是到当天再揭晓？',mechanism:'礼物惊喜'}
  respond({ideas:[raw,other]})
  const j=await done(create({count:3,product:'无需商品'}))
  assert.equal(j.status,'done',j.error)
  const a=db.need('assets',j.resultIds[0]),b=db.need('assets',j.resultIds[1])
  assert.equal(a.title,title)
  assert.equal(b.title,other.title)
  assert.equal(a.creative?.brief?.concept,raw.brief.concept)
  assert.equal(a.creative?.audit?.value,88.5)
  assert.ok(calls>0)
})

test('实物尾段和中间位置、正反相同和近似回文分别校验',async t=>{
  const {create,respond,done}=fixture(t)
  const run=async(description:string)=>{
    respond({ideas:[{...idea,title:'手机尾号里藏着哪一处对称？',description}]})
    return done(create({product:'无需商品'}))
  }
  assert.match((await run('尾号8998，正着念和倒着念只差一点。')).trace!.skipped[0].reason,/回文/)
  assert.match((await run('两组数字“2929”和“969”两处对称，尾号里能看出来吗？')).trace!.skipped[0].reason,/对称/)
  assert.equal((await run('尾号8998，正着念和倒着念一样。你能在三秒内看出这个规律吗？')).resultIds.length,1)
  const samples=pickPhones([{...blankAsset('product'),id:'middle',title:'13526888888',price:1000000,creator:'sample',createdAt:1,updatedAt:1}],one(),' ',[])
  assert.ok(priceIssue('尾号8888，中间却是六连8',samples))
  assert.equal(priceIssue('尾号8888，整串是尾部六连8',samples),'')
})
