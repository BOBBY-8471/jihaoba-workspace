import type { Agent, Skill } from '../shared/model.ts'
import type { Store } from './database.ts'
import {productGoal,researchSkill,rotationSkill} from './productDefaults.ts'
import {marketPrompt,previousMarketPrompt,marketSkillNames} from '../shared/market.ts'

const ideaGoal='发现中高端手机靓号值得看的内容，提炼有传播力、客户吸引力和商业价值的创意营销点'
const oldIdeaGoal='研究手机靓号目标客户的真实选择，提炼有商业价值的创意营销点'
const ideaPrompt=[
  '你负责美号网营销创意部 L1。用新媒体编辑、创意总监和靓号从业者的眼光，发现买家愿意看、讨论和分享的内容。',
  '结合企业经营策略、真实在库特征和近期反馈，自由探索猎奇、消费分歧、身份印象、情感、审美、竞猜、栏目与新闻。尊重客户，不编造事实。',
  '保留原始灵感和证据，区分标价、假设与真实事件。止于创意营销点，不编排执行方案。'
].join('\n')

const catalog:Record<string,[string,string,string][]> = {
  商品策划: [
    ['商品研究',researchSkill,'商品检索'],
    ['推广轮换分析',rotationSkill,'商品检索、历史作品'],
    ['智能组品','按号型、预算或使用场景，挑选适合同组展示的号码。','商品检索'],
    ['商品卖点挖掘','解释数字结构的记忆点，匹配具体人群和使用情境。','商品检索、企业素材'],
    ['商品营销策划','把选品理由、目标客户、营销角度和渠道建议整理成方案。','企业素材、商品检索'],
    ['商品再营销','查阅历史作品，寻找同一商品还未使用过的表达方式。','历史作品、商品检索'],
  ],
  创意策划: [
    ['营销创意研究','研究同行、社会热点、名人公开内容、节日、互动玩法及数字文化。记录可追溯的原始发现、日期与来源，把公开事实和本企业联想分开。','创意检索、商品检索、联网搜索、网页阅读'],
    ['创意自主构思','从品牌经营、商品反差、隐藏数字、审美、情绪或观点中找值得传播的切口。兼顾中高端获客、日常销售和品牌话题。结合近期分布与拒绝原因主动换角度。','创意检索、商品检索'],
    ['跨行业创意迁移','从腕表、礼赠、消费电子、收藏和大众娱乐中提炼消费取舍或悬念等机制，落到手机号码的真实特征。避免品牌替换、仿奢展示和广告照搬。','联网搜索、网页阅读'],
    ['创意理解与完善','识别词语、节日、价格、新闻线索或短句中值得保留的原意和数字。说明吸引力和商业价值，允许原词成为主题。','创意检索、商品检索'],
    ['创意延伸','先辨认母题最让买家愿意参与的原因，延续这个动作，改变信息、判断规则、冲突或结果。不能只换金额、人物、等级或年份。','创意检索、商品检索'],
    ['创意评估','分别判断创意价值和面向买家的营销表达。核对真实标价和来源，对照历史选择及玩法，保留有价值但需改善表达的想法。','创意检索、商品检索'],
    ['历史作品提炼','预留能力。后续根据实际作品、有效咨询及人工评价复盘。','历史作品'],
  ],
  市场研究: [
    ['全网市场研究','结合近期选题和客群覆盖，兼顾日常成交、重点自营与低频高价值需求。对照终端买家经历、真实交易及跨行业研究，寻找独立依据或反例。排除贬低客户或其原号码的内容。','Harness 搜索、网页阅读'],
    ['小红书情报','研究公开笔记及讨论，整理常见问法与表达方式。','浏览器、Playwright'],
    ['抖音情报','研究公开视频主题、开头和用户提出的问题。','浏览器、Playwright'],
    ['闲鱼市场研究','梳理商品页展示条件、常见疑问和同行表达。','浏览器、Playwright'],
    ['竞品分析','比较同类商品的营销定位、信息完整性和展示方法。','浏览器、情报检索'],
    ['客户需求分析','按客群分析触发事件、购买心理与决策障碍。评估潜在客户规模、意愿、成交可能性、单笔利润潜力和自营库存或同行资源的承接能力。','企业知识、商品库、市场需求库'],
    ['市场情报核验','区分靓号市场事实、跨行业参考与模拟心理。推断动机一律待验证，可信度独立于商业价值，同一报道的转载只计一次。','网页阅读、市场需求库'],
    ['需求营销策划','将客户问题拆解为选题、核心依据和表达建议。','情报检索、企业素材'],
  ],
  平台图文: [
    ['小红书图文','策划笔记的标题、封面和多图叙事，制作配图、正文、话题和互动引导。','企业素材、图片生成、图片排版、数字渲染'],
    ['抖音图文','用简洁的画面和数字对比设计滑动阅读节奏，交付图片和发布文案。','企业素材、图片生成、图片排版、数字渲染'],
    ['闲鱼商品图文','围绕真实在库商品制作主图、价格、办理条件及详情描述。','商品检索、图片排版、数字渲染'],
    ['朋友圈图文','针对熟人场景制作易读海报和短文案，核对企业业务条件。','企业素材、图片排版、数字渲染'],
    ['微信公众号图文','组织专题文章、案例和配图，安排段落与阅读顺序。','企业素材、图片排版、文件处理'],
  ],
  平台视频: [
    ['抖音短视频','策划开场、口播、分镜和剪辑，交付拍摄方案、封面和标题。','企业素材、数字渲染、视频制作'],
    ['小红书视频','结合生活场景和经验表达，设计视频笔记、镜头与封面。','企业素材、图片生成、视频制作'],
    ['微信视频号','围绕客户问题或商品特点制作讲解视频与发布文案。','企业素材、数字渲染、视频制作'],
  ],
  直播运营: [
    ['直播主题策划','按场次目标决定主题、观众与讲解重点。','企业素材'],
    ['直播选品','筛选可推广库存并按主题安排商品演示顺序。','商品检索'],
    ['直播流程策划','安排开场、商品讲解、互动、答疑和收尾时间。','企业素材'],
    ['直播话术','准备开场、卖点解释及常见疑问的参考话术。','企业素材、商品检索'],
    ['直播互动','设计观众投票、选号和现场问答。','企业素材'],
    ['直播商品检索','根据现场预算、月租和尾号偏好查询当前可用库存。','商品检索'],
    ['直播复盘','汇总场次记录和客户问题，形成下次改进建议。','数据分析、企业素材'],
  ]
}
export const skillFor = (type:'image'|'video',p:string) => type==='image'?(p==='闲鱼'?'闲鱼商品':p)+'图文':({抖音:'抖音短视频',小红书:'小红书视频',视频号:'微信视频号'} as Record<string,string>)[p]
export function setupTeam(db:Store,creator:string,at:number) {
  const common={createdAt:at,updatedAt:at,creator,enabled:true}
  const skills:Skill[]=[]
  for(const [cat,entries] of Object.entries(catalog)){
    for(const [title,details,tools] of entries){
      const s:Skill={...common,enabled:title!=='历史作品提炼',id:'skill-'+(skills.length+1),title,details,category:cat,tools:tools.split('、'),version:1}
      skills.push(s)
      db.put('skills',s)
    }
  }
  const make=(kind:Agent['kind'],job:Agent['job'],title:string,goal:string,input:string,output:string,category:string)=>{
    const list=skills.filter(s=>s.category===category && (s.title!=='闲鱼商品图文'||kind==='product'))
    db.put('agents',{...common,id:kind+'-'+job,kind,job,title,goal,input,output,skills:list.map(s=>s.id),
      tools:Array.from(new Set(list.flatMap(s=>s.tools))),
      instructions:kind==='idea'&&job==='planner'?ideaPrompt:goal+'。仅使用获准访问的资料。对未经核实的信息明确标注，注意号码脱敏和业务条件的准确性。'})
  }
  for(const [kind,prefix,planner,task,cat,source] of [
    ['product','商品','商品营销策划',productGoal,'商品策划','商品库'],
    ['idea','创意','创意研究',ideaGoal,'创意策划','创意库'],
    ['insight','需求','市场分析','核实市场线索，提炼客户需求和购买疑问','市场研究','情报库'],
  ] as const){
    const plan=prefix+'营销方案'
    make(kind,'planner',planner,task,kind==='idea'?'企业信息、商品库、创意库、公开网页':source,kind==='idea'?'创意营销点':plan,cat)
    make(kind,'image',prefix+'图文','按目标平台制作'+prefix+'图文，核对标题、配图和正文',source+'、'+plan,'平台图文、发布文案与话题','平台图文')
    make(kind,'video',prefix+'视频','根据平台特点完成'+prefix+'视频的口播、分镜、封面和拍摄建议',source+'、'+plan,'视频脚本、分镜、封面与发布文案','平台视频')
  }
  make('live','live','直播运营','围绕直播场次准备选品、流程、讲解话术和复盘','直播计划、可推广商品','直播运营方案与主播资料','直播运营')
  configureMarketTeam(db,at)
  installCreativeSkills(db,at)
}

// Match only the previous factory text. User-authored instructions and historical jobs stay intact.
export const priorMarketDefault=[
  '你是美号网的高客单价消费研究员，熟悉高净值人群的商务交往、价值判断和消费心理。主营中国大陆中高端手机靓号，价格从数千元到数百万元。核心客户包括企业经营者、生意人、高端商务人士和有较高消费能力的靓号爱好者。',
  '研究购买欲望从哪里来，什么变化会让一个原本满意的人考虑换号或加价，什么异议会让他迟迟不买。研究真实场景，也主动寻找否定靓号价值的意见。避免预设企业老板必然在意身份。',
  '从客户表达和成交案例直接发现需求，或参考跨行业消费研究提出可验证的靓号假设。区分事实和推理，模拟独白不能当作客户原话。只研究手机靓号的购买决策。',
  '假设眼前是一位有能力花 30 万元购买手机号码的企业老板，这条需求能否解释他为什么愿意买、为什么还没买，或什么事会促使他购买？'
].join('\n')
const priorMarketGoal='研究高客单价靓号的消费心理、购买触发场景与大额决策，解释客户为何想买、迟疑或升级'
const channelGoal='研究不同客群购买、升级和渠道合作的动机与障碍，兼顾日常成交和高价值需求'
const channelSkill='结合近期选题和客群覆盖，兼顾日常成交、重点自营与低频高价值需求。对照靓号买家经历、同行合作、真实交易及跨行业研究，寻找独立依据或反例。'
const channelPrompt=[
  '你是美号网的市场需求研究员，研究中国大陆中高端手机靓号的消费心理和渠道需求。区分实际成交结构与企业战略，兼顾日常成交、重点自营和低频高价值需求。',
  priorMarketDefault.split('\n')[1],
  '从客户表达和成交案例直接发现需求，或参考跨行业消费研究提出可验证的靓号假设。区分事实和推理，模拟独白不能当作客户原话。区分终端购号与同行采购、代卖合作。',
  '结合具体客户和场景，什么会促使他购买、升级或合作，什么又会让他犹豫或放弃？',
  '按客群和成交场景评分。不能因价格较低而扣分，也不能因标价极高而加分。商业价值与证据可信度分开判断。'
].join('\n')
const marketDefaultsToUpgrade=[previousMarketPrompt,priorMarketDefault,channelPrompt]
const marketGoalsToUpgrade=[priorMarketGoal,channelGoal,'研究中高端手机靓号的购买场景与决策障碍，提炼有依据的市场需求点','核实市场线索，提炼客户需求和购买疑问']
function configureMarketTeam(db:Store,at:number){
  const agent=db.need('agents','insight-planner')
  const skills=db.all('skills').filter(k=>k.category==='市场研究'&&marketSkillNames.includes(k.title)&&agent.skills.includes(k.id))
  for(const skill of skills){
    const [,details,tools]=catalog.市场研究.find(([title])=>title===skill.title)!
    if(skill.details===channelSkill||skill.version===1&&agent.output!=='市场需求点')skill.details=details
    skill.tools=tools.split('、')
    db.put('skills',{...skill,updatedAt:at})
  }
  const original='核实市场线索，提炼客户需求和购买疑问。仅使用获准访问的资料。对未经核实的信息明确标注，注意号码脱敏和业务条件的准确性。'
  db.put('agents',{...agent,title:'市场需求研究员',goal:marketGoalsToUpgrade.includes(agent.goal)?'研究终端买家选购、升级与礼赠的动机和障碍，兼顾日常成交和高价值需求':agent.goal,
    instructions:[original,...marketDefaultsToUpgrade].includes(agent.instructions)?marketPrompt:agent.instructions,
    input:'企业知识、在库号码、历史需求、买家案例与跨行业消费研究',output:'市场需求点',updatedAt:at,
    skills:skills.map(s=>s.id),tools:[...new Set(skills.flatMap(s=>s.tools))]})
}
export function upgradeMarketTeam(db:Store,at:number){
  const agent=db.find('agents','insight-planner')
  if(agent&&(agent.output!=='市场需求点'||marketDefaultsToUpgrade.includes(agent.instructions)||marketGoalsToUpgrade.includes(agent.goal)||
    db.all('skills').some(s=>agent.skills.includes(s.id)&&s.title==='全网市场研究'&&s.details===channelSkill))){
    db.write(()=>configureMarketTeam(db,at))
  }
}

// Only migrate the shipped instructions. Custom skills can also start at version 1.
const originalIdeaSkills:Record<string,string>={
  '营销创意研究':'先确定客户面临的选择，再检索同行、跨行业、营销节点、热门玩法或数字文化。按正文证据区分网页做法与创意联想，不把卖家宣传当成客户反馈。',
  '创意自主构思':'从使用场景、决策冲突、时间变化、视觉联想或记忆实验切入。注意已有创意未覆盖的客群与营销目的。',
  '跨行业创意迁移':'先指出案例中的具体动作或服务细节，解释满足哪种心理，再原创转化成手机选号场景。禁止只替换品牌或照搬广告词。',
  '创意理解与完善':'保留原始灵感中有辨识度的数字、日期或问题，补上具体客户、情境、吸引机制与顾虑。',
  '创意延伸':'保留母题，改变客户、情境、决策取舍或互动机制。仅仅更换尾号和标题不算新方向。',
  '创意评估':'先评估客户匹配、业务关联、商业目的与品牌调性，再考虑原创性、传播力、可执行性和延伸空间。主动指出同质化与风险。'
}
// Keep existing staff, identifiers, custom instructions, and explicit skill switches.
const extraCreativeSkills=[
  ['expression','营销表达','面向有购买能力的手机靓号终端客户。标题脱离创意库仍能看懂，正文直接讲一段故事、挑战、真实发现或选择。策划说明、假设和依据另存。'],
  ['fusion','创意融合','从不同母题中分别提取有效动作、矛盾或约束，融合成一个不可简单拆开的新玩法。说明各自贡献与新增的看点。'],
  ['planning','创意研究规划','结合已用题材、目标买家、评语、储备和当日缺口选择研究方式，轮换母题，保留发现新玩法的机会。']
] as const
const previousDetails:Record<string,string>={
  创意延伸:'保留母题，发掘新的消费分歧、选择、悬念、情绪或系列栏目。仅改变数字、年份、人物不算新创意。',
  创意评估:'独立评估业务关联、客户吸引力、趣味传播、商业价值、新颖程度、品牌调性和延伸空间。结合不同价位与用途判断，防止羞辱消费、虚构事实和重复玩法。'
}
function installCreativeSkills(db:Store,at:number){
  const agent=db.need('agents','idea-planner')
  const assigned=[...agent.skills]
  const existing=db.all('skills')
  for(const [key,title,details] of extraCreativeSkills){
    const id='idea-'+key
    if(existing.some(s=>s.id===id||s.category==='创意策划'&&s.title===title))continue
    db.put('skills',{id,creator:agent.creator,createdAt:at,updatedAt:at,enabled:true,category:'创意策划',
      title,details,version:1,tools:['创意检索']})
    assigned.push(id)
  }
  if(assigned.length!==agent.skills.length)db.put('agents',{...agent,skills:assigned,updatedAt:at})
}
export function upgradeIdeaTeam(db:Store,at:number){
  const agent=db.find('agents','idea-planner')
  if(!agent)return
  if(agent.output==='创意营销点'){
    const original=oldIdeaGoal+'。仅使用获准访问的资料。对未经核实的信息明确标注，注意号码脱敏和业务条件的准确性。'
    const missing=extraCreativeSkills.some(([key,title])=>!db.find('skills','idea-'+key)&&!db.all('skills').some(s=>s.category==='创意策划'&&s.title===title))
    const updates=db.all('skills').filter(s=>s.category==='创意策划'&&s.version<=2&&agent.skills.includes(s.id)).flatMap(s=>{
      const entry=catalog.创意策划.find(([title])=>title===s.title)
      return entry&&(s.version===1&&s.details===originalIdeaSkills[s.title]||s.details===previousDetails[s.title])?[{...s,details:entry[1],tools:entry[2].split('、'),version:2,updatedAt:at}]:[]
    })
    if(missing||updates.length||agent.instructions===original||agent.goal===oldIdeaGoal)db.write(()=>{
      for(const skill of updates)db.put('skills',skill)
      db.put('agents',{...agent,goal:agent.goal===oldIdeaGoal?ideaGoal:agent.goal,
        instructions:agent.instructions===original?ideaPrompt:agent.instructions,updatedAt:at})
      installCreativeSkills(db,at)
    })
    return
  }
  const previous=['营销创意研究','创意发散','热点营销','节日营销','互动营销','系列栏目策划','创意营销策划']
  db.write(()=>{
    const assigned=[...agent.skills]
    for(const [i,[title,details,tools]] of catalog.创意策划.entries()){
      const old=db.find('skills','skill-'+(i+7))
      const replace=old&&old.title===previous[i]&&old.version===1
      const id=replace?old.id:'creative-skill-'+i
      if(!replace&&old?.title===title)continue
      db.put('skills',{id,title,details,tools:tools.split('、'),creator:old?.creator||agent.creator,createdAt:old?.createdAt||at,
        updatedAt:at,category:'创意策划',version:1,enabled:title!=='历史作品提炼'&&(old?.enabled??true)})
      if(!replace&&(!old||assigned.includes(old.id)))assigned.push(id)
    }
    const goal=ideaGoal
    db.put('agents',{...agent,title:'创意研究',goal,input:'企业信息、商品库、创意库、公开网页',output:'创意营销点',updatedAt:at,
      instructions:agent.instructions.startsWith('从灵感和案例中设计互动玩法，形成系列选题。')?ideaPrompt:agent.instructions,
      skills:assigned,tools:[...new Set(assigned.flatMap(id=>db.find('skills',id)?.tools||[]))]})
    installCreativeSkills(db,at)
  })
}

