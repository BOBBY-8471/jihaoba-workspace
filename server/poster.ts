import {createCanvas,loadImage} from '@napi-rs/canvas'
import {writeFile,unlink} from 'node:fs/promises'
import path from 'node:path'
import type {Asset,Work} from '../shared/model.ts'
import {yuan} from '../shared/model.ts'
import {carrierColor,carriers,carrierShort,grade,rentLabel,tailOf} from '../shared/promotion.ts'
import type {Design} from '../shared/studio.ts'
import {displayedNumber} from '../shared/studio.ts'
import {uid} from './database.ts'

const pathFor=(dir:string,key:string)=>/^(studio|sample)\//.test(key)?path.resolve('public',key):path.join(dir,path.basename(key))
const palette=(s:string)=>/金|黄|暖|橙/.test(s)?'#ffce68':/红|粉/.test(s)?'#ffacba':/蓝/.test(s)?'#85d9ff':/紫/.test(s)?'#c5b5fe':'#8cf6cf'
const brand=(p:Asset)=>carrierColor[carriers.indexOf(p.carrier)]||'#425076'
export async function poster(d:Design,products:Asset[],dir:string,preview=false,page=0){
  const [u,v]=d.ratio.split(':').map(Number),width=preview?540:1080,height=Math.round(width*v/u)
  const canvas=createCanvas(width,height),c=canvas.getContext('2d')
  const W=900,H=height*W/width,scale=Math.min(1,H/920)
  c.scale(width/W,width/W)
  const p=products[0],has=(field:string)=>d.fields.includes(field)
  const multiple=products.length>1,showBrand=!!p&&has('运营商')&&d.brandMode!=='不展示'
  const tint=showBrand&&d.brandMode==='品牌配色'?brand(p):palette(d.palette)
  const l=d.layout===18?[1,3,4,8,12][d.variant%5]:d.layout
  const lines=(value:string)=>value.replace(/[\n\r]+/g,' ').trim()
  const visual=d.visual+' '+d.secondary
  function pill(x:number,y:number,w:number,h:number,col:string,r=0){
    c.fillStyle=col;c.beginPath();c.roundRect(x,y,w,h,r);c.fill()
  }
  function txt(str:string,x:number,y:number,size:number,max:number,col:string,weight=700,align:'center'|'left'|'right'='center',effect=false){
    const label=lines(str)
    if(!label)return
    c.save()
    const family=(effect&&d.effect==='艺术字体')||/港式|国潮/.test(visual)?'SimSun,serif':'Arial,"Microsoft YaHei",sans-serif'
    const bold=weight>=600?700:400
    c.font=bold+' '+Math.round(size)+'px '+family
    const fit=Math.min(size,size*max/Math.max(1,c.measureText(label).width))
    c.font=bold+' '+Math.max(1,Math.floor(fit))+'px '+family
    c.textAlign=align;c.textBaseline='middle'
    if(effect&&d.effect==='立体数字'){
      c.fillStyle='#815628'
      for(let k=9;k>0;k--)c.fillText(label,x+k*.7,y+k)
    }
    if(effect&&d.effect==='卡通数字'){
      c.strokeStyle='#392b56';c.lineWidth=fit*.09;c.lineJoin='round';c.strokeText(label,x,y,max)
    }
    if(effect&&d.effect==='金属数字'){
      const g=c.createLinearGradient(0,y-fit*.5,0,y+fit*.55)
      ;['#d19839','#fff6ca','#b17b29','#ffe4a0'].forEach((v,i)=>g.addColorStop(i/3,v));c.fillStyle=g
    }else c.fillStyle=col
    c.fillText(label,x,y);c.restore()
  }
  const bg=d.background||'studio/minimal.webp'
  const image=await loadImage(pathFor(dir,bg))
  const offset=(d.variant+page)%5
  const zoom=Math.max(W/image.width,H/image.height)*(1+.045*offset)
  c.drawImage(image,(W-image.width*zoom)*(.5+.06*offset),(H-image.height*zoom)*.5,image.width*zoom,image.height*zoom)
  const vignette=c.createLinearGradient(0,0,0,H)
  vignette.addColorStop(0,'#0b1c2a4a');vignette.addColorStop(.6,'#00102310');vignette.addColorStop(1,'#04132874')
  c.fillStyle=vignette;c.fillRect(0,0,W,H)
  const intensity=({'轻度':.7,'标准':1,'突出':1.28} as Record<string,number>)[d.emphasis]
  if(d.brandMode==='品牌配色'&&showBrand)pill(0,0,W,H,brand(p)+(['2e','65','98'][['轻度','标准','突出'].indexOf(d.emphasis)]))
  if(/黑金|电影/.test(visual))pill(0,0,W,H,'#11162570')
  if(/港式|复古/.test(visual))pill(0,0,W,H,'#a14c2038')
  if(/手绘|卡通/.test(visual)){
    c.save();c.strokeStyle='#fff3c1';c.lineWidth=6;c.lineCap='round'
    for(const [x,y] of [[97,H*.24],[800,H*.81]])for(let i=0;i<3;i++){
      c.beginPath();c.moveTo(x+Math.cos(i)*17,y+Math.sin(i)*17);c.lineTo(x+Math.cos(i)*45,y+Math.sin(i)*45);c.stroke()
    }
    c.restore()
  }
  let x=450,cy=H*.5,bw=792,bh=H*.48,light=false
  if(l===2){cy=H*.59;bh=H*.52}
  if(l===3||l===9){cy=H*.70;bh=H*.43;light=true}
  if(l===4||l===8){cy=H*.304;bh=H*.405}
  if(l===5||l===6){x=l===5?628:272;bw=472;bh=H*.68;light=true}
  if(l===7){cy=H*.5;bh=H*.61}
  if(l===12){cy=H*.66;bh=H*.425}
  if(l===13){cy=H*.422;bh=H*.492;light=true;bw=725}
  if(l===14){bh=H*.77;bw=548}
  if(l===15){bh=H*.78;bw=815}
  if(l===16){cy=H*.402;bh=H*.555;light=true}
  if(multiple){x=450;cy=.516*H;bw=815;bh=H*.70;light=true}
  if(!p){cy=l===3?.695*H:l===4?.303*H:cy;bh=Math.min(bh,H*.50)}
  const left=x-bw/2,top=cy-bh/2
  const primary=light?'#152937':'#ffffff'
  const muted=light?'#425971':'#dbecf6'
  const accent=showBrand&&d.brandMode==='品牌配色'?(light?brand(p):'#faffff'):light?'#137961':tint
  const block=light?'#fffef9f2':l===15?'#10192cee':l===8?'#0b1b32b3':'#0c2335d7'
  const radius=[13,14].includes(l)?70:l===12?3:33
  if(l===14&&!multiple)pill(left-10,top-10,bw+20,bh+20,'#f6f7ffb0',72)
  pill(left,top,bw,bh,block,radius)
  if(l===13&&!multiple){
    c.beginPath();c.moveTo(left+88,top+bh-4);c.lineTo(left+64,top+bh+45*scale);c.lineTo(left+189,top+bh-5);c.fillStyle=block;c.fill()
  }
  if(l===14&&!multiple)pill(x-57,top+16,114,14,'#00000098',8)
  if(l===12||l===16||l===9)pill(left+40,top+bh*.054,86,9*scale,accent,5)
  const cleanTitle=(value:string)=>{
    let out=value
    for(const a of products){
      if(!showBrand&&a.carrier)out=out.replaceAll(a.carrier,'').replaceAll(carrierShort(a.carrier),'')
      if(!has('归属地')&&a.region)out=out.replaceAll(a.region,'').replaceAll(a.region.split(/[ ·]+/).at(-1)!,'')
      if(!has('手机号码'))out=out.replaceAll(a.title,'').replaceAll(tailOf(a),'')
    }
    return out.trim()
  }
  const title=has('主标题')?cleanTitle(d.title):''
  const subtitle=has('副标题')?cleanTitle(d.subtitle):''
  const metadata=(a:Asset)=>[has('归属地')?a.region:'',has('号码等级')&&grade(a)!=='待确认'?grade(a):''].filter(Boolean).join('   /   ')
  const money=(a:Asset)=>[has('靓号价格')?'¥'+yuan(a.price):'',has('套餐资费')&&a.rentKnown!==false?rentLabel(a):''].filter(Boolean).join('    ·    ')
  const detail=(a:Asset)=>has('合约条件')?a.description:''
  if(multiple){
    const stacked=l===11||products.length>3
    txt(title,x,top+bh*.105,52*scale,bw-70,primary)
    const spacing=stacked?bh*.73/products.length:bw/products.length
    products.forEach((item,i)=>{
      const center=stacked?x:left+spacing*(i+.5),topRow=top+bh*.205
      const row=stacked?topRow+spacing*(i+.5):cy
      if(i)pill(stacked?left+32:left+i*spacing,stacked?row-spacing/2:topRow,stacked?bw-64:2,stacked?2:bh*.71,'#dbe4e3')
      const label=has('手机号码')?displayedNumber(item,d.number):''
      const company=showBrand?item.carrier:''
      if(stacked){
        txt(label,left+32,row,Math.min(46,spacing*.43),260,primary,700,'left')
        txt([company,metadata(item)].filter(Boolean).join(' '),left+309,row,Math.min(31,spacing*.39),212,showBrand?brand(item):primary,600,'left')
        txt(money(item),left+bw-27,row,Math.min(32,spacing*.4),247,primary,700,'right')
      }else{
        const max=spacing-35
        txt(company,center,top+bh*.30,45*scale,max,brand(item))
        txt(label,center,top+bh*.46,60*scale,max,primary,700,'center',true)
        txt(metadata(item),center,top+bh*.59,31*scale,max,muted,500)
        txt(money(item),center,top+bh*.76,45*scale,max,accent)
        txt(detail(item),center,top+bh*.869,22*scale,max,muted,500)
      }
    })
  }else if(p){
    const max=bw-74
    const num=has('手机号码')?displayedNumber(p,d.number):''
    const bigTail=num&&(l===7||d.number==='尾号突出')
    const short=bigTail?tailOf(p):num
    const full=bigTail&&num!==short?num:''
    const titleOutside=[2,12].includes(l)
    if(titleOutside){
      pill(34,H*.104,832,H*.142,'#071a2eac',20)
      txt(title,x,H*.175,71*scale,775,'#ffffff')
    }
    const lead=[metadata(p),showBrand&&d.brandMode!=='运营商标签'&&d.brandMode!=='Logo 展示'?p.carrier:''].filter(Boolean).join('   /   ')
    const header=titleOutside?'':title
    txt(lead,x,top+bh*.125,31*scale*(showBrand?intensity:1),max,muted,550)
    txt(header,x,top+bh*.27,46*scale,max,primary)
    txt(short,x,top+bh*(header?.503:.426),Math.min(bh*(l===7?.36:.31),196),max,d.effect==='普通文字'?primary:accent,850,'center',true)
    txt(full,x,top+bh*.694,36*scale,max,muted,600)
    txt(money(p),x,top+bh*.818,(l===9?58:42)*scale,max,primary)
    txt([subtitle,detail(p)].filter(Boolean).join(' · '),x,top+bh*.926,24*scale,max,muted,500)
    if(showBrand&&d.brandMode==='运营商标签'){
      const width=205*intensity*scale,h=58*scale*intensity
      pill(W-44-width,H*.056-h/2,width,h,brand(p),h/2)
      txt(p.carrier,W-44-width/2,H*.056,28*intensity*scale,width-24,'#ffffff')
    }
    if(showBrand&&d.brandMode==='Logo 展示'&&d.logo){
      const im=await loadImage(pathFor(dir,d.logo))
      const k=Math.min(190/im.width,62/im.height)*intensity*scale
      pill(W-60-im.width*k,H*.06-im.height*k/2-6,im.width*k+20,im.height*k+12,'#ffffffeb',8)
      c.drawImage(im,W-50-im.width*k,H*.06-im.height*k/2,im.width*k,im.height*k)
    }
  }else{
    const chars=[...title]
    const n=chars.length>9?Math.ceil(chars.length/2):chars.length
    const parts=[chars.slice(0,n).join(''),chars.slice(n).join('')].filter(Boolean)
    if(!title&&!subtitle)parts.push('你的创作主题')
    parts.forEach((t,i)=>txt(t,x,cy+bh*(i*.227-(parts.length===2?.17:.04)),Math.min(97,bh*.197),bw-68,i?accent:primary))
    if(title!==subtitle)txt(subtitle,x,cy+bh*.30,33*scale,bw-74,muted,500)
  }
  if(has('企业 Logo')){
    const mark=await loadImage(path.resolve('public/mark.svg'))
    pill(38,H*.055-31*scale,186*scale,62*scale,'#ffffffeb',15)
    c.drawImage(mark,48,H*.055-25*scale,50*scale,50*scale)
    txt('吉号吧',48+56*scale,H*.055,33*scale,112*scale,'#132d38',750,'left')
  }
  if(has('品牌水印'))txt('吉号吧',46,H*.948,30*scale,190,'#ffffffdb',600,'left')
  if(has('咨询引导'))txt('咨询库存与办理条件 →',W-45,H*.948,26*scale,400,'#ffffff',600,'right')
  return canvas.toBuffer('image/jpeg',preview?82:94)
}
export async function renderDesign(w:Work,assets:Asset[],dir:string){
  const design=w.design!,products=assets.filter(a=>a.kind==='product')
  const files:string[]=[]
  try{
    for(let page=0;page<(w.format==='video'?1:design.quantity);page++){
      const template=page?{...design,layout:products.length>1?11:[3,9,8,6,12,1,4,16,2,7,5][page-1]}:design
      const bytes=await poster(template,products,dir,false,page)
      const name=uid()+'.jpg'
      await writeFile(path.join(dir,name),bytes,{flag:'wx'})
      files.push(name)
    }
    return {cover:files[0],files}
  }catch(e){
    await Promise.all(files.map(name=>unlink(path.join(dir,name)).catch(()=>{})))
    throw e
  }
}

