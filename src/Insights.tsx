import {useMemo,useState} from 'react'
import {ArrowRight,Bell,Bot,CheckCheck,ChevronRight,ClipboardCheck,Download,FileText,Layers,Package,Search,Users} from 'lucide-react'
import {mask,author,dayKey,DAY,formatName,kindName,relative,stamp} from '../shared/model'
import {productCode} from '../shared/catalog'
import {marketSearchText} from '../shared/market'
import type {Kind, Work} from '../shared/model'
import {useApp} from './context'
import type {Panel,Page} from './context'
import {Drawer,Empty,Button,Label,Note,SearchBox,SectionHead,PageTitle,Platform,Status,Segmented,usePage,More} from './ui'
import {Execution,RangeMenu,Trend} from './Dashboard'
import {daily,execution} from './stats'
import {csvDownload} from './AssetForms'

function MetricList({list}:{list:{key:string;work:Work;at:number;actor:string}[]}){
  const {state:s,show}=useApp()
  const {rows,pager}=usePage(list,8)
  return <>{rows.length?<div className="scroll-table"><table><thead><tr><th>作品</th><th>平台</th><th>形式</th><th>经办人</th><th>发生时间</th><th>当前状态</th></tr></thead><tbody>
    {rows.map(({work:w,at,actor,key})=><tr key={key}><td><button className="link ellipsis" onClick={()=>show({type:'work',id:w.id})}>{w.title}</button></td><td><Platform name={w.platform}/></td><td>{formatName[w.format]}</td><td>{author(s,actor)}</td><td>{stamp(at)}</td><td><Status work={w}/></td></tr>)}
  </tbody></table></div>:<Empty title="该时段还没有记录"/>}{pager}</>
}
export function Analytics(){
  const {state:s,query}=useApp()
  const [days,change]=useState([1,7,14,30].includes(Number(query.get('days')))?Number(query.get('days')):7)
  const [metric,setMetric]=useState(query.get('metric')||'created')
  const items=daily(s,days)
  const start=items[0].key
  const dayEvents=s.events.filter(e=>dayKey(e.at)>=start)
  const workMap=new Map(s.works.map(w=>[w.id,w]))
  const metrics=[
    ['created','作品产出',items.reduce((n,d)=>n+d.image+d.video,0)],
    ['open','当前待领取',items.at(-1)!.open],
    ['claimed','领取次数',items.reduce((n,d)=>n+d.held,0)],
    ['published','发布作品',items.reduce((n,d)=>n+d.published,0)]
  ] as const
  const list=metric==='claimed'||metric==='published'?dayEvents.filter(e=>e.action===(metric==='claimed'?'领取':'发布')&&workMap.has(e.target)).map(e=>({key:e.id,work:workMap.get(e.target)!,actor:e.actor,at:e.at})):
    s.works.filter(w=>metric==='open'?w.status==='open':w.generatedAt&&dayKey(w.generatedAt)>=start).map(w=>({key:w.id,work:w,actor:w.creator,at:w.generatedAt})).sort((a,b)=>b.at-a.at)
  const counts=[...new Set(s.works.map(w=>w.platform))].map(p=>{
    const works=s.works.filter(w=>w.platform===p)
    const pub=works.filter(w=>w.publishedAt&&dayKey(w.publishedAt)>=start)
    const sum=(k:'views'|'inquiries'|'deals')=>pub.reduce((n,w)=>n+(w.feedback?.[k]||0),0)
    return [p,works.filter(w=>w.status==='open').length,pub.length,pub.filter(w=>w.feedback).length,sum('views'),sum('inquiries'),sum('deals')] as const
  })
  function download(){
    csvDownload('吉号吧-运营记录-'+start+'-'+dayKey(s.now),[
      ['统计日期',start,dayKey(s.now)],['成员','发起制作','领取次数','发布数','当前待处理'],
      ...execution(s,days).map(e=>[e.member.name,e.started,e.held,e.published,e.pending]),
      [],['平台','当前待领取','已发布','已反馈','阅读与播放','咨询','成交'],...counts,
      [],['发生时间','操作人','操作','关联内容','说明'],...dayEvents.map(e=>[stamp(e.at),author(s,e.actor),e.action,e.label,e.detail])
    ])
  }
  return <div className="page-stack">
    <PageTitle title="运营分析"><RangeMenu options={[1,7,14,30]} days={days} onChange={change}/><Button icon={Download} onClick={download}>导出记录</Button></PageTitle>
    <div className="metric-grid data-metrics">{metrics.map(([key,title,total])=><button key={key} className={'box mini-metric '+(metric===key?'chosen':'')} onClick={()=>setMetric(key)}><span>{title}</span><strong>{total}</strong><ChevronRight size={17}/></button>)}</div>
    <section className="box data-box"><div className="toolbar"><h2>{metrics.find(t=>t[0]===metric)?.[1]}明细</h2><small>{metric==='open'?'当前公共库库存':start+' 至 '+dayKey(s.now)}</small></div>
      <MetricList key={metric+days} list={list}/>
    </section>
    <Execution days={days}/>
    <section className="box data-box"><div className="toolbar"><h2>平台发布与反馈</h2><small>根据已登记反馈汇总</small></div>
      <div className="scroll-table"><table><thead><tr>{['平台','当前待领取','已发布','已反馈','阅读 / 播放','咨询','成交'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>
        {counts.map(([p,...numbers])=><tr key={p}><td><Platform name={p}/></td>{numbers.map((k,i)=><td key={i}>{k.toLocaleString('zh-CN')}</td>)}</tr>)}
      </tbody></table></div>{!counts.length&&<Empty title="暂无平台记录"/>}
    </section>
    <div className="small">领取和发布按各自发生时间统计。归还后再次领取算作新的领取记录，待处理和待领取显示当前数量。</div>
  </div>
}
export function Notifications(){
  const {state:s,show,go,act,toast}=useApp()
  const {rows,pager}=usePage(s.notices,10)
  async function read(id?:string){
    try{await act('read',{id})}catch(e){toast((e as Error).message,'error')}
  }
  return <Drawer title="通知中心" size="side" footer={<Button icon={CheckCheck} disabled={s.notices.every(n=>n.read)} onClick={()=>void read()}>全部标为已读</Button>}>
    <div className="notice-list">
      {rows.map(n=><button key={n.id} className={n.read?'':'unread'} onClick={()=>{
        if(!n.read)void read(n.id)
        if(n.target==='settings'&&s.view==='admin')go('settings',{tab:'system'})
        else if(s.view==='admin'&&(n.target==='product-daily'||s.productJobs.some(j=>j.id===n.target)))go('product',{view:'research',job:n.target})
        else if(s.view==='admin'&&s.ideaJobs.some(j=>j.id===n.target))show({type:'ideaTask',id:n.target})
        else if(n.target==='market-daily'&&s.view==='admin')go('insight',{tab:'daily'})
        else if(s.view==='admin'&&s.marketJobs?.some(j=>j.id===n.target))show({type:'marketTask',id:n.target})
        else if(s.works.some(w=>w.id===n.target))show({type:'work',id:n.target})
      }}><div className="row-between"><strong>{n.title}</strong><small>{relative(n.at,s.now)}</small></div><p>{n.content}</p></button>)}
      {!rows.length&&<Empty icon={Bell} title="暂无通知"/>}{s.notices.length>10&&pager}
    </div>
  </Drawer>
}
type Hit={type:Panel['type'];id:string;label:string;extra:string;match:string}
export function SearchPanel(){
  const {state:s,show,go}=useApp()
  const [q,set]=useState('')
  const [group,change]=useState('')
  const search=q.toLowerCase().trim()
  const hits=useMemo(()=>{
    const list:Hit[]=[]
    for(const p of s.marketPoints||[])if(!p.ignored&&!p.archived)list.push({type:'marketDetail',id:p.id,label:p.title,extra:'市场需求库 · '+p.category+' · '+p.origin,match:marketSearchText(p)})
    for(const a of s.assets)list.push({type:'asset',id:a.id,label:a.title,extra:kindName[a.kind]+'库 · '+a.category+(a.kind==='product'?' · '+a.region+' · '+productCode(a.id):''),match:mask(a.title)+a.category+a.region+a.carrier+a.description+a.source})
    for(const p of s.plans)list.push({type:'plan',id:p.id,label:p.title,extra:'营销方案',match:p.audience+p.strategy})
    for(const w of s.works)list.push({type:'work',id:w.id,label:w.title,extra:w.platform+' · '+formatName[w.format]+' · '+relative(w.createdAt,s.now),match:w.body+w.tags+w.platform+author(s,w.assignee)})
    for(const a of s.agents)list.push({type:'agent',id:a.id,label:a.title,extra:'数字员工',match:a.goal})
    for(const m of s.materials)list.push({type:'material',id:m.id,label:m.title,extra:'企业素材',match:m.description+m.category})
    return list.filter(h=>(!group||h.type===group||group==='asset'&&h.type==='marketDetail')&&(h.label+h.match+h.extra).toLowerCase().includes(search))
  },[s,group,search])
  const {rows,pager}=usePage(hits,9,q+group)
  return <Drawer title="搜索工作台" size="medium">
    <div className="stack search-panel">
      <SearchBox className="full" autoFocus value={q} onChange={set} placeholder="输入号码、需求、作品标题或关键词"/>
      <Segmented style="pills" value={group} onChange={change} items={[['','全部'],['asset','三库资料'],['plan','营销方案'],['work','作品'],...(s.view==='admin'?[['agent','数字员工'] as const,['material','素材'] as const]:[])]}/>
      <div className="related">{rows.map(h=><button key={h.id} onClick={()=>s.view==='admin'&&h.type==='asset'&&s.assets.some(a=>a.id===h.id&&a.kind==='product')?go('product',{product:h.id}):show({type:h.type,id:h.id})}>
        <span className="dept-icon tone-green">{h.type==='agent'?<Bot size={17}/>:h.type==='asset'||h.type==='marketDetail'?<Layers size={17}/>:<FileText size={17}/>}</span>
        <div className="grow"><strong className="ellipsis">{h.label}</strong><small>{h.extra}</small></div><ChevronRight size={15}/>
      </button>)}{!rows.length&&<Empty title="没有找到相关内容" icon={Search}/>}</div>{pager}
    </div>
  </Drawer>
}
export function Help(){
  const {state:s,show,go}=useApp()
  return <Drawer title="使用帮助" size="side" sub="美号网 · AI 数字员工工作台">
    <div className="stack detail-text">
      <Note>{s.space==='demo'?'你正在使用演示空间。这里的作品、业务数据和成员均为示例，适合测试操作流程。':'你正在使用正式空间。数据保存在当前电脑，建议定期备份。'}</Note>
      {s.view==='admin'&&<><h3>怎样研究单品或一组号码？</h3>
        <p className="prose">在商品库批量导入库存，核对调价和待核实资料。点击号码或分组查看详情，也可以勾选 2～6 件在库号码做对比研究。研究由 Codex CLI 在后台执行。管理员可在「系统设置」的「AI 执行设置」中选择模型和预算。营销点中的客户判断需要人工核验，原始商品依据可以回看。</p>
        <button className="outline-row" onClick={()=>go('product',{view:'research'})}><Package size={16}/><span className="grow">AI 商品研究</span><ArrowRight size={15}/></button></>}
      <h3>怎样记录和研究客户需求？</h3>
      <p className="prose">在市场需求库记录客户为什么想买、为什么犹豫，以及什么事会让他考虑升级。卡片里的内心独白是模拟表达，真实引文请看「证据来源」。潜在推理会标为待验证，商业评分另算。{s.view==='admin'&&'在「市场研究」里可让研究员自主选题，也可指定方向或直接提问。「研究记录」保留每次选题、补查过程、原文和结果。历史服务问题可在「筛选 → 需求状态」中查看。'}</p>
      <button className="outline-row" onClick={()=>s.view==='admin'?go('insight'):go('marketing',{kind:'insight'})}><Layers size={16}/><span className="grow">市场需求库</span><ArrowRight size={15}/></button>
      {s.view==='admin'&&<>
        <h3>怎样每天收到新线索？</h3>
        <p className="prose">在「定时研究」确认每天的时间、目标和预算后启用。工作台服务运行时自动研究，完成后点右上角铃铛看结果。找不到足够原文时，AI 可以补充待验证假设。</p>
        <button className="outline-row" onClick={()=>go('insight',{tab:'daily'})}><Bell size={16}/><span className="grow">市场需求部定时研究</span><ArrowRight size={15}/></button>
      </>}
      <h3>怎样发起制作？</h3>
      <p className="prose">到商品库选择一个或多个在库商品，或单独选择一条创意、情报。点击「制作内容」，选定形式、平台和数量后提交。可以同时制作图文和视频。</p>
      <button className="outline-row" onClick={()=>show({type:'produce'})}><Layers size={16}/><span className="grow">发起制作</span><ArrowRight size={15}/></button>
      <h3>作品归谁？</h3>
      <p className="prose">在三库展开创作推荐或自主搭配，确认制作后等待管理员审核。通过后员工可以领取、复制文案、下载文件和登记发布。归还后其他人可再次领取。</p>
      <h3>为什么看不到昨天领取的作品？</h3>
      <p className="prose">员工首页只显示当天领取的作品。打开「我的 → 待处理」继续处理前几天的作品。时间统一按北京时间计算。</p>
      <h3>暂停推广和出库有什么区别？</h3>
      <p className="prose">暂停推广只阻止新制作。出库还会让关联的未发布作品失效，同时通知领取人。恢复入库后需要重新制作。</p>
      {s.view==='admin'&&<><h3>如何授权员工？</h3>
        <p className="prose">在系统设置中添加成员、设置初始密码和角色。每位员工都可以查看三个库和领取作品，商品库存与直播权限可单独配置。</p>
        <button className="outline-row" onClick={()=>go('settings')}><Users size={16}/><span className="grow">成员与权限</span><ArrowRight size={15}/></button></>}
      <h3>当前哪些功能可以使用？</h3>
      <p className="prose">上次推广时间只计算成功登记的发布。按北京时间，0～6 天为绿色，7～13 天为黄色，14～20 天为橙色，满 21 天为红色，从未推广为灰色。管理员可手动发起商品、创意与市场研究。创作推荐和图文、脚本及视频封面仍使用本地规则与模板，支持上传实际成品。直播中心支持手动排期及资料维护。登记发布不会向外部平台发送内容。</p>
    </div>
  </Drawer>
}
