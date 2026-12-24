import { createCanvas, loadImage } from '@napi-rs/canvas'
import type { SKRSContext2D as Context, Image } from '@napi-rs/canvas'
import { writeFile, unlink } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { cases, renderBrief } from './demoData.ts'
import type { Work, Asset } from '../shared/model.ts'

const W=864,H=1080
const palettes=[
  ['#124D3D','#0E251F','#DEFFCF','#5FF7AD'],
  ['#FFEEE7','#D38383','#542A42','#7D2330'],
  ['#DAEDFF','#90BFFF','#0E2C58','#234FE1'],
  ['#25252B','#100F0D','#FFE3AE','#F2C689'],
  ['#FFAE43','#FF6630','#321511','#FFFFCC'],
  ['#E5E8CA','#C0F9A8','#10342C','#1C6642'],
  ['#F7E9D0','#F6B776','#673B19','#A7481B'],
  ['#282A77','#6151CD','#F8F8FF','#ADFFDA'],
  ['#F7E1F6','#AF9DEB','#2B1654','#513087'],
  ['#DBFCF6','#8FE1DC','#143B4C','#176963'],
  ['#F2D0CC','#D699A0','#471222','#832346'],
  ['#F6DE5D','#FBB22A','#372413','#B44124'],
  ['#DCE7F7','#86C0D2','#102749','#264975'],
  ['#292B32','#0F1823','#F4EEDA','#FFD1A0'],
  ['#FFE0BC','#F7BC8B','#401E22','#7D3922'],
  ['#002F37','#037572','#FCF5D6','#8CFACD'],
  ['#DAFBDA','#C8DFB6','#0B3931','#2E7252'],
  ['#FFE5C8','#FFA99E','#562C46','#7E2F53'],
]
const photos:Record<number,number>={1:28,3:24,6:18,7:27,8:22,10:25,12:20,13:23,14:29,15:21,16:26,17:28}
const cache=new Map<string,Promise<Image>>()
function resource(key:string) {
  if(!cache.has(key))cache.set(key,loadImage(path.resolve('resources',key)))
  return cache.get(key)!
}
function rounded(c:Context,x:number,y:number,w:number,h:number,r:number,color:string){
  c.fillStyle=color;c.beginPath();c.roundRect(x,y,w,h,r);c.fill()
}
function circle(c:Context,x:number,y:number,r:number,col:string){
  c.fillStyle=col;c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill()
}
function text(c:Context,label:string,x:number,y:number,size:number,color:string,width=760,weight=700,align:'left'|'center'|'right'='center',serif=false){
  const font=serif?'"Noto Serif SC", "SimSun", serif':'"Arial","Microsoft YaHei","Noto Sans SC",sans-serif'
  const s=label.replace(/[\n\r]+/g,' ')
  c.font=weight+' '+size+'px '+font
  let fit=Math.min(1,width/Math.max(c.measureText(s).width,1))
  c.font=weight+' '+Math.max(12,fit*size)+'px '+font
  c.textBaseline='middle';c.textAlign=align;c.fillStyle=color;c.fillText(s,x,y,width)
}
function wrap(c:Context,s:string,size:number,width:number,limit:number){
  c.font='600 '+size+'px "Microsoft YaHei","Noto Sans SC",sans-serif'
  const result:string[]=[]
  for(const p of s.split('\n').filter(Boolean)){
    let current=''
    for(const ch of p) {
      if(c.measureText(current+ch).width>width){result.push(current);current=''}
      current+=ch
    }
    if(current)result.push(current)
  }
  if(result.length>limit){result[limit-1]=result[limit-1].slice(0,-1)+'…'}
  return result.slice(0,limit)
}
function star(c:Context,x:number,y:number,r:number,color:string){
  c.beginPath();c.moveTo(x,y-r);c.quadraticCurveTo(x,y,x+r,y);c.quadraticCurveTo(x,y,x,y+r);c.quadraticCurveTo(x,y,x-r,y);c.quadraticCurveTo(x,y,x,y-r);c.fillStyle=color;c.fill()
}
function label(c:Context,tag:string,col:string,page=1){
  star(c,68,73,25,col)
  text(c,'吉号吧',110,74,30,col,130,700,'left')
  text(c,'J I H A O B A',792,77,19,col,190,600,'right')
  rounded(c,61,120,742,1,0,col+'66')
  text(c,tag,61,1008,25,col,530,500,'left')
  text(c,'0'+page+'  /  02',800,1008,22,col,120,500,'right')
}
async function cover(n:number,headline:string,sub:string,tag:string,custom=false){
  const canv=createCanvas(W,H),c=canv.getContext('2d')
  const [a,b,col,accent]=palettes[n%palettes.length]
  const bg=c.createLinearGradient(0,0,W*.5,H)
  bg.addColorStop(0,a);bg.addColorStop(1,b);c.fillStyle=bg;c.fillRect(0,0,W,H)
  if(photos[n]){
    const photo=await resource(photos[n]+'.jpg')
    c.drawImage(photo,0,0,W,H)
    const gradient=c.createLinearGradient(0,0,0,H)
    const dark=[3,7,13,15].includes(n)
    gradient.addColorStop(0,a+(dark?'c7':'de'));gradient.addColorStop(.6,b+(dark?'a6':'88'));gradient.addColorStop(1,b+(dark?'88':'33'))
    c.fillStyle=gradient;c.fillRect(0,0,W,H)
  }
  if(n===0||n===5||n===2) {
    const phone=await resource('mobile.png')
    c.save()
    if(n===0){
      const halo=c.createRadialGradient(605,709,16,616,706,463)
      halo.addColorStop(0,'#74edaa');halo.addColorStop(.55,'#27c68099');halo.addColorStop(1,'#0b805e00')
      c.fillStyle=halo;c.fillRect(0,0,W,H)
      for(let i=0;i<=14;i++){
        c.strokeStyle='#A7FFD040';c.lineWidth=1.6
        c.beginPath();c.ellipse(493,730,614,119+i*13,-.51,0,Math.PI*2);c.stroke()
      }
      c.drawImage(phone,262,430,683,683)
      star(c,184,617,44,accent);star(c,252,684,14,'#FFFCF4')
      text(c,sub,63,264,51,'#EDFFF1',730,700,'left')
      text(c,headline,60,404,104,accent,753,800,'left')
    } else if(n===2 && !custom){
      for(let i=-4;i<15;i++){
        c.beginPath();c.moveTo(i*102,0);c.lineTo(i*102-286,1080);c.strokeStyle='#ffffff4D';c.stroke()
        c.beginPath();c.moveTo(0,i*102);c.lineTo(864,i*102);c.stroke()
      }
      c.shadowColor='#1242B03F';c.shadowBlur=60;c.shadowOffsetY=35
      c.drawImage(phone,306,432,644,644);c.shadowColor='transparent'
      text(c,'第一次选靓号',55,309,94,col,750,800,'left')
      text(c,'先问清这',55,442,92,col,493,800,'left')
      text(c,'3 件事',466,440,105,accent,333,900,'left')
      rounded(c,63,560,265,75,38,accent);text(c,'新手指南  ↗',194,598,32,'#FFFFFF',224)
      star(c,740,196,44,'#FFFFFF')
    }else {
      circle(c,655,805,260,accent+'28');circle(c,655,805,225,accent+'54')
      c.drawImage(phone,282,470,670,670)
      text(c,headline,62,295,124,col,734,800,'left')
      text(c,sub,62,435,59,accent,722,700,'left')
      star(c,202,675,58,col)
    }
    c.restore()
  }else if(n===4 && !custom){
    c.save();c.translate(W/2,H*.49)
    for(let j=0;j<35;j++){
      c.rotate(Math.PI*2/35)
      c.beginPath();c.moveTo(0,0);c.lineTo(0,930);c.lineTo(89,930);c.closePath();c.fillStyle='#FFE48850';c.fill()
    }
    c.restore()
    text(c,'哪组尾号更顺口？',432,240,65,col,737,800)
    for(let j=0;j<2;j++){
      c.save();c.translate(432+(j?78:-84),414+j*285);c.rotate(-.105)
      rounded(c,-272,-99,547,207,45,col);rounded(c,-276,-111,547,207,45,j?'#F8EA58':'#FFF6E3')
      text(c,j?'6868':'6688',0,1,166,col,500,900)
      c.restore()
    }
    circle(c,421,548,80,col);circle(c,421,543,74,'#F74F25')
    text(c,'VS',421,552,76,'#FFFFFF',111,900)
    star(c,158,768,58,'#FFF9BD');star(c,696,341,43,'#FFFEF1')
    text(c,'A 还是 B？  留下你的选择',432,902,36,col)
  }else if(n===1||n===10||n===17){
    circle(c,437,462,279,'#FFF5DF5F')
    text(c,headline,432,420,176,col,744,700,'center',true)
    text(c,sub,432,570,59,accent,718,700,'center',true)
    star(c,732,236,56,'#FFF9ED');star(c,139,641,32,'#FDFDFE')
    rounded(c,370,683,124,3,2,accent)
  }else if([3,7,12,13,14,15].includes(n)){
    text(c,sub,432,313,54,col,715,600,'center',true)
    text(c,headline,432,504,190,col,743,700,'center',n===3||n===13)
    rounded(c,325,669,214,2,2,col)
    star(c,432,669,25,col)
  }else{
    rounded(c,53,200,758,668,38,'#FFFFFFAD')
    circle(c,702,296,32,accent+'35');star(c,702,296,17,accent)
    text(c,'Nº '+String(n+1).padStart(2,'0'),110,297,42,accent,300,700,'left')
    text(c,headline,106,468,92,col,655,800,'left')
    text(c,sub,106,611,56,accent,656,700,'left')
    rounded(c,110,741,180,9,4,accent)
  }
  label(c,tag,col)
  return canv.toBuffer('image/jpeg',91)
}
function page(n:number,title:string,body:string,tag:string) {
  const canv=createCanvas(W,H),c=canv.getContext('2d')
  const [a,b,textColor]=palettes[n%palettes.length]
  c.fillStyle=a;c.fillRect(0,0,W,H)
  circle(c,W,0,516,b+'73')
  rounded(c,52,178,760,740,38,'#FFFDF8')
  text(c,title,111,286,49,'#162C31',644,700,'left')
  rounded(c,110,362,84,7,3,'#219D77')
  const ln=wrap(c,body,35,640,8)
  for(const [i,line] of ln.entries())text(c,line,110,439+i*56,35,'#304146',650,500,'left')
  label(c,tag,textColor,2)
  return canv.toBuffer('image/jpeg',91)
}
export async function encodeVideo(cover:string,detail:string,out:string){
  const filters=[0,1].map(i=>'['+i+':v]scale=1728:2160,zoompan=z=1+on*0.00065:x=iw/2-iw/zoom/2:y=ih/2-ih/zoom/2:d='+(i?132:72)+':s=720x900:fps=24,format=yuv420p,setsar=1[v'+i+']').join(';')
    +';[v0][v1]xfade=transition=slideleft:duration=0.5:offset=2.5,format=yuv420p[out]'
  await new Promise<void>((resolve,reject)=>{
    const ff=spawn(process.env.JHB_FFMPEG||'ffmpeg',['-loglevel','error','-nostdin','-y','-i',cover,'-i',detail,'-filter_complex_threads','2','-filter_complex',filters,'-map','[out]','-an','-c:v','libx264','-threads','3','-pix_fmt','yuv420p','-preset','veryfast','-crf','21','-movflags','+faststart',out],{windowsHide:true,stdio:['ignore','ignore','pipe']})
    let error=''
    ff.stderr.on('data',b=>{error=(error+b.toString()).slice(0,500)})
    const timer=setTimeout(()=>ff.kill(),60000)
    ff.once('error',reject)
    ff.once('close',code=>{clearTimeout(timer);if(code===0)resolve();else reject(new Error('FFmpeg '+code+' '+error))})
  })
}
export async function makeSample(n:number,folder:string) {
  const [,,title,head,sub,body,tag]=cases[n]
  const dest=path.join(folder,String(n))
  await writeFile(dest+'.jpg',await cover(n,head,sub,tag))
  await writeFile(dest+'.page.jpg',page(n,title,body,tag))
  await encodeVideo(dest+'.jpg',dest+'.page.jpg',dest+'.mp4')
}
export async function renderLocal(w:Work,assets:Asset[],dir:string) {
  const {headline,subtitle}=renderBrief(w,assets)
  const n=w.variant%palettes.length
  const key=randomUUID()
  const dest=path.join(dir,key)
  const tag=w.platform+'  /  '+w.angle
  await writeFile(dest+'.jpg',await cover(n,headline,subtitle,tag,true))
  await writeFile(dest+'.page.jpg',page(n,w.title,w.body,tag))
  if(w.format==='video'){
    try { await encodeVideo(dest+'.jpg',dest+'.page.jpg',dest+'.mp4') }
    finally { await unlink(dest+'.page.jpg').catch(()=>{}) }
  }
  return {cover:key+'.jpg', files:w.format==='video'?[key+'.mp4']:[key+'.jpg',key+'.page.jpg']}
}

