import {existsSync} from 'node:fs'
import {ensure,Problem} from '../database.ts'

// Only public pages on explicitly approved domains. Never attach to a personal
// browser, import cookies, solve challenges, or execute form submissions.
export function browserAccess(env:NodeJS.ProcessEnv){
  const domains=new Set((env.JHB_BROWSER_HOSTS||'').toLowerCase().split(',').map(x=>x.trim())
    .filter(x=>/^(?:[a-z0-9-]+\.)+[a-z]{2,}$/.test(x)&&!/\.(?:local|internal|localhost|lan|home|test|invalid)$/.test(x)))
  const path=env.JHB_BROWSER_PATH
  const enabled=!!(domains.size&&path&&existsSync(path))
  const accepts=(raw:string)=>{
    try{
      const u=new URL(raw)
      return enabled&&u.protocol==='https:'&&!u.port&&!u.username&&!u.password&&domains.has(u.hostname)
    }catch{return false}
  }
  async function read(url:string,signal:AbortSignal){
    signal.throwIfAborted()
    ensure(accepts(url),'浏览器未授权此站点。',403)
    const {chromium}=await import('playwright-core')
    signal.throwIfAborted()
    const env:Record<string,string>={}
    for(const key of ['PATH','HOME','USERPROFILE','LOCALAPPDATA','APPDATA','TEMP','TMP','SystemRoot','WINDIR','LANG']){
      if(process.env[key])env[key]=process.env[key]!
    }
    const browser=await chromium.launch({executablePath:path,headless:true,chromiumSandbox:true,timeout:10000,env})
    const stop=()=>{void browser.close().catch(()=>{})}
    signal.addEventListener('abort',stop,{once:true})
    try{
      signal.throwIfAborted()
      const context=await browser.newContext({acceptDownloads:false,serviceWorkers:'block',permissions:[]})
      await context.route('**/*',async route=>{
        const request=route.request()
        const allowed=request.method()==='GET'&&accepts(request.url())&&
          ['document','script','stylesheet','xhr','fetch'].includes(request.resourceType())
        if(!allowed||signal.aborted)return route.abort().catch(()=>{})
        // The browser can follow redirects before a second route handler runs.
        // Fetch a single hop only, then return a non-redirecting response.
        try{
          const response=await route.fetch({maxRedirects:0,timeout:12000})
          try{
            if(response.status()>=300&&response.status()<400||signal.aborted)await route.abort()
            else await route.fulfill({response})
          }finally{await response.dispose()}
        }catch{await route.abort().catch(()=>{})}
      })
      await context.routeWebSocket('**/*',socket=>socket.close())
      const page=await context.newPage()
      const response=await page.goto(url,{waitUntil:'domcontentloaded',timeout:18000})
      ensure(response?.ok()&&page.url()===url,'页面不可公开访问或发生跳转，请另选来源。')
      const text=await page.locator('body').innerText({timeout:4000})
      ensure(page.url()===url&&!/验证码|访问受限|登录后查看|安全验证|扫码登录|access denied|captcha/i.test(text),'页面要求登录或验证，已停止读取。')
      return text.slice(0,100000)
    }catch(e){
      signal.throwIfAborted()
      throw e instanceof Problem?e:new Problem('浏览器无法读取该授权页面。')
    }finally{
      signal.removeEventListener('abort',stop)
      await browser.close().catch(()=>{})
    }
  }
  return {enabled,accepts,read}
}
