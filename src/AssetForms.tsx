import {useState} from 'react'
import {Check, FileSpreadsheet, Search, TriangleAlert, UploadCloud, X} from 'lucide-react'
import {assetLabel, blankAsset, categories, kindName, platforms, sourceLabel, yuan} from '../shared/model'
import type {AssetInput,Kind,Asset,Plan,Format} from '../shared/model'
import {useApp,useBusy} from './context'
import type {Panel} from './context'
import {Button,Choose,Drawer,Empty,Field,Label,Note,SearchBox,Select,SubmitBar,Upload} from './ui'

import {carriers,grade,normalizeCarrier,linkedIds,rentLabel} from '../shared/promotion'
const prio=['高','中','低'] as const
function money(n:string){
  const x=n.trim().replace(/(?:\/月|每月|[,¥￥\s元])/g,'')
  if(!/^\d{1,9}(?:\.\d{1,2})?$/.test(x))throw new Error('金额请填写非负数字，最多保留两位小数')
  return Math.round(Number(x)*100)
}
function normalize(n:string){return n.toUpperCase().trim().replace(/[＊]/g,'*').replace(/[\s\-]/g,'')}
export function AssetForm({m}:{m:Panel}){
  const {state:s,back,act,toast}=useApp(),task=useBusy()
  const [old]=useState(()=>s.assets.find(a=>a.id===m.id))
  const kind=old?.kind||m.kind||'product',product=kind==='product'
  const [form,set]=useState<AssetInput>(()=>product?{...old||blankAsset(kind),carrier:normalizeCarrier(old?.carrier||''),category:old&&grade(old)!=='待确认'?old.category:''}:old||blankAsset(kind))
  const [price,setPrice]=useState(old?String(old.price/100):'')
  const [rent,setRent]=useState(old&&old.rentKnown!==false?String(old.rent/100):'')
  const [custom,showCustom]=useState(!product&&!categories[kind].includes(form.category))
  const update=(patch:Partial<AssetInput>)=>set(v=>({...v,...patch}))
  function submit(){void task.run(async()=>{
    const fields={...form}
    if(product){if(!fields.carrier)throw new Error('请选择运营商');if(!fields.category)throw new Error('请选择企业提供的号码分类');fields.price=money(price);fields.rent=rent.trim()?money(rent):0;fields.rentKnown=!!rent.trim();fields.title=normalize(fields.title)}
    await act('asset',{id:m.id,updatedAt:old?.updatedAt,fields})
    back();toast(kindName[kind]+(old?'资料已保存':'已添加'))
  })}
  return <Drawer title={(old?'编辑':'添加')+kindName[kind]} busy={task.busy} onSubmit={submit} footer={<SubmitBar {...task} label={old?'保存修改':'确认添加'}/>}>
    <div className="form-grid">
      <Field label={product?'手机号码':kind==='idea'?'创意名称':'市场发现'} required wide
        hint={product?'支持完整手机号或脱敏号码，如 188****1688。默认隐藏中间四位。':undefined}>
        <input autoFocus className="control" aria-label={product?'手机号码':'名称'} required placeholder={product?'请输入手机号码':kind==='idea'?'例如：手机号码审美大赛':'描述一个客户问题或市场现象'} value={form.title} maxLength={100} onChange={e=>update({title:e.target.value})}/>
      </Field>
      {product&&<>
        <Field label="运营商" required hint="请按核实的运营商填写，支持携号转网。"><Select aria="运营商" value={form.carrier} onChange={carrier=>update({carrier})} options={[['','请选择运营商'],...carriers]}/></Field>
        <Field label="归属地" required><input className="control" required maxLength={40} aria-label="归属地" placeholder="例如 广东 · 广州" value={form.region} onChange={e=>update({region:e.target.value})}/></Field>
      </>}
      <Field label={product?'号码分类':kindName[kind]+'分类'} required wide={product} hint={product&&old&&grade(old)==='待确认'?'原分类为「'+old.category+'」，请按企业资料确认等级。':undefined}>
        {product?<div className="choices">{categories.product.map(k=><button type="button" aria-pressed={k===form.category} key={k} className={k===form.category?'selected':''} onClick={()=>update({category:k})}>{k}</button>)}</div>:
        custom?<div className="inline"><input required className="control" maxLength={32} aria-label="自定义分类" value={form.category} placeholder="自定义分类" onChange={e=>update({category:e.target.value})}/><button type="button" className="icon-btn" onClick={()=>{showCustom(false);update({category:categories[kind][0]})}}><X size={15}/></button></div>:
        <Select value={form.category} options={[...categories[kind],'+ 自定义分类']} aria="分类" onChange={k=>{if(k.startsWith('+')){showCustom(true);update({category:''})}else update({category:k})}}/>}
      </Field>
      {product?<><Field label="套餐资费（元/月）"><input className="control" aria-label="套餐资费" type="number" min={0} max={999999999} step=".01" placeholder="暂不清楚可留空" value={rent} onChange={e=>setRent(e.target.value)}/></Field>
        <Field label="靓号价格（元）" required><input className="control" aria-label="靓号价格" type="number" min={0} max={999999999} required step=".01" placeholder="0.00" value={price} onChange={e=>setPrice(e.target.value)}/></Field>
      </>:<>
        {kind==='insight'&&<Field label="营销价值"><Select aria="营销价值" value={form.value} onChange={value=>update({value})} options={prio}/></Field>}
        <Field label="适合形式" wide={kind==='insight'}><Choose items={['图文','视频']} selected={form.formats.map(f=>f==='image'?'图文':'视频')} onChange={v=>update({formats:v.map(f=>f==='图文'?'image':'video')})}/></Field>
        <Field label={kind==='insight'?'情报来源':'灵感来源'} wide><input aria-label="来源" className="control" value={form.source} onChange={e=>update({source:e.target.value})} maxLength={500} placeholder="可填写平台、公开链接或内部反馈渠道"/></Field>
        {kind==='insight'&&<Field label="研究依据" wide><textarea aria-label="研究依据" rows={3} maxLength={2000} value={form.evidence} onChange={e=>update({evidence:e.target.value})} placeholder="记录咨询内容、观察依据与核实情况，请先脱敏"/></Field>}
      </>}
      <Field label={product?'套餐与办理条件':kind==='idea'?'创意内容':'分析结论'} wide>
        <textarea value={form.description} maxLength={4000} aria-label="资料说明" rows={3} onChange={e=>update({description:e.target.value})} placeholder={product?'填写月租、低消、预存话费、合约期限等':'记录细节、可用场景和你的想法'}/>
      </Field>
      {product?<Field label="商品图片" wide hint="支持 JPG、PNG、WebP，单张最大 12 MB"><Upload scope="asset" value={form.photo} onChange={photo=>update({photo})} title="上传商品图片"/></Field>:
        <Field label="建议选题" wide><input className="control" aria-label="建议选题" value={form.topic} maxLength={240} onChange={e=>update({topic:e.target.value})} placeholder="可以从哪个角度制作内容？"/></Field>}
    </div>
  </Drawer>
}

export function StockForm({m}:{m:Panel}){
  const {state:s,act,toast,back}=useApp(),task=useBusy()
  const rows=s.assets.filter(a=>m.ids?.includes(a.id))
  const out=m.key==='out'
  const product=m.kind==='product'
  const verb=out?(product?'出库':'归档'):m.key==='paused'?'暂停推广':product?(rows.some(a=>a.state==='out')?'恢复入库':'恢复推广'):'恢复使用'
  const affected=s.works.filter(w=>w.status!=='published'&&w.status!=='invalid'&&linkedIds(w).some(x=>m.ids?.includes(x)))
  function submit(){void task.run(async()=>{
    const r=await act('stock',{ids:m.ids,state:m.key})
    await m.onConfirm?.();back();toast('已'+verb+(r.affected?'，'+r.affected+' 件未发布作品已处理':''))
  })}
  return <Drawer title={'确认'+verb} size="small" onSubmit={submit} busy={task.busy} footer={<SubmitBar {...task} label={'确认'+verb} danger={out}/>}>
    <div className="stack"><p>将对 {rows.length} 条{kindName[m.kind||'product']}记录执行{verb}操作。</p>
      <div className="wrap">{rows.slice(0,5).map(a=><Label key={a.id}>{assetLabel(a)}</Label>)}{rows.length>5&&'…'}</div>
      {out?<Note tone="warn">将停止新的推广，{affected.length} 件关联的未发布作品会停止分发。单商品作品失效，对比作品需重新核对，已领取的员工会收到提醒。已发布的记录将保留。</Note>:
        <Note>{m.key==='paused'?'暂停后不能发起新制作，已生成的作品可以继续使用。如需一并停止发布，请使用出库。':'恢复后可以再次发起制作。之前失效的作品不会自动恢复。'}</Note>}
    </div>
  </Drawer>
}

export function SourcePicker({kind,selected,onChange,allowInactive=false}:{kind:Kind;selected:string[];onChange:(v:string[])=>void;allowInactive?:boolean}){
  const {state:s}=useApp()
  const [q,set]=useState('')
  const list=s.assets.filter(a=>a.kind===kind&&(allowInactive||a.state==='active'))
  const matches=list.filter(a=>[a.title,a.region,a.carrier,a.category,a.source].join(' ').toLowerCase().includes(q.trim().toLowerCase()))
  const multi=kind==='product'
  function choose(id:string){onChange(selected.includes(id)?selected.filter(x=>x!==id):multi?[...selected,id]:[id])}
  return <div className="source-picker">
    <SearchBox placeholder={'搜索'+kindName[kind]+(multi?'号码、归属地':'名称、分类')} value={q} onChange={set}/>
    <div className="source-list">
      {matches.map(a=><button type="button" key={a.id} aria-pressed={selected.includes(a.id)} className={'source-row '+(selected.includes(a.id)?'chosen':'')} onClick={()=>choose(a.id)} disabled={multi&&selected.length>=20&&!selected.includes(a.id)}>
        <i className={multi?'multi':''}>{selected.includes(a.id)&&<Check size={12}/>}</i>
        <span className="grow ellipsis">{a.title}{multi&&<small>　{a.region} {a.carrier}</small>}</span><small>{multi?grade(a):a.category}</small>{multi&&<b>¥{yuan(a.price)}</b>}
      </button>)}
      {!matches.length&&<p className="picker-empty">{q?'没有匹配的记录':'暂无可选资料，请先到'+kindName[kind]+'库添加记录。'}</p>}
    </div>
    {!!selected.length&&<div className="selection-tags">{list.filter(a=>selected.includes(a.id)).map(a=><button type="button" key={a.id} onClick={()=>choose(a.id)}>{assetLabel(a)}<X size={12}/></button>)}</div>}
  </div>
}
export function PlanForm({m}:{m:Panel}){
  const {state:s,back,act,toast}=useApp(),task=useBusy()
  const [old]=useState(()=>s.plans.find(p=>p.id===m.id))
  const [p,set]=useState<Omit<Plan,'id'|'createdAt'|'updatedAt'|'creator'>>(old||{kind:m.kind||'product',sources:m.ids||[],title:'',basis:'',audience:'',strategy:'',platforms:[],priority:'中'})
  const update=(values:Partial<typeof p>)=>set(v=>({...v,...values}))
  return <Drawer title={old?'编辑营销方案':'新增营销方案'} busy={task.busy} footer={<SubmitBar {...task} disabled={!p.sources.length}/>} onSubmit={()=>task.run(async()=>{
    await act('plan',{id:m.id,fields:p,updatedAt:old?.updatedAt});back();toast('营销方案已保存')
  })}>
    <div className="stack">
      <Field label="营销主题" required><input autoFocus className="control" aria-label="营销主题" required maxLength={120} value={p.title} onChange={e=>update({title:e.target.value})}/></Field>
      <Field label={'关联'+kindName[p.kind]} required><SourcePicker kind={p.kind} selected={p.sources} onChange={sources=>update({sources})}/></Field>
      <Field label="营销依据"><textarea aria-label="营销依据" value={p.basis} maxLength={2000} onChange={e=>update({basis:e.target.value})}/></Field>
      <div className="form-grid"><Field label="目标客户"><input className="control" aria-label="目标客户" maxLength={500} value={p.audience} onChange={e=>update({audience:e.target.value})}/></Field>
        <Field label="优先级"><Select value={p.priority} aria="优先级" options={prio} onChange={priority=>update({priority})}/></Field></div>
      <Field label="营销思路" required><textarea aria-label="营销思路" maxLength={4000} required rows={4} value={p.strategy} onChange={e=>update({strategy:e.target.value})}/></Field>
      <Field label="推荐平台"><Choose items={[...new Set([...platforms.image,...platforms.video])].filter(v=>v!=='闲鱼'||p.kind==='product')} selected={p.platforms} onChange={platforms=>update({platforms})}/></Field>
    </div>
  </Drawer>
}


const headers=['手机号码','运营商','归属地','号码分类','套餐资费','靓号价格','套餐条件']
export function csvDownload(name:string,rows:readonly (readonly unknown[])[]) {
  const content=rows.map(cols=>cols.map(v=>{
    const raw=String(v??'')
    const str=/^[=+\-@\t\r]/.test(raw)?"'"+raw:raw
    return '"'+str.replaceAll('"','""')+'"'
  }).join(',')).join('\r\n')
  const url=URL.createObjectURL(new Blob(['\ufeff'+content],{type:'text/csv;charset=utf-8'}))
  const link=document.createElement('a');link.href=url;link.download=name+'.csv';link.click()
  setTimeout(()=>URL.revokeObjectURL(url),800)
}
export async function parseSheet(file:File,existing:string[]){
  if(file.size>5*1024*1024)throw new Error('导入文件大小不能超过 5 MB')
  let table:unknown[][]
  if(file.name.toLowerCase().endsWith('.xlsx')){
    const read=(await import('read-excel-file')).default
    table=await read(file)
  }else if(file.name.toLowerCase().endsWith('.csv')){
    const {default:papa}=await import('papaparse')
    const bytes=await file.arrayBuffer()
    let content=new TextDecoder().decode(bytes)
    if(content.includes('\ufffd'))content=new TextDecoder('gb18030').decode(bytes)
    const result=papa.parse<unknown[]>(content,{skipEmptyLines:'greedy'})
    if(result.errors.length)throw new Error('CSV 格式不正确，请使用导入模板')
    table=result.data
  }else throw new Error('仅支持 CSV 和 XLSX 文件')
  if(table.length<2)throw new Error('文件中没有数据，请在表头下填写商品')
  if(table.length>501)throw new Error('一次最多导入 500 件商品，请拆分文件')
  const aliases:Record<string,string>={手机号:'手机号码',商品号码:'手机号码',号码:'手机号码',号型:'号码分类',分类:'号码分类',号码等级:'号码分类',等级:'号码分类',月租:'套餐资费',套餐:'套餐资费',售价:'靓号价格',价格:'靓号价格',运营商品牌:'运营商',合约条件:'套餐条件'}
  const columns=table[0].map(v=>{
    const name=String(v??'').trim().replace(/[（(]元(?:\/月)?[）)]|\/月|\s/g,'')
    return aliases[name]||name
  })
  const missing=headers.filter(v=>!['套餐条件','套餐资费'].includes(v)&&!columns.includes(v))
  if(headers.some(v=>columns.filter(k=>k===v).length>1))throw new Error('表头包含重复列，请检查导入文件。')
  if(missing.length)throw new Error('缺少列：'+missing.join('、')+'。请检查第一行表头。')
  const seen=new Set(existing.map(normalize))
  return table.slice(1).map((row,i)=>{
    const vals=headers.map(h=>String(row[columns.indexOf(h)]??'').trim())
    const [title,carrier,region,rawCategory,rent,price,description]=vals
    const category=rawCategory.toUpperCase().replace(/(级号码|级)$/,'').replace(/^个性$/,'个性号码')
    const asset={...blankAsset('product'),title:normalize(title),category,region,carrier:normalizeCarrier(carrier),description,rentKnown:!!rent}
    let error=''
    try{
      if(!/^(?:1\d{2}(?:\d{4}|\*{4})\d{4}|[\u4e00-\u9fa5][A-Z][·]?[A-Z0-9*]{5,6})$/.test(asset.title))throw new Error('号码格式有误')
      if(seen.has(asset.title))throw new Error('号码重复')
      if(!carriers.includes(asset.carrier))throw new Error('请核实运营商')
      if(!region)throw new Error('缺少归属地')
      if(!categories.product.includes(category))throw new Error('分类须为 4A～8A 或个性号码')
      asset.price=money(price);asset.rent=rent?money(rent):0
      if(category.length>32||region.length>40||carrier.length>24||description.length>4000)throw new Error('字段超出长度限制')
      seen.add(asset.title)
    }catch(e){error=e instanceof Error?e.message:'数据有误'}
    return {asset,error,line:i+2}
  })
}
export function ImportProducts(){
  const {state:s,act,toast,back}=useApp(),task=useBusy()
  const [rows,setRows]=useState<Awaited<ReturnType<typeof parseSheet>>>([])
  const [file,setFile]=useState('')
  const errors=rows.filter(r=>r.error)
  return <Drawer size="large" busy={task.busy} title="批量导入商品" onSubmit={()=>task.run(async()=>{
    await act('import',{rows:rows.map(r=>r.asset)});toast('已导入 '+rows.length+' 件商品');back()
  })} footer={<SubmitBar {...task} label={'确认导入'+(rows.length?' '+rows.length+' 件':'')} disabled={!rows.length||!!errors.length}/>}>
    <div className="stack">
      <div className="row-between"><strong>1. 按模板整理商品资料</strong><Button variant="text" icon={FileSpreadsheet} onClick={()=>csvDownload('吉号吧-商品导入模板',[headers,['186****5678','中国联通','浙江 · 杭州','个性号码','39','399','套餐条件示例，请替换此行']])}>下载 CSV 模板</Button></div>
      <Note>请填写手机号码、运营商、归属地、号码分类和靓号价格。分类为 4A～8A 或个性号码，套餐资费及条件可留空。运营商以企业资料为准。Excel 请在第一张表中填写，号码列建议设置为文本。</Note>
      <strong>2. 上传文件并预览</strong>
      <label className="uploader import-pick"><UploadCloud size={24}/>{file||'选择 CSV 或 XLSX 文件'}<small>单次最多 500 件，5 MB 以内</small>
        <input type="file" hidden accept=".csv,.xlsx" disabled={task.busy} onChange={e=>{
          const f=e.target.files?.[0];e.target.value=''
          if(!f)return
          setFile(f.name);setRows([]);void task.run(async()=>{setRows(await parseSheet(f,s.assets.filter(a=>a.kind==='product').map(a=>a.title)))})
        }}/>
      </label>
      {!!rows.length&&<>
        <Note tone={errors.length?'warn':'green'}>{errors.length?'有 '+errors.length+' 行需要修正，请在原表中修改后重新上传。当前不会写入任何记录。':'已通过检查，共 '+rows.length+' 件商品。导入后状态为在库。'}</Note>
        <div className="scroll-table import-table"><table><thead><tr><th>行</th><th>号码</th><th>运营商</th><th>归属地</th><th>分类</th><th>套餐资费</th><th>靓号价格</th><th>校验</th></tr></thead><tbody>{rows.map(({asset:a,error,line})=><tr key={line}><td>{line}</td><td>{a.title||'—'}</td><td>{a.carrier}</td><td>{a.region}</td><td>{a.category}</td><td>{rentLabel(a)}</td><td>{yuan(a.price)}</td><td className={error?'red':'positive'}>{error||'通过'}</td></tr>)}</tbody></table></div>
      </>}
    </div>
  </Drawer>
}

