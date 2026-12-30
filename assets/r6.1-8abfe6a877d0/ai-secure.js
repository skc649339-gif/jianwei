import {POLICY,approved,ENDPOINT,billingDay,bodyFor,responseText} from './ai.js'
import {validDate} from './domain.js'

const utf8=s=>new TextEncoder().encode(s)
const encode=a=>btoa(String.fromCharCode(...a))
const decode=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0))
const context=utf8('jianwei /jianwei/ OpenAI device storage 1')
export const validKey=s=>typeof s==='string'&&/^sk-[a-zA-Z0-9_.-]{20,380}$/.test(s)
export const validPass=s=>typeof s==='string'&&s.trim().length>=10&&s.length<=128
export function trustedSite(url){
  try{
    const u=new URL(url)
    const local=['127.0.0.1','localhost','[::1]'].includes(u.hostname)&&u.protocol==='http:'
    return (local||u.origin==='https://skc649339-gif.github.io')&&!u.username&&!u.password&&
      /^\/jianwei\/(?:index\.html)?$/.test(u.pathname)
  }catch{return false}
}
async function derive(pass,salt){
  if(!validPass(pass))throw Error('phrase')
  const raw=utf8(pass)
  try{
    const base=await crypto.subtle.importKey('raw',raw,'PBKDF2',false,['deriveKey'])
    return await crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:600000,hash:'SHA-256'},base,
      {name:'AES-GCM',length:256},false,['encrypt','decrypt'])
  }finally{raw.fill(0)}
}
export async function seal(key,pass){
  if(!validKey(key)||pass.includes(key)||key.includes(pass))throw Error('format')
  const salt=crypto.getRandomValues(new Uint8Array(16))
  const iv=crypto.getRandomValues(new Uint8Array(12))
  const wrapping=await derive(pass,salt)
  const plain=utf8(key)
  try{
    const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:context},wrapping,plain)
    return JSON.stringify({v:1,salt:encode(salt),iv:encode(iv),box:encode(new Uint8Array(encrypted))})
  }finally{plain.fill(0)}
}
function parse(raw){
  if(!raw||raw.length>800)throw Error('local')
  const d=JSON.parse(raw)
  if(d?.v!==1||Object.keys(d).length!==4||[d.salt,d.iv,d.box].some(s=>typeof s!=='string'||!/^[A-Za-z0-9+/]+=*$/.test(s)))throw Error('local')
  const salt=decode(d.salt),iv=decode(d.iv),box=decode(d.box)
  if(salt.length!==16||iv.length!==12||box.length<39||box.length>399)throw Error('local')
  return {salt,iv,box}
}
async function unseal(raw,pass){
  const {salt,iv,box}=parse(raw)
  const wrapping=await derive(pass,salt)
  const plain=new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:context},wrapping,box))
  try{
    const key=new TextDecoder().decode(plain)
    if(!validKey(key))throw Error('format')
    return key
  }finally{plain.fill(0)}
}
function today(raw,day){
  if(raw===null)return 0
  const d=JSON.parse(raw)
  if(!validDate(d?.day)||d.day>day||!Number.isInteger(d.count)||d.count<0||d.count>POLICY.attempts)throw Error('counter')
  return d.day===day?d.count:0
}
function fail(issue){return {issue}}
export function device(prefix,env){
  const vault=prefix+'ai.key.v1',meter=prefix+'ai.usage.v1'
  const withLock=op=>env.lock(prefix+'ai.lock.v1',op)
  const read=k=>env.storage().getItem(k)
  function put(k,value){
    if(value===null)env.storage().removeItem(k)
    else env.storage().setItem(k,value)
    if(read(k)!==value)throw Error('storage')
  }
  function status(){
    if(!env.safe())return {issue:'unsafe'}
    try{
      const stored=read(vault),record=read(meter),day=billingDay(env.now())
      const result={stored,day,record,configured:false}
      if(stored!==null){
        try{parse(stored);result.configured=true}catch{result.issue='damaged'}
      }
      try{result.used=today(record,day)}catch{result.issue='counter'}
      if(!env.supported())result.issue='unsupported'
      return result
    }catch{return fail('storage')}
  }
  async function change(before,key,pass,active){
    try{
      const value=key===null?null:await seal(key,pass)
      key=pass=''
      const commit=()=>{
        if(!env.safe()||!active()||before.stored!==read(vault))return fail('changed')
        put(vault,value)
        return {saved:true}
      }
      if(value===null&&!env.supported())return commit()
      return await withLock(commit)
    }catch{return fail('storage')}
  }
  // A single confirmed snapshot may claim one attempt. Web Locks serialize the
  // read / recheck / write across tabs. Network failure never causes a retry.
  async function transmit(before,input,pass,active,signal,plan,catalog){
    if(!approved(plan))return fail('unsupportedModel')
    let secret='',pending=null
    try{
      if(before.issue||!before.configured||!active()||signal.aborted)return fail('changed')
      if(!catalog&&before.used>=POLICY.attempts)return fail('limit')
      if(!env.online())return fail('offline')
      const payload=catalog?null:bodyFor(input,plan)
      try{secret=await unseal(before.stored,pass)}catch{return fail('unlock')}
      pass=''
      if(input.includes(secret))return fail('invalid')
      const problem=await withLock(()=>{
        if(!active()||signal.aborted||!env.online())return 'changed'
        const current=status()
        if(current.issue||!current.configured||current.stored!==before.stored||current.day!==before.day||
          current.record!==before.record)return 'changed'
        const safe={mode:'cors',credentials:'omit',redirect:'error',cache:'no-store',referrerPolicy:'no-referrer',signal}
        const auth={Authorization:'Bearer '+secret}
        if(catalog){
          pending=env.request(plan.catalog,{...safe,method:'GET',headers:auth})
        }else{
          if(current.used>=POLICY.attempts)return 'limit'
          put(meter,JSON.stringify({day:current.day,count:current.used+1}))
          pending=env.request(ENDPOINT,{...safe,method:'POST',headers:{...auth,'Content-Type':'application/json'},body:payload})
        }
        return ''
      })
      if(problem)return fail(problem)
      const response=await pending
      if(!response.ok)return fail(({400:'unsupportedModel',401:'auth',403:'denied',404:'unavailable',429:'rate'})[response.status]||'provider')
      if(response.redirected||!/^application\/json\b/i.test(response.headers.get('content-type')||''))return fail('invalid')
      const data=await response.json()
      if(catalog)return data?.object==='model'&&data.id===plan.model?{visible:true}:fail('unavailable')
      const result=responseText(data)
      if(result.text?.includes(secret)||/\bsk-[a-zA-Z0-9_.-]{16}/.test(result.text||''))return fail('invalid')
      return result
    }catch{return fail(signal.aborted?'timeout':pending?'network':'storage')}
    finally{secret=pass=''}
  }
  const send=(before,input,pass,active,signal,plan)=>transmit(before,input,pass,active,signal,plan,false)
  const probe=(before,pass,active,signal,plan)=>transmit(before,'',pass,active,signal,plan,true)
  return {status,change,send,probe,related:k=>k===null||k===vault||k===meter}
}

export function browserDevice(prefix){
  return device(prefix,{
    safe:()=>window.isSecureContext&&window.top===window.self&&!window.opener&&trustedSite(location.href),
    supported:()=>!!(window.crypto?.subtle&&navigator.locks?.request),
    online:()=>navigator.onLine,
    storage:()=>window.localStorage,
    lock:(name,op)=>navigator.locks.request(name,{mode:'exclusive'},op),
    now:()=>Date.now(),
    request:(url,init)=>fetch(url,init)
  })
}
