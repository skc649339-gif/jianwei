import {
  INDEX,UNIVERSE,NAMES,ZONE,MARKETS,isShanghai,signOf,normalize,validSymbol,marketOf,currencyOf,isIndex,
  nameOf,codeOf,localDay,finite,pos,checkLot,portfolio,buildCurve,sentiment,candles,validAlert,evaluateAlert
} from './domain.js'
import {gauge,spark,chartShell,drawChart} from './charts.js'
import {resolveSource,MOCK,MOCK_DATE} from './providers.js'
import {setPublicAccess} from './quotes.js'
import {analysisUI} from './ai-ui.js'
import {dailyView} from './daily-view.js'
import {createDesk} from './watch-ui.js'
import {GROUPS,LIMIT,originalCode,productGroup,leveragedInfo} from './watch.js'

const $=s=>document.querySelector(s)
const main=$('#main'),sheet=$('#sheet')
const html=x=>String(x??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]))
const num=(v,d=2)=>finite(v)?(Object.is(v,-0)?0:v).toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d}):'—'
const signed=(v,d=2)=>finite(v)?(v>0?'+':'')+num(v,d):'—'
const pct=v=>finite(v)?signed(v)+'%':'—'
const cash=(v,c='CNY',sign=false)=>finite(v)?(v<0?'−':v>0&&sign?'+':'')+signOf[c]+num(Math.abs(v)/100):'—'
const tone=v=>finite(v)?v>0?'rise':v<0?'fall':'':''
const stamp=(s,date=true)=>typeof s==='string'&&s?html((date?s.slice(0,19):s.slice(0,4)===String(new Date().getFullYear())?s.slice(5,16):s.slice(0,16)).replace('T',' ')):'时间不可用'
const checked=t=>t?new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).format(new Date(t)):'—'
const glyphs={
  twinkle:'M10 3q1.3 8 8 9-6.7 1-8 9-1.3-8-8-9 6.7-1 8-9ZM19 2v6m-3-3h6m-2 11v4m-2-2h4',
  importFile:'M13 3H5v18h14V9l-6-6v6h6M2 14h11m-4-4 4 4-4 4',
  home:'M3 10 12 3l9 7v9a2 2 0 0 1-2 2h-4v-7H9v7H5a2 2 0 0 1-2-2Z',
  quotes:'M3 4v16h18M7 14l4-5 4 3 6-7M17 5h4v4',
  k:'M6 3v4m0 10v4M3.5 7h5v10h-5ZM17 3v8m0 7v3m-2.5-10h5v7h-5Z',
  positions:'M3 8h18v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2ZM8 8V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v3M3 12c5 3 13 3 18 0m-9 1v3',
  alerts:'M5.5 10a6.5 6.5 0 0 1 13 0v4l2 4h-17l2-4ZM10 21a3 3 0 0 0 4 0M12 2v1',
  profile:'M16.5 7.5a4.5 4.5 0 1 1-9 0 4.5 4.5 0 0 1 9 0ZM4 21v-1a8 6 0 0 1 16 0v1Z',
  refresh:'M20 5v5h-5M4 19v-5h5M5 9a8 8 0 0 1 14-3l1 4M4 14l1 4a8 8 0 0 0 14-3',
  right:'M9 5l7 7-7 7',left:'M15 5l-7 7 7 7',down:'M5 9l7 7 7-7',
  arrow:'M5 12h14m-6-6 6 6-6 6',close:'M5 5l14 14M5 19 19 5',plus:'M12 4v16M4 12h16',
  info:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM12 11v5m0-9v.5',
  star:'m12 2 3.1 6.4L22 9.5l-5 4.9 1.2 7-6.2-3.3-6.2 3.3 1.2-7-5-4.9 6.9-1.1Z',
  search:'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-2 5 6 6',
  pulse:'M2 12h5l3-9 4 18 3-9h5', clock:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM12 6v6l4 2',
  lock:'M5 10h14v11H5ZM8 10V7a4 4 0 0 1 8 0v3m-4 4v3',
  edit:'m15 5 4 4M3 21l5-1L21 7l-4-4L4 16Z',trash:'M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6m4-6v6',
  layers:'m3 7 9-5 9 5-9 5ZM3 12l9 5 9-5M3 17l9 5 9-5',
  phone:'M6 4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2ZM10 18h4',
  check:'m4 12 5 5L20 6', globe:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM2 12h20M12 2q-9 10 0 20 9-10 0-20Z',
  list:'M8 6h13M8 12h13M8 18h13M3 6h.5M3 12h.5M3 18h.5',
  sort:'M8 4v16l-4-4M16 20V4l4 4',eye:'M2 12q10-16 20 0-10 16-20 0ZM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  eyeOff:'M3 3l18 18M4 8l-2 4q5 8 13 6M8 6q8-3 14 6l-2 3M10 10a3 3 0 0 0 4 4',
  chart:'M3 21h18M5 17v-5m7 5V3m7 14V8',alert:'M12 3 1 21h22L12 3Zm0 6v5m0 3v.1',
  play:'M7 4v16l13-8Z',book:'M12 6C8 4 5 4 2 5v14q5-2 10 0 5-2 10 0V5q-5-1-10 1Zm0 0v13',
  copy:'M8 8h13v13H8ZM3 16V3h13'
}
function icon(key,size=18,extra=''){
  return `<svg class="icon ${extra}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${glyphs[key]}"/></svg>`
}
const action=(name,value='')=>`data-do="${name}" data-val="${html(value)}"`
const ib=(key,label,act,v='',cls='')=>`<button type="button" class="ib ${cls}" aria-label="${html(label)}" title="${html(label)}" ${action(act,v)}>${icon(key)}</button>`
const btn=(label,act,v='',cls='secondary',glyph='')=>`<button type="button" class="btn ${cls}" ${action(act,v)}>${glyph?icon(glyph,16):''}${label}</button>`
const link=(label,act,v='',key='right')=>`<button type="button" class="link" ${action(act,v)}>${label}${key?icon(key,15):''}</button>`
const tabs=(options,current,act,cls='')=>`<div class="switcher ${cls}">${options.map(([id,label])=>`<button type="button" ${action(act,id)} aria-pressed="${String(current)===String(id)}">${label}</button>`).join('')}</div>`
const pages={home:'首页',quotes:'行情',k:'K 线',positions:'持仓',alerts:'预警',profile:'我的'}
const route=()=>Object.hasOwn(pages,location.hash.slice(1))?location.hash.slice(1):'home'
const defaults=['600519','300750','NVDA','AAPL','00700','601318']
const siteRoot=new URL('../../',import.meta.url)
const storagePrefix='jianwei:static:'+siteRoot.pathname+':v1:'
const validId=id=>typeof id==='string'&&/^[a-z0-9-]{1,48}$/.test(id)
const validEvent=t=>t==null||typeof t==='string'&&t.length<=32&&finite(Date.parse(t))
let storageFailed=false
function read(key,fallback,which='localStorage'){
  try{return JSON.parse(window[which].getItem(storagePrefix+key))??fallback}catch{storageFailed=true;return fallback}
}
function write(key,value,which='localStorage'){
  try{window[which].setItem(storagePrefix+key,JSON.stringify(value))}catch{storageFailed=true}
}
const mode=read('mode','public','sessionStorage')==='mock'?'mock':'public'
let state={
  page:route(),mode,quotes:{},sessions:null,breadth:null,series:{},loading:false,loaded:false,
  watch:[],lots:[],alerts:[],reasons:{},currency:'CNY',hidden:!!read('hidden',false),filter:'fav',sort:'default',
  active:'600519',index:'SHCOMP',indexPeriod:'intraday',period:'day',limit:60,ma:true,vol:true,bench:'SHCOMP',range:60,
  book:'open',errors:{},lastChecked:null,network:navigator.onLine,sw:'正在检查',notice:''
}
const mock=()=>state.mode==='mock'
const provider=()=>resolveSource(state.mode)
const prefix=()=>mock()?'demo.':'real.'
const quote=s=>state.quotes[s]
const label=s=>html(nameOf(s,state.quotes))
const hide=x=>state.hidden?'••••':x
const currentBook=()=>portfolio(state.lots,state.quotes,state.currency)
const storeAlerts=()=>write(prefix()+'alerts',state.alerts)
const safeList=(value,valid,max)=>Array.isArray(value)?value.filter(valid).slice(0,max):[]
// A damaged or newer snapshot must never be replaced by an older tab's in-memory list.
const lotKey=storagePrefix+'real.lots'
let lotsSnapshot=null,lotWriteBlocked=false
function readLots(){
  lotWriteBlocked=false
  if(mock())return provider().broker.readHoldings()
  try{
    lotsSnapshot=localStorage.getItem(lotKey)
    const raw=lotsSnapshot===null?[]:JSON.parse(lotsSnapshot)
    const rows=safeList(raw,l=>l&&validId(l.id)&&!checkLot(l)&&(l.type!=='quote'||l.end==null&&l.mark==null),40)
    if(Array.isArray(raw)&&raw.length===rows.length&&new Set(rows.map(l=>l.id)).size===rows.length)return rows
  }catch{storageFailed=true}
  lotWriteBlocked=true
  return []
}
function saveLots(next){
  if(mock()||lotWriteBlocked)return '持仓只读，未改动原记录'
  try{
    if(localStorage.getItem(lotKey)!==lotsSnapshot)return '本机记录已有变化，请刷新后再修改'
    const raw=JSON.stringify(next)
    localStorage.setItem(lotKey,raw)
    lotsSnapshot=raw
    state.lots=next
    daily.reset()
    return ''
  }catch{return '本机存储写入失败，未改动原记录'}
}
function loadLocal(){
  desk.load(safeList(read(prefix()+'watch',mock()?defaults:[]),validSymbol,LIMIT))
  state.alerts=safeList(read(prefix()+'alerts',[]),a=>validAlert(a)&&validId(a.id)&&typeof a.enabled==='boolean'&&validEvent(a.last)&&validEvent(a.observed)&&(a.value==null||finite(a.value))&&(a.hit==null||typeof a.hit==='boolean'),24)
  state.lots=readLots()
  state.currency=state.lots.some(l=>currencyOf(l.symbol)===state.currency)?state.currency:currencyOf(state.lots[0]?.symbol||'600519')
}
let toastTimer
function toast(message){
  const el=$('#toast')
  el.textContent=(mock()?'模拟 · ':'')+message
  el.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove('show'),3400)
}
function sessionFor(symbol){
  const market=marketOf(symbol)
  const key=market==='CN'?(isShanghai(symbol)?'SH':'SZ'):market
  const v=state.sessions?.venues?.[key]
  return v?{...v,asOf:state.sessions.asOf}:null
}
function venue(symbol){
  const item=sessionFor(symbol)
  return item?html(item.label):'状态未知'
}
function sourceLine(q,full=false){
  if(!q?.asOf)return '数据不可用'
  const cache=q.cached?'缓存 · ':''
  return `${cache}${html(q.source)} · ${html(q.delay)} · ${html(q.zone||'北京')} ${stamp(q.asOf,full)}`
}
const dateTime=(q,full=false)=>q?`${q.cached?'缓存 · ':''}${html(q.zone)} ${stamp(q.asOf,full)}`:'数据不可用'
const seriesKey=(s,p)=>s+'|'+p
const getBars=(s,p='day')=>state.series[seriesKey(s,p)]
const unavailable=(data,context='行情')=>`<div class="no-data ${!data&&state.loading?'loading':''}">${icon(!data&&state.loading?'refresh':'chart',25)}<strong>${!data&&state.loading?'正在读取'+context:context+'数据不可用'}</strong><small>${html(data?.error||(!data&&state.loading?'请稍候':'没有可核验的来源数据'))}</small></div>`
const head=(title,actionHtml='',extra='')=>`<div class="card-head"><div class="card-title"><h2>${title}</h2>${extra}</div>${actionHtml}</div>`
const sectionTitle=(title,desc='',controls='')=>`<div class="page-head"><div>${title.startsWith('<div class="instrument"')?title:'<h1>'+title+'</h1>'}${desc?`<div class="caption">${desc}</div>`:''}</div>${controls}</div>`
const ccyTabs=()=>tabs([['CNY','人民币'],['USD','美元'],['HKD','港元']],state.currency,'currency','currencies')
const navMarkup=()=>Object.entries(pages).map(([id,label])=>`<a href="#${id}" ${action('page',id)} ${state.page===id?'aria-current="page"':''}>${icon(id,21)}<span>${label}</span>${id==='alerts'&&state.alerts.some(a=>a.hit&&a.enabled)?'<i></i>':''}</a>`).join('')
let cleanups=[],jobs=[],generation=0,pending=new Set()
function plot(id,title,settings){
  if(!settings.rows?.length||settings.rows.length<2)return unavailable({error:'至少需要两个有效数据点'},'图表')
  jobs.push(()=>drawChart(id,settings))
  return chartShell(id,title,settings.kind)
}

function topBar(){
  const offline=!state.network&&!mock()
  $('#top').innerHTML=`<div class="bar shell">
    <a class="brand" href="#home" ${action('page','home')}><img width="37" height="37" alt="" src="./mark.svg"><b>见微</b><span>量化终端</span></a>
    <nav class="wide-nav" aria-label="主导航">${navMarkup()}</nav>
    <div class="tools">
      ${mock()?'<strong class="demo-chip">Mock 模拟</strong>':`<button class="local-status" ${action('page','profile')}>${icon('lock',14)}仅供分析</button>`}
      ${ib('refresh','刷新行情','refresh','',state.loading?'busy':'')}
      ${ib('search','搜索股票或指数','search')}
    </div></div>${mock()?`<div class="mode-flag"><span>${icon('alert',15)}盈立 Mock · 全部为模拟数据</span>${btn('退出模拟','mode','public','plain')}</div>`:''}
    ${offline?'<div class="offline">当前离线 · 公开行情不可用，前台预警已暂停</div>':''}
    ${lotWriteBlocked?'<div class="offline">本机持仓无法完整读取，已暂停汇总和写入。原记录保留。</div>':storageFailed?'<div class="offline">浏览器存储不可用，本次更改可能无法保留</div>':''}`
  $('#nav').innerHTML=navMarkup()
  $('#foot').innerHTML=`<span>${mock()?'盈立 Mock · 模拟数据 · ':''}仅供分析，不构成投资建议</span><span>持仓仅保存在此浏览器 · 无交易功能</span>`
}
function marketStatus(){
  return `<div class="market-meta">${[['SHCOMP','沪市'],['SZCOMP','深市'],['IXIC','美股'],['HSI','港股']].map(([s,l])=>
    `<button class="session" ${action('sources')}><i class="dot ${sessionFor(s)?.active?'active':''}"></i>${l} <span>${venue(s)}</span></button>`).join('')}</div>`
}
function ticker(){
  const tickerSymbols=UNIVERSE
  return `<section class="ticker card" aria-label="全球指数及跨市场报价">
    <div class="ticker-left"><span>${icon('globe',20)}全球市场</span><div>${ib('left','上一组','ticker','-1')+ib('right','下一组','ticker','1')}</div></div>
    <div id="ticker-run" tabindex="0" role="region" aria-label="横向滚动查看市场">
      ${tickerSymbols.map(symbol=>{
        const q=quote(symbol)
        return `<button class="ticker-item" ${action('index',symbol)} aria-label="查看${label(symbol)}走势">
          <span class="ticker-label">${label(symbol)}${marketOf(symbol)==='CRYPTO'?' 24h':''}<small class="${tone(q?.change)}">${pct(q?.change)}</small></span>
          <b class="number">${num(q?.price)}</b>
          <small>${q?dateTime(q):state.loading?'读取中':'数据不可用'}</small>
        </button>`}).join('')}
    </div></section>`
}
function moodCard(){
  const f=state.breadth,v=sentiment(f)
  return `<section class="card mood">
    ${head('市场情绪',link('计算方法','formula','','info'),'<span class="tag">沪深</span>')}
    ${v?`<div class="mood-body">
      <div class="gauge">${gauge(v.score)}<span class="mood-label">${v.mood}</span></div>
      <div class="breadth">
        <div class="breadth-values">
          <div><span><i class="spot up"></i>上涨</span><strong class="rise number">${num(v.up,0)}</strong></div>
          <div><span>平盘</span><strong class="number">${num(v.flat,0)}</strong></div>
          <div><span>下跌<i class="spot dn"></i></span><strong class="fall number">${num(v.down,0)}</strong></div>
        </div>
        <div class="split" role="img" aria-label="上涨占比 ${num(v.breadth,1)}%，不含平盘"><i style="width:${v.breadth}%"></i><i style="width:${100-v.breadth}%"></i></div>
        <div class="distribution"><span>${num(v.breadth,1)}%</span><span>不含平盘</span><span>${num(100-v.breadth,1)}%</span></div>
        <div class="turnover"><span>两市成交额</span><b class="number">${num(v.turnover/1e8)} <small>亿元</small></b></div>
      </div>
    </div><div class="source">${icon('clock',13)}${sourceLine(f)}</div>`:
    `<div class="mood-missing"><div class="gauge">${gauge(null)}</div><div><strong>${!f&&state.loading?'正在核验两市数据':'情绪分不可用'}</strong><p>${!f&&state.loading?'等待沪深同步快照':'必需数据缺失或时间未对齐，暂停评分。'}</p>${link('数据源状态','sources')}</div></div>`}
  </section>`
}
function overview(){
  const p=currentBook(), c=state.currency,d=daily.data(p)
  const sparkRows=state.hidden?[]:curveFor(p).points
  return `<section class="card overview">
    ${head('持仓概览',link('查看持仓','page','positions'),p.records.length?ib(state.hidden?'eyeOff':'eye','切换金额可见性','hide'):'')}
    ${!state.lots.length?`<div class="empty-balance">
      <div class="book-graphic" aria-hidden="true"><span></span><span></span><span>${icon('positions',34)}</span></div>
      <div><h3>还没有持仓记录</h3><p>手动录入后，可查看盈亏与资金曲线。</p></div>
    </div><div class="cta">${btn('录入持仓','lot','','primary','plus')}${btn('查看模拟示例','demo','','secondary','play')}</div>
    <div class="source">${icon('lock',13)}仅保存在当前浏览器，无需账户</div>`:
    `<div class="balance-line"><span>总资产 · ${c}</span>${ccyTabs()}</div>
    <div class="balance"><b class="number">${hide(cash(p.total,c))}</b>${sparkRows.length>1?spark(sparkRows,132,40):''}</div>
    ${daily.strip(d,true)}
    <div class="duo daily-overview-totals"><div><span>累计未实现</span><b class="number ${tone(p.unrealized)}">${hide(cash(p.unrealized,c,true))}</b><small>${hide(pct(p.unrealizedRate))}</small></div>
      <div><span>累计盈亏 · 含已实现</span><b class="number ${tone(p.pnl)}">${hide(cash(p.pnl,c,true))}</b><small>${hide(pct(p.rate))}</small></div></div>
    <div class="source">${p.missing?'缺少估值 · 总资产不可用':!p.records.length?'此币种暂无记录':mock()?MOCK:'手填记录 · 各标的估值时间见持仓'}</div>`}
  </section>`
}
const indexTabs=()=>tabs([['SHCOMP','上证'],['SZCOMP','深证'],['CHINEXT','创业板'],['IXIC','纳指']],state.index,'index','flat')
function indexChart(){
  const s=state.index,q=quote(s),p=state.indexPeriod,b=getBars(s,p)
  return `<section class="card index-chart">
   ${head('市场走势',indexTabs())}
   <div class="market-title"><button ${action('go-k',s)}><span>${label(s)}${icon('right',14)}</span>
      <b class="number">${num(q?.price)}</b><b class="${tone(q?.change)}">${pct(q?.change)}</b></button>
      ${tabs([['intraday','分时'],['day','日线']],p,'index-period')}</div>
   ${b?.rows?plot('trend','指数走势',{kind:'line',rows:b.rows.slice(p==='day'?-60:0),unit:b.unit,volume:false}):unavailable(b,'走势')}
   <div class="source">${b?.rows?`${html(b.interval)} · ${sourceLine(b)}`:'报价与走势独立读取'}</div></section>`
}
function favoriteButton(s){
  const saved=state.watch.includes(s)
  return ib('star',(saved?'移出自选 ':'加入自选 ')+s,'watch',s,saved?'saved':'')
}
function quoteRow(s,compact=true,i=0){
  const q=quote(s), cls=tone(q?.change),row=desk.record(s),waiting=desk.unqueried(s)
  const kind=leveragedInfo(s)?GROUPS.leveraged:row?.imported?GROUPS[productGroup(row)]:MARKETS[marketOf(s)]
  const shown=row?.preset?originalCode(row):codeOf(s)
  const title=row?.imported&&row.name?html(row.name):label(s)
  return `<div class="quote-row ${compact?'compact':'full'}" style="--n:${Math.min(i,7)}">
    ${compact?'':favoriteButton(s)}
    <button class="quote-info" ${action('go-k',s)}>
      <span class="symbol-cell"><strong>${title}</strong><small><em${leveragedInfo(s)?' class="leveraged-tag"':''}>${kind}</em> ${html(shown)}</small></span>
      ${compact?'':`<span class="wide-only"><b>${venue(s)}</b><small>${waiting?'本地自选 · 按需查询':html(q?.source||'数据不可用')+' · '+html(q?.delay||'—')}</small></span>`}
      <span class="quote-price"><b class="number">${num(q?.price)}</b><small>${q?dateTime(q):waiting?'未查询':state.loading?'读取中':'数据不可用'}</small></span>
      <span class="pct-cell ${cls}">${pct(q?.change)}</span>
      ${compact?'':`<small class="narrow-only">${q?html(q.source)+' · '+html(q.delay)+' · '+venue(s):waiting?'本地自选 · 按需查询':'数据不可用'}</small>`}
    </button>${compact?'':ib('alerts','为 '+s+' 设置预警','alert',s,'wide-only')}
  </div>`
}
function watchCard(title='我的自选',max=5){
  return `<section class="card watch-card">${head(title,link('全部','page','quotes'),`<span class="tag">${desk.total()}</span>`)}
    <div class="row-list">${desk.top(max)||placeholder('star','自选列表为空','按代码或名称搜索标的',btn('添加自选','search','','secondary','plus'))}</div>
    <div class="source">${link('行情来源与延迟','sources')}</div></section>`
}
function placeholder(key,title,body,ctrl=''){
  return `<div class="placeholder">${icon(key,30)}<h3>${title}</h3><p>${body}</p>${ctrl}</div>`
}
function home(){
  return `<div class="home-head"><h1>市场总览</h1>${marketStatus()}<button class="sync-stamp" ${action('sources')}>${icon('clock',14)}${mock()?'固定模拟快照':state.lastChecked?'北京 '+checked(state.lastChecked)+' 检查':state.network?'正在检查来源':'离线'}</button></div>
    ${ticker()}
    ${analysis.bar()}
    <div class="home-grid">${moodCard()}${overview()}${indexChart()}${watchCard()}</div>
    <div class="attribution">${mock()?MOCK:'腾讯行情、东方财富与 CoinGecko · 延迟未知'}。行情时间按市场当地标注，市场状态单独读取。${link('查看详情','sources')}</div>`
}
function kPage(){
  const s=state.active,q=quote(s),intra=state.period==='intraday', b=getBars(s,intra?'intraday':'day')
  const rows=b?.rows?(intra?b.rows:candles(b.rows,state.period)):[]
  const samples=rows.slice(intra?0:-state.limit)
  const delta=q&&finite(q.previous)?q.price-q.previous:null
  const title=`<div class="instrument"><button class="instrument-btn" ${action('search')}>
    <h1>${html(desk.record(s)?.name||nameOf(s,state.quotes))}</h1>${icon('down',17)}</button>${favoriteButton(s)}</div>`
  return sectionTitle(title,`${codeOf(s)} · ${MARKETS[marketOf(s)]} · ${currencyOf(s)} · ${venue(s)}${marketOf(s)==='CRYPTO'?' · 24 小时涨跌':''}`,btn('设预警','alert',s,'secondary','alerts'))+
  `<div class="detail-grid"><section class="card chart-card">
    ${leveragedInfo(s)?`<p class="product-note">${leveragedInfo(s)}</p>`:''}
    <div class="price-head"><div><strong class="quote-big number">${num(q?.price)}</strong>
      <div class="change-line ${tone(q?.change)}">${signed(delta)} <b>${pct(q?.change)}</b></div></div>
      <div class="ohlc">${[['今开',q?.open],['昨收',q?.previous],['最高',q?.high],['最低',q?.low]].map(([name,v])=>
        `<span>${name}<b class="number">${num(v)}</b></span>`).join('')}</div></div>
    <div class="source">报价 · ${sourceLine(q,true)}</div>
    <div class="chart-toolbar">
     ${tabs([['intraday','分时'],['day','日 K'],['week','周 K'],['month','月 K']],state.period,'period','flat')}
     <div class="inline">${intra?'':`<button class="toggle-chip" aria-pressed="${state.ma}" ${action('ma')}>MA</button>`}
       <button class="toggle-chip" aria-pressed="${state.vol}" ${action('vol')}>成交量</button></div>
    </div>
    ${samples.length>=2?plot('candlestick','价格与成交量',{kind:intra?'line':'candle',rows:samples,all:rows,unit:b.unit,ma:state.ma,volume:state.vol&&b.hasVolume!==false}):unavailable(b,'图表')}
    <div class="chart-caption">${intra?'':tabs([[20,'20 根'],[60,'60 根'],[120,'120 根']],state.limit,'limit')}
      <span>${samples.length?'显示 '+samples.length+' '+(intra?'点':'根')+' · ':''}轻触图表查看明细</span></div>
    <div class="source tall">${b?.rows?`图表 · ${sourceLine(b,true)} · ${html(b.interval)} · ${html(b.basis)} · ${b.hasVolume===false?'来源未提供有效成交量':'量以'+html(b.unit)+'计'}${['week','month'].includes(state.period)?'。按已有日线聚合，首尾可能为不完整周期。':''}`:'无可信行情时不生成图线。'}</div>
  </section>${watchCard('切换标的',8)}</div>`
}
function curveFor(p){
  const history={}
  for(const symbol of new Set([...p.records.map(l=>l.symbol),state.bench])){
    const b=getBars(symbol)
    if(b?.rows)history[symbol]=b
  }
  return buildCurve(p.records,history,state.bench,state.range)
}
function stat(label,value,cls='',note=''){
  return `<div class="stat"><span>${label}</span><strong class="number ${cls}">${hide(value)}</strong>${note?`<small>${note}</small>`:''}</div>`
}
function positionTiles(p,curve,d){
  return `<section class="card assets"><div class="asset-head"><div>
      <span>总资产 · ${p.currency} ${ib(state.hidden?'eyeOff':'eye','切换金额可见性','hide')}</span>
      <strong class="number" data-total>${hide(cash(p.total,p.currency))}</strong>
      <div class="change-line ${tone(p.pnl)}"><span>累计盈亏</span> ${hide(cash(p.pnl,p.currency,true))}　${hide(pct(p.rate))}</div></div>
      <div class="asset-source">${mock()?MOCK:'本机手填 · 分币种核算'}<small>在持市值 + 留存结清回款</small>${link('查看口径','basis','','info')}</div></div>
      ${daily.strip(d)}
      <div class="stat-grid">
       ${stat('累计未实现',cash(p.unrealized,p.currency,true),tone(p.unrealized),hide(pct(p.unrealizedRate)))}
       ${stat('已实现盈亏',cash(p.realized,p.currency,true),tone(p.realized))}
       ${stat('胜率',finite(p.winRate)?num(p.winRate,1)+'%':'—','',p.closed.length+' 笔已结清')}
       ${stat('最大回撤',finite(curve.drawdown)?num(curve.drawdown)+'%':'—','',curve.points.length+' 个曲线点')}
      </div>
      ${p.missing?`<p class="warning">${p.missing} 笔缺少有效估值，暂不汇总资产与累计盈亏。可补录估值或稍后刷新。</p>`:''}</section>`
}
function curveCard(p,curve){
  const series=[...new Set([...p.records.map(l=>l.symbol),state.bench])].map(s=>getBars(s)).filter(b=>b?.rows)
  const last=curve.points.at(-1)
  return `<section class="card curve-card">
    ${head('资金曲线',tabs([['SHCOMP','上证'],['IXIC','纳指']],state.bench,'benchmark'))}
    <div class="curve-toolbar">${tabs([[20,'20 日'],[60,'60 日'],[120,'120 日']],state.range,'range','flat')}${link('对比说明','basis','','info')}</div>
    ${state.hidden?placeholder('eyeOff','金额已隐藏','取消隐藏后查看资金曲线'):curve.points.length>=2?
      plot('balance-trend','组合与市场基准收益率',{rows:curve.points,kind:'curve',benchmark:state.bench==='SHCOMP'?'上证':'纳指'}):
      unavailable(state.loading?null:{error:'需要至少两个有效估值日。仅用公开日收盘价或手填当日价格。'},'资金曲线')}
    <div class="source tall">${last?`${curve.points[0].t} 至 ${last.t} · 首日归零 · ${curve.compared?'同日期对齐，未换汇':'基准不足，暂不比较'}`:'暂无可比区间'}
      ${curve.missingDays+curve.skipped?' · 跳过 '+(curve.missingDays+curve.skipped)+' 个缺值或未对齐日期':''}
      ${series.length?' · '+[...new Set(series.map(b=>(b.cached?'缓存 ':'')+html(b.source)))].join(' / ')+' · 日线':''}</div>
    ${link('查看各标的历史来源','history-sources')}</section>`
}
function attribution(p){
  const group=new Map()
  for(const lot of p.records){
    const prev=group.get(lot.symbol)??0
    group.set(lot.symbol,finite(lot.profit)&&finite(prev)?prev+lot.profit:NaN)
  }
  const values=[...group].sort((a,b)=>Math.abs(b[1])-Math.abs(a[1]))
  const total=values.reduce((v,[,n])=>v+(Math.abs(n)||0),0)
  return `<section class="card attribution-card">${head('盈亏归因','',`<span class="tag">${p.currency}</span>`)}
   <div class="contributors">${values.map(([s,v])=>`<div class="contributor"><div><span>${label(s)}</span><b class="number ${tone(v)}">${hide(cash(v,p.currency,true))}</b></div>
   <div class="track"><i class="${tone(v)}" style="width:${!state.hidden&&total&&finite(v)?Math.abs(v)/total*100:0}%"></i></div></div>`).join('')}</div>
   <h3>交易质量</h3><div class="quality">
    ${stat('盈利 / 亏损',p.wins+' / '+p.losses)}${stat('平均盈亏比',num(p.payoff))}</div>
    <div class="source">仅统计已结清批次，无有效样本时显示 —</div></section>`
}
function lotRows(items,editOnly=false,d=null){
  return items.map(l=>{
    const c=currencyOf(l.symbol)
    return `<div class="lot-row${!editOnly&&!l.closed?' with-daily':''}">
      <button ${action('go-k',l.symbol)} class="lot-label"><strong>${label(l.symbol)}</strong>
       <small>${l.symbol} · ${c} · ${l.start} 起</small></button>
      <div><span>数量 / 成本</span><b>${hide(num(l.qty,Math.min(6,(String(l.qty).split('.')[1]||'').length))+' / '+num(l.cost,Math.max(2,(String(l.cost).split('.')[1]||'').length)))}</b></div>
      ${editOnly?`<div><span>估值方式</span><b>${{quote:'公开报价',manual:'手填估值',closed:'已结清'}[l.type]}</b></div>`:
       `<div><span>${l.closed?'结清价':'估值价'}</span><b>${hide(num(l.price))}</b></div>
        <div><span>${l.closed?'已实现盈亏':'累计未实现'}</span><b class="number ${tone(l.profit)}">${hide(cash(l.profit,c,true))}</b><small>${hide(pct(l.rate))}</small></div>
        ${l.closed?'':daily.lot(d.summary.rows.find(r=>r.lot===l),d)}`}
      ${mock()?'<span class="tag demo-chip">模拟</span>':`<div class="row-buttons">${ib('edit','编辑 '+l.symbol,'lot',l.id)}${ib('trash','删除 '+l.symbol,'remove-lot',l.id)}</div>`}
      ${editOnly?'':`<small class="source">${l.type==='quote'?sourceLine(quote(l.symbol),true):(mock()?MOCK+' · ':'')+html(l.source)+' · '+l.end}${finite(l.value)?'':' · 估值不可用'}</small>`}</div>`
  }).join('')
}
function positionsPage(){
  const p=currentBook(),curve=curveFor(p),d=daily.data(p)
  const rows=state.book==='open'?p.open:p.closed
  return sectionTitle('持仓分析',mock()?MOCK:'本机手填 · 各币种独立核算',mock()?btn('退出模拟','mode','public'):btn('录入持仓','lot','','primary','plus'))+
    analysis.bar()+`<div class="positions-tools">${ccyTabs()}${link('管理记录','page','profile')}</div>`+
    (p.records.length?`${positionTiles(p,curve,d)}<div class="daily-grid"><section class="card lots">
      ${head('持仓明细',tabs([['open','在持 '+p.open.length],['closed','已结清 '+p.closed.length]],state.book,'book'))}
      ${lotRows(rows,false,d)||placeholder('list','此分组暂无记录','可切换分组查看其他批次')}</section>
      ${daily.history(d)}</div><div class="detail-grid portfolio-grid">
      ${curveCard(p,curve)}${attribution(p)}</div>`:
      `<section class="card empty-page">${placeholder('positions','暂无'+state.currency+' 持仓','在其他币种下查看，或录入一笔本机记录。',mock()?btn('查看人民币','currency','CNY'):
        `<div class="cta">${btn('新增记录','lot','','primary','plus')}${btn('模拟示例','demo','','secondary','play')}</div>`)}</section>`)
}
function alertsPage(){
  return sectionTitle('价格预警','仅当前页面可见时检查 · 每 60 秒或手动刷新',btn('新建预警','alert','','primary','plus'))+
    `<div class="detail-grid"><section class="card alert-list">
    ${head('提醒列表',`<span class="tag">${state.alerts.filter(a=>a.enabled).length} 条启用</span>`)}
    ${state.alerts.map(a=>{
      const q=quote(a.symbol),unit=a.field==='change'?'%':' '+currencyOf(a.symbol)
      const condition=(a.field==='price'?'价格':'涨跌幅')+(a.op==='gte'?' ≥ ':' ≤ ')+a.threshold+unit
      return `<div class="alert-row"><div class="between"><button class="lot-label" ${action('go-k',a.symbol)}><strong>${label(a.symbol)}</strong><small>${a.symbol} · ${condition}</small></button>
        <button role="switch" aria-label="启用 ${a.symbol} 预警" aria-checked="${a.enabled}" class="slider" ${action('toggle-alert',a.id)}><i></i></button></div>
        <div class="between"><span class="alert-state ${a.enabled&&a.hit?'triggered':''}">${a.enabled?html(!state.network&&!mock()?'离线暂停':state.reasons[a.id]||'等待刷新'):'已暂停'}</span>
        <b>当前 ${a.field==='price'?num(q?.price):pct(q?.change)}</b></div>
        <small class="source">${sourceLine(q,true)}</small>
        <div class="between"><small>${a.last?'上次触发 · '+stamp(a.last)+' '+ZONE[marketOf(a.symbol)]+' · '+num(a.value)+unit:'尚未触发'}</small><div class="row-buttons">${ib('edit','编辑预警 '+a.symbol,'edit-alert',a.id)}${ib('trash','删除预警 '+a.symbol,'remove-alert',a.id)}</div></div></div>`
    }).join('')||placeholder('alerts','还没有预警','可设定价格或涨跌幅阈值，触发后在页面内提示。',btn('添加第一条','alert','','secondary','plus'))}</section>
    <section class="card policy">${head('提醒方式')}<p>${icon('eye')}<span>仅前台页面内提示。锁屏、后台、关页及断网均不保证提醒，无系统推送。</span></p>
    <p>${icon('clock')}<span>报价延迟未知。公开模式跳过缓存、未来和超过 20 分钟的报价。沪深、港股和美股还须有有效开市状态。</span></p>
    <p>${icon('pulse')}<span>首次满足条件时提示一次。离开区间后重新满足条件才会再次触发。</span></p>
    ${mock()?'<p class="warning">模拟模式使用固定快照，仅用于验证页面内提示。</p>':btn('用模拟数据测试','demo','','secondary','play')}</section></div>`
}

const quoteProvider=s=>({JP:'东方财富',KR:'东方财富',FUT:'东方财富',CRYPTO:'CoinGecko'}[marketOf(s)]||'腾讯行情')
function providerSummary(){
  const providers={'腾讯行情':'沪深港美报价、K 线与市场状态','东方财富':'沪深市场宽度、海外行情与分时','CoinGecko':'加密资产与近 24 小时走势'}
  return Object.entries(providers).map(([source,scope])=>{
    const symbols=symbolsToFetch().filter(s=>quoteProvider(s)===source)
    const results=symbols.map(quote)
    if(source==='腾讯行情')results.push(state.sessions)
    if(source==='东方财富')results.push(state.breadth)
    results.push(...Object.values(state.series).filter(item=>item?.source===source))
    const sources=results.filter(item=>item?.source===source&&!item.error)
    const latest=sources.map(q=>q.checkedAt).filter(Boolean).sort().at(-1)
    const status=mock()?'模拟中未调用':state.loading?'检查中':sources.length===results.length?'有返回':sources.length?'部分可用':'数据不可用'
    return `<div class="provider"><div><strong>${source}</strong><small>${scope} · 延迟未知</small>
      ${latest?`<small>上次获取 北京 ${checked(latest)}${sources.some(s=>s.cached)?' · 含缓存':''}</small>`:''}</div>
      <span class="status ${sources.length?'ok':''}">${status}</span></div>`
  }).join('')
}
function profilePage(){
  return sectionTitle('我的','本机工作区 · 持仓不会在电脑与手机间同步')+
    `<div class="profile-grid"><div class="stack"><section class="card profile-lots">
       ${head('持仓管理',mock()?btn('退出模拟','mode','public'):btn('新增记录','lot','','primary','plus'))}
       ${mock()?'<div class="warning">盈立 Mock · 模拟持仓只读，手填记录已隔离。</div>':''}
       ${lotRows(state.lots,true)||placeholder('positions','暂无手填记录','支持沪深、美股和港股。使用同一浏览器和地址查看已保存的记录。',btn('录入第一笔','lot','','secondary','plus'))}
       <div class="note">${icon('lock',15)}<span>记录仅存此浏览器，清除网站数据会丢失。同域网页可能访问本地存储，请勿填写敏感信息。查询行情会发送公开标的代码，不上传持仓记录、数量、成本或预警阈值。AI 仅在你逐次确认后发送预览中的汇总。</span></div>
     </section>
     <section class="card privacy">${head('显示与安装')}
       ${analysis.setting()}
       <div class="setting"><div><strong>隐藏持仓金额</strong><small>在概览及明细中遮盖数字</small></div>
       <button role="switch" class="slider" ${action('hide')} aria-label="隐藏持仓金额" aria-checked="${state.hidden}"><i></i></button></div>
       <button class="setting" ${action('install')}><div><strong>添加到主屏幕</strong><small>离线壳 · ${html(state.sw)}</small></div>${icon('right')}</button>
       <button class="setting" ${action('basis')}><div><strong>持仓核算方式</strong><small>资金曲线、收益口径与回撤</small></div>${icon('right')}</button>
     </section></div>
     <div class="stack"><section class="card providers">${head('数据源状态',link('查看明细','sources'))}
        ${providerSummary()}<p class="credit"><a href="https://www.coingecko.com/en/api" target="_blank" rel="noopener noreferrer">Data provided by CoinGecko</a></p>
        <div class="provider"><div><strong>盈立 uSMART HK</strong><small>仅限本地模拟 · 无真实连接</small></div><span class="status ${mock()?'demo-chip':''}">${mock()?'本地模拟':'仅 Mock'}</span></div>
        <div class="note">${icon('info',16)}<span>${mock()?'仅演示本地合成行情、持仓与资产。':'使用免费公开行情和手填持仓。模拟示例独立存放。'}</span></div>
        <div class="cta">${mock()?btn('退出模拟','mode','public','primary'):btn('启用 Mock 模拟','demo','','secondary','play')}${link('模拟说明','broker')}</div>
      </section><section class="card about">${head('关于见微')}<p>见微 · 分析摘要版</p><p>红涨绿跌。公开行情可能延迟、中断或被修订。仅供分析，不构成投资建议。本应用无交易功能。</p></section></div>
    </div>`
}
function render(){
  const scroller=$('#ticker-run'),left=scroller?.scrollLeft||0
  const prevFocus=document.activeElement
  const findInput=prevFocus?.matches('#watch-find input')?[prevFocus.value,prevFocus.selectionStart,prevFocus.selectionEnd]:null
  const restore=!sheet.open&&prevFocus?.dataset?.do?[prevFocus.dataset.do,prevFocus.dataset.val]:null
  cleanups.forEach(f=>f());cleanups=[];jobs=[]
  document.body.classList.toggle('simulation',mock())
  document.body.classList.toggle('masked',state.hidden)
  document.title=`${mock()?'[模拟] ':''}${pages[state.page]} · 见微`
  topBar()
  main.className='shell page-'+state.page
  main.innerHTML=({home,quotes:desk.view,k:kPage,positions:positionsPage,alerts:alertsPage,profile:profilePage})[state.page]()
  if($('#ticker-run'))$('#ticker-run').scrollLeft=left
  if(findInput&&$('#watch-find input')){
    const input=$('#watch-find input');input.value=findInput[0];input.focus({preventScroll:true});input.setSelectionRange(findInput[1],findInput[2])
  }
  if(restore)Array.from(document.querySelectorAll('[data-do]')).find(el=>el.dataset.do===restore[0]&&el.dataset.val===restore[1]&&el.offsetWidth)?.focus({preventScroll:true})
  cleanups=jobs.map(job=>job())
}
function nav(page,replace=false){
  if(!Object.hasOwn(pages,page))return
  dismiss()
  if(location.hash!=='#'+page)history[replace?'replaceState':'pushState'](null,'','#'+page)
  state.page=page
  document.body.classList.remove('enter')
  void main.offsetWidth
  document.body.classList.add('enter');clearTimeout(nav.enterTimer);nav.enterTimer=setTimeout(()=>document.body.classList.remove('enter'),730)
  render();window.scrollTo(0,0);main.focus({preventScroll:true})
  needSeries()
}
function dismiss(){if(sheet.open)sheet.close()}
function modal(title,content,wide=false){
  sheet.className=wide?'wide':''
  sheet.innerHTML=`<div class="modal-top"><h2 id="sheet-title">${title}</h2>${ib('close','关闭','dismiss')}</div>
    ${mock()?'<div class="warning">盈立 Mock · 模拟数据，非真实账户</div>':''}
    <div class="modal-body">${content}</div><small class="modal-foot">仅供分析，不构成投资建议</small>`
  if(!sheet.open)sheet.showModal()
  sheet.scrollTop=0
  sheet.querySelector('[autofocus]')?.focus()
}
function formula(){
  const f=state.breadth, v=sentiment(f)
  modal('情绪分怎么算',`<div class="copy">
  <p>观察沪市和深市的涨跌分布与代表指数当日涨跌幅。该分值描述市场当日表现，不能预测未来。</p>
  ${v?`<div class="formula-input">${f.parts.map(p=>`<div><b>${p.name} · ${p.code==='000001'?'上证指数':'深证综指'} ${pct(p.change)}</b>
  <p>上涨 ${p.up}　下跌 ${p.down}　平盘 ${p.flat}</p><p>成交 ${num(p.amount/1e8)} 亿元</p><small>北京 ${stamp(p.asOf)} · ${html(f.source)}${f.cached?' · 缓存':''}</small></div>`).join('')}</div>`:'<div class="warning">缺少可信的同日数据，当前不评分。</div>'}
  <h3>市场宽度 B</h3><p>100 × 上涨家数 ÷（上涨家数 + 下跌家数）。平盘不参与。</p>
  <h3>指数动量 M</h3><p>50 + 20 × 两指数涨跌幅的平均值。按百分点代入，结果限制在 0 到 100 之间。</p>
  <h3>加权得分</h3><p>0.7 × B + 0.3 × M，最后四舍五入取整。</p>
  ${v?`<div class="result">0.7 × ${num(v.breadth,4)} + 0.3 × ${num(v.momentum,4)} ≈ <b>${v.score} 分</b></div>`:''}
  <p>0–19 低迷，20–39 偏冷，40–59 中性，60–79 偏暖，80–100 活跃。</p>
  <p>成交额用于完整性校验和展示，不加权。两市涨跌平家数、成交额、指数涨跌幅或时间缺失，日期不同或时间相差超过 10 分钟时停算。</p></div>`)
}
function sourceDetails(){
  const sessions=state.sessions
  modal('来源与市场时间',`<div class="copy"><p>各标的显示来源所报时间，可能是上一交易日。行情延迟未知，短时内存缓存保留原始时间。检查时间为北京时间。加密资产按近 24 小时涨跌。浏览器若因跨域或网络限制无法读取来源，将显示数据不可用。</p>
    <h3>市场状态</h3><div class="text-list">${[['SHCOMP','沪市'],['SZCOMP','深市'],['HSI','港股'],['IXIC','美股']].map(([s,n])=>`<div><b>${n}</b><span>${venue(s)}</span></div>`).join('')}</div>
    <p>${sourceLine(sessions,true)}。其他市场无可靠状态时标为未知。</p>
    <h3>沪深情绪</h3><p>${sourceLine(state.breadth,true)} ${link('查看原值','formula')}</p>
    <h3>行情快照</h3><div class="snapshot">${[...new Set([...symbolsToFetch(),...desk.recent()])].map(s=>{
      const q=quote(s)
      return `<div><b>${label(s)} <small>${codeOf(s)}</small></b><span>${num(q?.price)}</span>
        <small>${q?sourceLine(q,true):(mock()?MOCK:quoteProvider(s))+' · 数据不可用'}${q?' · 北京 '+checked(q.checkedAt)+' 获取':''}</small></div>`}).join('')}</div></div>`,true)
}
function basis(){
  modal('持仓核算方式',`<div class="copy">
    <h3>独立批次，分币种计算</h3><p>数量乘以单价，逐笔四舍五入到分。请把费用计入单位成本或净结清价。部分结清请拆为两条记录。未自动处理分红、拆股、利息或税费。</p>
    <h3>交易日浮动盈亏</h3>
    <p>隔夜批次按前一交易日收盘计，当日新增按含费成本计。逐批用数量乘现价、数量乘基准价，分别取到分后相减。组合收益率等于批次浮盈合计除以基准金额合计。缺少任一批次基准、交易日不一致或报价不符时，暂停汇总。仅有同一报价源的前收字段时，前收日按当地交易日历推定。若同源日线有缺口或与报价冲突，显示待核。</p>
    <p>按录入的起始日和当前批次数量估算，未获取成交时刻、逐笔成交或日内已实现收益。当天结清的批次不计入当日浮盈。累计未实现按所有在持批次的成本计算，累计盈亏另含已结清损益。</p>
    <h3>逐日浮动盈亏</h3>
    <p>近 120 个已收盘交易日内，按各批次起始日到结清日前一日重建。采用交易所当地日期和不复权收盘价，手填估值日及之后不以日线替代。遇缺日、公司行动标记、口径冲突或相邻价格变化超过 35% 时标待核，不跨缺口补值。</p>
    <p>沪深、香港及美国股票常规日历覆盖 2025 至 2027 年，包含已公布的休假与半日市。临时停市及未标注的公司行动可能无法识别。收盘后预留 10 分钟核对时间。营业时段前台每 60 秒尝试刷新，行情可能延迟。休市和缓存按来源日期显示。收盘报价缺失时，仅在最新交易日收盘已核实后，使用当日不复权日线估算交易日浮盈。总资产及累计未实现仍需有效报价或手填估值。</p>
    <h3>资产与收益</h3><p>总资产等于在持市值加留存的结清回款，未录入的现金不计入。累计收益率为全部批次盈亏除以总成本。多笔估值时间可不同，某笔无有效价格则总额不可用。</p>
    <h3>资金曲线</h3><p>按现有记录重建固定初始本金。建仓前以成本留作现金，持有期用当日收盘价，结清后保留净回款。手填估值只覆盖指定日期，曲线截至最早的手填估值日。</p>
    <p>选取最近相应数量的有效观察日，与上证或纳指按当地日历日期取交集，分别将首个可比日归零。无汇率换算，跨市收盘时刻不同。缺少基准时只画组合，不补造点位。最大回撤为图示区间内从历史最高资产到其后低点的最大跌幅。</p>
    <h3>交易质量</h3><p>胜率为盈利批次除以已结清批次。平均盈亏比为盈利批次平均盈利除以亏损批次平均亏损绝对值。无样本则留空。归因条按各标的绝对盈亏占比绘制。</p>
    </div>`)
}
function installInfo(){
  modal('添加到主屏幕',`<div class="copy"><p class="result">当前离线壳 · ${html(state.sw)}</p>
    <p>本地候选版与线上版的记录相互独立。手机通过局域网 HTTP 访问时不支持离线壳，请在可信网络中保持电脑服务运行。</p>
    <h3>iPhone</h3><p>用 Safari 打开本页，点“共享”，选择“添加到主屏幕”。若显示“作为网页 App 打开”，请开启后点“添加”。入口因系统版本而异。</p>
    <h3>电脑和其他手机</h3><p>在浏览器菜单选择“安装应用”或“添加到主屏幕”。若没有该选项，可将本页加入书签。</p>
    <h3>离线使用</h3><p>首次请联网打开，等离线壳就绪。离线可以打开页面、管理手填记录和查看模拟示例。公开行情需要联网，关闭页面后不会在后台提醒。</p>
    <p>主屏幕 App 与浏览器可能各自保存数据。建议先从主屏幕打开，再录入需要的记录。</p></div>`)
}
function brokerInfo(){
  modal('盈立模拟说明',`<div class="copy"><div class="result">uSMART HK · 仅限本地 Mock</div>
    <p>模拟行情、资产与持仓均为本地合成示例。这里没有真实账户连接、登录或交易功能。</p>
    <p>退出模拟后会恢复手填记录与免费公开行情。来源不可用时保留手填记录，不会自动填入模拟价格。</p>
    ${mock()?btn('退出模拟','mode','public'):btn('查看模拟示例','demo','','secondary','play')}</div>`)
}
function historySources(){
  const p=currentBook()
  modal('资金曲线来源',`<div class="copy"><p>按标的当地日期计算。手工填写的价格和日期请在持仓明细查看。</p>
    <div class="snapshot">${[...new Set([...p.records.map(l=>l.symbol),state.bench])].map(s=>{
      const b=getBars(s)
      return `<div><b>${label(s)}</b><span>${b?.rows?.length||0} 根</span><small>${sourceLine(b,true)} · ${html(b?.basis||'不可用')}</small></div>`
    }).join('')}</div></div>`)
}

function searchDialog(){
  modal('搜索标的',`<form id="search-form">
    <label class="input-wrap">${icon('search')}<input name="term" type="search" maxlength="30" autocomplete="off" placeholder="股票代码、指数或常用名称" autofocus></label>
    <small>沪深 6 位 · 港股 5 位 · 美股字母代码</small>
    <div class="search-results" id="results"></div>
    <p class="form-error" role="alert"></p></form>`)
  updateResults('')
}
function matches(term){
  const raw=String(term).trim().toUpperCase()
  const key=['1B0688','000688.SH','SH000688','科创50'].includes(raw)?'STAR50':raw==='399006'?'CHINEXT':normalize(term)
  const common=[...new Set([...state.watch,...Object.keys(NAMES),...UNIVERSE,'STAR50'])]
  const found=common.filter(s=>s.includes(key)||codeOf(s).includes(key)||nameOf(s,state.quotes).toUpperCase().includes(key)||desk.record(s)?.name.toUpperCase().includes(key))
  if(key&&key!=='BRNOW'&&key!=='000688'&&validSymbol(key)&&!found.includes(key))found.unshift(key)
  if(found.includes(key))found.sort((a,b)=>a===key?-1:b===key?1:0)
  return found
}
function updateResults(term){
  const list=matches(term)
  $('#results').innerHTML=list.slice(0,14).map(s=>`<div class="search-item">
    <button type="button" class="lot-label" ${action('go-k',s)}><strong>${html(desk.record(s)?.name||nameOf(s,state.quotes))}</strong><small>${codeOf(s)} · ${MARKETS[marketOf(s)]} ${quote(s)?' · '+num(quote(s).price):''}</small></button>
    ${favoriteButton(s)}${ib('right','打开 '+s,'go-k',s)}</div>`).join('')||'<p>未找到匹配，请输入完整股票代码。</p>'
}
const inputNumber=(key,title,value,options='')=>`<label>${title}<input type="number" name="${key}" inputmode="decimal" required step="0.000001" value="${html(value)}" ${options}></label>`
const symbolField=s=>`<label>股票代码<input type="text" name="symbol" autocomplete="off" required maxlength="12" autocapitalize="characters" value="${html(s)}" placeholder="沪深 6 位、港股 5 位或美股代码" autofocus></label>`
const saveRow=title=>`<p class="form-error" role="alert"></p><div class="form-actions">${btn('取消','dismiss')}<button type="submit" class="btn primary">${title}</button></div>`
function symbolChanged(form){
  const s=normalize(form.elements.symbol.value)
  const match=validSymbol(s)
  const info=form.querySelector('.input-hint')
  info.textContent=match?nameOf(s,state.quotes)+' · '+MARKETS[marketOf(s)]+' · '+currencyOf(s)+' · 日期按'+ZONE[marketOf(s)]+'时间':'币种由标的市场决定'
  if(form.id==='lot-form'){
    const date=localDay(match?marketOf(s):'CN')
    if(!form.elements.start.dataset.changed)form.elements.start.value=date
    if(!form.elements.end.dataset.changed)form.elements.end.value=date
    form.elements.start.max=date;form.elements.end.max=date
  }
}
function changeValuation(form){
  const opt=form.elements.type.value
  const fields=form.querySelector('.mark-fields')
  fields.hidden=opt==='quote'
  form.elements.mark.disabled=form.elements.end.disabled=fields.hidden
  form.querySelector('.mark-label').textContent=opt==='closed'?'单位净结清价':'手填估值单价'
  form.querySelector('.date-label').textContent=opt==='closed'?'结清日期':'估值日期'
}
function lotDialog(id){
  if(mock())return toast('模拟持仓为只读')
  const item=state.lots.find(l=>l.id===id)
  if(!item&&state.lots.length>=40)return toast('最多可管理 40 条记录')
  modal(item?'编辑持仓':'录入持仓',`<form id="lot-form" data-id="${item?.id||''}">
    ${symbolField(item?.symbol||'')}<small class="input-hint"></small>
    <div class="form-pair">${inputNumber('qty','数量',item?.qty,'min="0.000001" max="1000000000"')}${inputNumber('cost','单位成本（含费用）',item?.cost,'min="0.000001" max="1000000000"')}</div>
    <label>起始日期<input type="date" name="start" required value="${item?.start||''}" ${item?'data-changed="true"':''}></label>
    <label>估值方式<select name="type"><option value="quote">公开报价</option><option value="manual">手填估值</option><option value="closed">已结清记录</option></select></label>
    <div class="form-pair mark-fields">${inputNumber('mark','<span class="mark-label"></span>',item?.mark,'min="0" max="1000000000"')}<label><span class="date-label"></span><input type="date" name="end" value="${item?.end||''}" ${item?.end?'data-changed="true"':''} required></label></div>
    <small>每条记录代表一批。部分结清请拆为两批。数量、成本与日期只存于此浏览器。查询公开行情和历史走势会发送标的代码。同域网页可能访问本地存储。</small>
    ${saveRow(item?'保存修改':'保存记录')}</form>`)
  const form=$('#lot-form')
  form.elements.type.value=item?.type||'quote'
  symbolChanged(form);changeValuation(form)
}
function alertDialog(symbol='',id=''){
  const item=state.alerts.find(a=>a.id===id)
  if(!item&&state.alerts.length>=24)return toast('最多可管理 24 条预警')
  const s=item?.symbol||symbol||state.watch[0]||state.active
  modal(item?'编辑预警':'新建预警',`<form id="alert-form" data-id="${item?.id||''}">
    ${symbolField(s).replace('股票代码','标的代码')}<small class="input-hint"></small>
    <div class="form-pair"><label>指标<select name="field"><option value="price">价格</option><option value="change">涨跌幅（%）</option></select></label>
    <label>条件<select name="op"><option value="gte">≥ 大于等于</option><option value="lte">≤ 小于等于</option></select></label></div>
    ${inputNumber('threshold','触发阈值',item?.threshold,'min="-1000000000" max="1000000000"')}
    <small>涨跌幅按百分点输入，例如 −3 表示下跌 3%。阈值仅存本机。仅在前台显示页内提醒，无锁屏推送。</small>${saveRow('保存预警')}</form>`)
  const form=$('#alert-form')
  form.elements.field.value=item?.field||'price';form.elements.op.value=item?.op||'gte'
  symbolChanged(form)
}
function switchDemo(){
  modal('进入盈立 Mock 模拟',`<div class="copy"><div class="warning">全部为模拟数据 · 不代表真实行情或实际持仓。</div>
    <p>示例固定在 ${MOCK_DATE}，持仓只读。自选和预警分开保存。退出模拟即可回到手填记录。</p>
    <div class="form-actions">${btn('取消','dismiss')}${btn('进入模拟','mode','mock','primary')}</div></div>`)
}
function confirmRemove(type,id){
  const isLot=type==='lot'
  const obj=(isLot?state.lots:state.alerts).find(item=>item.id===id)
  if(!obj||isLot&&mock())return
  modal('删除'+(isLot?'持仓记录':'预警'),`<div class="copy"><p>确认删除 ${label(obj.symbol)}（${html(obj.symbol)}）的这条本机记录？操作无法撤销。</p><div class="form-actions">${btn('取消','dismiss')}${btn('确认删除','delete-'+type,id,'primary')}</div></div>`)
}
function saveError(form,message){form.querySelector('.form-error').textContent=message}
const newId=()=>Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,9)
sheet.addEventListener('submit',e=>{
  e.preventDefault()
  const form=e.target, values=Object.fromEntries(new FormData(form))
  if(form.id==='search-form'){
    const first=matches(values.term)[0]
    if(first)openSymbol(first);else saveError(form,'请核对标的代码')
    return
  }
  const id=form.dataset.id||newId(),symbol=normalize(values.symbol)
  if(form.id==='lot-form'&&!mock()){
    const record={id,symbol,qty:Number(values.qty),cost:Number(values.cost),type:values.type,start:values.start}
    if(values.type!=='quote')Object.assign(record,{mark:Number(values.mark),end:values.end})
    const error=checkLot(record)
    if(error)return saveError(form,error)
    const problem=saveLots([record,...state.lots.filter(l=>l.id!==id)])
    if(problem)return saveError(form,problem)
    state.currency=currencyOf(record.symbol);state.book=record.type==='closed'?'closed':'open'
    nav('positions')
    toast(storageFailed?'本次修改未确认持久保存':'记录已保存至本机')
    refresh()
  }else if(form.id==='alert-form'){
    const rule={id,symbol,field:values.field,op:values.op,threshold:Number(values.threshold),enabled:true}
    if(!validAlert(rule))return saveError(form,'请检查代码与阈值，价格须大于零')
    state.alerts=[rule,...state.alerts.filter(a=>a.id!==id)]
    storeAlerts();nav('alerts')
    toast('预警已保存');checkAlerts();render();refresh()
  }
})
sheet.addEventListener('input',e=>{
  const f=e.target.form
  if(!f)return
  if(e.target.name==='term')updateResults(e.target.value)
  if(e.target.name==='symbol')symbolChanged(f)
  if(e.target.name==='type')changeValuation(f)
  if(['start','end'].includes(e.target.name))e.target.dataset.changed='1'
})
sheet.addEventListener('click',e=>{
  if(e.target!==sheet)return
  const box=sheet.getBoundingClientRect()
  if(e.clientX<box.left||e.clientX>box.right||e.clientY<box.top||e.clientY>box.bottom)dismiss()
})
function openSymbol(s){
  if(!validSymbol(s))return
  state.active=s;state.period=marketOf(s)==='CRYPTO'?'intraday':'day'
  nav('k')
  if(!quote(s))refresh()
}
function setMode(mode){
  daily.reset()
  generation++;pending.clear()
  setPublicAccess(mode==='public'&&state.network)
  Object.assign(state,{mode,quotes:{},breadth:null,sessions:null,series:{},errors:{},reasons:{},
    currency:'CNY',index:'SHCOMP',indexPeriod:'intraday',active:'600519',period:'day',book:'open',loading:false,lastChecked:null,loaded:false})
  write('mode',mode,'sessionStorage');loadLocal()
  dismiss();render();refresh()
  toast(mock()?'已切换至合成示例':'已回到公开行情和手填持仓')
}
const desk=createDesk({state,main,sheet,modal,dismiss,toast,render,btn,ib,icon,link,html,action,tabs,
  sectionTitle,quoteRow,placeholder,provider,mock,storagePrefix,refresh,updateResults})
const daily=dailyView({state,mock,mockDate:MOCK_DATE,html,action,link,head,num,pct,cash,tone,hide,modal,icon,label,currentBook,getBars,render,nav})
const analysis=analysisUI({state,desk,storagePrefix,modal,sheet,action,icon,btn,link,toast,render,html,
  lotsUnavailable:()=>lotWriteBlocked&&!mock()})
const controls={
  ...desk.handlers,...daily.handlers,...analysis.handlers,
  page:nav,refresh:()=>refresh(true),search:searchDialog,formula,sources:sourceDetails,
  install:installInfo,basis,broker:brokerInfo,dismiss,demo:switchDemo,mode:setMode,'history-sources':historySources,
  ticker:v=>{const scroller=$('#ticker-run');scroller.scrollBy({left:Number(v)*scroller.clientWidth*.8,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'})},
  index:s=>{state.index=s;if(marketOf(s)==='CRYPTO')state.indexPeriod='intraday';render();needSeries();if(innerWidth<900) $('.index-chart').scrollIntoView({block:'center',behavior:'instant'})},
  'index-period':v=>{state.indexPeriod=v;render();needSeries()},
  'go-k':openSymbol,watch:desk.toggle,
  sort:()=>{state.sort={default:'desc',desc:'asc',asc:'default'}[state.sort];render()},
  period:v=>{state.period=v;render();needSeries()},
  limit:v=>{state.limit=Number(v);render()},
  ma:()=>{state.ma=!state.ma;render()},vol:()=>{state.vol=!state.vol;render()},
  benchmark:v=>{state.bench=v;render();needSeries()},
  range:v=>{state.range=Number(v);render()},
  book:v=>{state.book=v;render()},
  currency:v=>{daily.first();state.currency=v;render();needSeries()},
  hide:()=>{state.hidden=!state.hidden;write('hidden',state.hidden);render()},
  lot:lotDialog,'remove-lot':id=>confirmRemove('lot',id),
  'delete-lot':id=>{if(mock())return;const problem=saveLots(state.lots.filter(l=>l.id!==id));dismiss();render();toast(problem||'本机记录已删除')},
  alert:s=>alertDialog(s),'edit-alert':id=>alertDialog('',id),'remove-alert':id=>confirmRemove('alert',id),
  'delete-alert':id=>{state.alerts=state.alerts.filter(a=>a.id!==id);storeAlerts();dismiss();render();toast('预警已删除')},
  'toggle-alert':id=>{
    state.alerts=state.alerts.map(a=>a.id===id?{...a,enabled:!a.enabled,hit:false,observed:null}:a)
    storeAlerts();checkAlerts();render()
    const rule=state.alerts.find(a=>a.id===id)
    if(rule?.enabled&&!quote(rule.symbol))refresh()
  }
}
document.addEventListener('click',e=>{
  const target=e.target.closest('[data-do]')
  if(!target||!Object.hasOwn(controls,target.dataset.do))return
  if(target.dataset.do.startsWith('ai-')&&!e.isTrusted)return
  e.preventDefault();controls[target.dataset.do](target.dataset.val)
})
window.addEventListener('popstate',()=>nav(route(),true))

function symbolsToFetch(){
  return [...new Set([...UNIVERSE,...desk.ordinary(),...(state.page==='k'?[state.active]:[]),state.index,
    ...state.lots.filter(l=>l.type==='quote').map(l=>l.symbol),...state.alerts.filter(a=>a.enabled).map(a=>a.symbol)])]
}
function checkAlerts(){
  const fired=[],prior=state.alerts
  state.alerts=state.alerts.map(rule=>{
    const verdict=evaluateAlert(rule,quote(rule.symbol),{visible:document.visibilityState==='visible',
      online:state.network||mock(),session:sessionFor(rule.symbol),mock:mock()})
    state.reasons[rule.id]=verdict.reason
    if(verdict.fired)fired.push(verdict.rule)
    return verdict.rule
  })
  if(state.alerts.some((rule,n)=>rule!==prior[n]))storeAlerts()
  if(fired.length){
    const first=fired[0]
    toast(first.symbol+' '+(first.field==='price'?'价格':'涨跌幅')+num(first.value)+(first.field==='change'?'%':'')+
      ' 已达条件'+(fired.length>1?'，共 '+fired.length+' 条':''))
  }
}
function seriesNeeded(){
  const jobs=[]
  if(state.page==='home')jobs.push([state.index,state.indexPeriod])
  if(state.page==='k')jobs.push([state.active,state.period==='intraday'?'intraday':'day'])
  if(['home','positions'].includes(state.page)&&state.lots.length){
    const lots=currentBook().records
    if(lots.length)for(const s of new Set([state.bench,...lots.map(l=>l.symbol)]))jobs.push([s,'day'])
  }
  return jobs
}
let repaintId=0
function repaint(){
  cancelAnimationFrame(repaintId)
  repaintId=requestAnimationFrame(render)
}
async function needSeries(force=false){
  const requestId=generation, feed=provider().feed
  const tasks=seriesNeeded().filter(([s,p])=>{
    const k=seriesKey(s,p)
    return !pending.has(k)&&(force||!state.series[k])
  })
  if(!tasks.length)return
  for(const [s,p] of tasks)pending.add(seriesKey(s,p))
  async function worker(){
    while(tasks.length&&generation===requestId){
      const [s,p]=tasks.shift()
      let val
      try{val=(!state.network&&!mock())?{error:'离线，数据不可用'}:await feed.readBars(s,p)}
      catch{val={error:'无法读取图表'}}
      if(requestId!==generation)return
      state.series[seriesKey(s,p)]=val
      pending.delete(seriesKey(s,p))
      repaint()
    }
  }
  await Promise.all([worker(),worker(),worker()])
}
function clearMissing(){
  state.breadth={error:'离线，数据不可用'}
  state.sessions=null;state.quotes={};state.series={};state.loaded=true;state.loading=false
}
async function refresh(manual=false){
  if(state.loading&&manual)return toast('正在刷新')
  const id=++generation,feed=provider().feed
  pending.clear()
  if(!state.network&&!mock()){
    clearMissing();checkAlerts();render();return
  }
  state.loading=true
  if(manual)toast('正在刷新行情')
  // Old observations remain identifiable by their venue timestamps while revalidating.
  for(const [key,v] of Object.entries(state.series))state.series[key]={...v,cached:!mock()}
  if(!mock()){
    for(const [s,q] of Object.entries(state.quotes))state.quotes[s]={...q,cached:true}
    if(state.breadth)state.breadth={...state.breadth,cached:true}
    if(state.sessions)state.sessions={...state.sessions,cached:true}
  }
  state.series=Object.fromEntries(Object.entries(state.series).filter(([key])=>seriesNeeded().some(([s,p])=>key===seriesKey(s,p))))
  render()
  const use=async(fn,apply)=>{
    let data
    try{data=await fn()}catch{data={error:'来源未响应'}}
    if(id!==generation)return
    apply(data);repaint()
  }
  const symbols=symbolsToFetch()
  const overseas=symbols.filter(s=>['JP','KR','FUT','CRYPTO'].includes(marketOf(s)))
  const mainSymbols=symbols.filter(s=>!overseas.includes(s))
  const load=group=>use(()=>feed.readQuotes(group),data=>{
    for(const s of group){
      const item=data.items?.[s]
      desk.remember(s)
      if(item?.symbol===s&&pos(item.price)&&finite(Date.parse(item.asOf))&&item.source&&!!item.mock===mock())state.quotes[s]=item
      else delete state.quotes[s]
    }
  })
  const active=[
    use(()=>feed.readBreadth(),data=>state.breadth=data),
    use(()=>feed.readSessions(),data=>state.sessions=data),
    load(mainSymbols),load(overseas)]
  const seriesPromise=needSeries(true)
  await Promise.all(active)
  if(id!==generation)return
  state.lastChecked=Date.now();state.loaded=true
  checkAlerts()
  await seriesPromise
  if(id!==generation)return
  state.loading=false;render()
  if(manual&&!state.alerts.some(a=>a.enabled&&a.hit)){
    const missing=symbols.filter(s=>!quote(s)).length
    toast(missing?missing+' 个标的数据不可用':'已检查行情，时间以各来源为准')
  }
}
function setupOffline(){
  if(!isSecureContext){state.sw='当前地址非安全上下文，仅可在线使用';return}
  if(!('serviceWorker' in navigator)){state.sw='浏览器不支持';return}
  navigator.serviceWorker.register(new URL('sw.js',siteRoot),{scope:siteRoot.href,updateViaCache:'none'}).then(async registration=>{
    if(registration.scope!==siteRoot.href)throw Error('作用域不符')
    const ready=await Promise.race([navigator.serviceWorker.ready,
      new Promise((resolve,reject)=>setTimeout(()=>reject(Error('离线壳尚未就绪')),30000))])
    if(ready.scope!==siteRoot.href)throw Error('离线壳未就绪')
    state.sw='已就绪，仅缓存应用文件'
    if(state.page==='profile')render()
  }).catch(()=>{state.sw='注册未成功，请保持联网';if(state.page==='profile')render()})
}
window.addEventListener('offline',()=>{setPublicAccess(false);state.network=false;if(!mock()){generation++;pending.clear();clearMissing();checkAlerts()}render()})
window.addEventListener('online',()=>{setPublicAccess(!mock());state.network=true;refresh()})
document.addEventListener('visibilitychange',()=>{
  if(!document.hidden&&!mock()&&Date.now()-(state.lastChecked||0)>=60000)refresh()
})
setInterval(()=>{
  if(document.hidden||mock()||state.loading)return
  if(state.network)refresh()
  else if(state.lots.length&&['home','positions'].includes(state.page))render()
},60000)
setPublicAccess(!mock()&&state.network);loadLocal();setupOffline();refresh()
