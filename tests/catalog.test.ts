import {test} from 'node:test'
import assert from 'node:assert/strict'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {mkdtempSync,readFileSync,rmSync} from 'node:fs'
import {DOMParser} from '@xmldom/xmldom'
import readSheet from 'read-excel-file/node'
import {Store} from '../server/database.ts'
import {act} from '../server/service.ts'
import {createCompany} from '../server/seed.ts'
import {analyzeNumber,locationParts} from '../shared/phone.ts'
import {catalog,matchRun,priceBand,priceStats,publishedGroups} from '../shared/catalog.ts'
import {mask,blankAsset} from '../shared/model.ts'
import type {Asset} from '../shared/model.ts'
import {previewProducts,actionable,tariff} from '../shared/importProducts.ts'
import {sheetInfo} from '../src/readProducts.ts'

const file={file:'供货单.xlsx',sheet:'号码',merges:['A3:A4'],formulas:['C4']}
const header=['归类','号码','归属地','套餐资费','靓号价格','结算价']
const table=[[],header,['5A','13001288888','湖南长沙',0,100000,'不得入库'],[null,'13002388888','广东广州','保底130',49999,'不得入库']]
function isolated(t:import('node:test').TestContext){
  const folder=mkdtempSync(path.join(tmpdir(),'jhb-catalog-'))
  const db=new Store('company',folder)
  const member=createCompany(db,{name:'测试',account:'tester',password:'test-password'})
  t.after(()=>{db.close();rmSync(folder,{recursive:true,force:true,maxRetries:3})})
  const sync=(rows:unknown[])=>db.write(()=>act(db,{key:'test',member,view:'admin'},'syncProducts',{rows}))
  return {db,sync}
}
test('完整与脱敏结构分离，中间连号不抬高尾号，复合特征均可查',()=>{
  const four=analyzeNumber('13001238888'),five=analyzeNumber('13001288888'),masked=analyzeNumber('130****8888')
  assert.equal(five.primary,'五连8')
  assert.equal(analyzeNumber('11111111111').primary,'十一连1')
  assert.ok(analyzeNumber('13001118118').patterns.some(p=>p.name==='三位重复'))
  assert.ok(!analyzeNumber('13001888888').patterns.some(p=>p.name==='三位重复'))
  assert.ok(matchRun(four,'8',4,true)&&!matchRun(five,'8',4,true)&&matchRun(five,'8',4,false))
  assert.ok(!matchRun(masked,'8',4,true)&&matchRun(masked,'8',4,false))
  const middle=analyzeNumber('13555555559')
  assert.equal(middle.primary,'中间八连5')
  assert.equal(middle.length,1)
  for(const [n,hint] of [['13006668888','多段连号'],['13006666889','中间四连6'],['13001234567','顺子'],['13001987654','倒顺子'],['13001236868','交替重复'],['13001236886','对称号'],['13001236688','双对'],['13001231314','含 1314']]){
    assert.ok(analyzeNumber(n).patterns.some(p=>p.name===hint),hint)
  }
  assert.deepEqual(locationParts('广西壮族自治区南宁市'),{province:'广西',city:'南宁'})
  assert.deepEqual(locationParts('新疆喀什'),{province:'新疆',city:'喀什'})
  assert.deepEqual(locationParts('上海市'),{province:'上海',city:'上海'})
  assert.deepEqual([0,999999,1000000,4999999,5000000,10000000,50000000,100000000].map(priceBand),[0,0,1,1,2,3,4,5])
})
test('合并分类与公式来源可追溯，套餐区分文字、零、空，忽略结算价和表内指令',()=>{
  const {rows}=previewProducts(table,file,[])
  assert.ok(rows.every(r=>!r.error))
  assert.equal(rows[1].asset.origin?.category,'5A')
  assert.equal(rows[1].asset.regionPending,true)
  assert.equal(rows[0].asset.rentKnown,true)
  assert.equal(rows[1].asset.rentKnown,false)
  assert.equal(rows[1].asset.tariffText,'保底130')
  assert.equal(tariff('').rentKnown,false)
  assert.equal(tariff('599/20年').tariffText,'599/20年')
  assert.equal(tariff('139七个月').rentKnown,false)
  assert.equal(JSON.stringify(rows).includes('不得入库'),false)
  const bad=previewProducts([...table,table[2],[null,'13003488888','广东深圳','任意',123]],file,[])
  assert.deepEqual(bad.rows.map(r=>r.kind),['重复','新增','重复','需修正'])
})
test('相同首尾的完整号码独立入库，带星号的旧记录仍需人工核对',t=>{
  const {db,sync}=isolated(t)
  const first=previewProducts([[],header,table[2]],file,[])
  sync(first.rows)
  const next=previewProducts(table,file,db.all('assets'))
  assert.deepEqual(next.rows.map(r=>r.kind),['无变化','新增'])
  assert.equal(next.rows[1].warnings.some(w=>w.includes('脱敏')||w.includes('相同首尾')),false)
  sync(next.rows.filter(actionable))
  const old=db.all('assets')
  assert.equal(new Set(old.map(a=>a.title)).size,2)
  assert.equal(new Set(old.map(a=>mask(a.title))).size,1)
  const hidden={...old[0],title:mask(old[0].title)}
  assert.equal(previewProducts(table,file,[hidden]).rows.every(r=>r.warnings.some(w=>w.includes('相同首尾'))),true)
  const masked=[[],header,table[2].map((v,i)=>i===1?hidden.title:v)]
  assert.match(previewProducts(masked,file,old).rows[0].error,/脱敏号码不能/)
})
test('批量更新保持编号、库存及已核实字段，陈旧预览整体回滚，缺行无副作用',t=>{
  const {sync,db}=isolated(t)
  const input=previewProducts(table,file,[])
  sync(input.rows)
  const items=db.all('assets')
  assert.equal(previewProducts(table,file,items).rows.filter(actionable).length,0)
  const [a,b]=items
  db.put('assets',{...a,state:'out',carrier:'中国广电',carrierPending:false,description:'已核实的条件',regionPending:false})
  const next=structuredClone(table)
  next[3][4]=90000
  const diff=previewProducts(next,file,db.all('assets'))
  assert.equal(diff.rows[1].kind,'调价')
  sync(diff.rows.filter(actionable))
  const after=db.need('assets',a.id)
  assert.equal(after.state,'out')
  assert.equal(after.carrier,'中国广电')
  assert.equal(after.description,'已核实的条件')
  assert.equal(after.price,9000000)
  assert.equal(after.regionPending,false)
  assert.throws(()=>sync([{...diff.rows[0],asset:{...diff.rows[0].asset,price:15}},diff.rows[1]]),/已被更新/)
  assert.equal(db.need('assets',b.id).price,b.price)
  const sparse=previewProducts([[],header,table[3].map((c,i)=>i===0?'5A':c)],file,db.all('assets'))
  assert.deepEqual(sparse.missing.map(a=>a.id),[b.id])
  assert.equal(db.need('assets',b.id).state,'active')
})
test('动态分组仅取在库，已发布作品按当时商品快照统计一次',()=>{
  const product:Asset={...blankAsset('product'),title:'13001288888',id:'a',category:'5A',region:'湖南长沙',createdAt:0,updatedAt:0,creator:'u',price:10000000}
  const list=[product,{...product,id:'b',state:'paused' as const},{...product,id:'c',state:'out' as const}]
  const groups=catalog(list)
  assert.equal(groups.get('tail/exact/8/5')?.items.length,1)
  assert.ok(!groups.has('tail/exact/8/4'))
  assert.equal(groups.get('area/湖南/长沙')?.items.length,1)
  const works=[{status:'published' as const,publishedAt:123,sources:['a','b'],productFacts:list}]
  const history=publishedGroups(list.map(a=>({...a,region:'广东广州'})),works)
  assert.equal(history.get('area/湖南/长沙')?.length,1)
  assert.ok(!history.has('area/广东/广州'))
  const timed=publishedGroups(list,[...works,{...works[0],publishedAt:124},{...works[0],publishedAt:0},
    {...works[0],publishedAt:126},{...works[0],publishedAt:125,status:'held' as const}],125)
  assert.deepEqual(timed.get('price/'+priceBand(product.price))?.map(w=>w.publishedAt),[124,123])
})
test('实际号码表端到端验收（仅在指定测试文件时执行）',{skip:!process.env.JHB_L1_SHEET},async t=>{
  const {db,sync}=isolated(t)
  const source=readFileSync(process.env.JHB_L1_SHEET!)
  const meta=sheetInfo(source,'source.xlsx',new DOMParser())
  const raw=await readSheet(source,{sheet:meta.sheet})
  const p=previewProducts(raw,meta,[])
  assert.equal(p.rows.length,204)
  assert.equal(p.rows.filter(r=>r.error).length,0)
  sync(p.rows)
  const items=db.all('assets'),groups=catalog(items)
  assert.equal(new Set(items.map(a=>a.title)).size,204)
  assert.ok(items.every(a=>/^1\d{10}$/.test(a.title)&&a.title===String(raw[a.origin!.row-1][1]).trim()))
  assert.equal(new Set(items.map(a=>mask(a.title))).size,155)
  assert.equal(items.filter(a=>a.regionPending).length,7)
  assert.equal(items.filter(a=>a.tariffText).length,25)
  assert.equal(items.filter(a=>a.rentKnown&&a.rent===0).length,4)
  assert.equal(items.filter(a=>a.category==='个性号码'&&/(\d)\1{3,}/.test(a.title)).length,15)
  assert.deepEqual(priceStats(items),{min:880000,median:9500000,max:518000000})
  assert.deepEqual(['8A','7A','6A','5A','4A','个性号码'].map(g=>groups.get('grade/'+g)?.items.length),[6,11,38,77,28,44])
  assert.deepEqual([0,1,2,3,4,5].map(n=>groups.get('price/'+n)?.items.length),[13,47,50,73,11,10])
  assert.deepEqual(['area/湖南','area/湖南/长沙','area/湖南/衡阳','area/广东/广州','tail/series/8','tail/exact/8/4','tail/exact/8/5','carrier/unknown'].map(k=>groups.get(k)?.items.length),[77,26,18,8,23,9,10,204])
  assert.equal(groups.get('tail/exact/8/5')?.median,9749950)
  assert.equal(previewProducts(raw,meta,items).rows.filter(actionable).length,0)
})
