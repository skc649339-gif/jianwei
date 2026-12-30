// Only derived values cross this boundary. Never serialize a state object, quote or lot.
import {localDay,validDate,validSymbol,portfolio,finite} from './domain.js'
import {holdingQuotes} from './snapshot.js'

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
const rate=v=>finite(v)?(v>0?'+':'')+v.toFixed(2)+'%':'不可算'
const windowOf=(start,end)=>start===end?start:start+'–'+end
const providerTag={'腾讯行情':'腾讯','东方财富':'东财','CoinGecko':'CoinGecko','盈立 Mock · 模拟数据':'模拟'}
const marketTag={CN:'沪深',HK:'港股',US:'美股',JP:'日股',KR:'韩股',FUT:'期货',CRYPTO:'加密'}
const directions=(g,short)=>short?[g.up,g.down,g.flat].join('/'):'涨 '+g.up+' / 跌 '+g.down+' / 平 '+g.flat
const unavailable='数据不可用'

function holdings(state,scan){
  if(state.hidden)return {lines:['已隐藏，不提供持仓信息。'],useful:false}
  if(state.lotsUnavailable)return {lines:['持仓记录不可用。'],useful:false}
  const open=state.lots.filter(l=>l.type!=='closed')
  if(!open.length)return {lines:['暂无在持批次。'],useful:false}
  const quotes=holdingQuotes(scan,open,state.quotes)
  let useful=false
  const lines=[],short=[]
  for(const cc of ['CNY','USD','HKD']){
    const p=portfolio(open,quotes,cc)
    if(!p.open.length)continue
    const manual=p.open.filter(r=>r.type!=='quote').length
    const dates=p.open.filter(r=>finite(r.value)).map(r=>r.date).filter(validDate).sort()
    if(finite(p.unrealizedRate))useful=true
    const via=new Set(p.open.filter(r=>r.type==='quote'&&finite(r.value)).map(r=>providerTag[r.source]))
    const off=p.open.some(r=>r.type==='quote'&&!scan.seen.has(r.symbol)&&finite(r.value))
    lines.push(`${cc} ${p.open.length} 批 · ${rate(p.unrealizedRate)}`+
      (p.missing?' · 缺估值 '+p.missing+' 批':'')+(manual?' · 含手填估值 '+manual+' 批':'')+
      (dates.length?' · '+windowOf(dates[0],dates.at(-1)):'')+(via.size?' '+[...via].join('/'):'')+
      (off?' 含自选外页面报价':''))
    short.push(cc+' '+p.open.length+'批 '+rate(p.unrealizedRate)+(p.missing?' 缺'+p.missing:'')+
      (manual?' 手填'+manual:'')+(dates.length?' '+windowOf(dates[0],dates.at(-1)):'')+
      (via.size?' '+[...via].join('/'):'')+(off?' 含表外报价':''))
  }
  return {lines,short,useful}
}

export function makePacket(state,scan){
  const {mock,count,total,missing,groups,top,mood,unsupported,failed,held}=scan
  if(mock!==(state.mode==='mock')||!Number.isInteger(total)||total>2000||count+missing!==total||
    failed+unsupported!==missing||scan.rows.length!==total||top.length>30||
    groups.reduce((n,g)=>n+g.up+g.down+g.flat,0)!==count)throw Error('watch')
  const book=holdings(state,scan)
  const title='见微 · '+(mock?'盈立 Mock，全为合成示例':scan.offline?'离线，未取得新行情':'自选快照')+
    (missing?' · 样本不全':'')
  const summary=`【自选】共 ${total} 条 · 有涨跌 ${count} 条 · 数据不可用 ${missing} 条`+
    (missing?`（无来源或待核 ${unsupported}，查询或校验失败 ${failed}）`:'')+
    (held?'。另有 '+held+' 组冲突未纳入':'')
  const focus=top.map(r=>{
    if(!validSymbol(r.symbol)||!finite(r.change)||!r.change)throw Error('identifier')
    return r.symbol+' '+rate(r.change)
  })
  const prompt='用中文分三段简述覆盖与局限、异动与持仓、风险与待核。引用本包数据，区分盘中与收盘、有无缺失及异动集中度。自选不代表持仓或全市场，跨市场时点不同。不猜原因、不补数、不作交易建议或收益承诺。'
  function compose(short){
    const data=groups.map(g=>(short?g.market:marketTag[g.market])+' '+directions(g,short)+' · '+g.date+' '+
      windowOf(g.early,g.late)+' '+g.phase+' '+providerTag[g.source])
    const moodLine=mood?`${mood.score}/100 ${mood.mood} · ${directions(mood,short)} · ${mood.date} ${mood.time} ${mood.phase} ${providerTag[mood.source]}`:unavailable
    return [title,summary,...(groups.length?['各市场当地更新时间 · 延迟未知'+(short?' · 涨/跌/平':''),...data]:[]),
      '【在持】按币种累计未实现收益率，不含结清批次。',...book.lines,
      '【沪深情绪】'+moodLine,
      '【异动】按涨跌幅绝对值取前30，剔除平盘 · '+focus.length+' 条',
      ...(focus.length?[focus.join('，')]:[count?'无非零涨跌':'无可比数据']),
      prompt].join('\n')
  }
  let input=compose(false)
  if(byteLength(input)>POLICY.bytes)input=compose(true)
  // Rare wide snapshots still keep all 30 moves, the coverage and every market time.
  // No silent loss of a currency, position category, or missing count to make a prompt fit.
  if(byteLength(input)>POLICY.bytes){
    const byMarket=groups.map(g=>[g.market,directions(g,true),g.date,windowOf(g.early,g.late),g.phase,providerTag[g.source]].join(' '))
    const brief=mood?[mood.score+'/100',mood.mood,directions(mood,true),mood.date,mood.time,mood.phase,providerTag[mood.source]].join(' '):unavailable
    input=[title,summary,'涨/跌/平 当地源时间 延迟未知',...byMarket,
      '在持累计未实现收益率，排除结清',...(book.short||book.lines),'沪深情绪 '+brief,
      '非平盘绝对涨跌幅前30 共'+focus.length+'条',focus.map(x=>x.replace(' ','')).join(' '),
      '中文分述覆盖、异动与在持、风险。只引本包，不推测原因或补数。自选非持仓或全市场。不给交易建议或收益承诺。'].join('\n')
  }
  if(byteLength(input)>POLICY.bytes)throw Error('size')
  return {input,useful:!!(count||mood||book.useful)}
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
  if(!text||text.length>12000)return {issue:'invalid'}
  const u=data.usage
  const ok=v=>Number.isSafeInteger(v)&&v>=0&&v<=2000000
  if(ok(u?.input_tokens)&&ok(u?.output_tokens)){
    const reasoning=u.output_tokens_details?.reasoning_tokens
    return {text,usage:{input:u.input_tokens,output:u.output_tokens,
      reasoning:ok(reasoning)&&reasoning<=u.output_tokens?reasoning:null}}
  }
  return {text}
}
