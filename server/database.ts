import { DatabaseSync } from 'node:sqlite'
import { randomUUID, randomBytes, scryptSync, timingSafeEqual, createHash } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import path from 'node:path'
import type { Space, Member, Collection, Item, View, Activity, Notice } from '../shared/model.ts'
import { isAdmin } from '../shared/model.ts'

export const uid = ()=> randomUUID()
export class Problem extends Error {
  status:number
  constructor(message:string,status=400){super(message);this.status=status}
}
export function ensure(value:unknown,msg:string,status=400): asserts value {
  if(!value) throw new Problem(msg,status)
}
export function hash(password:string) {
  const salt=randomBytes(16).toString('hex')
  return salt+':'+scryptSync(password,salt,64).toString('hex')
}
export function verify(password:string,record:string) {
  const [salt,key]=record.split(':')
  if(!salt||!key) return false
  return timingSafeEqual(Buffer.from(key,'hex'),scryptSync(password,salt,64))
}
export const digest = (s:string)=>createHash('sha256').update(s).digest('hex')
export interface Session {key:string; member:Member; view:View}
export const DATA=path.resolve(process.env.JHB_HARNESS_DATA || 'data-harness')
type Cell = {payload:string}
export class Store {
  space:Space
  db:DatabaseSync
  files:string
  root:string
  constructor(space:Space,root=DATA) {
    this.space=space
    this.root=path.join(root,space)
    this.files=path.join(this.root,'files')
    mkdirSync(this.files,{recursive:true})
    this.db=new DatabaseSync(path.join(this.root,'workbench.sqlite'))
    this.db.exec(`
      PRAGMA journal_mode=WAL;
      PRAGMA synchronous=FULL;
      PRAGMA foreign_keys=ON;
      PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v INTEGER NOT NULL);
      INSERT OR IGNORE INTO meta VALUES('revision',1);
      CREATE TABLE IF NOT EXISTS members (
        id TEXT PRIMARY KEY, account TEXT UNIQUE NOT NULL COLLATE NOCASE, credential TEXT NOT NULL, payload TEXT NOT NULL CHECK(json_valid(payload))
      );
      CREATE TABLE IF NOT EXISTS sessions (
        token TEXT PRIMARY KEY, member_id TEXT NOT NULL REFERENCES members(id), view TEXT NOT NULL, expires INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS objects (
        collection TEXT NOT NULL, id TEXT NOT NULL, payload TEXT NOT NULL CHECK(json_valid(payload)), PRIMARY KEY(collection,id)
      );
      CREATE UNIQUE INDEX IF NOT EXISTS product_number ON objects(lower(json_extract(payload,'$.title')))
         WHERE collection='assets' AND json_extract(payload,'$.kind')='product';
      CREATE INDEX IF NOT EXISTS by_state ON objects(collection,json_extract(payload,'$.status'));
      CREATE TABLE IF NOT EXISTS events (id TEXT PRIMARY KEY, at INTEGER, actor TEXT, action TEXT, target TEXT, label TEXT, detail TEXT);
      CREATE INDEX IF NOT EXISTS event_time ON events(at DESC);
      CREATE INDEX IF NOT EXISTS event_actor ON events(actor,at DESC);
      CREATE TABLE IF NOT EXISTS notices (id TEXT PRIMARY KEY, recipient TEXT, at INTEGER, title TEXT, content TEXT, target TEXT, read INTEGER DEFAULT 0);
      CREATE INDEX IF NOT EXISTS by_recipient ON notices(recipient,at DESC);
      CREATE TABLE IF NOT EXISTS files (name TEXT PRIMARY KEY, owner TEXT NOT NULL, created INTEGER NOT NULL, scope TEXT NOT NULL);
      PRAGMA user_version=1;
    `)
  }
  get version(){return (this.db.prepare("SELECT v FROM meta WHERE k='revision'").get() as {v:number}).v}
  // Each state transition, including its audit entry and notifications, commits atomically.
  write<T>(fn:()=>T):T{
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const value=fn()
      this.db.exec("UPDATE meta SET v=v+1 WHERE k='revision'; COMMIT")
      return value
    }catch(e){this.db.exec('ROLLBACK');throw e}
  }
  all<C extends Collection>(c:C):Item<C>[] {
    return (this.db.prepare('SELECT payload FROM objects WHERE collection=? ORDER BY rowid DESC').all(c) as Cell[]).map(r=>JSON.parse(r.payload))
  }
  find<C extends Collection>(c:C,id:string):Item<C>|undefined {
    const record=this.db.prepare('SELECT payload FROM objects WHERE collection=? AND id=?').get(c,id) as Cell|undefined
    return record && JSON.parse(record.payload)
  }
  need<C extends Collection>(c:C,id:string):Item<C>{
    const item=this.find(c,id)
    ensure(item,'记录不存在，请刷新后重试',404)
    return item
  }
  put<C extends Collection>(c:C,item:Item<C>){
    this.db.prepare('INSERT INTO objects VALUES(?,?,?) ON CONFLICT(collection,id) DO UPDATE SET payload=excluded.payload').run(c,item.id,JSON.stringify(item))
    return item
  }
  remove(c:Collection,id:string){
    this.db.prepare('DELETE FROM objects WHERE collection=? AND id=?').run(c,id)
  }
  get initialized(){return !!this.db.prepare('SELECT 1 FROM members LIMIT 1').get()}
  members():Member[]{return (this.db.prepare('SELECT payload FROM members ORDER BY rowid').all() as Cell[]).map(m=>JSON.parse(m.payload))}
  member(id:string):Member{
    const raw=this.db.prepare('SELECT payload FROM members WHERE id=?').get(id) as Cell|undefined
    ensure(raw,'账号不存在',404)
    return JSON.parse(raw.payload)
  }
  credential(account:string){
    const row=this.db.prepare('SELECT credential,payload FROM members WHERE account=?').get(account) as (Cell&{credential:string})|undefined
    return row && {member:JSON.parse(row.payload) as Member,hash:row.credential}
  }
  saveMember(member:Member,password?:string) {
    const other=this.credential(member.account)
    ensure(!other||other.member.id===member.id,'该登录账号已被使用',409)
    const secret=password?hash(password):other?.hash||''
    this.db.prepare('INSERT INTO members VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET account=excluded.account,credential=excluded.credential,payload=excluded.payload')
      .run(member.id,member.account,secret,JSON.stringify(member))
    if(!member.enabled||password)this.revoke(member.id)
  }
  revoke(memberId:string){this.db.prepare('DELETE FROM sessions WHERE member_id=?').run(memberId)}
  issue(m:Member,view?:View){
    ensure(m.enabled,'该账号已停用',403)
    const value=randomBytes(32).toString('hex')
    const mode=isAdmin(m)?view||'admin':'staff'
    this.db.prepare('DELETE FROM sessions WHERE expires<=?').run(Date.now())
    this.db.prepare('INSERT INTO sessions VALUES(?,?,?,?)').run(digest(value),m.id,mode,Date.now()+7*86400000)
    return this.space+'.'+value
  }
  resolve(raw:string):Session|undefined{
    const key=digest(raw)
    const r=this.db.prepare('SELECT m.payload,s.view FROM sessions s JOIN members m ON s.member_id=m.id WHERE token=? AND expires>?').get(key,Date.now()) as (Cell&{view:View})|undefined
    if(!r)return
    const member:Member=JSON.parse(r.payload)
    if(member.enabled) return {key,member,view:isAdmin(member)?r.view:'staff'}
  }
  logout(key:string){this.db.prepare('DELETE FROM sessions WHERE token=?').run(key)}
  log(actor:string,action:string,target:string,label:string,detail='',at=Date.now()){
    this.db.prepare('INSERT INTO events VALUES(?,?,?,?,?,?,?)').run(uid(),at,actor,action,target,label,detail)
  }
  events(memberId?:string):Activity[]{
    const query=memberId?'SELECT * FROM events WHERE actor=? ORDER BY at DESC,rowid DESC':'SELECT * FROM events ORDER BY at DESC,rowid DESC'
    return this.db.prepare(query).all(...(memberId?[memberId]:[])) as unknown as Activity[]
  }
  notify(to:string,title:string,content:string,target='',when=Date.now()){
    this.db.prepare('INSERT INTO notices VALUES(?,?,?,?,?,?,0)').run(uid(),to,when,title,content,target)
  }
  notices(memberId:string):Notice[]{
    return (this.db.prepare('SELECT id,at,title,content,target,read FROM notices WHERE recipient=? ORDER BY at DESC,rowid DESC').all(memberId) as unknown as Notice[]).map(n=>({...n,read:!!n.read}))
  }
  read(memberId:string,id?:string){
    this.db.prepare('UPDATE notices SET read=1 WHERE recipient=? AND (? IS NULL OR id=?)').run(memberId,id??null,id??null)
  }
  close(){this.db.close()}
}

