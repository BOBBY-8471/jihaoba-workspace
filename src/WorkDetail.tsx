import {useEffect, useState} from 'react'
import { ChevronLeft, ChevronRight, Clock3, Copy, Download, Ellipsis, FileText, Images, LoaderCircle, MessageSquareText, Pencil, Play, RefreshCw, RotateCcw, Send, Trash2, X } from 'lucide-react'
import { assetLabel, author, fileUrl, formatName, kindName, stamp } from '../shared/model'
import type {Work, Feedback} from '../shared/model'
import { useApp,useBusy } from './context'
import type {Panel} from './context'
import {Button, Drawer, Dropdown, Empty, Field, IconButton, Label, Note, Platform, Status, SubmitBar} from './ui'
import {Claim} from './Works'
import {ReviewButtons,WorkSpecs} from './Review'
import {emptyStyle} from '../shared/studio'
import {linkedIds} from '../shared/promotion'

function Media({w,owned}:{w:Work;owned:boolean}){
  const [index,set]=useState(0)
  useEffect(()=>{set(0)},[w.cover])
  const page=Math.min(w.files.length-1,index)
  const file=w.files[page]
  const video=w.format==='video'&&/\.(mp4|webm)$/i.test(file||'')
  if(w.status==='making'||w.status==='editing'||!file)return <div className="media pending-media"><img src="/robot.webp" alt=""/>
    {['making','editing'].includes(w.status)?<><h3><LoaderCircle className="spin" size={18}/> {w.status==='editing'?'正在修改样稿':'正在生成样稿'}</h3><p>可关闭窗口，完成时会收到通知。</p></>:<p>没有可预览的文件</p>}</div>
  const filename=w.title.replace(/[\\/:*?"<>|]/g,'_').slice(0,45)+'-'+(page+1)+'.'+file.split('.').at(-1)
  return <div className="media">
    <div className="media-frame">
      {video?<video controls playsInline preload="metadata" poster={fileUrl(w.cover)} src={fileUrl(file)} controlsList={owned?'':'nodownload'}/>:<img src={fileUrl(file)} alt={'作品第 '+(page+1)+' 张图片'}/>}
      {!video&&w.files.length>1&&<>
        <IconButton className="prev" label="上一张" icon={ChevronLeft} onClick={()=>set((page+w.files.length-1)%w.files.length)}/>
        <IconButton className="next" label="下一张" icon={ChevronRight} onClick={()=>set((page+1)%w.files.length)}/>
      </>}
    </div>
    <div className="media-pager">
      {video?<span>视频预览{w.sample?' · 8 秒':''}</span>:<div className="inline"><Images size={15}/>{page+1} / {w.files.length}</div>}
      {owned&&<a className="download" download={filename} href={fileUrl(file)}><Download size={15}/>{video?'下载视频':w.shooting?'下载封面':'下载当前图片'}</a>}
      {video&&owned&&<a className="download" href={fileUrl(w.cover)} download={'封面.'+w.cover.split('.').at(-1)}>下载封面</a>}
    </div>
  </div>
}
export function WorkDetail({id}:{id:string}){
  const {state:s,act,show,toast,confirm,back}=useApp()
  const task=useBusy()
  const w=s.works.find(w=>w.id===id)
  if(!w)return <Drawer title="作品详情"><Empty title="未找到该作品"/></Drawer>
  const owned=w.assignee===s.me.id
  const allowed=owned&&(w.status==='held'||w.status==='published')
  const active=owned&&w.status==='held'
  const admin=s.view==='admin'
  const canRetry=w.status==='failed'&&(admin||s.me.id===(w.assignee||w.creator))
  const canWithdraw=admin&&!['published','invalid'].includes(w.status)
  const agent=s.agents.find(a=>a.id===w.agentId)
  const associated=s.assets.filter(a=>linkedIds(w).includes(a.id))
  const plan=s.plans.find(p=>p.id===w.planId)
  const release=()=>confirm('归还公共作品库','归还后其他员工可以领取这件作品。本次领取和归还记录会保留。',async()=>{
    await act('release',{id,updatedAt:w.updatedAt});toast('已归还公共作品库')
  })
  const copy=async()=>{
    const text=[w.title,w.body,w.tags].filter(Boolean).join('\n\n')
    try{await navigator.clipboard.writeText(text);toast('标题、正文与话题已复制')}
    catch{
      const tmp=document.createElement('textarea');tmp.value=text;tmp.style.position='fixed';tmp.style.opacity='0';document.body.append(tmp)
      tmp.select();const ok=document.execCommand('copy');tmp.remove();toast(ok?'文案已复制':'请长按文案复制',ok?'ok':'info')
    }
  }
  return <Drawer size="work" className="work-detail" title={formatName[w.format]+'作品详情'} footer={<>
    <div className="wrap">
      {canWithdraw&&<Button variant="ghost" className="withdraw" onClick={()=>show({type:'withdraw',id})}>撤下作品</Button>}
      {(active||owned&&w.status==='failed')&&<Button icon={RotateCcw} onClick={release}>归还</Button>}
    </div>
    <div className="footer-right">
      <ReviewButtons w={w}/>
      {w.status==='open'&&<Claim w={w}/>}
      {active&&w.sample&&<Button icon={RefreshCw} onClick={()=>show({type:'revise',id})}>申请修改</Button>}
      {active&&<Button variant="primary" icon={Send} onClick={()=>show({type:'publish',id})}>登记发布</Button>}
      {owned&&w.status==='published'&&<Button variant="primary" icon={MessageSquareText} onClick={()=>show({type:'feedback',id})}>{w.feedback?'更新反馈':'填写反馈'}</Button>}
      {canRetry&&<Button variant="primary" busy={task.busy} onClick={()=>task.run(async()=>{try{await act('retry',{id});toast('已重新提交制作')}catch(e){toast((e as Error).message,'error')}})}>重新制作</Button>}
      {!canRetry&&!active&&!['open','review','returned'].includes(w.status)&&!(owned&&w.status==='published')&&<Button onClick={back}>关闭</Button>}
    </div>
  </>}>
    <div className="work-layout">
      <Media w={w} owned={allowed||admin}/>
      <div className="work-copy stack">
        <div className="wrap"><Platform name={w.platform}/><Status work={w}/><Label>{w.sample?'本地样稿':'上传成品'}</Label></div>
        <h2>{w.title}</h2>
        {w.reason&&<Note tone="warn">{w.reason}</Note>}
        {w.assignee&&<div className="owner-line"><span>{owned?'你已领取':'已由 '+author(s,w.assignee)+' 领取'} · {stamp(w.claimedAt)}</span></div>}
        {w.status==='published'&&<div className="publication"><div className="wrap"><CheckText/>已登记发布 · {stamp(w.publishedAt)}</div>
          {w.channelAccount&&<span>发布账号　{w.channelAccount}</span>}{w.url&&<a href={w.url} target="_blank" rel="noopener noreferrer">查看发布链接 ↗</a>}
          {w.feedback&&<div><p>浏览 {w.feedback.views}　点赞 {w.feedback.likes}　咨询 {w.feedback.inquiries}　成交 {w.feedback.deals}</p>{w.feedback.memo&&<p>{w.feedback.memo}</p>}</div>}
        </div>}
        {admin&&w.cover&&<Button className="sm" variant="soft" icon={Images} onClick={()=>show({type:'styleEdit',key:'resource',style:{...emptyStyle(),id:'',type:'resource',category:'优秀成品',title:w.title.slice(0,100),file:w.cover,visual:w.design?.visual||'极简主义',ratio:w.design?.ratio||'4:5',creator:s.me.id,createdAt:s.now,updatedAt:s.now,favorites:[]}})}>将封面存为参考图</Button>}
        <WorkSpecs w={w} download={allowed||admin}/>
        <div className="work-text">{w.shooting&&<h3>发布文案</h3>}<p className="prose">{w.body}</p><p className="hashtags">{w.tags}</p></div>
        {allowed&&<div className="wrap"><Button variant="soft" className="sm" icon={Copy} onClick={()=>void copy()}>复制文案</Button>{active&&<Button className="sm" icon={Pencil} onClick={()=>show({type:'copyedit',id})}>编辑文案</Button>}</div>}
        <div className="divider"/>
        <dl className="detail-dl">
          <dt>发起人</dt><dd>{author(s,w.creator)} · {stamp(w.createdAt)}</dd>
          {!!w.generatedAt&&<><dt>入库时间</dt><dd>{stamp(w.generatedAt)}</dd></>}
          <dt>营销类型</dt><dd>{w.angle}</dd>
          {!!associated.length&&<><dt>关联{kindName[w.kind]}</dt><dd className="detail-links">{associated.map(a=><button key={a.id} className="link" onClick={()=>show({type:'asset',id:a.id})}>{assetLabel(a)}</button>)}</dd></>}
          {plan&&<><dt>营销方案</dt><dd><button className="link" onClick={()=>show({type:'plan',id:plan.id})}>{plan.title}</button></dd></>}
          {agent&&<><dt>对应岗位</dt><dd><button className="link" onClick={()=>show({type:'agent',id:agent.id})}>{agent.title}</button></dd></>}
          {w.brief&&!w.design&&<><dt>制作要求</dt><dd>{w.brief}</dd></>}
          {w.revision&&<><dt>修改要求</dt><dd>{w.revision}</dd></>}
        </dl>
        {admin&&<details className="fold"><summary>操作时间线</summary><div className="mini-timeline">{s.events.filter(e=>e.target===w.id).map(e=><div key={e.id}><b>{author(s,e.actor)} · {e.action}</b><small>{stamp(e.at)}</small></div>)}</div></details>}
      </div>
    </div>
  </Drawer>
}
function CheckText(){return <Send size={15}/>}
export function WorkForm({m}:{m:Panel}){
  const {state:s,act,toast,back}=useApp()
  const task=useBusy()
  const [w]=useState(()=>s.works.find(x=>x.id===m.id)!)
  const [title,setTitle]=useState(w.title)
  const [body,setBody]=useState(w.body),[tags,setTags]=useState(w.tags)
  const [account,setAccount]=useState(w.channelAccount),[url,setUrl]=useState(w.url)
  const [comment,setComment]=useState('')
  const [feedback,setF]=useState<Feedback>(w.feedback||{views:0,likes:0,inquiries:0,deals:0,memo:''})
  const [verified,verify]=useState(false)
  const withdraw=m.type==='withdraw',publish=m.type==='publish'
  const [heading,submit,success]=({
    copyedit:['编辑发布文案','保存文案','文案已更新'],
    revise:['申请修改','重新制作样稿','已提交修改，完成后仍由你领取'],
    withdraw:['撤下作品','确认撤下','作品已失效'],
    publish:['登记发布','确认已发布','已登记发布，可继续填写反馈'],
    feedback:['发布反馈','保存反馈','反馈已保存']
  } as Record<string,string[]>)[m.type]
  return <Drawer size="small" title={heading} busy={task.busy} onSubmit={()=>task.run(async()=>{
    const patch=m.type==='copyedit'?{title,body,tags}:m.type==='revise'?{revision:comment,body}:withdraw?{reason:comment}:publish?{channelAccount:account,url}:feedback
    await act(m.type,{id:w.id,updatedAt:w.updatedAt,...patch});back();toast(success)
  })} footer={<SubmitBar {...task} disabled={publish&&!verified} label={submit} danger={withdraw}/>}>
    <div className="stack">
      <div className="wrap"><Platform name={w.platform}/><b>{w.title}</b></div>
      {publish&&<>
        <Note>请先在{w.platform}手动完成发布。此处只记录执行情况，登记后不能归还作品。</Note>
        <Field label="发布账号"><input aria-label="发布账号" className="control" maxLength={100} value={account} onChange={e=>setAccount(e.target.value)} placeholder="选填，填写平台昵称或账号"/></Field>
        <Field label="作品链接"><input aria-label="作品链接" className="control" type="url" maxLength={1000} value={url} onChange={e=>setUrl(e.target.value)} placeholder="https://（选填）"/></Field>
        <label className="check-line"><input type="checkbox" checked={verified} onChange={e=>verify(e.target.checked)}/>我已核对作品信息并完成发布</label>
      </>}
      {m.type==='copyedit'&&<><Field label="标题" required><input aria-label="标题" className="control" required value={title} maxLength={200} onChange={e=>setTitle(e.target.value)}/></Field>
        <Field label="正文" required hint="更新用于复制的发布文案，图片和视频文件保持原样。"><textarea aria-label="正文" rows={7} required value={body} maxLength={8000} onChange={e=>setBody(e.target.value)}/></Field>
        <Field label="话题"><input aria-label="话题" className="control" value={tags} maxLength={480} onChange={e=>setTags(e.target.value)}/></Field></>}
      {m.type==='revise'&&<><Note>本地模板会调整构图并保存新版正文。修改要求会保存，供后续人工或 AI 参考。</Note>
        <Field label="修改要求" required><textarea aria-label="修改要求" required maxLength={600} value={comment} onChange={e=>setComment(e.target.value)} placeholder="希望调整哪里？"/></Field>
        <Field label="新版正文" required><textarea aria-label="新版正文" required rows={5} maxLength={8000} value={body} onChange={e=>setBody(e.target.value)}/></Field></>}
      {withdraw&&<><Note tone="warn">撤下后作品会失效，已领取的员工会收到提醒。操作记录将保留。</Note><Field label="撤下原因" required><textarea required maxLength={240} value={comment} onChange={e=>setComment(e.target.value)} placeholder="说明原因，方便领取人了解情况"/></Field></>}
      {m.type==='feedback'&&<div className="form-grid">
        {([['views','阅读 / 播放'],['likes','点赞'],['inquiries','咨询'],['deals','成交']] as const).map(([key,label])=><Field key={key} label={label}>
          <input className="control" type="number" aria-label={label} min="0" max="99999999999" step="1" value={feedback[key]||''} placeholder="0" onChange={e=>setF({...feedback,[key]:Number(e.target.value)})}/>
        </Field>)}
        <Field label="运营反馈" wide><textarea aria-label="运营反馈" value={feedback.memo} maxLength={1500} placeholder="客户关心什么？哪些表达值得保留？" onChange={e=>setF({...feedback,memo:e.target.value})}/></Field>
      </div>}
    </div>
  </Drawer>
}
