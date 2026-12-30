// All monetary inputs to a sum are integer cents. No revaluation or rewriting of old lots here.
import {cents,currencyOf,validDate,validSymbol,isIndex,finite,pos,ZONE} from './domain.js'
import {localMoment,priorSession,schedule,sessionClock} from './trading-days.js'

const venues={CNY:'CN',USD:'US',HKD:'HK'}
const samePrice=(a,b)=>pos(a)&&pos(b)&&Math.abs(a-b)<.000001
const empty=(reason,extra={})=>({...extra,amount:null,rate:null,base:null,reason})
const hasAction=r=>!!(r?.corporateAction||r?.action||r?.split||r?.dividend)
const ISO=/^(\d{4}-\d\d-\d\d)T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-](?:0\d|1[0-4]):[0-5]\d)$/
const time=value=>typeof value==='string'&&ISO.test(value)&&validDate(value.slice(0,10))?Date.parse(value):NaN
const usableLot=l=>l&&validSymbol(l.symbol)&&!isIndex(l.symbol)&&[l.qty,l.cost].every(v=>pos(v)&&v<=1e9&&Number(v.toFixed(6))===v)&&pos(cents(l.qty,l.cost))&&
  validDate(l.start)&&['quote','manual','closed'].includes(l.type)&&(l.type==='quote'||validDate(l.end)&&l.end>=l.start)
const priceOk=p=>pos(p)&&p<=1e9

function compute(lot,date,price,previous,extra){
  if(!usableLot(lot)||date<lot.start)return empty('报价早于持仓起始日',extra)
  if(lot.type==='closed'&&lot.end<=date)return empty('该日已结清',extra)
  if(!priceOk(price))return empty('价格无效',extra)
  const first=lot.start===date
  const reference=first?lot.cost:previous
  if(!priceOk(reference))return empty(first?'缺少有效成本':'缺少前收',extra)
  const base=cents(lot.qty,reference),value=cents(lot.qty,price)
  if(!pos(base)||!finite(value))return empty('金额超出精度范围',extra)
  return {...extra,date,first,price,reference,base,value,amount:value-base,rate:(value-base)/base*100,reason:''}
}
function inspectSeries(lot,series,ctx){
  const s=series[lot.symbol]
  if(!s?.rows?.length||!Array.isArray(s.rows)||s.error)return {error:'缺少日线'}
  const {market,mock}=ctx
  if(s.symbol!==lot.symbol||s.period!=='day'||typeof s.source!=='string'||!s.source.trim()||!!s.mock!==mock||
     s.currency&&s.currency!==ctx.currency||s.market&&s.market!==market||
     s.basis!==(mock?'模拟':'不复权')||s.stale)return {error:'日线口径待核'}
  const rows=new Map()
  let prior=''
  for(const r of s.rows){
    if(!validDate(r?.t)||r.t<=prior||r.t>ctx.clock.date)return {error:'日线日期异常'}
    prior=r.t
    if(!schedule(market,r.t)?.open)continue
    rows.set(r.t,r)
  }
  if(s.asOf&&s.asOf!==prior)return {error:'日线日期不符'}
  const seen=time(s.checkedAt)
  if(!mock&&s.checkedAt!=null&&(!finite(seen)||seen>ctx.now+180000))return {error:'日线时间待核'}
  const checked=localMoment(market,seen)
  return {rows,source:s.source,checked,cached:!!s.cached}
}
function closeError(row,date,bars,ctx){
  if(!row||!priceOk(row.c))return '缺收盘价'
  if(row.partial||row.final===false||row.suspended||row.v!=null&&!pos(row.v))return '收盘未核实'
  if(!ctx.mock){
    const observed=bars.checked
    if(observed&&(date>observed.date||date===observed.date&&observed.minute<schedule(ctx.market,date).close+10))return '收盘未核实'
    if(!observed&&date===ctx.clock.date)return '收盘未核实'
  }
  return ''
}
function comparisonIssue(price,previous){
  // A large discontinuity may reflect a split or a different price basis. Do not guess a factor.
  return priceOk(previous)&&Math.abs(price/previous-1)>.35?'价格跳变待核':''
}
export function quoteStamp(lot,q,ctx){
  if(!ctx.clock)return empty('交易日历待核')
  if(!q||q.error||q.symbol!==lot.symbol||q.currency!==ctx.currency||q.market!==ctx.market||
     !q.source||typeof q.source!=='string'||!q.source.trim()||!!q.mock!==ctx.mock||
     !priceOk(q.price))return empty('缺少有效报价')
  const ms=time(q.asOf)
  const when=localMoment(ctx.market,ms),clock=ctx.clock
  if(!when||ms>ctx.now+180000)return empty('报价时间无效')
  const seen=time(q.checkedAt)
  if(!ctx.mock&&q.checkedAt!=null&&(!finite(seen)||seen>ctx.now+180000||ms>seen+180000))return empty('报价抓取时间待核')
  const d=when.date,cal=schedule(ctx.market,d),extra={date:d,clock:when.clock,cached:!!q.cached,source:q.source,ms}
  if(!cal?.open||when.minute<570||q.afterHours||q.preMarket||q.postMarket)return empty('非交易时段报价',extra)
  if(q.stale||q.suspended||d!==clock.latest)return empty(d<lot.start?'报价早于持仓起始日':'等待最新交易日报价',extra)
  const finished=d!==clock.date||clock.complete
  const minFinal=cal.close-(ctx.market==='HK'?10:0)
  if(finished&&when.minute<minFinal)return empty('尚无有效收盘报价',extra)
  if(ctx.market==='US'&&when.minute>cal.close+15||ctx.market==='HK'&&when.minute>cal.close+30||
     ctx.market==='CN'&&when.minute>cal.close+90)return empty('盘后口径待核',extra)
  const delayed=!finished&&clock.phase==='盘中'&&ctx.now-ms>20*60000
  return {...extra,delayed,finished,afterClose:when.minute>cal.close,closingTick:when.minute>=minFinal,reason:''}
}
function quoteLot(lot,q,bars,ctx){
  if(lot.type==='manual')return empty('手填估值缺少可核对的前收')
  if(!q&&!bars.error&&ctx.clock?.latest&&ctx.clock.latest===ctx.clock.settled){
    // Only a completed trading day can substitute for a missing quote. Never carry it into a new session.
    const date=ctx.clock.latest
    if(date>=lot.start&&bars.rows.has(date)){
      const r=historyLot(lot,date,bars,ctx)
      return {...r,closingBar:true}
    }
  }
  const stamp=quoteStamp(lot,q,ctx)
  if(stamp.reason)return stamp
  const {date}=stamp
  if(date<lot.start)return empty('报价早于持仓起始日',stamp)
  const sameFeed=bars.source===q.source
  const current=bars.rows?.get(date)
  if(q.adjusted||q.basis&&q.basis!=='不复权'&&!(ctx.mock&&q.basis==='模拟'))return empty('报价口径待核',stamp)
  if(hasAction(q)||hasAction(current))return empty('公司行动待核',stamp)
  if(current?.suspended||current?.v===0)return empty('该日成交待核',stamp)
  if(stamp.afterClose){
    if(!stamp.finished||!sameFeed||closeError(current,date,bars,ctx)||!samePrice(current.c,q.price))return empty('盘后口径待核',stamp)
    stamp.closingBar=true
  }
  if(stamp.finished&&sameFeed&&current&&!closeError(current,date,bars,ctx)&&!samePrice(current.c,q.price))
    return empty('报价与收盘不符',stamp)
  if(lot.start!==date){
    const prev=priorSession(ctx.market,date)
    if(!prev||lot.start>prev)return empty('前一交易日待核',stamp)
    if(q.previousDate&&q.previousDate!==prev)return empty('前收日期不符',stamp)
    if(!priceOk(q.previous))return empty('缺少前收',stamp)
    if(q.referenceConflict||
       finite(q.change)&&Math.abs((q.price/q.previous-1)*100-q.change)>.25)
      return empty('前收口径不符',stamp)
    const prior=bars.rows?.get(prev)
    if(sameFeed&&prior&&!samePrice(prior.c,q.previous))return empty('前收与日线不符',stamp)
    if(sameFeed&&closeError(prior,prev,bars,ctx))
      return empty('前一交易日缺值',stamp)
    const gap=comparisonIssue(q.price,q.previous)
    if(gap)return empty(gap,stamp)
    stamp.previousDate=prev
    stamp.evidence=sameFeed?'与同源日线核对':q.previousDate?'来源已标前收日':'来源前收，日期按交易日历推定'
  }
  return compute(lot,date,q.price,q.previous,stamp)
}

// A closed batch still participates before its settlement date. Exclude the entire exit day.
function historyLot(lot,date,bars,ctx){
  const extra={date,source:bars.source,cached:bars.cached}
  if(lot.type==='manual'&&date>=lot.end)return empty('手填日及以后缺少可核验估值',extra)
  if(bars.error)return empty(bars.error,extra)
  const row=bars.rows.get(date)
  const error=closeError(row,date,bars,ctx)
  if(error)return empty(error,extra)
  if(hasAction(row))return empty('公司行动待核',extra)
  const prev=priorSession(ctx.market,date),prior=bars.rows.get(prev)
  const q=ctx.quotes[lot.symbol]
  const quoted=q&&date===ctx.clock.latest&&bars.source===q.source?quoteStamp(lot,q,ctx):null
  if(quoted?.date===date&&!quoted.reason&&quoted.finished){
    if(hasAction(q)||!samePrice(q.price,row.c))return empty('收盘口径待核',extra)
    if(lot.start!==date&&(q.referenceConflict||q.previousDate&&q.previousDate!==prev||pos(q.previous)&&!samePrice(q.previous,prior?.c)))return empty('前收口径不符',extra)
  }
  if(date!==lot.start){
    if(!prev||prev<lot.start||closeError(prior,prev,bars,ctx))return empty('缺前收',extra)
    if(row.previousDate&&row.previousDate!==prev||row.previous!=null&&!samePrice(row.previous,prior.c))return empty('前收口径不符',extra)
    const gap=comparisonIssue(row.c,prior.c)
    if(gap)return empty(gap,extra)
    extra.previousDate=prev
  }
  return compute(lot,date,row.c,prior?.c,extra)
}
function summarize(rows,date=null){
  const days=new Set(rows.map(r=>r.date).filter(Boolean))
  const missing=rows.filter(r=>!finite(r.amount))
  const extra={date:date||(days.size===1?[...days][0]:null),count:rows.length,missing:missing.length,
    cached:rows.some(r=>r.cached),delayed:rows.some(r=>r.delayed),closingBar:rows.some(r=>r.closingBar),rows}
  if(!rows.length)return empty('暂无在持批次',extra)
  if(days.size>1)return empty('交易日不一致，暂不合计',extra)
  if(missing.length)return empty(missing.length===1?missing[0].reason:missing.length+' 笔缺少可核对数据',extra)
  const amount=rows.reduce((a,r)=>a+r.amount,0),base=rows.reduce((a,r)=>a+r.base,0)
  if(!Number.isSafeInteger(amount)||!Number.isSafeInteger(base)||base<=0)return empty('基准金额无效',extra)
  return {...extra,amount,base,rate:amount/base*100,reason:''}
}
export function dailyBook(lots,quotes,series,currency,{now=Date.now(),mockDate=null}={}){
  const market=venues[currency],mock=!!mockDate
  if(mock)now=Date.parse(mockDate+(market==='US'?'T22:00Z':'T10:30Z'))
  const clock=sessionClock(market,now)
  const ctx={currency,market,clock,now,quotes,mock}
  const records=lots.filter(l=>l&&currencyOf(l.symbol)===currency)
  const open=records.filter(l=>l.type!=='closed')
  const sources=new Map()
  for(const lot of records)if(!sources.has(lot.symbol))sources.set(lot.symbol,clock?inspectSeries(lot,series,ctx):{error:'交易日历待核'})
  const rows=open.map(lot=>({...quoteLot(lot,quotes[lot.symbol],sources.get(lot.symbol),ctx),lot}))
  const summary=summarize(rows)
  const times=[...new Set(rows.filter(r=>r.clock).map(r=>r.clock))].sort()
  summary.clocks=times.length>1?times[0]+'–'+times.at(-1):times[0]||''
  summary.title=mock?'模拟交易日浮盈':summary.reason&&rows.some(r=>r.date&&r.date!==clock?.latest)?'交易日浮盈待核':summary.cached?'缓存交易日浮盈':summary.delayed?'延迟快照浮盈':
    summary.closingBar?'收盘浮动盈亏':summary.date&&summary.date!==clock?.date?'最近交易日浮盈':'今日浮动盈亏'
  const sourceNames=[...new Set([...sources.values()].filter(v=>v.source).map(v=>v.source))]
  const historyInfo={sourceNames,cached:[...sources.values()].some(v=>v.cached),dates:[],reason:''}
  const first=records.map(l=>l.start).filter(validDate).sort()[0]
  const held=(lot,d)=>lot.start<=d&&(lot.type!=='closed'||lot.end>d)
  if(!clock?.settled)historyInfo.reason='暂无可核实的交易日历'
  else if(!first)historyInfo.reason='暂无持仓记录'
  else if(!sourceNames.length)historyInfo.reason='缺少可核验的不复权日线'
  else{
    // Walk *scheduled* days, not adjacent feed rows. A suspension must not bridge a price gap.
    let d=clock.settled
    for(let i=0;d&&d>=first&&i<120;i++,d=priorSession(market,d)){
      if(records.some(l=>held(l,d)))historyInfo.dates.push(d)
    }
    if(!historyInfo.dates.length)historyInfo.reason='近 120 个已收盘交易日没有在持批次'
  }
  function onDay(date){
    if(!historyInfo.dates.includes(date))return null
    const parts=records.filter(l=>held(l,date)).map(lot=>({...historyLot(lot,date,sources.get(lot.symbol),ctx),lot}))
    return summarize(parts,date)
  }
  return {summary,historyInfo,onDay,clock,zone:ZONE[market],market,currency,mock}
}
