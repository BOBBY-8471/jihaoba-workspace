import {useState} from 'react'
import {FileSpreadsheet,UploadCloud} from 'lucide-react'
import {can,sourceLabel,yuan} from '../shared/model'
import {analyzeNumber} from '../shared/phone'
import {rentLabel} from '../shared/promotion'
import {actionable,headers} from '../shared/importProducts'
import type {ImportPreview} from '../shared/importProducts'
import {useApp,useBusy} from './context'
import {csvDownload} from './AssetForms'
import {Button,Drawer,Note,Segmented,SubmitBar} from './ui'

export function ImportProducts(){
  const {act,back,state:s,toast}=useApp(),task=useBusy()
  const [preview,set]=useState<ImportPreview>(),[tab,filter]=useState('全部'),[patch,enable]=useState(false)
  const rows=preview?.rows||[],errors=rows.filter(r=>r.error)
  const changed=rows.filter(r=>actionable(r)&&r.id)
  const selected=rows.filter(r=>actionable(r)&&(!r.id||patch))
  const display=rows.filter(r=>tab==='全部'||r.kind===tab||(tab==='需修正'&&r.error))
  const summary=['全部','新增','调价','资料变化','无变化','需修正','本次缺失'].map(name=>{
    const n=name==='全部'?rows.length:name==='本次缺失'?preview?.missing.length||0:name==='需修正'?errors.length:rows.filter(r=>r.kind===name).length
    return [name,n] as const
  }).filter(([,n])=>n>0)
  async function submit(){
    if(!selected.length||errors.length)return
    const result=await act('syncProducts',{rows:selected.map(({asset,id,updatedAt})=>({asset,id,updatedAt}))})
    toast('已导入 '+selected.length+' 件商品，更新 '+(patch?changed.length:0)+' 件'+(result.affected?'，已处理 '+result.affected+' 件关联作品':''))
    back()
  }
  return <Drawer size="large" title="批量导入商品" busy={task.busy} onSubmit={()=>task.run(submit)}
    footer={<SubmitBar {...task} label={selected.length?'确认导入 '+selected.length+' 件':'确认导入'} disabled={!selected.length||!!errors.length}/>}>
    <div className="stack l1-import">
      <div className="row-between"><strong>选择来源文件</strong><Button icon={FileSpreadsheet} variant="text" onClick={()=>csvDownload('美号网-商品导入模板',[headers,['请填写11位手机号','中国联通','浙江 · 杭州','个性号码','39','399','套餐条件示例，请替换此行']])}>下载 CSV 模板</Button></div>
      <label className="uploader">
        <UploadCloud size={20}/>{preview?preview.info.file+' · '+preview.info.sheet+'　重新选择':'选择 Excel 或 CSV 文件'}
        <input type="file" hidden accept=".xlsx,.csv" aria-label="选择商品表格" disabled={task.busy} onChange={e=>{
          const file=e.target.files?.[0];e.target.value=''
          if(!file)return
          set(undefined);filter('全部');enable(false)
          void task.run(async()=>{
            const {parseSheet}=await import('./readProducts')
            const next=await parseSheet(file,s.assets)
            set(next)
            if(next.rows.some(r=>r.error))filter('需修正')
          })
        }}/>
      </label>
      {!preview?<Note>优先读取「号码」工作表，否则读取首张表。需包含号码、归属地、分类和靓号价格，支持合并分类。缺少运营商时标记待核实，结算价不会入库。单次最多 500 件、5 MB。</Note>:<>
        <div className="l1-import-summary">
          <strong>{rows.length} 条号码记录</strong>
          <span>{rows.filter(r=>!r.asset.carrier).length} 条运营商待核实</span>
          <span>{rows.filter(r=>r.asset.tariffText).length} 条文字套餐</span>
          <span>{rows.filter(r=>r.asset.regionPending).length} 条归属地待核实</span>
        </div>
        {!!errors.length&&<Note tone="warn">发现 {errors.length} 条错误，请在源表修正后重新选择。当前没有写入任何记录。</Note>}
        {!!changed.length&&<label className="inline l1-import-opt"><input type="checkbox" checked={patch} disabled={!can(s.me,'editProduct')} onChange={e=>enable(e.target.checked)}/>
          {can(s.me,'editProduct')?'同时更新 '+changed.length+' 件已有商品，保留库存状态。变更会要求重新核对关联的未发布作品。':'当前账号无编辑权限，只能新增。'}</label>}
        <Segmented style="pills" value={tab} onChange={filter} items={summary.map(([k,n])=>[k,k+' '+n] as const)}/>
        {tab==='本次缺失'?<>
          <Note>以下在库或暂停的号码未出现在本次表格中。仅供核对，不会更改库存。</Note>
          <div className="scroll-table import-table"><table><thead><tr><th>号码</th><th>归属地</th><th>分类</th><th>标价</th><th>状态</th></tr></thead><tbody>
            {preview.missing.map(a=><tr key={a.id}><td>{a.title}</td><td>{a.region}</td><td>{a.category}</td><td>¥{yuan(a.price)}</td><td>{sourceLabel(a)}</td></tr>)}
          </tbody></table></div>
        </>:<div className="scroll-table import-table"><table><thead><tr><th>行</th><th>处理</th><th>号码与结构</th><th>归属地</th><th>运营商</th><th>分类</th><th>套餐</th><th>标价</th><th>核对信息</th></tr></thead><tbody>
          {display.map(({line,asset:a,error,kind,changes,warnings})=><tr key={line}>
            <td>{line}</td><td className={error?'red':kind==='无变化'?'muted':'positive'}>{kind}</td>
            <td>{a.title}<small>{analyzeNumber(a.title).primary}</small></td><td>{a.region}</td><td>{a.carrier||'待核实'}</td><td>{a.category}</td>
            <td>{rentLabel(a)}</td><td>{error?'—':'¥'+yuan(a.price)}</td>
            <td className={error?'red':''}>{error||changes.join('，')||(!warnings.length?'通过':'')}{!error&&warnings.length>0&&<small>{warnings.join(' · ')}</small>}</td>
          </tr>)}
        </tbody></table></div>}
        <small>整批确认只处理新增和勾选的更新。无变化、本次缺失的商品保持原状，未填的运营商、套餐和办理条件保留原值。</small>
      </>}
    </div>
  </Drawer>
}
