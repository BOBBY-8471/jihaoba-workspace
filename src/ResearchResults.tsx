import {useState} from 'react'
import {ChevronRight,ClipboardCheck,FileSearch,Pause,Play,Sparkles} from 'lucide-react'
import {stamp} from '../shared/model'
import {productCode} from '../shared/catalog'
import {profileLabels} from '../shared/research'
import {previousBuyerFit} from '../shared/buyerFit'
import type {Study,SellingPoint,StudySummary,ResearchTarget} from '../shared/research'
import {useApp} from './context'
import {Button,Empty,Label,Note,SectionHead,Segmented,Select,usePage} from './ui'

type Props={summary:StudySummary;target:ResearchTarget;active:boolean;pane:'profile'|'points';initial?:string;onPick:(id:string)=>void}
export function ResearchResults({summary,target,active,pane,initial,onPick}:Props){
  const {state:s,show}=useApp()
  const [selected,choose]=useState(initial||'')
  const [filter,set]=useState('all')
  const record=summary.records.find(r=>r.id===selected)||summary.records[0]
  const current=summary.current.includes(record)
  const stale=summary.records.filter(r=>!summary.current.includes(r)).flatMap(record=>record.points.map(point=>({point,record})))
  const list=filter==='review'?stale:summary.points.filter(({point})=>filter==='all'||point.disabled===(filter==='off'))
  const {rows,pager}=usePage(list,8,filter)
  if(!record)return <section className="box">
    <Empty icon={FileSearch} title={pane==='points'?'还没有营销点':'还没有研究档案'} detail={active?'研究结果会把商品事实与客户假设分开保存，可随时查看依据。':'当前商品不在可研究范围内。'}>
      {active&&<Button variant="primary" icon={Sparkles} onClick={()=>show({type:'study',target})}>开始研究</Button>}
    </Empty>
  </section>
  if(pane==='points')return <section className="box l1-pad stack">
    <div className="l1-points-filter"><SectionHead title={target.mode==='group'?'分组营销点':target.mode==='single'?'单品营销点':'对比营销点'}/>
      <Segmented style="pills" value={filter} onChange={set} items={[['all','当前 '+summary.points.length],['ready','待使用 '+summary.ready],['off','已停用 '+summary.disabled],['review','待复核 '+stale.length]]}/></div>
    {rows.map(({record,point})=><PointCard key={point.id} record={record} point={point} current={filter!=='review'} onPick={onPick}/>)}
    {!rows.length&&<Empty title="该状态下暂无营销点" detail={stale.length?'可在「待复核」中查看旧版依据。':'调整筛选条件或重新研究。'}/>}
    {pager}
  </section>
  const fit=record.profile.assetFit??previousBuyerFit(record,s.assets)
  return <div className="stack">
    <div className="l1-record-select">
      <div className="wrap">
        <Select aria="历史研究版本" value={record.id} onChange={choose} options={summary.records.map((r,i)=>[r.id,(i===0?'最新 · ':'历史 · ')+stamp(r.createdAt)+' · 第 '+(summary.records.length-i)+' 版'] as const)}/>
        <Label tone={current?'green':'orange'} dot>{current?'与当前资料一致':'历史依据待复核'}</Label>
      </div>
      <small>{record.model}　技能 v{record.skillVersion}　{(record.elapsedMs/1000).toFixed(1)} 秒　{record.inputTokens+record.outputTokens} tokens</small>
    </div>
    <div className="l1-columns">
      <section className="box l1-pad l1-profile">
        <SectionHead title="AI 研究判断" aside={<Label tone="purple">待业务验证</Label>}/>
        <p className="l1-position">{record.profile.position}</p>
        <dl className="l1-facts">
          <dt>{profileLabels.audience}</dt><dd>{record.profile.audience}</dd>
          <dt>潜在资产层级</dt>
          <dd className="l1-buyer-fit">
            {fit?<><div className="wrap"><strong>{fit.tier}</strong>
              <Label tone={fit.source==='reference'?'gray':'purple'}>{fit.source==='reference'?'本地参考':'AI 假设'}</Label>
            </div>
            <p>{fit.basis}</p>
            <small>仅供判断潜在客群，无法据此推算个人净资产。</small></>:
            '该版本未记录资产层级，商品资料已变化，无法按原资料补充。'}
          </dd>
          <dt>{profileLabels.motivation}</dt><dd>{record.profile.motivation}</dd>
        </dl>
        <div className="l1-checklist">
          <SectionHead title="选购核对" aside={<Label>按商品资料计算</Label>}/>
          <p>{record.profile.comparison}</p>
          <small>{record.profile.limits}</small>
        </div>
      </section>
      <section className="box l1-pad stack">
        <SectionHead title="商品事实" aside={<Label tone="green">研究时快照</Label>}/>
        <div className="l1-evidence">{record.facts.map(f=><div key={f.code}><strong>{f.topic}</strong><p>{f.detail}</p></div>)}</div>
      </section>
    </div>
    <section className="box l1-pad stack">
      <SectionHead title="本次营销点" aside={<Label>{record.points.length}</Label>}/>
      {record.points.map(point=><PointCard key={point.id} record={record} point={point} current={current} onPick={onPick}/>)}
      {!record.points.length&&<Note>本次未发现有新依据的角度，研究档案已保存。</Note>}
    </section>
  </div>
}

function PointCard({point,record,current,onPick}:{point:SellingPoint;record:Study;current:boolean;onPick:(id:string)=>void}){
  const {state:s,confirm,act,toast}=useApp()
  const fact=record.facts.find(f=>f.code===point.ref)!
  const entries=fact.productIds.map(id=>s.assets.find(a=>a.id===id))
  const toggle=()=>{
    const label=point.disabled?'重新启用':'停用'
    confirm(label+'营销点',label+'「'+point.title+'」'+(point.disabled?'后将计入待用营销点。':'后不再计入待用，历史研究仍然保留。'),async()=>{
      await act('togglePoint',{id:record.id,updatedAt:record.updatedAt,pointId:point.id,disabled:!point.disabled})
      toast('营销点已'+label)
    })
  }
  return <article className="l1-point">
    <div className="row-between"><div className="wrap">
      <Label dot tone={!current?'orange':point.disabled?'gray':'green'}>{!current?'待复核':point.disabled?'已停用':'待使用'}</Label>
      <h3>{point.title}</h3>
    </div>
      {current&&<Button variant="text" icon={point.disabled?Play:Pause} onClick={toggle}>{point.disabled?'启用':'停用'}</Button>}
    </div>
    <div className="l1-point-fields"><div><small>潜在客户</small>{point.audience}</div><div><small>购买动机</small>{point.motivation}</div><div><small>适用场景</small>{point.scene}</div></div>
    <div className="l1-proof">
      <strong><ClipboardCheck size={15}/> 选购问题 · {fact.topic}</strong>
      <p className="l1-question">{point.idea}</p>
      <p>事实依据　{fact.detail}</p>
      <small>适用范围　{record.rule}　·　{stamp(record.createdAt)}</small>
      <details><summary>查看依据中的 {entries.length} 件商品</summary>
        <div className="wrap">{entries.map(a=>a&&<button key={a.id} type="button" className="l1-link" onClick={()=>onPick(a.id)}>{a.title} · {productCode(a.id)}<ChevronRight size={13}/></button>)}</div>
      </details>
    </div>
  </article>
}
