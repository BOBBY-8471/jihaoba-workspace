import { mkdir } from 'node:fs/promises'
import { makeSample } from '../server/media.ts'
import { cases } from '../server/demoData.ts'
await mkdir('public/sample',{recursive:true})
for(let i=0;i<cases.length;i++){
  await makeSample(i,'public/sample')
  console.log('已渲染',i+1,'/',cases.length)
}

