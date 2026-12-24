import {useState} from 'react'
import {Check,ChevronDown,ChevronUp,UploadCloud} from 'lucide-react'
import {fileUrl} from '../shared/model'
import {elements,layoutId,layouts,scenes,unique,visuals} from '../shared/studio'
import {api,useBusy} from './context'
import {Button,Choose,ErrorText,Field,Select} from './ui'

export function LayoutThumb({id}:{id:number}){
  const boxes:Record<number,number[][]>={
    1:[[9,28,46,15],[18,49,28,4]],2:[[9,10,34,5],[9,20,26,3],[6,43,52,16]],
    3:[[0,0,64,42,1],[8,50,43,7],[8,62,24,4]],4:[[8,10,44,7],[8,23,32,3],[0,35,64,45,1]],
    5:[[0,0,31,80,1],[36,26,23,7],[36,39,19,4],[36,47,14,4]],6:[[33,0,31,80,1],[5,26,23,7],[5,39,19,4],[5,47,14,4]],
    7:[[4,20,56,33],[19,59,26,4]],8:[[5,15,54,13],[14,49,8,29,1],[24,33,11,46,1],[37,41,13,39,1],[52,55,10,25,1]],
    9:[[8,10,48,27,1],[8,43,48,10],[8,59,26,9],[40,60,16,5]],
    10:[[6,10,52,6],[5,23,25,41,1],[34,23,25,41,1],[7,36,21,8],[36,36,21,8]],
    11:[[8,9,48,7],...[24,40,56].flatMap(y=>[[7,y,50,11,1],[12,y+3,23,5],[40,y+3,12,5]])],
    12:[[0,0,64,80,1],[5,7,54,13],[5,51,32,5],[5,62,42,8]],
    13:[[4,11,44,23,1],[13,20,26,5],[16,42,45,23,1],[23,50,30,7]],
    14:[[12,4,40,72,1],[24,7,16,3],[18,29,28,9],[22,44,20,3],[24,61,16,7]],
    15:[[7,9,41,10],[7,23,49,10],[7,37,34,10],[7,60,50,8]],
    16:[[7,9,19,8],[6,27,52,16],[7,50,38,5],[7,62,22,9]],
    17:[[7,10,49,6],...[4,23,42].flatMap(x=>[[x,24,17,44,1],[x+3,31,11,5],[x+3,44,11,8],[x+3,57,8,3]])],
    18:[[4,4,21,6],[4,7,6,18],[39,4,21,6],[54,7,6,18],[4,70,21,6],[4,55,6,18],[39,70,21,6],[54,55,6,18]]
  }
  return <svg className="layout-thumb" viewBox="0 0 64 80" aria-hidden>{boxes[id]?.map(([x,y,w,h,light],i)=><rect key={i} x={x} y={y} width={w} height={h} rx="2.5" fill="currentColor" opacity={light?.22:.86}/>)}
    {id===18&&<path d="M32 22Q34 38 48 40Q34 42 32 58Q30 42 16 40Q30 38 32 22" fill="currentColor"/>}</svg>
}
export function LayoutPicker({selected,onChange,large=false}:{selected:number[];onChange:(n:number)=>void;large?:boolean}){
  return <div className={'layout-picker'+(large?' large-grid':'')}>{layouts.map((name,i)=>
    <button type="button" key={name} aria-pressed={selected.includes(i+1)} title={layoutId(i+1)+' '+name} onClick={()=>onChange(i+1)}>
      <span><LayoutThumb id={i+1}/>{selected.includes(i+1)&&<Check size={15}/>}</span>
      <b>{large&&<small>{layoutId(i+1)} </small>}{name}</b>
    </button>)}</div>
}
export const artFiles=['ocean','glass','office','gold','canton','coins','rose','minimal','newyear','road','bay','test','budget','mobile','night','city']
export function VisualPicker({selected,update}:{selected:string;update:(v:string)=>void}){
  return <div className="visual-picker">{visuals.map((v,i)=><button type="button" key={v} onClick={()=>update(v)} aria-pressed={selected===v}>
    <img alt="" loading="lazy" src={'/studio/'+artFiles[i]+'.webp'}/><span>{v}</span></button>)}</div>
}
export function ElementPicker({value,onChange}:{value:string[];onChange:(v:string[])=>void}){
  const [group,setGroup]=useState('')
  const [more,setMore]=useState(false),[newTag,tag]=useState('')
  const choices=group?elements[group]:['城市地标','写字楼','手机','数字','金币','街景','夜景','早茶','汽车','爱心','渐变']
  const add=()=>{if(newTag.trim())onChange(unique([...value,newTag.trim()]));tag('')}
  return <div className="element-picker">
    <Choose items={unique([...value,...choices])} selected={value} onChange={onChange}/>
    <div className="inline"><button type="button" className="link" onClick={()=>setMore(!more)}>{more?'收起分类':'更多元素'}{more?<ChevronUp size={14}/>:<ChevronDown size={14}/>}</button>{more&&<Select aria="画面元素分类" value={group} onChange={setGroup} options={[['','常用元素'],...Object.keys(elements)]}/>}</div>
    {more&&<div className="inline"><input aria-label="自定义元素" className="control grow" placeholder="添加自定义元素" value={newTag} maxLength={40} onChange={e=>tag(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();add()}}}/><Button className="sm" onClick={add}>添加</Button></div>}
  </div>
}
export function ImageUpload({onDone,label='上传本地图片',multiple=true,limit=12}:{onDone:(keys:string[],names:string[])=>void;label?:string;multiple?:boolean;limit?:number}){
  const task=useBusy()
  return <div className="image-up"><label className="uploader"><UploadCloud size={18}/>{task.busy?'上传中…':label}
    <input type="file" accept="image/png,image/jpeg,image/webp" multiple={multiple} disabled={task.busy} hidden onChange={e=>{
      const files=[...(e.target.files||[])];e.target.value=''
      if(!files.length)return
      void task.run(async()=>{
        if(files.length>limit)throw new Error('本次最多可再添加 '+limit+' 张图片')
        const keys:string[]=[]
        for(const file of files){
          if(file.size>12*1024*1024)throw new Error('单张图片最大 12 MB')
          const r=await api<{key:string}>('upload/studio',file);keys.push(r.key)
        }
        onDone(keys,files.map(f=>f.name.replace(/\.[^.]+$/,'')))
      })
    }}/>
  </label><ErrorText text={task.error}/></div>
}

