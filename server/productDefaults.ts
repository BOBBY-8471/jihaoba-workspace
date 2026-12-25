import type {Store} from './database.ts'
import {enterpriseIntro} from '../shared/enterprise.ts'

const channelGoal='结合号型、归属地与选购场景，分析终端客户的购买偏好和同行的资源匹配需求，核实交易条件'
const channelSkill='根据真实号型和同类选择，研究商务辨识、个人审美、升级、纪念礼赠与渠道匹配。说明客户可能看重什么、如何比较、交易前要核实什么。以库存为证据，不能推断市场稀缺程度、货源归属或成交结果。套餐仅作辅助核对。'
export const productGoal='结合号型、归属地与选购场景，分析终端客户的购买偏好、升级动机和选择顾虑，核实交易条件'
export const researchSkill='根据真实号型和同类选择，研究终端买家的商务辨识、个人审美、升级与纪念礼赠需求。说明客户可能看重什么、如何比较、交易前要核实什么。以库存为证据，不能推断市场稀缺程度、货源归属或成交结果。套餐仅作辅助核对。'
export const rotationSkill='核对每个号码上次成功推广的时间和待发布作品。按北京时间计算间隔，满 21 天标红，未发布过的号码单独列出。'
const oldRotation='读取推广指数，核对近 21 天的尾号、城市、运营商覆盖及待发布情况。'
const oldGoal='根据运营商、归属地、号码、企业等级、套餐和售价匹配创作方向与风格'
const oldSkill='梳理号码的排列特点、套餐和办理条件，标记需要人工确认的信息。'
const oldInstructions=oldGoal+'。仅使用获准访问的资料。对未经核实的信息明确标注，注意号码脱敏和业务条件的准确性。'

// Change only untouched product defaults. Versioned research remains readable
// and will follow the normal review process when its skill has changed.
export function upgradeProductDefaults(db:Store,at:number){
  if(!db.initialized)return
  const skill=db.find('skills','skill-1')
  const planner=db.find('agents','product-planner')
  const rotation=db.find('skills','skill-2')
  const changeRotation=rotation?.title==='推广轮换分析'&&rotation.category==='商品策划'&&rotation.version===1&&rotation.details===oldRotation
  const changeSkill=skill?.title==='商品研究'&&skill.category==='商品策划'&&(skill.version===1&&skill.details===oldSkill||skill.details===channelSkill)
  const knownPrompt=oldInstructions.replace(oldGoal,channelGoal)
  const changePlanner=planner&&(planner.goal===oldGoal&&planner.instructions===oldInstructions||planner.goal===channelGoal||planner.instructions===knownPrompt)
  const intro=db.space==='demo'&&db.all('materials').find(m=>m.category==='企业资料'&&m.title==='吉号吧 · 对外介绍'&&
    m.description==='吉号吧提供手机靓号与车牌相关咨询，帮助客户按预算、数字偏好和实际用途筛选合适的号码。'&&
    !m.file&&m.createdAt===m.updatedAt)
  if(!changeSkill&&!changePlanner&&!changeRotation&&!intro)return
  db.write(()=>{
    if(changeRotation)db.put('skills',{...rotation,details:rotationSkill,version:rotation.version+1,updatedAt:Math.max(at,rotation.updatedAt+1)})
    if(changeSkill)db.put('skills',{...skill,details:researchSkill,version:skill.version+1,updatedAt:Math.max(at,skill.updatedAt+1)})
    if(changePlanner)db.put('agents',{...planner,goal:[oldGoal,channelGoal].includes(planner.goal)?productGoal:planner.goal,
      instructions:[oldInstructions,knownPrompt].includes(planner.instructions)?oldInstructions.replace(oldGoal,productGoal):planner.instructions,
      updatedAt:Math.max(at,planner.updatedAt+1)})
    if(intro)db.put('materials',{...intro,...enterpriseIntro,updatedAt:Math.max(at,intro.updatedAt+1)})
  })
}
