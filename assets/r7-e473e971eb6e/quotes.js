// Only anonymous, CORS-readable HTTPS responses. All remote strings are treated as data.
import {INDEX,ZONE,TZ,isShanghai,currencyOf,isIndex,localDay,marketOf,sentiment,validDate,validSymbol} from './domain.js'

const QQ='腾讯行情',EM='东方财富',CG='CoinGecko',delay='延迟未知'
const instruments={SHCOMP:'sh000001',STAR50:'sh000688',SZCOMP:'sz399001',CHINEXT:'sz399006',HSI:'hkHSI',DJI:'us.DJI',IXIC:'us.IXIC'}
const overseas={N225:'100.N225',KOSPI:'100.KS11',GOLD:'101.GC00Y',WTI:'102.CL00Y'}
const coins={BTC:'bitcoin',ETH:'ethereum'}
const origins=new Set(['https://qt.gtimg.cn','https://web.ifzq.gtimg.cn','https://push2.eastmoney.com',
  'https://push2his.eastmoney.com','https://api.coingecko.com'])
const assert=ok=>{if(!ok)throw Error('来源数据不完整')}
const good=n=>Number.isFinite(n)&&Math.abs(n)<1e18
const number=v=>{
  assert(typeof v==='number'||typeof v==='string'&&/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(v))
  const n=Number(v);assert(good(n));return n
}
const price=v=>{const n=number(v);assert(n>0);return n}
const optional=(v,read=number)=>{try{return read(v)}catch{return null}}
const volume=v=>{const n=optional(v);return n!==null&&n>=0?n:null}
const name=s=>INDEX[s]?.[0]||s
const zero=n=>String(n).padStart(2,'0')
const range=ms=>{assert(good(ms)&&ms>=1167609600000&&ms<=Date.now()+180000);return ms}
const dayTimeCache=new Map()
export function localStamp(ms,market){
  assert(Object.hasOwn(TZ,market))
  const date=new Date(range(Math.trunc(ms/1000)*1000))
  if(!dayTimeCache.has(market))dayTimeCache.set(market,new Intl.DateTimeFormat('en-CA',{
    timeZone:TZ[market],hourCycle:'h23',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit'
  }))
  const parts=Object.fromEntries(dayTimeCache.get(market).formatToParts(date).map(p=>[p.type,p.value]))
  const time=`${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}`
  const offset=(Date.parse(time+'Z')-date.valueOf())/60000
  assert(Number.isInteger(offset)&&Math.abs(offset)<=840)
  return time+(offset<0?'-':'+')+zero(Math.floor(Math.abs(offset)/60))+':'+zero(Math.abs(offset)%60)
}
export function marketStamp(raw,market){
  assert(typeof raw==='string'&&['CN','HK','US'].includes(market))
  const compact=raw.match(/^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)$/)
  const t=compact?compact.slice(1,4).join('-')+'T'+compact.slice(4).join(':'):raw.replaceAll('/','-').replace(' ','T')
  assert(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d$/.test(t)&&validDate(t.slice(0,10)))
  const offsets=market==='US'?['-04:00','-05:00']:['+08:00']
  for(const z of offsets){
    const ms=Date.parse(t+z)
    if(!good(ms)||ms>Date.now()+180000)continue
    if(market!=='US'&&new Date(ms+8*3600000).toISOString().slice(0,19)!==t)continue
    if(market==='US'&&localStamp(ms,market)!==t+z)continue
    range(ms)
    return t+z
  }
  throw Error('时间无效')
}

const memo=new Map(),pending=new Map(),waiting=[],connections=new Set()
let enabled=true,epoch=0
export function setPublicAccess(allow){
  enabled=allow===true
  if(enabled)return
  epoch++
  for(const connection of connections)connection.abort()
  while(waiting.length)waiting.shift()()
  pending.clear()
  batchBySymbol.clear()
}
let busy=0
async function pull(url,encoding,signal){
  const u=new URL(url)
  assert(origins.has(u.origin)&&!u.username&&!u.password&&url.length<1800)
  const started=epoch
  assert(enabled&&!signal?.aborted)
  if(busy>=4)await new Promise(resolve=>{
    const release=()=>{signal?.removeEventListener('abort',drop);resolve()}
    const drop=()=>{
      const k=waiting.indexOf(release)
      if(k!==-1)waiting.splice(k,1)
      release()
    }
    waiting.push(release)
    signal?.addEventListener('abort',drop,{once:true})
  })
  if(!enabled||epoch!==started||signal?.aborted){
    if(busy<4)waiting.shift()?.()
    throw Error('已停止查询')
  }
  busy++
  const controller=new AbortController()
  connections.add(controller)
  const cancel=()=>controller.abort()
  signal?.addEventListener('abort',cancel,{once:true})
  const timer=setTimeout(()=>controller.abort(),9000)
  try{
    const response=await fetch(u.href,{method:'GET',mode:'cors',cache:'no-store',credentials:'omit',
      referrerPolicy:'no-referrer',redirect:'error',signal:controller.signal})
    assert(response.ok&&response.type!=='opaque')
    const chars=new TextDecoder(encoding,{fatal:true}), max=1200000
    if(response.body?.getReader){
      const reader=response.body.getReader()
      let total=0,body=''
      for(;;){
        const {done,value}=await reader.read()
        if(done)return body+chars.decode()
        if((total+=value.byteLength)>max){controller.abort();throw Error('响应过大')}
        body+=chars.decode(value,{stream:true})
      }
    }
    const buf=await response.arrayBuffer()
    assert(buf.byteLength<=max)
    return chars.decode(buf)
  }finally{signal?.removeEventListener('abort',cancel);clearTimeout(timer);connections.delete(controller);busy--;waiting.shift()?.()}
}
async function cached(url,seconds,decode,encoding='utf-8',signal){
  // A deliberate analysis refresh never consumes a page memo or joins a prior request.
  // It has its own lifetime and does not populate the normal quote cache.
  if(signal){
    try{
      const raw=await pull(url,encoding,signal)
      assert(!signal.aborted)
      return {value:decode(raw),checkedAt:new Date().toISOString(),cached:false}
    }catch{return {error:'本批来源不可用'}}
  }
  const started=epoch
  if(!enabled)return {error:'公开行情已暂停'}
  const old=memo.get(url)
  if(old&&old.expires>performance.now())return {...old.data,cached:true}
  if(pending.has(url))return pending.get(url)
  const job=(async()=>{
    let body
    try{
      const raw=await pull(url,encoding)
      body={value:decode(raw)}
    }catch{
      body={error:'浏览器无法读取该来源，可能受跨域、网络或数据格式限制'}
    }
    const data={...body,checkedAt:new Date().toISOString(),cached:false}
    if(epoch!==started)return {error:'公开行情已暂停'}
    memo.set(url,{expires:performance.now()+1000*(body.error?30:seconds),data})
    if(memo.size>80)memo.delete(memo.keys().next().value)
    return data
  })()
  pending.set(url,job)
  try{return await job}finally{if(pending.get(url)===job)pending.delete(url)}
}
function metadata(data,source,market){
  return {source,delay,zone:ZONE[market],checkedAt:data.checkedAt,cached:data.cached}
}
function qqCode(s){
  assert(validSymbol(s))
  if(isIndex(s))return instruments[s]||null
  if(s==='BRNOW')return null
  if(marketOf(s)==='CN')return (isShanghai(s)?'sh':'sz')+s
  return (marketOf(s)==='HK'?'hk':'us')+s
}
// Read just the quoted fields from the response. Never insert the response in the DOM.
export function parseQuotes(text,symbols){
  const rows=new Map()
  for(const row of text.split(/\r?\n/)){
    const m=row.trim().match(/^v_([A-Za-z0-9.]+)="([^"\n\r]*)";?$/)
    if(m)rows.set(m[1],rows.has(m[1])?null:m[2])
  }
  const items={}
  for(const s of symbols){
    const market=marketOf(s),code=qqCode(s)
    if(!code||!rows.has(code))continue
    try{
      const f=rows.get(code).split('~'),remote=f[2]
      assert(f.length>=35)
      if(market==='US'&&!isIndex(s)){
        assert(remote===s||remote.startsWith(s+'.')&&/^[A-Z]{1,4}$/.test(remote.slice(s.length+1)))
        if(f[35])assert(f[35]==='USD')
      }else assert(remote===code.slice(2))
      const latest=price(f[3]),previous=optional(f[4],price)
      const pct=previous?optional(f[32]):null
      const change=pct!==null&&Math.abs((latest/previous-1)*100-pct)<=.25?pct:null
      items[s]={symbol:s,name:isIndex(s)?name(s):f[1].trim().slice(0,28)||s,market,currency:currencyOf(s),
        price:latest,previous,change,referenceConflict:previous!=null&&pct!==null&&change===null,open:optional(f[5],price),high:optional(f[33],price),low:optional(f[34],price),
        asOf:marketStamp(f[30],market),seriesCode:market==='US'?'us'+remote:code}
    }catch{/* Discard this instrument without affecting the rest of the batch. */}
  }
  return items
}
const seriesCodes=new Map(),batchBySymbol=new Map()
async function primary(symbols,signal){
  const list=symbols.filter(s=>validSymbol(s)&&qqCode(s)).sort()
  if(!list.length)return {}
  const url='https://qt.gtimg.cn/q='+list.map(qqCode).join(',')
  const job=cached(url,45,raw=>parseQuotes(raw,list),'gb18030',signal)
  if(!signal)for(const s of list)batchBySymbol.set(s,job)
  const received=await job
  const items={}
  for(const s of list){
    if(batchBySymbol.get(s)===job)batchBySymbol.delete(s)
    if(!received.value?.[s])continue
    const {seriesCode,...q}=received.value[s]
    if(!signal)seriesCodes.set(s,seriesCode)
    items[s]={...q,...metadata(received,QQ,q.market)}
  }
  return items
}
function emSnapshot(ids,fields,signal){
  return cached('https://push2.eastmoney.com/api/qt/ulist.np/get?secids='+ids+'&fltt=2&fields='+fields,60,raw=>{
    const body=JSON.parse(raw)
    assert(body.rc===0&&Array.isArray(body.data?.diff))
    return body.data.diff
  },'utf-8',signal)
}
function emRow(rows,id){
  const matched=rows?.filter(r=>String(r.f13)+'.'+r.f12===id)
  assert(matched?.length===1);return matched[0]
}
export function parseBreadth(rows){
  const parts=['1.000001','0.399106'].map((id,i)=>{
    const row=emRow(rows,id)
    return {name:i?'深市':'沪市',code:row.f12,up:number(row.f104),down:number(row.f105),flat:number(row.f106),
      amount:price(row.f6),change:number(row.f3),asOf:localStamp(price(row.f124)*1000,'CN')}
  })
  const mood=sentiment({source:EM,parts})
  assert(mood)
  return {parts,asOf:mood.asOf}
}
async function readBreadth(signal){
  const snap=await emSnapshot('1.000001,0.399106','f3,f6,f12,f13,f104,f105,f106,f124',signal)
  try{return {...metadata(snap,EM,'CN'),...parseBreadth(snap.value)}}
  catch{return {...metadata(snap,EM,'CN'),error:'沪深数据缺失或未对齐'}}
}
async function worldQuotes(symbols,signal){
  const ids=symbols.map(s=>overseas[s]).join(',')
  const snap=await emSnapshot(ids,'f2,f3,f12,f13,f18,f124',signal)
  const items={}
  for(const s of symbols)try{
    const row=emRow(snap.value,overseas[s]),market=marketOf(s),last=price(row.f2)
    const previous=optional(row.f18,price),change=optional(row.f3)
    items[s]={...metadata(snap,EM,market),symbol:s,market,name:name(s),currency:currencyOf(s),
      price:last,previous:previous&&change!==null&&Math.abs(100*(last/previous-1)-change)>.25?null:previous,change,
      asOf:localStamp(price(row.f124)*1000,market)}
  }catch{/* Incomplete public snapshots stay unavailable. */}
  return items
}
async function cryptoQuotes(symbols,signal){
  const ids=symbols.map(s=>coins[s]).join(',')
  const snap=await cached('https://api.coingecko.com/api/v3/simple/price?ids='+ids+
    '&vs_currencies=usd&include_last_updated_at=true&include_24hr_change=true',120,JSON.parse,'utf-8',signal)
  const items={}
  for(const s of symbols)try{
    const row=snap.value[coins[s]]
    items[s]={...metadata(snap,CG,'CRYPTO'),symbol:s,name:name(s),market:'CRYPTO',currency:'USD',price:price(row.usd),
      previous:null,change:optional(row.usd_24h_change),asOf:localStamp(price(row.last_updated_at)*1000,'CRYPTO')}
  }catch{/* Require the provider's timestamp. */}
  return items
}
async function readQuotes(symbols,signal){
  const all=[...new Set(symbols.filter(validSymbol))]
  const regular=all.filter(s=>qqCode(s)),global=all.filter(s=>Object.hasOwn(overseas,s)),digital=all.filter(s=>Object.hasOwn(coins,s))
  const jobs=[]
  for(let i=0;i<regular.length;i+=40)jobs.push(primary(regular.slice(i,i+40),signal))
  if(global.length)jobs.push(worldQuotes(global,signal))
  if(digital.length)jobs.push(cryptoQuotes(digital,signal))
  const items=Object.assign({},...await Promise.all(jobs))
  return {items,failed:Object.fromEntries(all.filter(s=>!items[s]).map(s=>[s,'数据不可用']))}
}

function qqRequest(code,daily){
  const url=daily?'https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param='+code+',day,,,300,':
    'https://web.ifzq.gtimg.cn/appstock/app/minute/query?code='+code
  return cached(url,daily?180:60,raw=>{
    const data=JSON.parse(raw)
    assert(data.code===0&&Object.hasOwn(data.data,code))
    return data.data[code]
  })
}
export function parseSessions(raw){
  const [at,...entries]=raw.split('|'), venues={}
  for(const row of entries){
    const m=row.match(/^(SH|SZ|HK|US)_([a-zA-Z0-9]+)_([\u3400-\u9fff A-Za-z0-9（）():-]{1,20})$/)
    if(!m)continue
    venues[m[1]]={label:m[3],active:/^(open|trading)$/i.test(m[2])&&!/[休停闭]/.test(m[3])}
  }
  assert(Object.keys(venues).length)
  return {asOf:marketStamp(at,'CN'),venues}
}
async function readSessions(){
  const snap=await qqRequest(instruments.SHCOMP,true)
  try{return {...metadata(snap,QQ,'CN'),...parseSessions(snap.value.qt.market[0])}}
  catch{return {...metadata(snap,QQ,'CN'),error:'市场状态未知'}}
}
function ordered(rows){
  assert(rows.length>=2&&rows.length<=2500&&rows.every((r,i)=>i===0||rows[i-1].t<r.t))
  return rows
}
export function parseDaily(data,market){
  const today=localDay(market)
  assert(Array.isArray(data))
  return ordered(data.map(row=>{
    assert(Array.isArray(row)&&validDate(row[0])&&row[0]<=today&&row[0]>='2007-01-01')
    assert(row.length>=5)
    const [o,c,h,l]=row.slice(1,5).map(price)
    assert(h>=Math.max(o,c)&&l<=Math.min(o,c))
    // Extra event fields (e.g. a cash distribution) are flags, never HTML or price factors.
    const marked=row.slice(6).some(v=>v!==null&&typeof v==='object'?Object.keys(v).length>0:!!v)
    return {t:row[0],o,c,h,l,v:volume(row[5]),...(marked?{corporateAction:true}:{})}
  }))
}
export function parseMinutes(data,market){
  assert(['CN','HK'].includes(market)&&/^\d{8}$/.test(data.date)&&Array.isArray(data.data))
  const rows=[]
  let prev=0
  for(const entry of data.data){
    const [clock,last,cumulative]=entry.trim().split(/\s+/)
    assert(/^\d{4}$/.test(clock))
    const stamp=marketStamp(data.date+clock+'00',market)
    if(market==='HK'&&!(clock>='0930'&&clock<='1200'||clock>='1300'&&clock<='1600'))continue
    if(market==='CN'&&!(clock>='0930'&&clock<='1130'||clock>='1300'&&clock<='1500'))continue
    const total=volume(cumulative)
    rows.push({t:stamp.slice(0,16).replace('T',' '),c:price(last),v:total!==null&&prev!==null&&total>=prev?total-prev:null})
    prev=total
  }
  return ordered(rows)
}
export function parseEmSeries(data,id,period,market){
  assert(data&&String(data.market)+'.'+data.code===id)
  if(period==='day'){
    const bars=parseDaily(data.klines.map(line=>line.split(',').slice(0,6)),market)
    if(bars.every(r=>!r.v))for(const row of bars)row.v=null
    return bars
  }
  const rows=data.trends.map(line=>{
    const fields=line.split(',')
    assert(/^\d{4}-\d\d-\d\d \d\d:\d\d$/.test(fields[0]))
    // The minute feed uses Beijing wall times, including the post-midnight US leg.
    const epoch=Date.parse(marketStamp(fields[0]+':00','CN'))
    const local=localStamp(epoch,market)
    const t=local.slice(0,16).replace('T',' ')
    if(market==='US')assert(t.slice(11)>='09:30'&&t.slice(11)<='16:00')
    return {t,c:price(fields[2]),v:volume(fields[5])}
  })
  if(market==='US')assert(rows[0]?.t.slice(0,10)===rows.at(-1)?.t.slice(0,10))
  if(rows.every(r=>!r.v))for(const row of rows)row.v=null
  return ordered(rows)
}
function emIdentifier(s,series){
  if(Object.hasOwn(overseas,s))return overseas[s]
  if(s==='IXIC')return '100.NDX'
  if(s==='DJI')return '100.DJIA'
  if(series==='us'+s+'.OQ')return '105.'+s
  if(series==='us'+s+'.N')return '106.'+s
  return null
}
function emRequest(id,day){
  return cached('https://push2his.eastmoney.com/api/qt/stock/'+(day?
    'kline/get?fields1=f1,f2,f3,f4,f5,f6&fields2=f51,f52,f53,f54,f55,f56,f57,f58,f59,f60,f61&klt=101&fqt=0&end=20500101&lmt=280&secid=':
    'trends2/get?fields1=f1,f2,f3,f4,f5,f6,f7,f8,f9,f10,f11,f12,f13&fields2=f51,f52,f53,f54,f55,f56,f57,f58&ndays=1&secid=')+id,day?180:60,raw=>{
    const data=JSON.parse(raw)
    assert(data.rc===0&&data.data)
    return data.data
  })
}
function parseCrypto(rows){
  const points=new Map()
  for(const sample of rows){
    const t=localStamp(price(sample[0]),'CRYPTO').slice(0,16).replace('T',' ')
    points.set(t,{t,c:price(sample[1]),v:null})
  }
  return ordered([...points.values()])
}
async function readBars(s,period){
  const started=epoch
  if(!validSymbol(s)||!['day','intraday'].includes(period))return {error:'标的或周期不支持'}
  const market=marketOf(s),day=period==='day'
  let code=qqCode(s),source=QQ,interval=day?'日线':'1 分钟',basis=day?'不复权':'分时',rows,snap
  let unit=market==='CN'?'手':['US','HK'].includes(market)&&!isIndex(s)?'股':'来源单位'
  try{
    if(market==='CRYPTO'){
      if(day)return {error:'加密资产公开源仅提供近 24 小时走势，请切换分时'}
      source=CG;interval='近 24 小时';basis='美元报价'
      snap=await cached('https://api.coingecko.com/api/v3/coins/'+coins[s]+'/market_chart?vs_currency=usd&days=1',180,JSON.parse)
      rows=parseCrypto(snap.value.prices)
    }else{
      if(market==='US'&&!isIndex(s)){
        if(batchBySymbol.has(s))await batchBySymbol.get(s)
        assert(enabled&&epoch===started)
        if(!seriesCodes.has(s))await primary([s])
        assert(enabled&&epoch===started)
        code=seriesCodes.get(s)
        assert(code)
      }
      if(code&&(day||market==='CN'||market==='HK')){
        snap=await qqRequest(code,day)
        rows=day?parseDaily(snap.value.day,market):parseMinutes(snap.value.data,market)
      }else{
        source=EM
        const id=emIdentifier(s,code)
        if(!id)return {error:'该市场暂无可核实的分时来源，请尝试日线'}
        snap=await emRequest(id,day)
        rows=parseEmSeries(snap.value,id,period,market)
        unit='来源单位'
      }
    }
    return {...metadata(snap,source,market),symbol:s,period,rows,interval,basis,unit,
      hasVolume:rows.some(r=>r.v!==null),asOf:rows.at(-1).t}
  }catch{
    return {source,error:snap?.error||'数据未返回或来源格式无法核验，暂不绘图'}
  }
}
export const publicData={readQuotes,readBreadth,readSessions,readBars}
