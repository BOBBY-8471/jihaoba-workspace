import { DAY, dayKey, defaultGrants, platforms, assetLabel } from '../shared/model.ts'
import type { Member, Role, Format } from '../shared/model.ts'
import { Store, uid } from './database.ts'
import { setupTeam } from './organization.ts'
import {enterpriseIntro} from '../shared/enterprise.ts'
import { cases, demoAssets, demoWork } from './demoData.ts'

export const demoIdentities=[
  ['谢先生','admin','8',['管理员']],
  ['林小满','xiaoman','3',['员工','销售']],
  ['陈浩','chenhao','4',['运营']],
  ['许安然','anran','5',['主播','销售']],
  ['周明','zhouming','1',['销售']],
  ['苏晴','suqing','13',['员工']],
] satisfies [string,string,string,Role[]][]

export function createCompany(db:Store,fields:{account:string;name:string;password:string}){
  return db.write(()=>{
    const now=Date.now()
    const admin:Member={id:uid(),name:fields.name,photo:'',account:fields.account,enabled:true,roles:['管理员'],grants:defaultGrants.管理员,createdAt:now,updatedAt:now}
    db.saveMember(admin,fields.password)
    setupTeam(db,admin.id,now)
    db.log(admin.id,'初始化',admin.id,'启用正式空间')
    return admin
  })
}
export function seedDemo(db:Store,now=Date.now()){
  const today=Date.parse(dayKey(now)+'T00:00:00+08:00')
  const init=today-40*DAY
  db.write(()=>{
    const members=demoIdentities.map(([name,account,photo,roles],i)=>{
      const m:Member={id:'demo-'+i,name,account,photo,enabled:true,roles,grants:[...new Set(roles.flatMap(r=>defaultGrants[r]))],createdAt:init,updatedAt:init}
      db.saveMember(m)
      return m
    })
    const admin=members[0].id
    setupTeam(db,admin,init)
    const assets=demoAssets(init+8*DAY)
    for(const a of [...assets].reverse())db.put('assets',a)
    for(let i=cases.length-1;i>=0;i--){
      const [kind,idx,title,,,body]=cases[i]
      const sources=idx.map(x=>kind+'-'+x)
      const src=assets.filter(a=>sources.includes(a.id))
      const at=init+9*DAY-i*60000
      db.put('plans',{id:'plan-'+i,title,kind,sources,createdAt:at,updatedAt:at,creator:'demo-2',
        basis:src.map(a=>assetLabel(a)+' · '+a.description).join('\n'),
        audience:kind==='product'?'重视数字排列和实际使用成本的选号客户':kind==='idea'?'喜欢数字趣味互动的用户':'在办理前希望了解业务细节的客户',
        strategy:body,priority:i%4===3?'中':'高',platforms:kind==='product'?['小红书','抖音','闲鱼']:['小红书','抖音','视频号']
      })
    }
    const imageCounts=[7,8,5,9,8,11,9,12,20,14,23,17,19,26]
    const videoCounts=[2,3,3,2,5,4,5,6,9,5,12,8,10,14]
    let total=0
    for(let d=0;d<imageCounts.length;d++){
      const ago=imageCounts.length-1-d
      const base=today-ago*DAY
      const num=imageCounts[d]+videoCounts[d]
      const end=ago?21.5*3600000:Math.max(0,now-base-120000)
      const start=Math.min(8.3*3600000,end*.47)
      const slots:Format[]=Array.from({length:num},(_,k)=>k<videoCounts[d]?'video':'image')
      for(let j=num-1;j>0;j--){const k=(j*13+d*29+53)%(j+1);[slots[j],slots[k]]=[slots[k],slots[j]]}
      if(!ago){
        for(const [k,t] of (['image','video','image','video','image','image','video','image'] as Format[]).entries()){
          const j=slots.indexOf(t);[slots[j],slots[num-1-k]]=[slots[num-1-k],slots[j]]
        }
      }
      for(let j=0;j<num;j++){
        const rank=num-j-1
        const sample=!ago&&rank<cases.length?rank:(total*7+d*5+4)%cases.length
        const type=slots[j]
        const options=platforms[type].filter(s=>s!=='闲鱼'||cases[sample][0]==='product')
        const platform=(!ago&&rank<8)?['小红书','抖音','小红书','视频号','抖音','闲鱼','小红书','朋友圈'][rank]:options[(j+d*2)%options.length]
        const creator=members[(total*5+d+2)%members.length].id
        const at=Math.floor(base+start+(end-start)*((j+.7)/num))
        const w=demoWork(sample,type,platform,'sample-'+(++total),creator,at)
        db.log(creator,'发起制作',w.id,w.title,w.platform,w.createdAt)
        db.log('system','完成制作',w.id,w.title,w.platform,at)
        const taken=ago>=3||(ago===2?rank%6!==1:ago===1?rank%3!==2:rank>=7&&rank%5!==0)
        const published=ago>=4||ago===3&&rank!==0||ago===2&&rank%8!==0||ago===1&&rank%4!==1||ago===0&&rank>=12&&rank%3!==0
        if(taken){
          const person=members[!ago&&rank===7?1:(total*5+2*d+1)%members.length]
          w.assignee=person.id
          const rollover=[3,6,2,5,4,9,5,10,8,6,12,5,3,0][d]
          const delayed=rank<rollover&&ago>0&&!(ago===3&&rank===0)
          w.claimedAt=w.updatedAt=delayed?Math.min(now,base+DAY+(8.4+rank*.2)*3600000):at+Math.min(600000,Math.floor((end+base-at)*.32))
          w.status='held'
          db.log(person.id,'领取',w.id,w.title,w.platform,w.claimedAt)
          if(published){
            w.status='published'
            w.publishedBy=person.id
            w.publishedAt=w.updatedAt=w.claimedAt+Math.min(1680000,Math.floor(((delayed?now:end+base)-w.claimedAt)*.52))
            w.channelAccount=person.name+' · '+platform
            if(ago>=1)w.feedback={views:190+total*787%5532,likes:total*17%124,inquiries:total*3%16,deals:total%3,memo:''}
            db.log(person.id,'发布',w.id,w.title,w.platform,w.publishedAt)
          }
        }
        db.put('works',w)
      }
    }
    for(const [title,category,description] of [
      [enterpriseIntro.title,'企业资料',enterpriseIntro.description],
      ['号码展示与隐私规范','品牌资产','公开展示手机号时遮挡中间四位。不在文案中展示客户证件、联系方式和未脱敏的办理截图。'],
      ['选号咨询常见问题','业务知识','先问清预算、偏好号型和归属地，再逐项核实售价、月租、预存和合约期限。实际条件以办理时的协议为准。'],
      ['如何介绍一组容易记住的数字','文案素材','先让读者用自己的方式读一遍，再拆出重复或对称的结构，最后邀请对方说说什么样的读法最顺口。'],
    ]){
      db.put('materials',{id:uid(),title,category,description,file:'',filename:'',creator:admin,createdAt:init,updatedAt:init})
    }
    db.put('schedules',{id:uid(),creator:admin,type:'live',title:'周末精品号码专场',platform:'抖音',at:dayKey(today+2*DAY)+'T20:00',duration:120,hostId:'demo-3',description:'按预算分组展示顺子号和双对号，开播前人工复核库存和办理条件。',target:'',createdAt:init,updatedAt:init})
    db.notify(admin,'欢迎使用吉号吧工作台','当前为演示空间，数据均为示例。可在系统设置中创建独立的正式空间。','settings',now-180000)
    const latest=db.all('works').find(w=>w.status==='open')
    if(latest)db.notify('demo-1','有新作品可以领取',latest.title,latest.id,latest.generatedAt)
  })
}

