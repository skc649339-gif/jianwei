import {INDEX, NAMES, ZONE, portfolio, validSymbol, marketOf, currencyOf} from './domain.js'
import {publicData} from './quotes.js'
export {publicData}

// A separate local example. No account, sign-in or remote connection.
export const MOCK='盈立 Mock · 模拟数据'
export const MOCK_DATE='2026-06-18'
const base={'600519':1507,'601318':65,'300750':254,'00700':448,AAPL:192,NVDA:156,MSFT:482,TSLA:293,
  SHCOMP:3620,SZCOMP:10900,CHINEXT:2470,HSI:23600,IXIC:21000,DJI:42000,N225:42300,KOSPI:3200,GOLD:3220,WTI:74,BTC:81000,ETH:2400}
const simulatedLots=[
  {id:'s1',symbol:'300750',start:'2026-03-12',qty:200,cost:214.8,type:'quote'},
  {id:'s2',symbol:'601318',start:'2026-03-20',qty:800,cost:70.8,type:'quote'},
  {id:'s3',symbol:'600519',start:'2026-04-08',qty:20,cost:1432.5,type:'closed',mark:1524,end:'2026-05-22'},
  {id:'s4',symbol:'601318',start:'2026-03-25',qty:200,cost:66.2,type:'closed',mark:64.1,end:'2026-05-15'},
  {id:'s5',symbol:'AAPL',start:'2026-02-18',qty:60,cost:164,type:'quote'},
  {id:'s6',symbol:'NVDA',start:'2026-03-12',qty:40,cost:121,type:'quote'},
  {id:'s7',symbol:'00700',start:'2026-04-02',qty:30,cost:408,type:'quote'}
]
const round=x=>Math.round(x*100)/100
const mockStamp=s=>({CN:'15:00:00+08:00',US:'16:00:00-04:00',HK:'16:00:00+08:00',
  JP:'15:30:00+09:00',KR:'15:30:00+09:00',FUT:'16:00:00-04:00',CRYPTO:'16:00:00+00:00'})[marketOf(s)]
const synthetic={source:MOCK,delay:'非真实行情',mock:true,cached:false,checkedAt:'2026-06-18T16:00:00+08:00'}
function daily(symbol){
  let seed=Array.from(symbol).reduce((v,c)=>v*13+c.charCodeAt(0),13)>>>0
  const rnd=()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296}
  const rows=[]
  const end=new Date(MOCK_DATE+'T12:00:00Z')
  let p=base[symbol]||50+Math.floor(200*rnd())
  for(let i=0;rows.length<270;i++){
    const day=new Date(end.getTime()-i*86400000)
    if([0,6].includes(day.getUTCDay()) && marketOf(symbol)!=='CRYPTO') continue
    const c=round(p)
    p=c*(1+(rnd()-.54)*.052)
    const o=round(p*(1+(rnd()-.5)*.012))
    rows.unshift({t:day.toISOString().slice(0,10),o,c,h:round(Math.max(o,c)*(1+rnd()*.018)),
      l:round(Math.min(o,c)*(1-rnd()*.018)),v:Math.floor((.5+rnd()**3)*1.8e6)})
  }
  if(symbol==='SHCOMP'){
    const prior=rows.at(-2)
    prior.c=round(rows.at(-1).c/1.0082)
    prior.h=Math.max(prior.h,prior.c)
    prior.l=Math.min(prior.l,prior.c)
  }
  return rows
}
function intraday(s,days){
  const market=marketOf(s), points=[]
  const day=days.at(-1)
  const n=market==='CN'?240:market==='HK'?330:market==='US'?390:300
  const start=['US','CN','HK'].includes(market)?570:540
  for(let i=0;i<=n;i++){
    const x=i/n
    const minute=start+i+(market==='CN'&&i>120?90:market==='HK'&&i>150?60:0)
    const clock=String(Math.floor(minute/60)).padStart(2,'0')+':'+String(minute%60).padStart(2,'0')
    const noise=(Math.sin(x*14)+.62*Math.cos(x*38)+.23*Math.sin(x*147)+.19*Math.sin(x*313))*Math.sin(x*Math.PI)
    points.push({t:MOCK_DATE+' '+clock,c:round(day.o+(day.c-day.o)*x+day.c*noise*.006),v:Math.round((2+Math.sin(x*300))*(1+Math.cos(x*6.28)**2)*3400)})
  }
  return points
}
export class SimulatedSource {
  status(){return {id:'uSMART HK',state:'mock',label:'本地模拟',mock:true}}
  readQuotes(symbols){
    const items={}
    for(const s of symbols.filter(validSymbol)){
      const days=daily(s), a=days.at(-1), b=days.at(-2)
      items[s]={...synthetic,symbol:s,name:INDEX[s]?.[0]||NAMES[s]||s,currency:currencyOf(s),market:marketOf(s),
        price:a.c,previous:b.c,change:round((a.c/b.c-1)*100),open:a.o,high:a.h,low:a.l,
        asOf:MOCK_DATE+'T'+mockStamp(s),zone:ZONE[marketOf(s)]}
    }
    return {items,failed:{}}
  }
  readBars(symbol,period){
    const days=daily(symbol), rows=period==='day'?days:intraday(symbol,days)
    return {...synthetic,symbol,period,rows,unit:'模拟单位',basis:'模拟',zone:ZONE[marketOf(symbol)],
      interval:period==='day'?'日线':'1 分钟',asOf:rows.at(-1).t}
  }
  readHoldings(){return simulatedLots.map(l=>({...l,mock:true,source:MOCK}))}
  readAssets(currency){
    const lots=this.readHoldings(), q=this.readQuotes(lots.map(l=>l.symbol))
    return {...synthetic,...portfolio(lots,q.items,currency)}
  }
  readBreadth(){
    const asOf=MOCK_DATE+'T15:00:00+08:00'
    return {...synthetic,asOf,parts:[
      {name:'沪市',code:'000001',up:1411,down:835,flat:53,amount:612350000000,change:.82,asOf},
      {name:'深市',code:'399106',up:1775,down:975,flat:80,amount:811470000000,change:.66,asOf}
    ]}
  }
  readSessions(){
    const asOf=MOCK_DATE+'T15:00:00+08:00'
    return {...synthetic,asOf,venues:Object.fromEntries(['SH','SZ','US','HK'].map(s=>[s,{label:'模拟',active:true}]))}
  }
}
export const simulator=new SimulatedSource()
export function resolveSource(mode){
  return mode==='mock'?{broker:simulator,feed:simulator}:{broker:null,feed:publicData}
}
