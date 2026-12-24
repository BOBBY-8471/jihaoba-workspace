import {Check,ChevronDown,Heart,ImagePlus,RefreshCw,X} from 'lucide-react'
import {useMemo,useState} from 'react'
import {fileUrl} from '../shared/model'
import type {Asset} from '../shared/model'
import {city,daysSince,features,tailOf} from '../shared/promotion'
import {chooseCity,refRoles,styleCompatible,styleUsage,unique} from '../shared/studio'
import type {Design,StyleItem} from '../shared/studio'
import {useApp} from './context'
import {Button,IconButton,SearchBox,Select,Segmented} from './ui'
import {ImageUpload} from './StudioParts'

export function ReferenceShelf({d,products,change,applyStyle}:{d:Design;products:Asset[];change:(p:Partial<Design>)=>void;applyStyle:(i:StyleItem)=>void}){
  const {state:s,toast}=useApp()
  const [group,set]=useState('match'),[query,search]=useState(''),[round,next]=useState(0)
  const [limit,setLimit]=useState(12)
  const p=products[0],region=chooseCity(d,p)
  const pool=useMemo(()=>s.styles.filter(i=>i.status==='enabled'&&i.file).map(i=>({i,last:styleUsage(s.works,i).last})),[s.styles,s.works])
  const priority=(i:StyleItem)=>{
    const relevant=p?[tailOf(p),...features(p.title)]:[]
    return (i.region&&city(i.region)===region?40:0)+(i.scene&&i.scene===d.scene?45:0)+(i.carrier&&p&&i.carrier===p.carrier?23:0)+
      (i.visual===d.visual?25:0)+(i.layouts.includes(d.layout)?9:0)+(i.matches.some(m=>relevant.includes(m))?10:0)+
      6*i.elements.filter(k=>d.elements.includes(k)).length
  }
  const filtered=pool.filter(({i,last})=>
    (!products.length||styleCompatible(i,products))&&
    (group!=='match'||(!i.region||!region||city(i.region)===region)&&(!i.carrier||!!p))&&
    (group!=='fav'||i.favorites.includes(s.me.id))&&(group!=='brand'||i.category==='品牌素材')&&
    (group!=='recent'||daysSince(last,s.now)<21)&&(group!=='bg'||i.type==='resource'||i.creator==='system')&&
    [i.title,i.visual,i.region,i.subject,i.scene,i.carrier,...i.elements].join('').includes(query.trim())&&
    !(d.negative&&[i.scene,...i.elements].some(k=>k&&d.negative.includes(k)))
  )
  filtered.sort((a,b)=>group==='recent'?b.last-a.last:priority(b.i)-priority(a.i))
  if(round&&group==='match'&&filtered.length)filtered.push(...filtered.splice(0,round*4%filtered.length))
  const files=[...new Map(filtered.flatMap(({i})=>[i.file,...i.images].map(file=>[file,{file,i}] as const))).values()]
  const used=d.refs.map(r=>r.file)
  function remove(file:string){
    const refs=d.refs.filter(r=>r.file!==file)
    change({refs,background:d.background===file?refs.find(r=>r.role==='背景')?.file||'studio/minimal.webp':d.background})
  }
  function toggle(file:string){
    if(used.includes(file))return remove(file)
    if(used.length>=12)return toast('一次最多选择 12 张参考图片','info')
    const back=!d.refs.some(r=>r.role==='背景')
    change({refs:[...d.refs,{file,role:back?'背景':'整体风格'}],...(back?{background:file}:{})})
  }
  function role(file:string,value:string){
    const refs=d.refs.map(r=>r.file===file?{...r,role:value}:value==='背景'&&r.role==='背景'?{...r,role:'整体风格'}:r)
    change({refs,background:refs.find(r=>r.role==='背景')?.file||'studio/minimal.webp'})
  }
  const nameOf=(file:string)=>pool.find(({i})=>i.file===file||i.images.includes(file))?.i.title||'本地参考图'
  return <aside className="ref-shelf">
    <div className="row-between"><h3>参考图片 <small>{d.refs.length} / 12</small></h3>{!!d.refs.length&&<Button variant="text" className="sm" onClick={()=>change({refs:[],background:'studio/minimal.webp'})}>不使用参考图</Button>}</div>
    {!!d.refs.length&&<div className="ref-selected">{d.refs.map(r=><div className="ref-row" key={r.file}>
      <img src={fileUrl(r.file)} alt={nameOf(r.file)}/><div className="grow"><div className="ellipsis">{nameOf(r.file)}</div>
        <Select aria={nameOf(r.file)+'用途'} value={r.role} options={refRoles.map(k=>[k,k+'参考'] as const)} onChange={v=>role(r.file,v)}/></div>
      <IconButton label="移除参考图" icon={X} onClick={()=>remove(r.file)}/>
    </div>)}</div>}
    <ImageUpload limit={12-used.length} label="临时上传参考图" onDone={keys=>{
      const refs=keys.map((file,i)=>({file,role:!i&&!d.refs.length?'背景':'整体风格'}))
      change({refs:[...d.refs,...refs],background:d.refs.length?d.background:keys[0]})
    }}/>
    <div className="row-between"><h3>参考资源</h3><Button className="sm" variant="text" icon={RefreshCw} onClick={()=>{next(n=>n+1);set('match');search('')}}>换一组</Button></div>
    <Segmented style="pills" value={group} items={[['match','推荐'],['bg','素材'],['fav','收藏'],['brand','品牌'],['recent','最近'],['all','全部']]} onChange={k=>{set(k);next(0);setLimit(12)}}/>
    <SearchBox value={query} onChange={search} placeholder="搜索地域、场景或风格"/>
    <div className="ref-pool">{files.slice(0,limit).map(({i,file})=><div key={file}>
      <button type="button" onClick={()=>toggle(file)} aria-pressed={used.includes(file)} title={i.title}>
        <img loading="lazy" alt={i.title} src={fileUrl(file)}/>{used.includes(file)&&<i><Check size={13}/></i>}<span>{i.title}</span>
      </button>
      <div className="row-between"><button type="button" className="link" onClick={()=>{
        if(!used.includes(file)){
          const other=d.refs.filter(r=>r.role!=='背景')
          if(other.length>=12)return toast('请先移除一张参考图','info')
          change({refs:[{file,role:'背景'},...other],background:file})
        }else role(file,'背景')
      }}>设为背景</button>{i.type==='style'&&<button type="button" className="link" onClick={()=>applyStyle(i)}>套用</button>}</div>
    </div>)}</div>
    {!files.length&&<p className="small">暂无匹配图片，可切换分类或直接上传。</p>}
    {files.length>limit&&<Button variant="ghost" className="sm" onClick={()=>setLimit(n=>n+12)}>更多图片 <ChevronDown size={14}/></Button>}
  </aside>
}

