// Rebuild the original backgrounds for the local style space. No network or data directory needed.
import {createCanvas,loadImage} from '@napi-rs/canvas'
import {mkdirSync,writeFileSync} from 'node:fs'
const W=900,H=1200,canvas=createCanvas(W,H),c=canvas.getContext('2d')
mkdirSync('public/studio',{recursive:true})
let seed=513
const random=()=>((seed=seed*16807%2147483647)-1)/2147483646
function fill(col){c.fillStyle=col;c.fill()}
function rect(x,y,w,h,col,r=0){c.beginPath();c.roundRect(x,y,w,h,r);fill(col)}
function oval(x,y,w,h,col){c.beginPath();c.ellipse(x,y,w,h,0,0,Math.PI*2);fill(col)}
function dot(x,y,r,col){oval(x,y,r,r,col)}
function line(x,y,u,v,col,n=2){c.beginPath();c.moveTo(x,y);c.lineTo(u,v);c.strokeStyle=col;c.lineWidth=n;c.stroke()}
function poly(col,...pts){c.beginPath();for(let i=0;i<pts.length;i+=2)c.lineTo(pts[i],pts[i+1]);c.closePath();fill(col)}
function gradient(a,b,x=0,y=0,u=0,v=H){const g=c.createLinearGradient(x,y,u,v);g.addColorStop(0,a);g.addColorStop(1,b);return g}
function sky(a,b){rect(0,0,W,H,gradient(a,b))}
function flare(x,y,r,col){let g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,col);g.addColorStop(1,col.slice(0,7)+'00');dot(x,y,r,g)}
function save(name){
 const frame=c.getImageData(0,0,W,H),d=frame.data
 for(let i=0;i<d.length;i+=4){const p=(random()-.5)*9;for(let j=0;j<3;j++)d[i+j]+=p}
 c.putImageData(frame,0,0)
 writeFileSync('public/studio/'+name+'.webp',canvas.toBuffer('image/webp',88))
}
for(const [name,i] of [['office',26],['glass',23],['city',24],['mountains',21],['ocean',20],['rose',25],['desk',18],['night',29],['social',22],['road',27]]){
 const photo=await loadImage('resources/'+i+'.jpg')
 const k=Math.max(W/photo.width,H/photo.height)
 c.drawImage(photo,(W-photo.width*k)/2,(H-photo.height*k)/2,photo.width*k,photo.height*k);save(name)
}
function buildings(col,windows,count,base,size){
 for(let j=0;j<count;j++){
  const w=26+random()*62,h=(.2+random()*.9)*size,x=random()*(W+120)-60,y=base-h
  rect(x,y,w,h,col);rect(x+w*.64,y,w*.36,h,'#0b254c29')
  if(random()>.5)rect(x+8,y-10,w*.34,10,col)
  for(let i=10;i<h-10;i+=14)for(let k=6;k<w-10;k+=10)if(random()>.57)rect(x+k,y+i,5,7,windows)
 }
}
function skyline(name,tint,accent,structure){
 sky(tint,'#ffdfa7');flare(370,550,560,'#ffd786de');dot(323,562,174,'#fff6d7')
 for(let j=0;j<16;j++){
  let x=random()*W,y=200+random()*375,r=10+random()*20
  oval(x,y,94,7,'#fff4e1cc');oval(x+18,y-7,52,11,'#fff4e1cc');dot(x,y-11,r,'#fff4e1cc')
 }
 for(let j=0;j<3;j++){
  c.beginPath();c.moveTo(0,900)
  for(let i=0;i<920;i+=10)c.lineTo(i,705+j*45+42*Math.cos((i+120*j)/105)+35*Math.sin(i/50)+random()*14)
  c.lineTo(920,900);fill(['#ecae83','#bb8993','#a27180'][j])
 }
 buildings('#d58a73','#ffe8bb',54,890,230)
 buildings(accent,'#ffdf9bb5',28,898,230)
 if(structure==='tower'){
  let edge=(y)=>17+Math.pow((y-517)/360,2)*56
  for(let y=350;y<889;y++)rect(640-edge(y),y,edge(y)*2,1.3,gradient('#f6b053','#ef6951',0,350,0,860))
  for(let x=-1;x<=1;x+=.15)for(let y=355;y<880;y+=6)line(640+edge(y)*Math.sin(3.14*x+y/128),y,640+edge(y+6)*Math.sin(3.14*x+(y+6)/128),y+6,'#fff5ce',1.8)
  for(let y=356;y<882;y+=22)line(640-edge(y),y,640+edge(y),y,'#fff5ce',2)
  oval(640,350,35,10,'#ffeabc');rect(633,213,14,135,'#fb815f');rect(638,129,5,121,'#ffeedc')
  for(let i=0;i<4;i++)rect(629,270+i*19,22,7,'#fff0bf')
 }else if(structure==='bay'){
  for(let x of [220,620]){
   poly('#193956',x-68,895,x-18,470,x,238,x+67,895)
   poly('#ffdf9b',x,238,x+36,892,x+62,892)
   for(let i=1;i<=8;i++)line(x,245,x-62+i*13,891,'#ffffff65',3)
  }
 }else{
  for(let i=0;i<4;i++){
   let x=620,y=580-i*66,w=140-i*23
   rect(x-w*.54,y,w*1.08,68,'#af4430')
   for(let j=-2;j<3;j++)rect(x+w*j/5,y,5,68,'#ffc273')
   c.beginPath();c.moveTo(x-w,y+5);c.quadraticCurveTo(x-50,y+16,x,y-65);c.quadraticCurveTo(x+50,y+16,x+w,y+5);c.lineTo(x+w*.85,y+22);c.lineTo(x-w*.85,y+22);fill('#173d50')
  }
  line(620,236,620,323,'#173d50',7)
  for(let i=0;i<120;i++)dot(620+random()*310-155,685+random()*50,14+random()*36,random()>.5?'#ec843e':'#ba4e35')
 }
 rect(0,889,W,311,gradient('#46a1ab','#1a4961',0,889,0,H))
 for(let i=0;i<390;i++)rect(random()*W,893+random()*301,random()*78,1+random()*4,random()>.3?'#ffc66f66':'#fffcdd88')
 for(let j=0;j<2;j++){
  let x=135+j*635
  for(let k=-8;k<=8;k++)line(x,743,x+35*k,900,'#fff4dd',2)
  rect(x-6,726,12,224,'#fff0d0')
 }
 rect(0,894,W,11,'#403f52')
 for(let j=0;j<5;j++){
  const x=random()*410+180,y=random()*120+206
  line(x,y,x+13,y+8,accent,3);line(x+13,y+8,x+29,y-8,accent,3)
 }
 save(name)
}
skyline('canton','#249eb5','#195877','tower')
skyline('xiang','#469aca','#324b5a','river')
skyline('bay','#2b78ad','#215176','bay')
sky('#862a23','#e67729');flare(415,650,700,'#ffca52f0')
for(let i=0;i<55;i++)dot(random()*900,random()*1200,random()*4,'#fff5bb')
function coin(x,y,r,a,scale){
 c.save();c.translate(x,y);c.rotate(a);c.scale(1,scale)
 for(let i=27;i>0;i-=2)dot(0,i,r,i%4===1?'#b85911':'#f68a21')
 dot(0,0,r,gradient('#fff8bf','#fb9d07',-r,-r,r,r));dot(0,0,r*.86,gradient('#f6a000','#ffe88a',0,-r,0,r))
 dot(0,0,r*.77,gradient('#ffe269','#ffad10',0,-r,0,r))
 c.font='bold '+r*1.12+'px Arial';c.textAlign='center';c.textBaseline='middle'
 for(const [dy,color] of [[5,'#e68316'],[0,'#fff18e']]){c.fillStyle=color;c.fillText('¥',0,dy+r*.05)}
 c.restore()
}
for(let i=0;i<20;i++)coin(random()*1100-100,998+random()*195,90+random()*80,random()-.5,.38)
coin(89,337,112,-.5,.68);coin(812,235,145,.76,.68);coin(568,836,212,-.43,.88);coin(210,840,107,.4,.9);save('coins')
for(const [name,a,b,key] of [['mobile','#ddfffb','#029e9b','#01847c'],['unicom','#fff4ef','#df3448','#9a2033'],['telecom','#e1f5fd','#236ad6','#153473'],['broad','#faedff','#8252d3','#3f167b'],['minimal','#e6f2ef','#a0c2b2','#307e6a'],['budget','#ffeeae','#fc8534','#e6532c']]){
 sky(a,b);flare(200,375,480,'#ffffffda')
 for(let x=0;x<22;x++){
  c.beginPath();c.arc(925,968,215+x*23,0,Math.PI*2);c.lineWidth=x===3?44:8;c.strokeStyle=x===3?key+'60':'#ffffff55';c.stroke()
 }
 c.save();c.translate(535,845);c.rotate(-.35)
 rect(-213,-149,451,308,key,45);rect(-216,-165,451,308,gradient(a,'#ffffff',0,-185,105,152),45)
 rect(-172,-108,95,85,'#d99535',17);rect(-169,-106,91,81,gradient('#e7b449','#ffebac',0,-108,0,-20),16)
 for(let j=0;j<3;j++)line(-168,-86+j*19,-80,-86+j*19,'#b88738')
 rect(-181,53,205,15,key,8);rect(-181,81,94,10,key+'70',5)
 for(let j=0;j<4;j++)rect(105+j*20,-56-j*16,11,34+j*16,key,5)
 c.restore();save(name)
}
sky('#ffcf94','#ffc48f')
for(let x=0;x<900;x+=58)rect(x,0,27,1200,'#fee4b881')
for(let [x,y] of [[390,539],[160,880],[740,948]]){
 oval(x,y+49,211,178,'#9b3428');oval(x,y,219,175,'#e07c30');oval(x,y,188,147,'#ffeabe')
 for(let i=0;i<3;i++){
  const u=x+Math.sin(i*2.09)*92,v=y+Math.cos(i*2.09)*61
  oval(u,v,72,61,'#dc6332');oval(u,v-8,71,61,'#fffbdf')
  for(let k=-2;k<=2;k++)line(u+13*k,v-4,u+23*k,v-48,'#f1b069',5)
 }
}
oval(775,517,113,96,'#f17d42');oval(775,505,108,91,'#fffae1');oval(775,500,89,75,'#be6837')
for(let i=0;i<2;i++)line(50+i*32,529,231+i*22,1167,'#66322a',13)
save('tea')
sky('#ffba78','#b5221d');flare(450,600,600,'#ff5b35cc')
for(let [x,y,r] of [[110,259,120],[715,333,158],[406,102,77],[150,1000,144],[791,1127,167]]){
 line(x,0,x,y,'#f9d883',6);rect(x-40,y-r*.8,80,r*1.75,'#ffcc59',6)
 for(let j=0;j<5;j++)line(x-13+j*6,y+r*.72,x-17+j*9,y+r*1.38,'#ffbb3a',5)
 for(let i=5;i>=1;i--)oval(x,y,r*.203*i,r*.83,i%2?'#c92c1f':'#ff4721')
 for(let i=0;i<5;i++)rect(x-33+i*16,y+r*.88,5,26,'#ffdf61')
}
save('newyear')
sky('#9477ed','#402588')
for(let [x,y,r,h] of [[177,307,135,-.17],[650,783,167,.24],[174,931,87,-.34],[772,220,70,.4]]){
 c.save();c.translate(x,y);c.rotate(h)
 rect(-r,-r*.8,r*2,r*1.5,'#271955',r*.48);poly('#271955',-r*.6,0,-r*.8,r,-r*.1,r*.45)
 rect(-r,-r*.9,r*2,r*1.5,'#f6fe9d',r*.48);poly('#f6fe9d',-r*.6,0,-r*.8,r*.9,-r*.1,r*.36)
 for(let i=-1;i<=1;i++)dot(i*r*.43,-r*.14,r*.13,'#261546')
 c.restore()
}
save('test')
sky('#111e32','#243039')
for(let i=0;i<60;i++){
 c.beginPath();c.moveTo(-300,i*17+368);c.bezierCurveTo(590,582+i*2,380,1110-i*8,1070,727+i*7)
 c.strokeStyle='#f2ba63bb';c.lineWidth=2;c.stroke()
}
save('gold')

