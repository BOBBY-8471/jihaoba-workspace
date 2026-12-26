import {mkdirSync,readFileSync,readdirSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {z} from 'zod'
import type {Department} from '../../shared/harness.ts'
import {ensure} from '../database.ts'
import {tool} from './task.ts'
import type {Task} from './task.ts'

export function skillFiles(department:Department){
  const base=resolve(import.meta.dirname,'../../harness/skills',department)
  return readdirSync(base,{withFileTypes:true}).filter(f=>f.isDirectory()).map(({name})=>{
    const text=readFileSync(join(base,name,'SKILL.md'),'utf8').replace(/\r\n?/g,'\n')
    const description=text.match(/^description: (.+)$/m)?.[1]
    const version=text.match(/^  version: "([\d.]+)"$/m)?.[1]
    ensure(/^[a-z0-9-]+$/.test(name)&&text.includes('name: '+name+'\n')&&description&&version,'研究技能格式无效。',500)
    return {name,description,version,text}
  })
}
export function installSkills(t:Task,dir:string){
  const files=skillFiles(t.department)
  for(const {name,text} of files){
    const folder=join(dir,'.agents','skills',name)
    mkdirSync(folder,{recursive:true})
    writeFileSync(join(folder,'SKILL.md'),text)
  }
  // Native discovery stays enabled. The MCP reader gives the model explicit
  // access to the same files without granting a shell or arbitrary file reads.
  t.tools.push(tool('read_skill','读取当前部门的原生 SKILL.md。按研究需要选用。',z.object({
    name:z.enum(files.map(f=>f.name) as [string,...string[]])
  }),({name})=>{
    const f=files.find(x=>x.name===name)!
    const label=name+' v'+f.version
    if(!t.job.run!.skills.includes(label))t.job.run!.skills.push(label)
    t.event('读取技能',label)
    return {instructions:f.text}
  }))
  return files.map(f=>f.name+' '+f.description)
}
