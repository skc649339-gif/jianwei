import {dailyBook} from './daily.js'

const perPage=5
export function dailyView(ui){
  const {state,mock,mockDate,html,action,link,head,num,pct,cash,tone,hide,modal,icon,label,
    currentBook,getBars,render,nav}=ui
  let offset=0
  const lastClose=new Map()
  function reset(){offset=0;lastClose.clear()}
  function data(p){
    const series=Object.create(null),quotes=Object.create(null)
    for(const l of p.records){
      const s=l.symbol
      series[s]=getBars(s)
      quotes[s]=state.quotes[s]||(mock()?null:lastClose.get(s))
    }
    const d=dailyBook(p.records,quotes,series,p.currency,{mockDate:mock()?mockDate:null})
    // An in-memory closing snapshot is for this panel only. No fallback in alerts or account totals.
    if(!d.mock)for(const r of d.summary.rows){
      const s=r.lot.symbol
      if(!r.reason&&r.closingTick&&!r.cached&&quotes[s])lastClose.set(s,{...quotes[s],cached:true})
      if(r.reason&&quotes[s]&&!quotes[s].cached)lastClose.delete(s)
    }
    return d
  }
  const cls=v=>state.hidden?'':tone(v)
  const amount=(r,d)=>hide(cash(r.amount,d.currency,true))
  const percent=r=>hide(pct(r.rate))
  const precise=n=>num(n,Math.max(2,Math.min(6,(String(n).split('.')[1]||'').length)))
  function asOf(r,d){
    if(!r.date)return ''
    const phase=d.mock?'模拟':d.clock?.phase?'当前'+d.clock.phase:''
    return [d.zone+' '+r.date,r.clocks||r.clock||'',r.closingBar?'不复权收盘':'',r.cached?'缓存':'',r.delayed?'延迟快照':'',phase].filter(Boolean).join(' · ')
  }
  function strip(d,compact=false){
    const s=d.summary
    const stamp=asOf(s,d)
    const note=s.reason||'按在持批次估算'
    const breakdown=compact?'':`<div class="daily-base">
      <div><small>浮盈基准</small><b class="number">${hide(cash(s.base,d.currency))}</b></div>
      <div><small>在持估值</small><b class="number">${hide(cash(s.reason?null:s.base+s.amount,d.currency))}</b></div>
    </div>`
    return `<section class="daily-strip ${compact?'compact':''}" aria-label="交易日浮动盈亏">
      <div class="daily-name"><span>${s.title}</span>
        ${link(compact?'逐日查看':'逐日明细','daily-jump','','right')}</div>
      <button type="button" class="daily-figure ${cls(s.amount)}" ${action('daily-info')} aria-label="查看当日逐笔计算">
        <b class="number" data-daily-amount>${amount(s,d)}</b><strong class="number" data-daily-rate>${percent(s)}</strong>${icon('info',15)}</button>
      ${breakdown}<div class="daily-note">${stamp?`<span>${html(stamp)}</span>`:''}<span class="${s.reason&&s.count?'gap-text':''}">${html(note)}</span></div>
    </section>`
  }
  function lot(r,d){
    if(!r)return ''
    const prefix=d.mock?'模拟浮盈':r.reason&&r.date&&r.date!==d.clock?.latest?'浮盈待核':r.cached?'缓存日浮盈':r.closingBar?'收盘浮盈':r.date&&r.date!==d.clock?.date?'交易日浮盈':r.delayed?'快照浮盈':'今日浮动盈亏'
    const line=r.reason||(r.first?'当日新增 · 成本 ':'隔夜 · 前收 ')+hide(precise(r.reference))
    return `<button class="lot-daily" ${action('daily-lot',r.lot.id)}>
      <span>${prefix}</span><b class="number ${cls(r.amount)}">${amount(r,d)} <small>${percent(r)}</small></b>
      <small>${r.date?html(r.date.slice(5))+' · ':''}${html(line)}</small></button>`
  }
  function history(d){
    const {dates,reason,sourceNames,cached}=d.historyInfo
    const pages=Math.max(1,Math.ceil(dates.length/perPage))
    offset=Math.min(Math.max(0,offset),pages-1)
    const rows=dates.slice(offset*perPage,(offset+1)*perPage).map(d.onDay)
    const peak=Math.max(1,...rows.map(r=>Math.abs(r.amount||0)))
    const step=(delta,key,title)=>`<button class="daily-step" ${action('daily-step',delta)} aria-label="${title}" ${offset+delta<0||offset+delta>=pages?'disabled':''}>${icon(key,15)}</button>`
    const controls=pages<=1||state.hidden?'':`<div class="daily-pager">${step(-1,'left','较新交易日')}<span>${offset+1} / ${pages}</span>${step(1,'right','更早交易日')}</div>`
    const empty=state.hidden?'金额已隐藏':reason
    return `<section class="card day-book" id="day-book" tabindex="-1">
      ${head('逐日浮动盈亏',controls)}
      <div class="day-caption">${d.zone}交易日 · ${d.currency} · 收盘在持估算</div>
      ${empty?`<div class="day-empty">${icon('chart',24)}<span>${state.loading&&!state.hidden&&dates.length===0?'正在核对日线…':html(empty)}</span></div>`:
        `<div class="day-rows">${rows.map((r,n)=>`<button class="day-row" ${action('day-detail',r.date)} style="--seq:${n}">
          <time datetime="${r.date}">${r.date}</time>
          ${r.reason?`<span class="day-missing">${html(r.reason)}</span>`:
            `<span class="day-line" aria-hidden="true"><i class="${cls(r.amount)}" style="width:${Math.abs(r.amount)/peak*50}%"></i></span>
             <strong class="number ${cls(r.amount)}">${amount(r,d)}</strong><b class="number ${cls(r.amount)}">${percent(r)}</b>`}
          ${icon('right',13)}
        </button>`).join('')}</div>
        <div class="day-foot"><span>${cached?'缓存 · ':''}${sourceNames.map(html).join(' / ')} · ${d.mock?'合成日线':'不复权日线'}</span>${link('计算说明','basis','','info')}</div>`}
    </section>`
  }
  function details(date='',id=''){
    const d=data(currentBook()),s=date?d.onDay(date):d.summary
    if(!s)return
    const rows=id?s.rows.filter(r=>r.lot.id===id):s.rows
    const summary=id?rows[0]:s
    if(!summary)return
    const stamp=date?d.zone+' '+date+' · 收盘':asOf(summary,d)
    const row=r=>{
      const valuation=date||r.closingBar?'收盘价':'报价'
      const {lot:l}=r
      const key=r.first?'建仓成本':'前收'
      const dateText=r.previousDate?' · '+r.previousDate:''
      return `<article class="day-calculation">
        <div><b>${label(l.symbol)} · ${html(l.symbol)}</b><span class="number ${cls(r.amount)}">${amount(r,d)}　${percent(r)}</span></div>
        <small>${l.start} 起${l.type==='closed'?' · '+l.end+' 结清':''}${r.source?' · '+html(r.source):''}${r.cached?' · 缓存':''}${r.closingBar?' · 不复权收盘':''}${r.clock?' · '+d.zone+' '+r.date+' '+r.clock:''}</small>
        ${r.reason?`<p class="gap-text">${html(r.reason)}</p>`:`<p>${r.first?'当日新增':'隔夜在持'}${dateText}　${key} ${precise(r.reference)} · ${valuation} ${precise(r.price)}</p>
          <div class="calculation-values">${num(l.qty,Math.min(6,(String(l.qty).split('.')[1]||'').length))} × (${precise(r.price)} − ${precise(r.reference)})</div>
          <small>基准金额 ${cash(r.base,d.currency)} · 估值金额 ${cash(r.value,d.currency)}${r.evidence?'<br>前收核验 · '+html(r.evidence):''}</small>`}
      </article>`
    }
    modal(date?'逐日浮盈明细':id?'批次浮盈明细':'交易日浮盈明细',state.hidden?'<p>金额已隐藏，请先在持仓页取消隐藏。</p>':
      `<div class="day-calculations">
        <div class="day-caption">${html(stamp)}${stamp?' · ':''}${d.currency} · 估算</div>
        <div class="day-headline number ${cls(summary.amount)}">${amount(summary,d)}　${percent(summary)}</div>
        ${summary.reason?`<p class="gap-text">${html(summary.reason)}</p>`:`<p>基准金额 ${cash(summary.base,d.currency)} · ${rows.length} 笔在持</p>`}
        ${rows.map(row).join('')}
        <p class="day-explain">基准和估值逐笔取到分，再相减汇总。未录入成交时刻，按起始日期和批次数量估算。结清当日不计入浮动盈亏。</p>
        ${link('查看完整口径','basis','','info')}
      </div>`,true)
  }
  function jump(){
    offset=0
    if(state.page!=='positions')nav('positions')
    else render()
    const node=document.querySelector('#day-book')
    node?.focus({preventScroll:true})
    node?.scrollIntoView({behavior:'instant',block:'start'})
  }
  return {data,strip,history,lot,reset,first:()=>{offset=0},handlers:{
    'daily-info':()=>details(),'daily-lot':id=>details('',id),'daily-jump':jump,
    'day-detail':date=>details(date),'daily-step':step=>{offset+=Number(step);render()}
  }}
}
