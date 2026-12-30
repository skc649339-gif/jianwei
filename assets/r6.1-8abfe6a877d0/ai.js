// Only derived values cross this boundary. Never serialize a state object, quote or lot.
import {MARKETS,marketOf,localDay,currencyOf,validDate,validSymbol,portfolio,sentiment,pos,finite} from './domain.js'

export const POLICY=Object.freeze({attempts:3,bytes:2048,asOf:'2026-12-30'})
// Each immutable choice owns its model, effort, price and combined token ceiling.
// Accept only these references at the network boundary, never an arbitrary object.
const sol={model:'gpt-6.2-sol',name:'GPT‑6.2 Sol',inputPrice:2,outputPrice:10,
  catalog:'https://api.openai.com/v1/models/gpt-6.2-sol'}
const astra={model:'gpt-6.3-astra',name:'GPT‑6.3 Astra',inputPrice:8,outputPrice:40,
  catalog:'https://api.openai.com/v1/models/gpt-6.3-astra'}
const option=(spec,effort,label,output)=>Object.freeze({...spec,effort,label,output})
export const SOL=option(sol,'low','低',2048)
export const DEPTHS=Object.freeze([
  option(astra,'low','低',4096),
  option(astra,'medium','中',8192),
  option(astra,'high','高',12288),
  option(astra,'xhigh','xHigh',16384),
  option(astra,'max','Max',25000)
])
export const ASTRA=DEPTHS[1]
export const approved=p=>p===SOL||DEPTHS.includes(p)
export const ENDPOINT='https://api.openai.com/v1/responses'
export const billingDay=(now=Date.now())=>localDay('CN',now)
const byteLength=s=>new TextEncoder().encode(s).length
const stamp=/^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d{1,3})?)?(?:Z|[+-]\d\d:\d\d)$/
const rate=v=>finite(v)?(v>0?'+':'')+v.toFixed(2)+'%':'不可算'
function range(days){
  const values=days.filter(validDate).sort()
  return values.length?values[0]+(values[0]===values.at(-1)?'':' 至 '+values.at(-1)):'日期未知'
}

export function makePacket(state,total,now=Date.now()){
  const mock=state.mode==='mock'
  const lines=[
    '见微 · '+(mock?'盈立 Mock，全为合成示例':'本机汇总，仅限当前页面已有数据'),
    '【在持】按币种列累计未实现收益率，不含结清批次。'
  ]
  function usable(symbol){
    const q=state.quotes[symbol]
    if(!q||q.symbol!==symbol||q.currency!==currencyOf(symbol)||!q.source||!!q.mock!==mock||
      !pos(q.price)||q.stale||q.cached||typeof q.asOf!=='string'||!stamp.test(q.asOf)||
      !validDate(q.asOf.slice(0,10))||!finite(Date.parse(q.asOf))||Date.parse(q.asOf)>now+180000)return null
    return q
  }
  if(state.hidden)lines.push('已隐藏，不提供持仓信息。')
  else if(state.lotsUnavailable)lines.push('持仓记录不可用。')
  else{
    const open=state.lots.filter(l=>l.type!=='closed')
    const quotes=Object.fromEntries(open.map(l=>[l.symbol,usable(l.symbol)]))
    if(!open.length)lines.push('暂无在持批次。')
    for(const cc of ['CNY','USD','HKD']){
      const p=portfolio(open,quotes,cc)
      if(!p.open.length)continue
      const manual=p.open.filter(r=>r.type!=='quote').length
      const dates=p.open.filter(r=>finite(r.value)).map(r=>r.date)
      lines.push(`${cc} ${p.open.length} 批 · ${rate(p.unrealizedRate)}`+
        (p.missing?' · 缺估值 '+p.missing+' 批':'')+(manual?' · 含手填估值 '+manual+' 批':'')+
        (dates.length?' · '+range(dates):''))
    }
  }

  const groups=new Map(),datesByMarket=new Map()
  let sampled=0
  for(const s of new Set(state.watch)){
    if(!validSymbol(s))continue
    const q=usable(s)
    if(!q||!finite(q.change))continue
    const market=marketOf(s)
    if(!groups.has(market))groups.set(market,{up:0,down:0,flat:0,days:[]})
    const g=groups.get(market)
    g[q.change>0?'up':q.change<0?'down':'flat']++
    const dateKey=market+'|'+q.asOf
    if(!datesByMarket.has(dateKey))datesByMarket.set(dateKey,localDay(market,Date.parse(q.asOf)))
    g.days.push(datesByMarket.get(dateKey))
    sampled++
  }
  if(!Number.isSafeInteger(total)||total<sampled||total>2000)throw Error('watch')
  lines.push(`【自选】共 ${total} 条 · 有涨跌 ${sampled} 条 · 未查或不可用 ${total-sampled} 条。`)
  for(const [m,label] of Object.entries(MARKETS)){
    const g=groups.get(m)
    if(g)lines.push(`${label} 涨 ${g.up} / 跌 ${g.down} / 平 ${g.flat} · ${range(g.days)}`)
  }
  const b=state.breadth
  const mood=b&&!b.stale&&!b.cached&&!!b.mock===mock&&Array.isArray(b.parts)&&
    b.parts.every(p=>typeof p?.asOf==='string'&&stamp.test(p.asOf))?sentiment(b,now):null
  lines.push('【沪深情绪】'+(mood?`${mood.score}/100 ${mood.mood} · 涨 ${mood.up} / 跌 ${mood.down} / 平 ${mood.flat} · ${mood.asOf.slice(0,10)}`:'数据不可用。'))
  lines.push('日期为各市场当地日期，行情可能延迟或跨日。剔除缓存报价，样本不代表全市场。')
  lines.push('请用简短中文概括表现、风险和数据局限。只依据上述汇总，不补造缺失值，不给买卖建议。')
  const input=lines.join('\n')
  if(byteLength(input)>POLICY.bytes)throw Error('size')
  return input
}

// A conservative display estimate, not an exact tokenizer or provider spending limit.
export function estimate(input,plan){
  if(!approved(plan))throw Error('unsupported')
  if(typeof input!=='string'||!input.trim()||byteLength(input)>POLICY.bytes)throw Error('size')
  const bytes=byteLength(input), tokens=bytes+128
  const usd=(tokens*plan.inputPrice+plan.output*plan.outputPrice)/1e6
  return {bytes,tokens,usd}
}
export function bodyFor(input,plan){
  estimate(input,plan)
  return JSON.stringify({model:plan.model,input,service_tier:'default',reasoning:{effort:plan.effort},
    max_output_tokens:plan.output,store:false})
}

// No raw server errors, HTML, attachments, tool calls or reasoning traces.
export function responseText(data){
  if(data?.status==='incomplete')return {issue:data.incomplete_details?.reason==='max_output_tokens'?'budget':'incomplete'}
  if(data?.status!=='completed'||data.error||!Array.isArray(data.output))return {issue:'invalid'}
  const parts=[]
  for(const item of data.output){
    if(item?.type!=='message'||item.role!=='assistant'||!Array.isArray(item.content))continue
    for(const part of item.content){
      if(part?.type==='refusal')return {issue:'refused'}
      if(part?.type==='output_text'&&typeof part.text==='string')parts.push(part.text)
    }
  }
  const text=parts.join('\n').trim()
  return text&&text.length<=12000?{text}:{issue:'invalid'}
}
