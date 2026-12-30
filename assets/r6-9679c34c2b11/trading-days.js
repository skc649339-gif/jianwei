// Exchange-local cash equity sessions. Dates are from SSE, HKEX and NYSE/Nasdaq notices.
// Unsupported years return 'unknown'. Do not extrapolate a weekday calendar.
import {TZ,validDate} from './domain.js'

const holidays={
  CN:{
    2025:'0101 0128 0129 0130 0131 0203 0204 0404 0501 0502 0505 0602 1001 1002 1003 1006 1007 1008',
    2026:'0101 0102 0216 0217 0218 0219 0220 0223 0406 0501 0504 0505 0619 0925 1001 1002 1005 1006 1007',
    2027:'0101 0205 0208 0209 0210 0211 0212 0405 0503 0504 0505 0609 0915 1001 1004 1005 1006 1007'
  },
  HK:{
    2025:'0101 0129 0130 0131 0404 0418 0421 0501 0505 0701 1001 1007 1029 1225 1226',
    2026:'0101 0217 0218 0219 0403 0406 0407 0501 0525 0619 0701 1001 1019 1225',
    2027:'0101 0208 0209 0326 0329 0405 0513 0609 0701 0916 1001 1008 1227'
  },
  US:{
    2025:'0101 0109 0120 0217 0418 0526 0619 0704 0901 1127 1225',
    2026:'0101 0119 0216 0403 0525 0619 0703 0907 1126 1225',
    2027:'0101 0118 0215 0326 0531 0618 0705 0906 1125 1224'
  }
}
const shortDays={
  HK:new Set(['2025-01-28','2025-12-24','2025-12-31','2026-02-16','2026-12-24','2026-12-31','2027-02-05','2027-12-24','2027-12-31']),
  US:new Set(['2025-07-03','2025-11-28','2025-12-24','2026-11-27','2026-12-24','2027-11-26'])
}
const formatters=new Map()
export function localMoment(market,ms){
  if(!Object.hasOwn(holidays,market)||!Number.isFinite(ms)||Math.abs(ms)>8.64e15)return null
  if(!formatters.has(market))formatters.set(market,new Intl.DateTimeFormat('en-CA',{
    timeZone:TZ[market],hourCycle:'h23',year:'numeric',month:'2-digit',day:'2-digit',
    hour:'2-digit',minute:'2-digit',second:'2-digit'}))
  const v=Object.fromEntries(formatters.get(market).formatToParts(ms).map(k=>[k.type,k.value]))
  return {date:v.year+'-'+v.month+'-'+v.day,clock:v.hour+':'+v.minute,minute:+v.hour*60+Number(v.minute)}
}
const schedules=new Map()
export function schedule(market,date){
  if(!Object.hasOwn(holidays,market)||typeof date!=='string'||date.length!==10)return null
  const key=market+date
  if(schedules.has(key))return schedules.get(key)
  const list=holidays[market][date.slice(0,4)]
  if(!list||!validDate(date))return null
  const week=new Date(date+'T00:00Z').getUTCDay()
  const open=week>0&&week<6&&!list.split(' ').includes(date.slice(5).replace('-',''))
  const half=!!shortDays[market]?.has(date)
  const close=market==='CN'?900:market==='US'?(half?780:960):(half?730:970)
  const item={open,half,close}
  schedules.set(key,item)
  return item
}
export function priorSession(market,date){
  if(!validDate(date))return null
  const from=Date.parse(date)
  for(let i=1;i<=20;i++){
    const d=new Date(from-86400000*i).toISOString().slice(0,10)
    const s=schedule(market,d)
    if(!s)return null
    if(s.open)return d
  }
  return null
}
export function sessionClock(market,at){
  const now=localMoment(market,at)
  if(!now)return null
  const s=schedule(market,now.date)
  if(!s)return null
  const begun=s.open&&now.minute>=570
  const complete=begun&&now.minute>=s.close+10
  const lunch=begun&&((market==='CN'&&now.minute>=690&&now.minute<780)||
    (market==='HK'&&!s.half&&now.minute>=720&&now.minute<780))
  const phase=!s.open?'休市':!begun?'盘前':lunch?'午休':now.minute<s.close?'盘中':complete?'已收盘':'收盘核对中'
  const prior=priorSession(market,now.date)
  return {...now,phase,begun,complete,latest:begun?now.date:prior,settled:complete?now.date:prior}
}
