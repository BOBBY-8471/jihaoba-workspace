import {ensure,Problem} from './database.ts'
import {deepSeekModel,keyLabels} from './deepSeekConfig.ts'
import type {WebKeys} from './ideaWebKeys.ts'

export const setupHint='请在工作台根目录的 .env 中填写 DEEPSEEK_API_KEY，保存后重新检测。'
export function modelStatus(keys:WebKeys,allowed=true){
  const base={provider:'deepseek',model:deepSeekModel,temporaryOnly:keys.temporaryOnly}
  if(!allowed)return {...base,ok:false,web:false,temporary:false,source:'不可用',message:'已有正式空间，请在正式空间使用 DeepSeek。'}
  const {key,keySource,error}=keys.status()
  return {...base,ok:key,web:key,temporary:keySource==='memory',source:keyLabels[keySource],
    message:error||(key?'已配置 DeepSeek，来源为'+keyLabels[keySource]+'。':keys.temporaryOnly?'此预览仅使用临时连接。查看已保存的资料无需连接。':setupHint)}
}

// The API key belongs only in the Authorization header. Never put it, personal
// contact information or internal settlement terms in model context.
function clean(text:string){
  return text.replace(/(?:sk-[\w.-]{6,}|[\w.-]+@[\w.-]+\.\w+|\d{17}[\dXx]|1(?:[\s-]*\d){10})/gi,'[隐去]')
    .replace(/(?:底价|结算价?|进货价|采购价|佣金|成本价|利润|微信号)[^，。；\n]*/g,'[隐去]')
    .replace(/表内标价[\d,.]+元/g,'报价不公开')
}

export type ChatPrompt={system:string;input:unknown;format:object;instruction?:string}
export function chatMessages(call:ChatPrompt){
  const safe=JSON.stringify(call.input,(_key,value:unknown)=>typeof value==='string'?clean(value):value)
  return [
    {role:'system',content:clean(call.system)+'\n输出一个 JSON 对象，须满足以下 JSON Schema。不要把字段名写入正文。\n'+JSON.stringify(call.format)},
    {role:'user',content:safe+(call.instruction?'\n'+clean(call.instruction):'')}
  ]
}

type Answer={choices?:{message?:{content?:string}}[];usage?:{prompt_tokens?:number;completion_tokens?:number}}
const tokenCount=(value:unknown):value is number=>typeof value==='number'&&Number.isSafeInteger(value)&&value>=0
export async function chatJSON(keys:WebKeys,call:ChatPrompt&{tokens:number;temperature:number},signal:AbortSignal){
  signal.throwIfAborted()
  const key=await keys.load()
  ensure(key,setupHint,409)
  signal.throwIfAborted()
  const body=JSON.stringify({model:deepSeekModel,messages:chatMessages(call),max_tokens:call.tokens,
    response_format:{type:'json_object'},thinking:{type:'disabled'},temperature:call.temperature,stream:false})
  ensure(!body.includes(key),'请求中含有密钥，请移除后重试。',400)
  try{
    const response=await fetch('https://api.deepseek.com/chat/completions',{
      method:'POST',redirect:'error',signal:AbortSignal.any([signal,AbortSignal.timeout(100000)]),
      headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body
    })
    if(!response.ok){
      await response.body?.cancel().catch(()=>{})
      const code=response.status
      const reason=code===401||code===403?'请核实密钥和权限。':code===402?'请核实账户余额。':
        code===429?'请求过于频繁，请稍后再试。':'请稍后重试。'
      throw new Problem('DeepSeek 请求失败（HTTP '+code+'）。'+reason,code===429?429:code>=500?502:400)
    }
    const data=await response.json() as Answer
    const input=data.usage?.prompt_tokens,output=data.usage?.completion_tokens
    ensure(tokenCount(input)&&tokenCount(output),'DeepSeek 未返回有效用量，已停止以保护预算。',409)
    const content=data.choices?.[0]?.message?.content
    ensure(typeof content==='string'&&!content.includes(key),'DeepSeek 返回异常，未保存结果。',409)
    return {content,input,output}
  }catch(e){
    signal.throwIfAborted()
    if(e instanceof Problem)throw e
    throw new Problem('DeepSeek 连接失败或超时，请检查网络。',502)
  }
}
