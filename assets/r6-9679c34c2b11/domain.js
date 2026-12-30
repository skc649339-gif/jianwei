// No DOM, storage or network. Inputs and date alignment are explicit for testing.
export const INDEX = {
  SHCOMP:['上证指数','CN','000001.SH'], SZCOMP:['深证成指','CN','399001.SZ'],
  STAR50:['科创50','CN','000688.SH'], CHINEXT:['创业板指','CN','399006.SZ'], HSI:['恒生指数','HK','HSI'],
  N225:['日经 225','JP','N225'], KOSPI:['韩国综合','KR','KOSPI'],
  DJI:['道琼斯','US','DJI'], IXIC:['纳斯达克','US','IXIC'],
  GOLD:['纽约黄金','FUT','GC'], WTI:['WTI 原油','FUT','CL'],
  BTC:['比特币','CRYPTO','BTC/USD'], ETH:['以太坊','CRYPTO','ETH/USD']
}
export const UNIVERSE=Object.keys(INDEX).filter(s=>s!=='STAR50')
export const NAMES={
  '600519':'贵州茅台','601318':'中国平安','300750':'宁德时代','600036':'招商银行','000001':'平安银行',
  '000858':'五粮液','600900':'长江电力', '002594':'比亚迪','00700':'腾讯控股','09988':'阿里巴巴',
  AAPL:'苹果', NVDA:'英伟达', MSFT:'微软', TSLA:'特斯拉', AMZN:'亚马逊', GOOGL:'谷歌', META:'Meta', AMD:'AMD'
}
export const MARKETS={CN:'沪深',HK:'港股',US:'美股',JP:'日股',KR:'韩股',FUT:'期货',CRYPTO:'加密'}
export const ZONE={CN:'北京',HK:'香港',US:'美东',JP:'东京',KR:'首尔',FUT:'美东',CRYPTO:'UTC'}
export const TZ={CN:'Asia/Shanghai',HK:'Asia/Hong_Kong',US:'America/New_York',JP:'Asia/Tokyo',KR:'Asia/Seoul',FUT:'America/New_York',CRYPTO:'UTC'}
export const CURRENCY={CN:'CNY',HK:'HKD',US:'USD',JP:'JPY',KR:'KRW',FUT:'USD',CRYPTO:'USD'}
export const signOf={CNY:'¥',HKD:'HK$',USD:'$',JPY:'¥',KRW:'₩'}
export const isIndex=s=>Object.hasOwn(INDEX,s)
export const normalize=s=>String(s??'').toUpperCase().trim().replace(/^(SH|SZ)(?=\d{6}$)|^HK(?=\d{5}$)/,'')
export const exchangeETF=s=>typeof s==='string'&&/^(?:159|51[01235678]|52[0123]|530|56[0-3]|58[89])\d{3}$/.test(s)
export const isShanghai=s=>s==='SHCOMP'||s==='STAR50'||/^[56]\d{5}$/.test(s)
export const validSymbol=s=>typeof s==='string' && (isIndex(s)||exchangeETF(s)||/^(?:[036]\d{5}|\d{5}|[A-Z]{1,6}(?:\.[A-Z])?)$/.test(s))
export const marketOf=s=>isIndex(s)?INDEX[s][1]:/^\d{6}$/.test(s)?'CN':/^\d{5}$/.test(s)?'HK':'US'
export const nameOf=(s,quotes={})=>INDEX[s]?.[0]||quotes[s]?.name||NAMES[s]||s
export const codeOf=s=>INDEX[s]?.[2]||s
export const currencyOf=s=>CURRENCY[marketOf(s)]
export function localDay(market='CN',at=Date.now()){
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone:TZ[market],year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(at)
  return ['year','month','day'].map(type=>parts.find(p=>p.type===type).value).join('-')
}
export function validDate(s){
  return typeof s==='string' && /^\d{4}-\d\d-\d\d$/.test(s) && Number.isFinite(Date.parse(s)) &&
    new Date(s).toISOString().slice(0,10)===s && s>='1970-01-01'
}
export const finite=Number.isFinite
export const pos=x=>finite(x)&&x>0
const clamp=x=>Math.min(100,Math.max(0,x))
export function sentiment(feed,now=Date.now()){
  if(!feed||feed.error||feed.parts?.length!==2||!feed.source) return null
  const [a,b]=feed.parts
  if(a?.code!=='000001'||b?.code!=='399106') return null
  for(const part of [a,b]){
    if(![part.up,part.down,part.flat].every(n=>Number.isInteger(n)&&n>=0&&n<=20000) ||
      part.up+part.down===0 || !finite(part.change)||Math.abs(part.change)>100||!pos(part.amount) ||
      typeof part.asOf!=='string'||!validDate(part.asOf.slice(0,10))||!part.asOf.endsWith('+08:00')||!finite(Date.parse(part.asOf))||
      Date.parse(part.asOf)>now+180000) return null
  }
  if(a.asOf.slice(0,10)!==b.asOf.slice(0,10)||Math.abs(Date.parse(a.asOf)-Date.parse(b.asOf))>600000) return null
  const up=a.up+b.up, down=a.down+b.down, flat=a.flat+b.flat
  const breadth=100*up/(up+down)
  const momentum=clamp(50+20*(a.change+b.change)/2)
  const score=Math.round(.7*breadth+.3*momentum)
  const mood=score<20?'低迷':score<40?'偏冷':score<60?'中性':score<80?'偏暖':'活跃'
  return {up,down,flat,breadth,momentum,score,mood,turnover:a.amount+b.amount,asOf:a.asOf<b.asOf?a.asOf:b.asOf}
}

// Decimal lot values are rounded to the nearest cent before summing.
export function cents(qty,price){
  if(!pos(qty)||!finite(price)||price<0||qty*price>1e11) return null
  const millionths=x=>BigInt(x.toFixed(6).replace('.',''))
  return Number((millionths(qty)*millionths(price)+5000000000n)/10000000000n)
}
export function checkLot(lot,at=Date.now()){
  if(!lot||!validSymbol(lot.symbol)||isIndex(lot.symbol)) return '请输入沪深、美股或港股股票代码'
  if(!['quote','manual','closed'].includes(lot.type)) return '请选择估值方式'
  if(![lot.qty,lot.cost].every(x=>pos(x)&&x<=1e9&&Number(x.toFixed(6))===x)||!pos(cents(lot.qty,lot.cost))) return '数量、成本须大于零，最多六位小数，总成本至少 0.01 且不超过千亿'
  const today=localDay(marketOf(lot.symbol),at)
  if(!validDate(lot.start)||lot.start>today) return '起始日期不能晚于标的市场当地日期'
  if(lot.type!=='quote'){
    if(!finite(lot.mark)||lot.mark<0||lot.mark>1e9||Number(lot.mark.toFixed(6))!==lot.mark||!finite(cents(lot.qty,lot.mark))) return '单价须为非负数，最多六位小数，金额不超过千亿'
    if(!validDate(lot.end)||lot.end<lot.start||lot.end>today) return '估值或结清日期应在起始日与市场当地今天之间'
  }
  return ''
}
export function valueLot(lot,quotes={}){
  const manual=lot.type!=='quote', closed=lot.type==='closed', q=quotes[lot.symbol]
  const date=manual?lot.end:typeof q?.asOf==='string'&&finite(Date.parse(q.asOf))?
    localDay(marketOf(lot.symbol),Date.parse(q.asOf)):null
  const price=manual?lot.mark:q?.price
  const okay=manual||(q?.symbol===lot.symbol&&q.currency===currencyOf(lot.symbol)&&q.source&&
    pos(price)&&finite(Date.parse(q.asOf))&&validDate(date)&&date>=lot.start)
  const cost=cents(lot.qty,lot.cost)
  const value=okay?cents(lot.qty,price):null
  const profit=finite(value)?value-cost:null
  return {...lot,closed,currency:currencyOf(lot.symbol),price:okay?price:null,value,costTotal:cost,profit,
    rate:finite(profit)&&cost>0?profit/cost*100:null,date,source:manual?(closed?'手填结清':'手填估值'):q?.source,
    asOf:manual?lot.end:q?.asOf,cached:!manual&&!!(q?.cached||q?.stale)}
}
export function portfolio(lots,quotes,currency){
  const records=lots.filter(l=>currencyOf(l.symbol)===currency).map(l=>valueLot(l,quotes))
  const closed=records.filter(l=>l.closed), open=records.filter(l=>!l.closed)
  const wins=closed.filter(l=>l.profit>0), losses=closed.filter(l=>l.profit<0)
  const sum=(group,field)=>group.reduce((x,l)=>x+l[field],0)
  const missing=records.filter(l=>!finite(l.value)).length
  const ready=!!records.length&&!missing
  const cost=sum(records,'costTotal'), realized=sum(closed,'profit')
  const unrealized=ready?sum(open,'profit'):null
  const openCost=sum(open,'costTotal')
  const total=ready?sum(records,'value'):null
  const pnl=ready?total-cost:null
  return {currency,records,open,closed,missing,ready,cost,realized,unrealized,total,pnl,openCost,
    unrealizedRate:ready&&openCost>0?unrealized/openCost*100:null,
    rate:ready&&cost>0?pnl/cost*100:null, cash:sum(closed,'value'), equity:ready?sum(open,'value'):null,
    wins:wins.length,losses:losses.length,winRate:closed.length?100*wins.length/closed.length:null,
    payoff:wins.length&&losses.length?(sum(wins,'profit')/wins.length)/(-sum(losses,'profit')/losses.length):null}
}
export function drawdown(values){
  if(values.length<2||values.some(v=>!finite(v)||v<0)) return null
  let peak=values[0], worst=0
  for(const value of values){
    peak=Math.max(peak,value)
    if(peak>0) worst=Math.max(worst,(peak-value)/peak)
  }
  return peak>0?worst*100:null
}
export function buildCurve(lots,series,benchmark,limit=120){
  if(!lots.length) return {points:[],drawdown:null,compared:false,missingDays:0}
  if(new Set(lots.map(l=>currencyOf(l.symbol))).size>1) throw Error('币种须分开')
  const symbols=[...new Set(lots.map(l=>l.symbol))]
  const lookup=s=>new Map((series[s]?.rows||[]).filter(r=>validDate(r.t)&&pos(r.c)).map(r=>[r.t,r.c]))
  const history=new Map(symbols.map(s=>[s,lookup(s)]))
  const bench=lookup(benchmark)
  const start=lots.map(l=>l.start).sort()[0]
  const cap=lots.filter(l=>l.type==='manual').map(l=>l.end).sort()[0]||'9999-12-31'
  const dates=new Set()
  for(const m of history.values()) for(const day of m.keys()) if(day>=start&&day<=cap) dates.add(day)
  for(const l of lots) if(l.type!=='quote'&&l.end<=cap) dates.add(l.end)
  const path=[]
  let missingDays=0
  for(const day of [...dates].sort()){
    let value=0, complete=true
    for(const lot of lots){
      const price=day<lot.start?lot.cost:lot.type!=='quote'&&day>=lot.end?lot.mark:history.get(lot.symbol)?.get(day)
      const v=cents(lot.qty,price)
      if(!finite(v)){complete=false;break}
      value+=v
    }
    if(complete) path.push({t:day,value,baseline:bench.get(day)})
    else missingDays++
  }
  const visible=path.slice(-limit)
  const common=visible.filter(p=>pos(p.baseline))
  const compared=common.length>=2&&common[0].value>0
  const aligned=compared?common:visible
  const first=aligned[0]
  const points=aligned.filter(()=>first?.value>0).map(p=>({...p,
    c:(p.value/first.value-1)*100,benchmark:compared?(p.baseline/first.baseline-1)*100:null}))
  return {points,compared,drawdown:drawdown(points.map(p=>p.value)),missingDays,
    skipped:visible.length-points.length}
}
export function movingAverage(rows,n){
  if(!Number.isInteger(n)||n<1) throw Error('窗口长度无效')
  return rows.map((_,i)=>{
    if(i+1<n) return null
    const values=rows.slice(i+1-n,i+1).map(row=>row.c)
    return values.every(pos)?values.reduce((s,v)=>s+v,0)/n:null
  })
}
export function candles(rows,period){
  if(period==='day') return rows
  const result=[]
  let lastKey
  for(const row of rows){
    const day=new Date(row.t+'T00:00:00Z')
    day.setUTCDate(day.getUTCDate()-(day.getUTCDay()+6)%7)
    const key=period==='week'?day.toISOString().slice(0,10):row.t.slice(0,7)
    if(lastKey!==key){result.push({...row});lastKey=key;continue}
    const last=result.at(-1)
    last.t=row.t;last.c=row.c;last.h=Math.max(last.h,row.h);last.l=Math.min(last.l,row.l)
    last.v=finite(last.v)&&finite(row.v)?last.v+row.v:null
  }
  return result
}
export function validAlert(a){
  return !!a&&validSymbol(a.symbol)&&['price','change'].includes(a.field)&&['gte','lte'].includes(a.op)&&
    finite(a.threshold)&&Math.abs(a.threshold)<=1e9&&(a.field!=='price'||a.threshold>0)
}
export function evaluateAlert(rule,q,{visible,online,now=Date.now(),session,mock=false}){
  const inactive=reason=>({rule,fired:false,reason})
  if(!rule.enabled) return inactive('已暂停')
  if(!visible||!online) return inactive('等待前台联网')
  if(!q||!validAlert(rule)||q.symbol!==rule.symbol||!q.source||!finite(q[rule.field])||!pos(q.price)||q.stale||!!q.mock!==mock) return inactive('等待有效行情')
  if(!mock){
    if(q.cached) return inactive('等待新报价')
    const age=now-Date.parse(q.asOf)
    if(!finite(age)||age<0||age>20*60000) return inactive('报价超时')
    const sessionAge=now-Date.parse(session?.asOf)
    if(['US','HK','CN'].includes(q.market)&&(!session?.active||!finite(sessionAge)||sessionAge<0||sessionAge>5*60000)) return inactive('等待开市状态')
    if(rule.observed&&Date.parse(q.asOf)<=Date.parse(rule.observed)) return inactive('等待新报价')
  }
  const hit=rule.op==='gte'?q[rule.field]>=rule.threshold:q[rule.field]<=rule.threshold
  const fired=hit&&!rule.hit
  return {rule:{...rule,hit,observed:q.asOf,...(fired?{last:q.asOf,value:q[rule.field]}:{})},
    fired,reason:hit?'已达条件':'监测中'}
}
