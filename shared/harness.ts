import type {Base} from './model.ts'
import type {IdeaTrace,JobStatus,IdeaRequest} from './creative.ts'
import type {ResearchTarget} from './research.ts'

export const departments={product:'企业商品部',idea:'营销创意部',market:'市场需求部'} as const
export type Department=keyof typeof departments
export const connections={
  flash:'DeepSeek Flash',pro:'DeepSeek Pro',chatgpt:'GPT 订阅',openai:'OpenAI 官方 API',relay:'兼容中转 API'
} as const
export type Connection=keyof typeof connections
export const deepSeekProfile=(profile:Connection)=>profile==='flash'||profile==='pro'
export type Depth=IdeaRequest['depth']
export type Choice={profile:Connection;depth:Depth;budget:number}
export type Execution={profile:Connection;signature:string}
export type HarnessSettings={
  id:'codex';updatedAt:number;concurrency:number
  defaults:Record<Department,Choice>
}
export const defaultSettings:HarnessSettings={
  id:'codex',updatedAt:0,concurrency:1,
  defaults:{
    product:{profile:'flash',depth:'标准',budget:1},
    idea:{profile:'flash',depth:'标准',budget:1},
    market:{profile:'flash',depth:'标准',budget:1}
  }
}
export const runLimits={
  快速:{minutes:8,calls:12,tools:26,output:4096},
  标准:{minutes:15,calls:28,tools:56,output:8192},
  深度:{minutes:25,calls:50,tools:110,output:12288}
} as const
export type ProfileStatus=Execution & {
  model:string;ready:boolean;message:string;inputRate:number;outputRate:number
}
export type HarnessStatus={
  cli:string;available:boolean;web:boolean;browser:boolean;allowed:boolean
  profiles:Record<Connection,ProfileStatus>
  skills:Record<Department,{name:string;version:string;description:string}[]>
}
export type RunInfo={
  engine:'Codex CLI';profile:Connection;calls:number;toolCalls:number;skills:string[];summary?:string
  reserved?:number;usageEstimated?:boolean
}
export type Usage={
  inputTokens:number;outputTokens:number;searches:number;reads:number;estimate:number;modelCost:number
}
export type ProductJob=Base & Usage & {
  request:Choice & {target:ResearchTarget;execution:Execution}
  name:string;model:string;run:RunInfo;status:JobStatus;step:string;error:string
  startedAt:number;endedAt:number;studyId?:string;count?:number;previousId?:string
  targetRevision:string;scheduledDay?:string
  trace:Pick<IdeaTrace,'events'|'skipped'>
}
export type ProductSchedule=Base & {
  id:'daily';enabled:boolean;time:string;request:ProductJob['request'];name:string;targetRevision:string
  paidAt:number;lastAt:number;lastJob:string;pausedReason:string
}
export const emptyUsage=():Usage=>({inputTokens:0,outputTokens:0,searches:0,reads:0,estimate:0,modelCost:0})
export const newRun=(profile:Connection):RunInfo=>({engine:'Codex CLI',profile,calls:0,toolCalls:0,skills:[]})
