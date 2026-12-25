import {marketTaxonomy,previousCategories,updatedCategory} from '../shared/market.ts'
import type {MarketPoint} from '../shared/market.ts'
import {blockedPoint,marketContentIssue} from '../shared/customerPolicy.ts'
import {defaultKnowledge} from '../shared/enterprise.ts'
import type {Knowledge} from '../shared/enterprise.ts'
import type {Store} from './database.ts'
import {discover} from './marketEvidence.ts'
import {highValueBlocker,serviceEvidenceOnly,serviceIssue} from './marketStrategy.ts'

// Run the original score migration once. Apply the current audience policy also
// to spaces already upgraded, without rewriting jobs, quotes or favorites.
export function upgradeMarketLibrary(db:Store,now:number){
  if(!db.initialized)return
  if(!db.db.prepare("SELECT 1 FROM meta WHERE k='marketPsychology'").get())upgradePsychology(db,now)
  const saved=db.find('knowledge','research')
  const profile=saved&&updateProfile(saved)
  const archive:MarketPoint[]=[]
  for(const p of db.all('marketPoints')){
    if(blockedPoint(p))continue
    const issue=marketContentIssue(p,p.sources)
    if(issue)archive.push({...p,archived:issue,updatedAt:Math.max(now,p.updatedAt+1)})
  }
  if(!archive.length&&!profile)return
  db.write(()=>{
    if(profile)db.put('knowledge',{...profile,updatedAt:Math.max(now,profile.updatedAt+1)})
    for(const p of archive)db.put('marketPoints',p)
  })
}

// Only replace the paragraphs provided by the old template. Keep local additions.
function updateProfile(saved:Knowledge){
  const previousCustomers='终端客户包括高净值人士及企业家、大中小企业主、创业者、高收入人群、高端靓号爱好者、已有靓号的升级客户，以及有特殊数字偏好、纪念或礼赠需求的客户。'
  const partners='全国靓号同行及渠道商可能需要为客户匹配资源、寻找替代号码或核实合作条件。区分自营与代卖、同行销售与终端零售，分别分析需求。'
  const previousBusiness='美号网经营中高端手机靓号，主要服务具有较强消费能力的客户，整合全国号码资源，与各地同行和渠道商合作。工作台现阶段只研究手机号码，不涉及汽车、车牌、跨品类数字搭配及其他资产业务。'
  const oldPrinciples='保持中高端品牌调性，尊重不同预算与审美。核实稀缺性与交易条件，不虚构成交、承诺收益或保证过户，不贬低客户或制造消费羞辱。'
  const customers=saved.customers.replace(previousCustomers,defaultKnowledge.customers.split('\n')[0]).replace(partners,'').trim()||defaultKnowledge.customers
  const business=saved.business.replace(previousBusiness,defaultKnowledge.business.split('\n')[0]).replace('主要涉及同行销售和资源代卖','主要通过同行资源代卖')
  const principles=saved.principles.replace(oldPrinciples,defaultKnowledge.principles.split('\n').at(-1)!)
  if(customers!==saved.customers||business!==saved.business||principles!==saved.principles)return {...saved,customers,business,principles}
}

function upgradePsychology(db:Store,now:number){
  db.write(()=>{
    const config=db.find('marketConfig','defaults')
    if(config){
      const groups=structuredClone(marketTaxonomy)
      for(const g of config.groups){
        if(Object.hasOwn(previousCategories,g.name))continue
        const existing=groups.find(d=>d.name===g.name)
        if(existing)existing.topics=[...new Set([...existing.topics,...g.topics])]
        else groups.push(g)
      }
      db.put('marketConfig',{...config,groups,updatedAt:Math.max(config.updatedAt+1,now)})
    }
    for(const p of db.all('marketPoints')){
      if(p.discovery)continue
      const oldExample=p.origin==='演示示例'&&p.id.startsWith('market-sample-')&&p.updatedAt===p.createdAt&&!p.sources.length
      const oldService=p.origin==='AI 联网研究'&&(serviceIssue(p.title,p.topic,p.need)||serviceEvidenceOnly(p.sources))&&!highValueBlocker(p.sources)
      const updated:MarketPoint={...p,...discover(p.sources,undefined,p),category:updatedCategory(p.category,p.title+' '+p.topic),voice:'',decision:'',
        previousRatings:p.ratings,previousAdjusted:p.adjusted,ratings:[],adjusted:false,
        archived:oldExample?'旧版示例':oldService?'历史服务问题':undefined}
      db.put('marketPoints',updated)
    }
    db.db.exec("INSERT OR IGNORE INTO meta VALUES('marketPsychology',1)")
  })
}
