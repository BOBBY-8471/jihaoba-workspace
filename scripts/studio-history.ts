import {mkdtempSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {Store} from '../server/database.ts'
import {seedDemo} from '../server/seed.ts'
import {upgradeStudio} from '../server/styles.ts'
import {poster} from '../server/poster.ts'

const demo=new Store('demo',mkdtempSync(path.join(tmpdir(),'jhb-art-')))
try{
  seedDemo(demo)
  upgradeStudio(demo)
  for(const w of demo.all('works').filter(i=>i.id.startsWith('history-'))){
    const p=demo.need('assets',w.sources[0])
    writeFileSync(path.join('public',w.cover),await poster(w.design!,[p],demo.files))
  }
}finally{demo.close()}

