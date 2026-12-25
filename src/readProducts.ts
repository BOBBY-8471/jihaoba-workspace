import {strFromU8,unzipSync} from 'fflate'
import type {Asset} from '../shared/model.ts'
import {previewProducts} from '../shared/importProducts.ts'

// The values reader omits merges and formula provenance. Inspect only the selected
// sheet's addresses, never follow external links or evaluate formulas.
export function sheetInfo(input:Uint8Array,file:string,parser:DOMParser=new DOMParser()){
  let total=0
  const entries=unzipSync(input,{filter:entry=>{
    total+=entry.originalSize
    if(total>48*1024*1024)throw new Error('表格解压后过大，请精简后重试')
    return /^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|worksheets\/[^/]+\.xml)$/.test(entry.name)
  }})
  function xml(path:string){
    if(!entries[path])throw new Error('无法读取工作表，请另存为 XLSX 文件后再试')
    return parser.parseFromString(strFromU8(entries[path]),'application/xml')
  }
  const sheets=Array.from(xml('xl/workbook.xml').getElementsByTagNameNS('*','sheet'))
  const selected=sheets.find(s=>s.getAttribute('name')?.trim()==='号码')||sheets[0]
  const sheet=selected?.getAttribute('name')
  if(!sheet)throw new Error('没有可读取的工作表')
  const rel=selected.getAttribute('r:id')||selected.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships','id')
  const target=Array.from(xml('xl/_rels/workbook.xml.rels').getElementsByTagNameNS('*','Relationship')).find(r=>r.getAttribute('Id')===rel)?.getAttribute('Target')
  const doc=xml((target?.startsWith('/')?target.slice(1):'xl/'+target).replace('/./','/'))
  const merges=Array.from(doc.getElementsByTagNameNS('*','mergeCell'),m=>m.getAttribute('ref')||'')
  const formulas=Array.from(doc.getElementsByTagNameNS('*','f'),f=>f.parentElement?.getAttribute('r')||(f.parentNode as Element)?.getAttribute('r')||'')
  return {file,sheet,merges,formulas}
}

export async function parseSheet(file:File,existing:Asset[]){
  if(file.size>5*1024*1024)throw new Error('导入文件大小不能超过 5 MB')
  const input=await file.arrayBuffer()
  if(/\.xlsx$/i.test(file.name)){
    const info=sheetInfo(new Uint8Array(input),file.name)
    const {default:read}=await import('read-excel-file')
    return previewProducts(await read(input,{sheet:info.sheet}),info,existing)
  }
  if(!/\.csv$/i.test(file.name))throw new Error('仅支持 CSV 和 XLSX 文件')
  const {default:papa}=await import('papaparse')
  let content=new TextDecoder().decode(input)
  if(content.includes('\ufffd'))content=new TextDecoder('gb18030').decode(input)
  const result=papa.parse<string[]>(content)
  if(result.errors.length)throw new Error('CSV 格式不正确，请使用导入模板')
  return previewProducts(result.data,{file:file.name,sheet:'CSV',formulas:[],merges:[]},existing)
}
