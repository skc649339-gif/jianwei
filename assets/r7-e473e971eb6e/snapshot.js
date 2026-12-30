// Build one observation per committed watch row. Only this explicit user action queries the full list.
import {currencyOf,marketOf,validSymbol,finite,pos,sentiment,validDate,ZONE} from './domain.js'
import {localMoment,sessionClock,priorSession,schedule} from './trading-days.js'
import {quoteStamp} from './daily.js'
import {localStamp} from './quotes.js'

export const BATCH=40,WORKERS=2
const sources=new Set(['腾讯行情','东方财富','CoinGecko'])
const provider=m=>m==='CRYPTO'?'CoinGecko':cash(m)?'腾讯行情':'东方财富'
const cash=m=>m==='CN'||m==='HK'||m==='US'
const sourceOK=(q,mock)=>q&&!!q.mock===mock&&(mock?q.source==='盈立 Mock · 模拟数据':sources.has(q.source))
const reject=reason=>({reason})
const forms=/^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-]\d\d:\d\d)$/
const stamp=v=>typeof v==='string'&&forms.test(v)&&validDate(v.slice(0,10))?Date.parse(v):NaN
const simulationTime=Date.parse('2026-06-19T05:00:00+08:00')

function context(mock,updated){
  const now=mock?simulationTime:updated
  const clocks=Object.fromEntries(['CN','HK','US'].map(m=>[m,sessionClock(m,now)]))
  return {clocks,mock,now}
}
function timing(q,m,c){
  const {now,mock,clocks}=c,ms=stamp(q.asOf)
  if(!sourceOK(q,mock)||!mock&&q.source!==provider(m)||q.error||q.cached||q.stale)return reject('来源、缓存或延迟待核')
  if(!finite(ms)||ms>now+180000)return reject('时间无效')
  if(!mock&&q.checkedAt!=null){
    const checked=stamp(q.checkedAt)
    if(!finite(checked)||checked>now+180000||ms>checked+180000)return reject('查询时间不符')
  }
  if(mock)return {date:q.asOf.slice(0,10),time:q.asOf.slice(11,16),phase:'模拟',ms}
  if(!cash(m)){
    if(now-ms>20*60000)return reject('无可核实的近期快照')
    let t
    try{t=localStamp(ms,m)}catch{return reject('时间无效')}
    return {date:t.slice(0,10),time:t.slice(11,16),phase:m==='CRYPTO'?'近24时':'快照',ms}
  }
  const clock=clocks[m],t=localMoment(m,ms)
  if(!clock||!t||!clock.latest)return reject('交易日历待核')
  if(t.date!==clock.latest)return reject('非最近交易日')
  const when=quoteStamp({symbol:q.symbol,start:'1970-01-01'},q,{market:m,clock,mock,now,currency:currencyOf(q.symbol)})
  if(when.reason)return reject(when.reason)
  const close=schedule(m,t.date).close
  const lunch=m==='CN'?690:m==='HK'?720:0
  if(when.delayed||clock.phase==='午休'&&t.minute<lunch-20)return reject('盘中报价过旧')
  if(lunch&&t.minute>lunch&&t.minute<780&&!(m==='HK'&&close<780))return reject('午休时段待核')
  if(when.finished||when.closingTick){
    if(!when.closingTick)return reject('收盘价未核实')
    // The standard snapshot can be published after the bell. Never use an extended-session price.
    if(m==='US'&&t.minute>close)return reject('收盘口径待核')
    if(m==='HK'&&clock.phase==='盘中'&&!when.finished)return {date:t.date,time:t.clock,phase:'收盘竞价',ms}
    return {date:t.date,time:t.clock,phase:'收盘',ms}
  }
  if(clock.phase==='收盘核对中')return reject('收盘价待核')
  return {date:t.date,time:t.clock,phase:clock.phase,ms}
}

function inspect(s,q,c){
  if(!q)return reject('未取得报价')
  const m=marketOf(s)
  if(q.symbol!==s||q.currency!==currencyOf(s)||q.market!==m||!pos(q.price)||q.price>1e9)
    return reject('代码、币种或价格异常')
  if(q.suspended||q.afterHours||q.preMarket||q.postMarket||q.adjusted||q.corporateAction||q.split||q.dividend)
    return reject('停牌或交易口径待核')
  const at=timing(q,m,c)
  if(at.reason)return at
  const item={market:m,zone:ZONE[m],source:q.source,...at,quote:q}
  if(q.referenceConflict)return reject('涨跌幅与前收不符')
  if(!finite(q.change)||q.change<=-100||q.change>99999.99)return {...item,reason:'涨跌幅缺失或冲突'}
  if(m!=='CRYPTO'){
    if(!pos(q.previous)||q.previous>1e9)return {...item,reason:'缺少前收'}
    if(q.previousDate&&cash(m)&&q.previousDate!==priorSession(m,at.date))return {...item,reason:'前收日期不符'}
    const ratio=(q.price/q.previous-1)*100
    if(Math.abs(ratio-q.change)>.025||ratio*q.change<0||ratio===0&&q.change!==0||!q.change&&Math.abs(ratio)>.00501)
      return reject('涨跌幅与前收不符')
  }
  const change=Number(q.change.toFixed(2))
  return {...item,change,reason:''}
}

function moodOf(data,c){
  if(!sourceOK(data,c.mock)||!c.mock&&data.source!=='东方财富'||data.stale||data.cached||!Array.isArray(data.parts)||data.parts.length!==2)return null
  const score=sentiment(data,c.now)
  if(!score)return null
  const clock=c.clocks.CN
  const times=data.parts.map(p=>localMoment('CN',stamp(p.asOf)))
  if(!clock||times.some(t=>!t||t.date!==clock.latest||t.minute<570||t.minute>990))return null
  const closed=clock.complete||clock.date!==clock.latest||clock.phase==='收盘核对中'
  if(closed&&times.some(t=>t.minute<900)||times.some(t=>t.minute>690&&t.minute<780))return null
  if(!closed&&data.parts.some(p=>c.now-stamp(p.asOf)>20*60000&&
     !(clock.phase==='午休'&&localMoment('CN',stamp(p.asOf)).minute>=670)))return null
  return {...score,date:times[0].date,phase:c.mock?'模拟':closed?'收盘':clock.phase,source:data.source,time:score.asOf.slice(11,16)}
}

function validateBook(book){
  if(!Array.isArray(book?.items)||!Number.isInteger(book.held)||book.held<0||
     book.items.length+book.held>2000||book.items.some(r=>!r||typeof r!=='object'))throw Error('watch')
}

export function reconcile(book,items,breadth,{now=Date.now(),mock=false,offline=false}={}){
  validateBook(book)
  const seen=new Set(),c=context(mock,now),quotes={},groups=new Map()
  let supported=0
  const rows=book.items.map(({label,symbol:s,verify},index)=>{
    const row={index,label,symbol:s}
    if(!s||!validSymbol(s)||s==='BRNOW')return {...row,reason:verify?'名称与代码待核':'暂无同口径来源'}
    if(seen.has(s))throw Error('watch')
    supported++;seen.add(s)
    const v=offline?reject('当前离线'):inspect(s,items?.[s],c)
    if(v.quote)quotes[s]=v.quote
    if(!v.reason){
      const id=[v.market,v.date,v.source,v.phase].join('|')
      if(!groups.has(id))groups.set(id,{market:v.market,date:v.date,source:v.source,phase:v.phase,
        early:v.time,late:v.time,up:0,down:0,flat:0})
      const g=groups.get(id)
      g[v.change>0?'up':v.change<0?'down':'flat']++
      if(g.early>v.time)g.early=v.time
      if(g.late<v.time)g.late=v.time
    }
    return {...row,...v}
  })
  const valid=rows.filter(r=>!r.reason)
  const top=valid.filter(r=>r.change!==0).sort((a,b)=>Math.abs(b.change)-Math.abs(a.change)||
    (a.symbol<b.symbol?-1:a.symbol>b.symbol?1:0)).slice(0,30).map(r=>({symbol:r.symbol,change:r.change,market:r.market}))
  const total=rows.length,count=valid.length
  return {mock,now,rows,groups:[...groups.values()],quotes,seen,held:book.held,total,count,top,supported,
    missing:total-count,unsupported:total-supported,failed:supported-count,offline,mood:offline?null:moodOf(breadth,c)}
}

export function holdingQuotes(scan,lots,previous){
  const c=context(scan.mock,scan.now),usable={...scan.quotes}
  // A holding outside the watchlist never expands this query. A failed watch row cannot use a page value.
  for(const lot of lots){
    const s=lot.symbol
    if(lot.type!=='quote'||scan.seen.has(s)||usable[s]||scan.offline||!validSymbol(s))continue
    const v=inspect(s,previous?.[s],c)
    if(v.quote)usable[s]=v.quote
  }
  return usable
}

function rest(ms,signal){
  return new Promise(resolve=>{
    if(signal.aborted||!ms)return resolve()
    const id=setTimeout(done,ms)
    signal.addEventListener('abort',done,{once:true})
    function done(){
      signal.removeEventListener('abort',done)
      clearTimeout(id)
      resolve()
    }
  })
}
export async function refreshSnapshot(book,feed,{signal,progress,online=true,mock=false,gap=150,now=Date.now}){
  const assertOpen=()=>{if(signal.aborted)throw Error('cancelled')}
  assertOpen()
  validateBook(book)
  const total=book.items.length
  const lists=[[],[],[]],batches=[],items={}
  for(const {symbol:s} of book.items){
    if(!validSymbol(s)||s==='BRNOW')continue
    const market=marketOf(s)
    lists[cash(market)?0:market==='CRYPTO'?2:1].push(s)
  }
  const wanted=lists.flat().length
  if(new Set(lists.flat()).size!==wanted)throw Error('watch')
  for(const list of lists)for(let i=0;i<list.length;i+=BATCH)batches.push(list.slice(i,i+BATCH))
  let done=total-wanted,index=0,finished=0,received=0
  const report=()=>progress?.({done,total,received,finished,batches:batches.length,unsupported:total-wanted})
  report()
  if(!online&&!mock){
    done=total;report()
    return reconcile(book,{},null,{now:now(),offline:true})
  }
  async function worker(){
    while(index<batches.length){
      assertOpen()
      const group=batches[index++]
      let data
      try{data=await feed.readQuotes(group,signal)}catch{/* fail just this batch */}
      assertOpen()
      for(const s of group){
        const q=data?.items?.[s]
        if(q?.symbol===s){items[s]=q;received++}
      }
      done+=group.length;finished++;report()
      if(index<batches.length&&!mock)await rest(gap,signal)
    }
  }
  async function mood(){
    try{return await feed.readBreadth(signal)}catch{return null}
  }
  const [breadth]=await Promise.all([mood(),...Array.from({length:Math.min(batches.length,WORKERS)},worker)])
  assertOpen()
  if(done!==total||finished!==batches.length)throw Error('incomplete')
  return reconcile(book,items,breadth,{now:now(),mock})
}
