import { blankAsset, DAY } from '../shared/model.ts'
import {campaignCopy,signature} from './campaign.ts'
import {demoWork} from './demoData.ts'
import { buildDesign, emptyStyle, recommend, visuals } from '../shared/studio.ts'
import type { StyleItem } from '../shared/studio.ts'
import type { Store } from './database.ts'
import { products } from './demoData.ts'
import {productGoal,rotationSkill} from './productDefaults.ts'

// These are editorial examples, never inferred from the digits.
const demoGrades=['4A','4A','个性号码','4A','5A','个性号码','个性号码','8A','4A','5A','个性号码','6A','4A','个性号码','4A','个性号码']
const extra=[
  ['186****1688','4A',399,29,'广东 · 广州','中国联通'],
  ['189****1688','4A',499,39,'广东 · 广州','中国电信'],
  ['186****8888','4A',6800,129,'湖南 · 长沙','中国联通'],
  ['138****8848','个性号码',399,39,'广东 · 深圳','中国移动'],
  ['139****1314','个性号码',499,39,'广东 · 广州','中国移动'],
  ['192****6789','5A',699,49,'四川 · 成都','中国广电'],
  ['189****8848','6A',999,79,'四川 · 成都','中国电信'],
  ['156****8848','个性号码',789,49,'湖南 · 长沙','中国联通'],
  ['198****8888','7A',9300,129,'广东 · 深圳','中国移动'],
  ['192****8848','个性号码',569,29,'广东 · 广州','中国广电'],
  ['155****6789','4A',398,29,'浙江 · 杭州','中国联通'],
] as const
// name, subject, visual, file key, layouts, elements, notes, city, scene, carrier, recommended patterns
const designs:[string,string,number,string,number[],string,string,string?,string?,string?,string?][]=[
 ['广州 · 珠江新城商务风','商务',1,'glass',[8,1,12],'写字楼 天际线 商务名片','深蓝、雾灰','广州','珠江新城','','1688 8888 8848'],
 ['金色数字寓意','财富',5,'coins',[7,1,2],'金币 立体数字','暖金、琥珀','','','','1688 8888 6688 6868'],
 ['广州塔 · 日落珠江','地域',4,'canton',[4,8,12],'城市地标 日出 数字','珊瑚橙、青蓝','广州','广州塔'],
 ['移动 · 清透商品卡','品牌',13,'mobile',[16,2,9],'手机卡 渐变 纯色','蓝绿、白','','','中国移动'],
 ['广式茶楼的早晨','地域',4,'tea',[4,13,3],'早茶 手机 茶楼','奶油黄、暖橙','广州','广式茶楼'],
 ['长沙 · 湘江暮色','地域',4,'xiang',[4,8,2],'城市地标 街景 数字','暖橙、天蓝','长沙','湘江','','8888 8848'],
 ['镜头里的深圳湾','地域',10,'bay',[12,8,3],'天际线 写字楼 创业者','蓝灰、日光金','深圳','深圳湾','','8848 8888'],
 ['极简数字艺术','数字',7,'minimal',[1,7,15],'纯色 数字艺术','雾绿、象牙白','','','','顺子 回文 交叉'],
 ['联通 · 绯红号码卡','品牌',13,'unicom',[16,9,3],'手机卡 渐变 数字','绯红、白','','','中国联通'],
 ['城市里的商务名片','商务',2,'office',[5,6,12],'办公室 写字楼 商务名片','黑白、砂岩','','','','4A 5A 6A 7A 8A'],
 ['把纪念日藏进数字','情感',6,'rose',[3,12,1],'玫瑰 礼物 情侣','柔粉、奶白','','','','纪念 520 1314 情感'],
 ['看得懂的价格卡','价格',12,'budget',[9,16,2],'手机卡 纯色 数字','橙黄、米白','','','','预算 月租 价格 费用'],
 ['电信 · 蔚蓝渐变','品牌',13,'telecom',[16,6,9],'手机卡 纯色 渐变','蔚蓝、白','','','中国电信'],
 ['给你三秒记住它','互动',11,'test',[13,15,7],'数字艺术 来电界面','亮紫、柠檬黄','','','','数字 竞猜 投票 挑战 8848'],
 ['城市 · 日光时刻','商务',14,'city',[8,12,2],'天际线 写字楼 日出','暮色金、深灰'],
 ['开年有好号','节日',8,'newyear',[1,2,7],'灯笼 春节 开工','朱红、暖金','','','','春节 年末 新年 开工 节日'],
 ['广电 · 紫色信息卡','品牌',13,'broad',[16,2,9],'手机卡 纯色 数字','蓝紫、白','','','中国广电'],
 ['极夜鎏金','数字',3,'gold',[1,7,15],'纹理 数字艺术','深灰、金色','','','','四连 三连 双对 8888'],
 ['从山间出发','自然',0,'mountains',[8,3,12],'山峰 公路 日出','松绿、天蓝','成都','','','8848'],
 ['选号咨询手记','知识',0,'desk',[3,5,9],'办公室 手机 商务人士','浅灰、白','','','','选号 咨询 价格 费用'],
 ['一通电话的故事','互动',5,'social',[14,13,10],'通信场景 手机屏幕','浅蓝、陶瓷白','','','','互动 投票 数字'],
 ['海风与留白','自然',7,'ocean',[1,4,8],'海洋 日出','雾蓝、雪白'],
 ['胶片公路日记','商务',9,'road',[12,2,8],'汽车 公路 街头','枣红、浅灰'],
 ['峰顶的第一束光','自然',14,'night',[7,8,12],'雪山 日出','苍蓝、雪白'],
]
export const builtinFiles=new Set(designs.map(d=>'studio/'+d[3]+'.webp'))
export function upgradeStudio(db:Store,now=Date.now()){
  if(db.db.prepare("SELECT 1 FROM meta WHERE k='studio31'").get())return
  db.write(()=>{
    const at=now-33*DAY
    for(const [i,[title,subject,v,file,layouts,tags,palette,region='',scene='',carrier='',features='']] of designs.entries()){
      const item:StyleItem={...emptyStyle(),id:'style-'+file,creator:'system',createdAt:at-i,updatedAt:at-i,title,subject,visual:visuals[v],
        file:'studio/'+file+'.webp',layouts,elements:tags.split(' '),matches:features.split(' ').filter(Boolean),region,scene,carrier,palette,favorites:[]}
      db.put('styles',item)
    }
    const rotation=db.find('skills','skill-2')
    if(rotation?.title==='智能选品')db.put('skills',{...rotation,title:'推广轮换分析',details:rotation.version===1?rotationSkill:rotation.details})
    for(const agent of db.all('agents')){
      const goal=agent.id==='product-planner'?productGoal:
        agent.job==='video'?agent.goal.replace('分镜、剪辑与封面','口播、分镜、封面和拍摄建议'):agent.goal
      if(goal!==agent.goal)db.put('agents',{...agent,goal,output:agent.output.replace('视频成片','视频脚本、分镜'),
        instructions:agent.instructions.startsWith(agent.goal+'。')?agent.instructions.replace(agent.goal,goal):agent.instructions})
    }
    if(db.space==='demo'){
      for(const [i,[title,category]] of products.entries()){
        const a=db.find('assets','product-'+i)
        if(a&&a.title===title&&a.category===category&&a.updatedAt===a.createdAt){
          db.put('assets',{...a,state:i===15?'paused':a.state,category:demoGrades[i],carrier:a.carrier==='其他'?'其他运营商':a.carrier})
        }
      }
      const existing=new Set(db.all('assets').map(a=>a.title))
      for(const [i,[title,category,price,rent,region,carrier]] of extra.entries()){
        if(existing.has(title))continue
        db.put('assets',{...blankAsset('product'),id:'product-v31-'+i,title,category,price:price*100,rent:rent*100,region,carrier,creator:'demo-2',createdAt:at+i,updatedAt:at+i})
      }
      for(const [idx,key,days,angle] of [[2,'xiang',30,'本地生活'],[3,'bay',23,'商务联络'],[9,'canton',15,'本地生活']] as const){
        const a=db.find('assets','product-v31-'+idx)
        if(!a)continue
        const style=db.need('styles','style-'+key)
        const design=buildDesign(a,style,[a])
        const created=now-days*DAY-3600000
        const copy=campaignCopy(a,design,[a],'小红书',angle)
        const file='sample/history-'+key+'.jpg'
        const w=demoWork(0,'image','小红书','history-'+key,'demo-2',created)
        Object.assign(w,copy,{sources:[a.id],planId:'',design,angle,files:[file],cover:file,status:'published',
          assignee:'demo-1',claimedAt:created+600000,publishedAt:created+3600000,updatedAt:created+3600000,publishedBy:'demo-1',
          signature:signature(design,[a.id],'image','小红书',copy.body)})
        db.put('works',w)
        for(const [name,time,actor] of [['发起制作',w.createdAt,w.creator],['完成制作',created,'system'],['领取',w.claimedAt,w.assignee],['发布',w.publishedAt,w.publishedBy]] as const)db.log(actor,name,w.id,w.title,w.platform,time)
      }
      const styles=db.all('styles'),works=db.all('works')
      for(const a of db.all('assets')){
        if(a.state!=='active'||!/^((product|idea|insight)-[0-9]+|product-v31-[0-7])$/.test(a.id))continue
        if(a.kind!=='product'&&Number(a.id.split('-').at(-1))>=6)continue
        db.put('recommendations',{id:a.id,creator:'system',createdAt:now,updatedAt:now,round:0,styleIds:recommend(styles,a,works,now).map(m=>m.style.id)})
      }
    }
    db.db.exec("INSERT OR IGNORE INTO meta VALUES('studio31',1)")
  })
}

