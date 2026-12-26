import {z} from 'zod'
import {webLimits} from '../../shared/creative.ts'
import type {IdeaJob,IdeaTrace,Source} from '../../shared/creative.ts'
import {customerIssue} from '../../shared/customerPolicy.ts'
import type {MarketJob} from '../../shared/market.ts'
import {ensure,Problem} from '../database.ts'
import {publicLine} from '../ideaGuard.ts'
import type {RunContext} from '../ideaTools.ts'
import {explicitPage,hitStatus,pageExcerpt,queryKey,safeQuery,safeUrl,subjectAnchors,timeScope} from '../ideaWeb.ts'
import {marketExcerpt} from '../marketResearch.ts'
import {communication,crossPassage} from '../marketStrategy.ts'
import {domain} from './memory.ts'
import {tool} from './task.ts'
import {browserAccess} from './browser.ts'

type Hit=IdeaTrace['results'][number]
export const passages=(page:Source)=>page.excerpt.split('\n').map((quote,i)=>({
  ref:page.ref+'-'+(i+1),quote,crossIndustry:crossPassage(page.title,page.excerpt,quote)
}))
export function webTools(ctx:RunContext<IdeaJob|MarketJob>,options:{
  env:NodeJS.ProcessEnv;visited:()=>Pick<Source,'url'|'excerpt'>[];requested?:boolean;recent?:string[];enabled?:()=>boolean;exclude?:Set<string>
}){
  const {job,event,signal,tools}=ctx,trace=job.trace!
  const market='found' in job,browser=browserAccess(options.env)
  const queries=new Set<string>(),recent=new Set(options.recent?.map(queryKey))
  const choices=new Map<string,Hit>(),fetched=new Set<string>()
  const limits=webLimits[job.request.depth]
  const isAllowed=()=>{
    signal.throwIfAborted()
    ensure(!options.enabled||options.enabled(),'当前方式不授权联网，请按任务范围研究。',403)
  }
  const charge=(search:boolean,price:number)=>{
    const r=job.request
    ensure(search?job.searches<limits.rounds:job.reads<limits.reads,'已达到本轮检索或阅读上限。')
    ensure(job.estimate+price<=r.budget+1e-8,'剩余预算不足，停止补查。')
    if(search)job.searches++
    else job.reads++
    job.estimate+=price
  }
  const register=(item:Hit)=>{
    const id='R'+(choices.size+1)
    item.status=hitStatus(item,job.request,timeScope(job.request,job.startedAt),market,!!options.requested,!!options.exclude?.has(item.url))
    trace.results.push(item)
    choices.set(id,item)
    return id
  }
  const subject=()=>market?job.request.focus:(job as IdeaJob).request.subject
  const sample=(id:string,hit:Hit)=>({id,title:hit.title,domain:domain(hit.url),published:hit.published,snippet:hit.snippet,
    status:hit.status,previouslyRead:options.visited().some(v=>v.url===hit.url),browser:browser.accepts(hit.url)})
  // A supply round can choose a web mode after the task has started.
  function direct(){
    const url=market?'':explicitPage(subject())
    if(!url||timeScope(job.request,job.startedAt).length||job.request.mode==='热门玩法研究')return []
    const item={url,title:'指定网页 · '+domain(url),query:'管理员指定的公开网页',published:'',snippet:'',status:'未选读'}
    return [sample(register(item),item)]
  }
  const search=tool('web_search','自主搜索公开资料。摘要仅作选读提示。用返回的 R 编号读取原文，注意 previouslyRead 已读来源。',z.object({
    query:z.string().trim().min(2).max(78)
  }),async({query})=>{
    isAllowed()
    ensure(safeQuery(query)&&!customerIssue(query)&&!/泄露|泄漏|人肉|开盒|私人联系|联系方式|私密|手机号归属|手机号码归属|leaked/i.test(query),'不符合公开检索要求。')
    ensure(job.request.mode!=='名人话题研究'||!/手机|电话|尾号|联系|微信|qq|phone|mobile|tel:|contact/i.test(query),'禁止检索私人号码。')
    ensure(!market||options.requested||!communication.test(query)||/大额|高价|高端|成交|弃拍|放弃|万元|拒付/.test(query),'请围绕高端购号决策检索。')
    const key=queryKey(query)
    ensure(!queries.has(key),'本轮已查过，尝试其他关键词。')
    ensure(!recent.has(key),'近期自主研究已查过相同关键词，请换一个事件或决策条件。')
    charge(true,job.request.searchRate)
    queries.add(key)
    event('web_search','第 '+job.searches+' 轮 · '+query)
    let results
    try{results=await tools.search(query,signal)}catch{
      signal.throwIfAborted()
      event('搜索失败','公开检索服务不可用，未取得本次搜索结果。')
      throw new Problem('检索失败，请说明限制，不得虚构搜索结果。',502)
    }
    signal.throwIfAborted()
    const rows=[]
    for(const hit of results.slice(0,7)){
      const url=explicitPage(safeUrl(hit.url))
      if(!url||trace.results.some(h=>h.url===url))continue
      const snippet=publicLine(hit.snippet||hit.summary||'',170),title=publicLine(hit.title||domain(url))
      if(customerIssue(title+' '+snippet)||/号码泄露|电话泄露|泄露号码|私人电话|私人手机|明星手机号|联系方式大全/.test(title+snippet))continue
      const item={url,title,snippet,published:publicLine(hit.publishedAt||'',40),query,status:'未选读'}
      rows.push(sample(register(item),item))
    }
    event('检索结果',rows.length+' 个可核对的公开来源。')
    return {results:rows,remainingSearches:limits.rounds-job.searches,remainingReads:limits.reads-job.reads}
  })
  const read=(useBrowser:boolean)=>tool(useBrowser?'browser_read':'web_fetch',useBrowser?
    '在独立浏览器中只读访问授权站点的公开页面，无登录和绕过验证能力。':'读取已搜索或管理员指定的 R 编号页面。返回已清理原文和 W 引用编号。',z.object({
      id:z.string().regex(/^R\d{1,3}$/)
    }),async({id})=>{
      isAllowed()
      const item=choices.get(id),key=(useBrowser?'browser':'fetch')+id
      ensure(item&&['未选读','读取失败','无相关正文'].includes(item.status)&&!fetched.has(key),'不是可选读的本轮来源。')
      ensure(!useBrowser||browser.accepts(item.url),'浏览器未授权此平台。',403)
      charge(false,useBrowser?0:job.request.fetchRate)
      fetched.add(key)
      item.status='阅读中'
      event(useBrowser?'browser_read':'web_fetch',item.title+' · '+domain(item.url))
      let text
      try{text=await (useBrowser?browser.read:tools.fetch)(item.url,signal)}
      catch(e){
        signal.throwIfAborted()
        item.status='读取失败'
        const reason=useBrowser&&e instanceof Problem?e.message:'无法取得公开正文，未用摘要替代。'
        event('阅读失败',domain(item.url)+' · '+reason)
        throw new Problem(reason,502)
      }
      signal.throwIfAborted()
      const q=item.query+' '+subject()
      const excerpt=market?marketExcerpt(text,q):pageExcerpt(text,q,['社会热点研究','名人话题研究'].includes(job.request.mode))
      const anchors=!market&&subjectAnchors(subject())
      const problem=!excerpt?'无相关正文':anchors&&!anchors[1].test(item.title+' '+excerpt)?'与研究对象不符':
        trace.pages.some(p=>p.excerpt===excerpt)?'正文重复':''
      if(problem){
        item.status=problem
        event('排除网页',item.title+' · '+problem)
        return {error:problem}
      }
      const page:Source={ref:'W'+(trace.pages.length+1),url:item.url,title:item.title,published:item.published,accessed:Date.now(),excerpt}
      trace.pages.push(page)
      item.status='已读 '+page.ref
      event('已读正文',page.ref+' · '+item.title)
      return {ref:page.ref,title:page.title,domain:domain(page.url),published:page.published,accessed:page.accessed,
        ...market?{passages:passages(page)}:{excerpt},usedBefore:options.visited().some(v=>v.url===page.url||v.excerpt===excerpt)}
    })
  return {tools:[search,read(false),...browser.enabled?[read(true)]:[]],limits,direct}
}
