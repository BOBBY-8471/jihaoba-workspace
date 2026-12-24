import { useState } from 'react'
import { ArrowRight, ChevronRight, CirclePlay, Clock3, Images, Plus, Upload, UserRoundCheck } from 'lucide-react'
import { assetLabel, author, dayKey, formatName, platforms, relative } from '../shared/model'
import type { Format, Work } from '../shared/model'
import { useApp, useBusy } from './context'
import { Button, Empty, PageTitle, Platform, SearchBox, Segmented, Select, Status, usePage } from './ui'
import {linkedIds} from '../shared/promotion'
import { Thumb } from './Dashboard'

export function Claim({w,open=false,sm=false}:{w:Work;open?:boolean;sm?:boolean}){
  const {act,show,toast}=useApp(),task=useBusy()
  return <Button variant="primary" busy={task.busy} className={sm?'sm':''} icon={sm?undefined:UserRoundCheck} onClick={()=>task.run(async()=>{
    try{
      await act('claim',{id:w.id})
      toast('领取成功，可在个人领取记录中继续处理')
      if(open)show({type:'work',id:w.id})
    }catch(e){toast(e instanceof Error?e.message:'领取失败，请刷新','error')}
  })}>{sm?'领取':'领取作品'}</Button>
}
function WorkTile({w,personal=false}:{w:Work;personal?:boolean}){
  const {state:s,show}=useApp()
  const sources=s.assets.filter(a=>linkedIds(w).includes(a.id))
  const preview=()=>show({type:'work',id:w.id})
  const owned=w.assignee===s.me.id
  return <article className="box work-tile">
    <button className="preview" onClick={preview} aria-label={'预览 '+w.title}>
      <Thumb work={w} showType={false}/>
      <span className="preview-badge"><Status work={w} personal={personal}/></span>
      {w.format==='video'&&/\.(mp4|webm)$/i.test(w.files[0]||'')&&<span className="play-btn"><CirclePlay size={41} strokeWidth={1.4}/></span>}
      {w.files.length>0&&<span className="preview-format">{w.format==='video'?(w.shooting?'脚本与封面':w.sample?'00:08':'视频'):<><Images size={13}/>{w.files.length}</>}</span>}
    </button>
    <div className="tile-body">
      <div className="row-between"><Platform name={w.platform}/><small>{relative(personal?w.claimedAt:w.generatedAt||w.createdAt,s.now)}</small></div>
      <button className="work-head" onClick={preview} title={w.title}>{w.title}</button>
      <div className="work-annotation"><span>{w.angle}</span>{sources.length>0&&<span className="ellipsis">{sources.map(assetLabel).join('、')}</span>}</div>
      <div className="row-between work-end"><small className="ellipsis">
        {w.status==='invalid'?w.reason:w.status==='failed'?'请查看失败原因':w.assignee?(owned?'我':author(s,w.assignee))+' · '+(w.status==='published'?'已发布':relative(w.claimedAt,s.now)+' 领取'):w.status==='making'?'正在准备样稿':author(s,w.creator)+(w.sample?' 发起':' 上传')}
      </small>
        {w.status==='open'?<Claim w={w} open sm/>:<Button className="sm" variant={owned&&w.status==='held'?'soft':'plain'} onClick={preview}>{w.status==='editing'||w.status==='making'?'查看进度':w.status==='published'?'查看记录':w.status==='review'&&s.view==='admin'?w.reviewNeeded?'重新核对':'去审核':owned?'查看作品':'查看详情'}</Button>}
      </div>
    </div>
  </article>
}
export function WorkGrid({list,personal=false,watch=''}:{list:Work[];personal?:boolean;watch?:string}){
  const {rows,pager}=usePage(list,12,watch)
  return <><div className="work-grid">{rows.map(w=><WorkTile key={w.id} w={w} personal={personal}/>)}</div>{list.length>12&&<div className="box">{pager}</div>}</>
}
export function Works(){
  const {state:s,page,query,go,show}=useApp()
  const staff=s.view==='staff'
  const format:Format=page==='videos'||(staff&&query.get('format')==='video')?'video':'image'
  const [status,setStatus]=useState(query.get('status')||'')
  const [platform,setPlatform]=useState(query.get('platform')||'')
  const [q,setQ]=useState('')
  const [kind,setKind]=useState('')
  const [mine,setMine]=useState(false)
  const search=q.trim().toLowerCase()
  const all=s.works.filter(w=>w.format===format&&(!kind||w.kind===kind)&&(!mine||w.assignee===s.me.id)&&
    (!search||[w.title,w.angle,w.body,w.tags,author(s,w.assignee),...s.assets.filter(a=>linkedIds(w).includes(a.id)).map(a=>a.title)].join(' ').toLowerCase().includes(search)))
  const byPlatform=all.filter(w=>!platform||w.platform===platform)
  const filtered=byPlatform.filter(w=>!status||w.status===status).sort((a,b)=>b.createdAt-a.createdAt)
  const cnt=(p:string)=>all.filter(w=>(!p||w.platform===p)&&(!status||w.status===status)).length
  function reset(){setQ('');setKind('');setStatus('');setMine(false);setPlatform('')}
  return <div className="page-stack works">
    <PageTitle title={staff?'公共作品库':formatName[format]+'作品'}>
      <Button variant="text" onClick={()=>show({type:'quick',format})}>快速模板</Button>
      {!staff&&<Button icon={Upload} onClick={()=>show({type:'manual',format})}>上传成品</Button>}
      <Button variant="primary" icon={Plus} onClick={()=>show({type:'produce',format})}>发起制作</Button>
    </PageTitle>
    {staff&&<Segmented style="tabs" items={[['image','图文作品'],['video','视频作品']]} value={format} onChange={f=>go('library',{format:f})}/>}
    <div className="box work-filter">
      <div className="channel-list">{['',...platforms[format]].map(p=><button key={p} aria-pressed={p===platform} className={p===platform?'chosen':''} onClick={()=>setPlatform(p)}>{p?<Platform name={p}/>:<>全部平台</>}<span>{cnt(p)}</span></button>)}</div>
      <div className="library-tools">
        <Segmented style="pills" value={status} items={([['','全部'],['review','待审核'],['returned','已退回'],['open','待领取'],['making','正在生成'],['held','已领取'],['editing','修改中'],['published','已发布'],['failed','生成失败'],['invalid','已失效']] as const).map(([k,label])=>[k,<>{label}{k==='open'||k==='making'||k==='review'?<b>{byPlatform.filter(w=>w.status===k).length}</b>:null}</>])} onChange={setStatus}/>
        <div className="toolbar bare"><SearchBox value={q} onChange={setQ} placeholder="搜索标题、号码或领取人"/>
          <Select value={kind} onChange={setKind} aria="营销来源" options={[['','全部来源'],['product','商品营销'],['idea','创意营销'],['insight','需求营销']]}/>
          <label className="check-line"><input type="checkbox" checked={mine} onChange={e=>setMine(e.target.checked)}/>我领取的</label>
          {!!(q||kind||status||platform||mine)&&<Button variant="text" onClick={reset}>重置</Button>}
        </div>
      </div>
    </div>
    {filtered.length?<WorkGrid list={filtered} watch={[status,platform,q,kind,mine].join('|')}/>:<div className="box"><Empty title="暂无符合条件的作品" detail="可以切换平台、调整筛选条件，或从三个营销库发起制作。">
      <div className="actions"><Button onClick={reset}>清空筛选</Button><Button variant="primary" icon={Plus} onClick={()=>show({type:'produce',format})}>发起制作</Button></div></Empty></div>}
  </div>
}

export function StaffHome(){
  const {state:s,go}=useApp()
  const today=dayKey(s.now)
  const claimed=s.works.filter(w=>w.assignee===s.me.id).sort((a,b)=>b.claimedAt-a.claimedAt)
  const list=claimed.filter(w=>dayKey(w.claimedAt)===today)
  const past=claimed.filter(w=>dayKey(w.claimedAt)!==today&&['held','editing','failed'].includes(w.status))
  const [tab,set]=useState('')
  const filtered=list.filter(w=>!tab||w.status===tab)
  return <div className="page-stack employee-home">
    <PageTitle title="今日领取" description={'今天已领取 '+list.length+' 件作品'}><Button variant="primary" icon={Images} onClick={()=>go('library',{status:'open'})}>前往作品库</Button></PageTitle>
    {!!past.length&&<button className="old-work" onClick={()=>go('mine',{tab:'pending'})}><Clock3 size={17}/><span>之前还有 {past.length} 件作品待处理</span><ChevronRight size={16}/></button>}
    {!!list.length&&<Segmented value={tab} style="tabs" onChange={set} items={[['','全部'],['held','待发布'],['published','已发布'],['editing','修改中'],...(list.some(w=>w.status==='invalid')?[['invalid','已失效'] as const]:[]),...(list.some(w=>w.status==='failed')?[['failed','失败'] as const]:[])]}/>}
    {filtered.length?<WorkGrid list={filtered} personal watch={tab}/>:<section className="box"><Empty icon={Images} title={tab?'暂无此状态的作品':'今天还没有领取作品'} detail="图文、视频都可以在公共作品库中预览和领取。">
      <Button variant="soft" onClick={()=>go('library',{status:'open'})}>浏览待领取作品<ArrowRight size={15}/></Button></Empty></section>}
  </div>
}
