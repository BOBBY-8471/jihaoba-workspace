import {ReviewAction} from './Review'
import {Dashboard} from './Dashboard'
import {useApp} from './context'
import type {Panel} from './context'
import {Confirmation} from './ui'
import {SettingsPage, Mine,AccountSwitch,MemberForm,Profile} from './Accounts'
import {Studio,StyleForm,StyleView} from './Studio'
import {Editor} from './Editor'
import {Libraries} from './Libraries'
import {PromotionDetail} from './Recommendations'
import {AssetDetail,PlanDetail} from './Assets'
import {AssetForm,StockForm,PlanForm,ImportProducts} from './AssetForms'
import {Production,Manual} from './Production'
import {Works,StaffHome} from './Works'
import {WorkDetail,WorkForm} from './WorkDetail'
import {Agents,AgentDetail,SkillDetail} from './Agents'
import {Materials,MaterialModal,Schedules,ScheduleModal} from './Support'
import {Analytics,Help,Notifications,SearchPanel} from './Insights'
export {Login} from './Accounts'

export function Route(){
  const {page,state}=useApp()
  switch(page){
    case 'studio':return <Studio/>
    case 'home':return state.view==='admin'?<Dashboard/>:<StaffHome/>
    case 'analytics':return <Analytics/>
    case 'product':case 'idea':case 'insight':case 'marketing':return <Libraries/>
    case 'images':case 'videos':case 'library':return <Works/>
    case 'live':case 'auto':return <Schedules/>
    case 'agents':return <Agents/>
    case 'materials':return <Materials/>
    case 'settings':return <SettingsPage/>
    case 'mine':return <Mine/>
  }
}
export function Dialogs({m}:{m:Panel}){
  switch(m.type){
    case 'studio':return <Editor m={m}/>
    case 'styleEdit':return <StyleForm m={m}/>
    case 'styleView':return <StyleView id={m.id!}/>
    case 'confirm':return <Confirmation m={m}/>
    case 'asset':return <AssetDetail id={m.id!} initial={m.key}/>
    case 'score':return <PromotionDetail id={m.id!}/>
    case 'assetForm':return <AssetForm m={m}/>
    case 'stock':return <StockForm m={m}/>
    case 'import':return <ImportProducts/>
    case 'plan':return <PlanDetail id={m.id!}/>
    case 'planForm':return <PlanForm m={m}/>
    case 'reviewAction':return <ReviewAction m={m}/>
    case 'produce':return <Editor m={{...m,kind:m.kind||'product'}}/>
    case 'quick':return <Production m={m}/>
    case 'manual':return <Manual m={m}/>
    case 'work':return <WorkDetail id={m.id!}/>
    case 'publish':case 'feedback':case 'copyedit':case 'withdraw':case 'revise':return <WorkForm m={m}/>
    case 'loginAs':case 'setup':return <AccountSwitch setup={m.type==='setup'}/>
    case 'profile':return <Profile/>
    case 'member':return <MemberForm id={m.id}/>
    case 'agent':return <AgentDetail id={m.id!}/>
    case 'skill':return <SkillDetail id={m.id!}/>
    case 'material':case 'materialForm':return <MaterialModal m={m}/>
    case 'schedule':case 'scheduleForm':return <ScheduleModal m={m}/>
    case 'help':return <Help/>
    case 'search':return <SearchPanel/>
    case 'notifications':return <Notifications/>
    case 'history':return null
  }
}
