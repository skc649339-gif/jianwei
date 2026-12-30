import {GROUPS,defaultBook,isSpecial,originalCode,productGroup,PAGE,LIMIT,TEXT_LIMIT,fromLegacy,legacyItem,validateBook,serialize,decodeText,prepare,project,resolveHold} from './watch.js'
import {UNIVERSE,validSymbol,codeOf,nameOf,finite,pos} from './domain.js'

const perPreview=10
const day=t=>new Date(t).toLocaleString('zh-CN',{hour12:false})
const itemName=i=>i.name||nameOf(i.symbol||i.code)
const countPages=(n,size)=>Math.max(1,Math.ceil(n/size))
const clamp=(n,pages)=>Math.max(0,Math.min(pages-1,Math.trunc(n)||0))
const indexText=(index,size,total)=>total?`${index*size+1}–${Math.min(total,(index+1)*size)} / ${total}`:'0 条'

export function createDesk(ui){
  const {state,main,sheet,modal,dismiss,toast,render,btn,ib,icon,link,html,action,tabs,
    sectionTitle,quoteRow,placeholder,provider,mock,storagePrefix,refresh,updateResults}=ui
  let book=fromLegacy([]),snapshot=null,legacy=null,readonly=false,version=0
  let page=0,group='any',query='',groups=new Map(),bySymbol=new Map()
  let draft=null,reading=0,reviewPage=0,historyIndex=0,lastAdded=new Set(),receipt=''
  let fetching=false,checked=new Set(),coolUntil=0,automatic=new Set()
  const key=()=>storagePrefix+(mock()?'demo.':'real.')+'watch.batch.v2'
  const oldKey=()=>storagePrefix+(mock()?'demo.':'real.')+'watch'
  function apply(next){
    book=next
    bySymbol=new Map(book.items.filter(i=>i.symbol).map(i=>[i.symbol,i]))
    state.watch=[...bySymbol.keys()]
    automatic=new Set(book.items.filter(i=>!i.imported&&i.symbol).slice(0,PAGE).map(i=>i.symbol))
    groups=new Map()
    for(const i of book.items)groups.set(productGroup(i),(groups.get(productGroup(i))||0)+1)
  }
  function resetView(){
    group='any';query='';page=0;state.filter='fav';state.sort='default'
  }
  function load(previous){
    version++;readonly=false;fetching=false;coolUntil=0;checked=new Set();draft=null;lastAdded.clear();receipt=''
    resetView()
    let initial=fromLegacy(previous)
    try{
      legacy=localStorage.getItem(oldKey())
      snapshot=localStorage.getItem(key())
      if(snapshot!==null){
        const next=JSON.parse(snapshot)
        if(!validateBook(next))throw Error()
        initial=next
      }else if(legacy!==null){
        const v=JSON.parse(legacy)
        if(!Array.isArray(v)||v.length>LIMIT||v.some(s=>!validSymbol(s)))readonly=true
        else initial=fromLegacy(v)
      }else if(!mock()){
        // Only an untouched device sees the preset. Never materialize it just by viewing.
        initial=defaultBook()
      }
    }catch{readonly=true}
    apply(initial)
  }
  // A single new namespace holds the complete projection and its source rows.
  // The existing v1 array, positions, alert rules and the other mode are never written here.
  function save(next){
    if(readonly)throw Error('本地自选数据或存储异常，请检查后重开。原记录未改动')
    const encoded=serialize(next)
    let changed=false
    try{
      changed=localStorage.getItem(key())!==snapshot||localStorage.getItem(oldKey())!==legacy
      if(!changed)localStorage.setItem(key(),encoded)
    }catch{throw Error('浏览器禁止保存或空间不足，未合并。请检查浏览器存储')}
    if(changed)throw Error('其他窗口已修改自选。请重新加载本页后再预览，旧版本不会覆盖新记录')
    snapshot=encoded;apply(next)
  }
  function toggle(s){
    if(!validSymbol(s))return
    if(book.items.some(i=>i.verifyName===true&&i.code===s))return toast('自选内有同码待核项，请先核对并移出后再添加')
    const remove=bySymbol.has(s)
    if(!remove&&book.items.length+book.holds.length>=LIMIT)return toast('已达到 '+LIMIT+' 项上限，原有内容保留')
    if(!remove&&book.holds.some(h=>h.options.some(i=>i.symbol===s)))return toast('此代码有异名冲突，请先到行情页确认')
    const items=remove?book.items.filter(i=>i.symbol!==s):[legacyItem(s),...book.items]
    try{save({...book,items})}catch(err){return toast(err.message)}
    receipt='';render()
    if(sheet.open&&sheet.querySelector('#results'))updateResults(sheet.querySelector('[name=term]').value)
    if(!remove&&!state.quotes[s])refresh()
    toast(remove?'已移出自选':'已加入自选')
  }
  function paginate(index,total,size,act,desc,mini=false){
    const pages=countPages(total,size)
    if(pages<2&&mini)return ''
    return `<div class="watch-pages ${mini?'mini':''}" aria-label="${desc}分页">
      <span>${indexText(index,size,total)}</span>
      ${pages>1?`<div><button ${action(act,index-1)} aria-label="${desc}上一页" ${index?'':'disabled'}>${icon('left',16)}</button>
      <select data-page="${act}" aria-label="${desc}页码">${Array.from({length:pages},(_,i)=>`<option value="${i}" ${i===index?'selected':''}>${i+1} / ${pages}</option>`).join('')}</select>
      <button ${action(act,index+1)} aria-label="${desc}下一页" ${index+1<pages?'':'disabled'}>${icon('right',16)}</button></div>`:''}
    </div>`
  }
  const skipped=i=>i.preset===true&&!i.symbol
  const groupMatches=i=>group==='any'||group==='missing'&&!i.symbol||group==='latest'&&lastAdded.has(i.key)||
    group==='special'&&isSpecial(i)||group==='skipped'&&skipped(i)||group===productGroup(i)
  function visible(){
    const global=state.filter==='global'
    const key=query.toUpperCase()
    const source=global?UNIVERSE.map(legacyItem):book.items
    const filtered=global?source:source.filter(i=>(state.filter==='fav'||i.market===state.filter)&&groupMatches(i)&&
      (!key||[i.code,originalCode(i),i.name,i.symbol||'',i.symbol?nameOf(i.symbol,state.quotes):'',GROUPS[productGroup(i)]].some(n=>n.toUpperCase().includes(key))))
    page=clamp(page,countPages(filtered.length,PAGE))
    const items=filtered.slice(PAGE*page,PAGE*(page+1))
    if(state.sort!=='default')items.sort((a,b)=>{
      const x=state.quotes[a.symbol]?.change,y=state.quotes[b.symbol]?.change
      return !finite(x)?(!finite(y)?0:1):!finite(y)?-1:(x-y)*(state.sort==='asc'?1:-1)
    })
    return {global,items,total:filtered.length}
  }
  const options=(special,omitted)=>{
    const unavailable=book.items.length-bySymbol.size
    const entries=[['any','全部类型',book.items.length],
      ...(lastAdded.size?[['latest','本次新增',book.items.filter(i=>lastAdded.has(i.key)).length]]:[]),
      ...(special?[['special','特殊项',special]]:[]),
      ...(omitted?[['skipped','跳过报价',omitted]]:[]),
      ...(unavailable>omitted?[['missing','待核 / 不可用',unavailable]]:[]),
      ...Object.entries(GROUPS).filter(([k])=>groups.has(k)).map(([k,v])=>[k,v,groups.get(k)])]
    if(!entries.some(([k])=>k===group))group='any'
    return entries.map(([k,v,n])=>`<option value="${k}" ${group===k?'selected':''}>${v} · ${n}</option>`).join('')
  }
  function localRow(i,n,compact=false){
    const idx=book.items.indexOf(i)
    return `<div class="quote-row ${compact?'compact':'full'} local-row" style="--n:${Math.min(7,n)}">
      ${compact?'':ib('star','移出本地条目 '+i.code,'local-remove',idx,'saved')}
      <button class="local-row-body" ${action('local-info',idx)}>
        <span class="symbol-cell"><strong>${i.verifyName?'名称待核':html(itemName(i))}</strong><small><em>${GROUPS[i.group]}</em> ${html(i.code)}</small></span>
        <span class="review-status">${skipped(i)?'跳过报价':i.group==='other'?'待核对':'行情不可用'} ${icon('right',14)}</span></button></div>`
  }
  function info(n){
    const i=book.items[Number(n)]
    if(!i||i.symbol)return
    modal(skipped(i)?'跳过报价 · 已保留':'本地保留项',`<div class="copy"><div class="result local-detail">${i.verifyName?'清单名称待核 · ':''}${html(itemName(i))}</div>
      <p>${html(i.code)} · ${GROUPS[i.group]}</p><p>${html(i.reason)}。这条记录不会发送给行情源，也不会被用于计价或预警。</p>
      ${i.preset?'':'<p>可在“导入记录”中查看原文。若需更正，可另行导入带市场前缀的代码。</p>'}
      ${btn('移出自选','local-remove',n,'secondary','star')}</div>`)
  }
  function remove(n){
    const i=book.items[Number(n)]
    if(!i||i.symbol)return
    modal('移出本地条目',`<div class="copy"><p>移出 ${html(itemName(i))}（${html(i.code)}）？${i.preset?'移出后不会自动补回。':'导入原文仍可在记录中查看。'}</p>
      <div class="form-actions">${btn('取消','dismiss')}${btn('确认移出','local-drop',n,'primary')}</div></div>`)
  }
  function drop(n){
    if(!book.items[Number(n)]||book.items[Number(n)].symbol)return
    try{save({...book,items:book.items.filter((_,i)=>i!==Number(n))})}catch(err){return toast(err.message)}
    receipt='';dismiss();render();toast('已从自选移出')
  }
  function shortcuts(special,omitted){
    const counts=[['special','特殊项',special],['leveraged','杠杆 ETF',groups.get('leveraged')],['skipped','跳过报价',omitted]]
    const buttons=counts.filter(([, ,n])=>n).map(([id,title,n])=>
      `<button ${action('quick-group',id)} aria-pressed="${group===id}">${title}<b>${n}</b></button>`).join('')
    if(!buttons)return ''
    return `<div class="preset-tools" aria-label="快捷分组">${buttons}</div>`
  }
  function groupHint(){
    if(group==='leveraged')return 'YANG 为反向 3× ETF，WTID 为反向 3× ETN（交易所交易票据）。倍数按日计算。'
    if(group==='special')return '指数可按需查询。点按跳过的条目查看原因。'
    if(group==='skipped')return '已保留在自选中。点按条目查看跳过原因。'
    return ''
  }
  function view(){
    const presets=book.items.some(i=>i.preset===true)
    const special=presets?book.items.filter(isSpecial).length:0
    const omitted=book.items.filter(skipped).length
    const opts=options(special,omitted)
    const {items,total,global}=visible()
    const bulk=!mock()&&book.history.length>0
    const hasImported=!mock()&&items.some(i=>i.symbol&&!automatic.has(i.symbol))
    const badge=book.holds.length
    const extra=mock()?'模拟自选单独保存':`${presets&&snapshot===null?'默认自选':'本机自选'} ${book.items.length.toLocaleString('en-US')} / 2,000${badge?' · '+badge+' 组待确认':''}`
    const controls=`<div class="watch-actions">${!mock()?btn('导入自选','import-open','','primary','importFile'):''}${btn('搜索','search','','secondary','search')}</div>`
    const links=!bulk&&!badge?'':`<div class="watch-links">${bulk?link('导入记录','import-history','','book'):''}
      ${badge?`<button class="hold-link" ${action('review-open')}>${icon('alert',15)}同码异名 ${badge}</button>`:''}</div>`
    return sectionTitle('行情',extra,controls)+`
    ${readonly?'<div class="warning">自选存储异常，已暂停写入，原有内容不会覆盖。</div>':''}
    ${receipt?`<div class="merge-receipt" role="status">${icon('check')}<span>${html(receipt)}</span>${lastAdded.size?link('查看新增','just-added','','right'):''}${ib('close','关闭导入结果','close-receipt')}</div>`:''}
    <section class="card quotes-table">
      <div class="table-toolbar">
        ${tabs([['fav','自选'],['CN','沪深'],['US','美股'],['HK','港股'],['global','全球']],state.filter,'filter','flat')}
        ${btn(state.sort==='default'?'涨跌幅':state.sort==='desc'?'涨幅优先':'跌幅优先','sort','','subtle','sort')}
      </div>
      ${!global&&(bulk||presets||book.items.length>PAGE)?`<div class="list-controls${presets?' with-presets':''}">
        <div class="watch-filter">
          <select aria-label="自选分组" id="watch-group">${opts}</select>
          <form id="watch-find" role="search" autocomplete="off">
            <input type="search" aria-label="在自选内查找" placeholder="代码或名称" maxlength="100" spellcheck="false" autocapitalize="off" value="${html(query)}">
            <button type="submit" aria-label="筛选自选">${icon('search',16)}</button>
          </form>${query?link('清除','find-clear','','close'):''}</div>${links}
          ${presets&&state.filter==='fav'?shortcuts(special,omitted):''}
          ${groupHint()?`<p class="group-hint">${groupHint()}</p>`:''}
        </div>`:''}
      ${!global&&(bulk||presets||total>PAGE)?`<div class="page-band">${paginate(page,total,PAGE,'watch-page','自选')}
        <div class="watch-note">${hasImported?'每页 20 项 · 仅查询公开代码 · 按本页排序':'每页 20 项 · 按本页排序'}</div>
        ${hasImported?`<button class="btn secondary lookup" ${action('query-page')} ${fetching?'disabled':''}>${icon('refresh',15)}${fetching?'查询中':'查本页'}</button>`:''}</div>`:''}
      <div class="row-list">${items.map((i,n)=>i.symbol?quoteRow(i.symbol,false,n):localRow(i,n)).join('')||placeholder('star','暂无匹配条目','可调整分组或筛选条件。',btn('查看全部','reset-list','','secondary','list'))}</div>
      ${paginate(page,total,PAGE,'watch-page','自选底部',true)}
      <div class="source">${mock()?'盈立 Mock · 模拟数据':'本机自选 · 涨跌幅相对前收或来源参考值，加密资产为近 24 小时 · 时间为各市场当地时间'}${link('来源详情','sources')}</div></section>`
  }
  function showPage(n=0){
    page=Number(n)
    render()
    window.scrollTo({top:0,behavior:'instant'})
  }
  async function requestPage(){
    if(fetching||mock())return
    if(!state.network)return toast('当前离线，仅可查看本地自选')
    if(performance.now()<coolUntil)return toast('请稍后再查，避免频繁请求')
    const symbols=[...new Set(visible().items.filter(i=>i.symbol&&!automatic.has(i.symbol)).map(i=>i.symbol))]
    if(!symbols.length)return
    const id=version
    fetching=true;render()
    let data
    try{data=await provider().feed.readQuotes(symbols)}catch{data={}}
    if(version!==id)return
    fetching=false;coolUntil=performance.now()+1200
    if(!state.network||mock())return render()
    let ok=0
    for(const s of symbols){
      const q=data.items?.[s]
      checked.add(s)
      if(q?.symbol===s&&!q.mock&&pos(q.price)&&finite(Date.parse(q.asOf))&&q.source){state.quotes[s]=q;ok++}
      else delete state.quotes[s]
    }
    render()
    toast(`本次查询 ${symbols.length} 项 · ${ok} 项有返回${ok<symbols.length?' · 其余不可用':''}`)
  }

  function sheetError(message){
    const box=sheet.querySelector('[data-watch-error]')
    if(!box)return toast(message)
    box.textContent=message
    box.scrollIntoView({block:'nearest'})
  }
  const errorBox='<div class="watch-error" data-watch-error role="alert"></div>'
  const stepTabs=step=>`<div class="import-track" aria-label="导入进度"><span class="done">01　输入</span><i></i><span class="${step===2?'done':''}">02　预览</span><i></i><span>03　合并</span></div>`
  function openImport(edit=false){
    if(mock())return
    reading++
    const text=edit&&draft?draft.plan.text:''
    draft=null
    modal('导入自选',`<div class="import-flow">
      ${stepTabs(1)}
      <input type="file" id="watch-file" accept=".txt,.csv,.tsv,text/plain,text/csv,text/tab-separated-values" hidden>
      <button class="import-pick" type="button" ${action('choose-file')}>
       <i>${icon('importFile',22)}</i><span><strong>选择本机文件</strong>
       <small>TXT、CSV 或 TSV · 最大 512 KiB</small></span>${icon('right',18)}</button>
      <div class="paste-label"><label for="watch-paste">或粘贴清单</label><span id="paste-count"></span></div>
      <textarea id="watch-paste" rows="5" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="每行一条，支持代码或代码加名称&#10;如 SH600000　示例甲&#10;或 159001,示例 ETF">${html(text)}</textarea>
      <details class="parse-help"><summary>格式、待核项和隐私说明</summary>
        <p>代码按文本保留前导零。可用空格、逗号或制表符分列，也支持“代码、名称、市场、类型”表头。建议给沪深重码加 SH 或 SZ，场外基金加 .OF。港股可用 HK:，美股可用 US:，无法确认市场的字母代码将留在本机待核。</p>
        <p>支持 UTF-8、含编码标记的 UTF-16、GB18030，每次最多 2,000 条。分组依据代码、名称和市场规则，未核验上市状态。每行一条，不支持跨行 CSV 字段。请勿粘贴账户、持仓或个人资料。</p>
        <p>合并后保留原文，原有自选排在前面。同码异名可暂存待核，每组占 1 项容量。仅在此浏览器保存，本站同源页面可能访问本地存储。点“查本页”或打开单个标的才会查询导入项。已有指数、持仓、启用的预警按原规则刷新。只发送公开代码和查询周期。</p>
      </details>${errorBox}
      <div class="import-privacy">${icon('lock',15)}预览不保存。确认合并后仅存本机，不上传清单。</div>
      <div class="watch-footer">${btn('取消','dismiss')}${btn('预览清单','import-preview','','primary','list')}</div>
    </div>`,true)
    sheet.classList.add('watch-dialog')
    updateCount()
  }
  function updateCount(){
    const t=sheet.querySelector('#watch-paste')
    if(t)sheet.querySelector('#paste-count').textContent=t.value.split(/\r\n?|\n/).filter(s=>s.trim()).length+' 个非空行'
  }
  async function readFile(input){
    const f=input.files?.[0]
    if(!f||!sheet.open||mock())return
    const serial=++reading
    input.value=''
    try{
      if(!/\.(txt|csv|tsv)$/i.test(f.name))throw Error('请选择 TXT、CSV 或 TSV 文件')
      if(f.size>TEXT_LIMIT)throw Error('文件超过 512 KiB，请拆分后再导入')
      const bytes=await f.arrayBuffer()
      if(serial!==reading||!sheet.open||!input.isConnected)return
      const value=decodeText(bytes)
      sheet.querySelector('#watch-paste').value=value
      updateCount()
      sheet.querySelector('[data-watch-error]').textContent=''
      preview(value)
    }catch(err){
      if(serial===reading&&input.isConnected)sheetError(err instanceof DOMException?'读取失败，请检查文件或改用粘贴':err.message)
    }
  }
  function preview(source){
    if(mock())return
    const input=sheet.querySelector('#watch-paste')
    if(!input)return
    try{
      draft={plan:prepare(book,typeof source==='string'?source:input.value),choices:new Map(),tab:'all',page:0}
      displayPreview()
    }catch(err){sheetError(err.message)}
  }
  const candidate=i=>`${html(i.name||i.code)} · ${html(i.code)} · ${GROUPS[i.group]}${i.symbol?'':' · 待核'}`
  function conflictRow(group,index,decision=null,later=false){
    const {existing,options}=group,chosen=decision!==null&&decision!==undefined
    const name=html(options[0].code)
    const option=(i,n)=>`<option value="${n}" ${decision===n?'selected':''}>${n===-1?'保留已有 · ':''}${candidate(i)}</option>`
    return `<article class="conflict-entry">
      <div><b>${name}</b><span class="review-status">${chosen?'已选':'同码异名'}</span></div>
      ${existing?`<p>现有自选 · ${candidate(existing)}</p>`:''}
      <div class="conflict-names">${options.map((i,n)=>`<span>${n+1}. ${candidate(i)}</span>`).join('')}</div>
      <div class="resolve-line">
        <select aria-label="${name} 保留项" data-${later?'resolve':'choice'}="${index}">
          <option value="">先存待确认，不自动选取</option>
          ${existing?option(existing,-1):options.map(option).join('')}</select>
        ${later?btn('确认','resolve-one',index,'secondary'):''}
      </div></article>`
  }
  function previewRecord(entry){
    const i=entry.item,status=entry.conflict?'同码异名':entry.existing?'已在自选':i.symbol?'可查询':'待核'
    const suffix=entry.duplicate?` · 重复 ${entry.duplicate}`:''
    return `<article class="preview-record"><div>
      <strong>${html(itemName(i))}</strong>
      <small>${html(i.code)} · ${GROUPS[i.group]} · 第 ${entry.lines[0].line} 行${suffix}</small>
      ${i.reason?`<small>${html(i.reason)}</small>`:''}
      </div><span class="${entry.conflict||!i.symbol?'review-status':'listed-status'}">${status}</span></article>`
  }
  function displayPreview(){
    if(!draft||mock())return
    const {plan,choices,tab}=draft,projection=project(plan,choices)
    const pending=plan.entries.filter(g=>!g.conflict&&!g.item.symbol)
    const duplicates=plan.rows.filter(l=>l.repeat)
    const data={all:plan.entries,conflict:plan.conflicts,local:pending,duplicate:duplicates}[tab]
    const which=draft.page=clamp(draft.page,countPages(data.length,perPreview))
    const part=data.slice(which*perPreview,(which+1)*perPreview)
    const summary=`<div class="import-stats">
       <div><b>${plan.rows.length}</b><span>原始条目</span></div>
       <div><b>${plan.entries.length}</b><span>去重后</span></div>
       <div><b>${projection.added}</b><span>可新增</span></div>
       <div><b>${projection.held}</b><span>待确认</span></div></div>`
    const labels=[['all','全部'],['duplicate','重复 '+plan.duplicates],['conflict','异名 '+plan.conflicts.length],['local','待核 '+pending.length]]
    const rows=part.map(e=>tab==='conflict'?conflictRow(e,e.id,choices.get(e.id)):
      tab==='duplicate'?`<article class="original-duplicate"><strong>第 ${e.line} 行</strong><span>${html(e.original)}</span></article>`:previewRecord(e)).join('')
    modal('预览自选',`<div class="import-flow">
      ${stepTabs(2)}${summary}
      ${plan.conflicts.length?`<button class="review-callout" ${action('preview-tab','conflict')}>${icon('alert',16)}<span>同码异名 · ${projection.held?projection.held+' 组待确认':'已全部选择'}</span>${icon('right',16)}</button>`:''}
      <div class="preview-tabs">${tabs(labels,tab,'preview-tab','flat')}</div>
      <div class="preview-list">${rows||'<p class="nothing-here">此分组没有记录</p>'}</div>
      ${paginate(which,data.length,perPreview,'preview-page','预览',true)}
      <div class="preview-summary">${plan.headCount?'表头 '+plan.headCount+' 行不计入。':''}保留原有 ${book.items.length} 项。${projection.unavailable?'新增中有 '+projection.unavailable+' 项暂不查询。':''}${projection.held?'异名可稍后确认。':''}合并后可查原文。</div>
      ${projection.overflow?' <div class="warning">合并后超过 2,000 项，请返回调整。没有写入。</div>':''}
      ${errorBox}<div class="watch-footer">
      ${btn('返回修改','import-edit')}
      <button type="button" class="btn primary" ${action('import-confirm')} ${projection.overflow?'disabled':''}>${icon('check',16)}确认合并</button></div>
    </div>`,true)
    sheet.classList.add('watch-dialog','preview-dialog')
  }
  function confirmImport(){
    if(!draft||mock()||!sheet.open||!sheet.classList.contains('preview-dialog'))return
    if(book!==draft.plan.book)return sheetError('自选已变化，请返回重新预览')
    const result=project(draft.plan,draft.choices)
    if(result.overflow)return sheetError('超过 2,000 项，原清单未变')
    const oldCount=book.items.length
    try{save(result.next)}catch(err){return sheetError(err.message)}
    lastAdded=new Set(book.items.slice(oldCount).map(i=>i.key))
    receipt=`新增 ${result.added} 项${draft.plan.duplicates?' · 重复 '+draft.plan.duplicates+' 条':''}${result.held?' · 待确认 '+result.held+' 组':''}`
    draft=null;dismiss();resetView();showPage()
  }
  function history(index=0){
    if(mock()||!book.history.length)return
    historyIndex=clamp(Number(index),book.history.length)
    const h=book.history[historyIndex]
    modal('导入记录',`<div class="import-flow"><p class="watch-note">仅此浏览器保存。含重复条目和待核原文，不含自动生成的报价。</p>
      <select aria-label="选择导入记录" id="history-batch">${book.history.map((b,n)=>`<option value="${n}" ${n===historyIndex?'selected':''}>${day(b.at)} · ${b.count} 条</option>`).join('')}</select>
      <div class="paste-label"><b>原始清单</b><span>${h.count} 条</span></div>
      <textarea id="watch-original" rows="11" readonly spellcheck="false" autocapitalize="off" aria-label="导入原文"></textarea>
      <div class="watch-footer">${btn('关闭','dismiss')}${book.holds.length?btn('待确认 '+book.holds.length,'review-open','','secondary','alert'):''}</div></div>`,true)
    sheet.classList.add('watch-dialog')
    sheet.querySelector('#watch-original').value=h.raw
  }
  function review(n=0){
    if(mock()||!book.holds.length)return
    reviewPage=clamp(Number(n),countPages(book.holds.length,perPreview))
    const offset=perPreview*reviewPage
    const rows=book.holds.slice(offset,offset+perPreview).map((h,k)=>{
      const existing=book.items.find(i=>h.options.some(o=>o.key===i.key))
      return conflictRow({...h,existing},offset+k,null,true)
    }).join('')
    modal('同码异名待确认',`<div class="import-flow">
      <p class="watch-note">未确认的组不会新增查询。已有记录仅可保留，所有候选名称仍在原文中。</p>
      <div class="preview-list">${rows}</div>
      ${paginate(reviewPage,book.holds.length,perPreview,'review-open','待确认',true)}${errorBox}
      <div class="watch-footer">${btn('导入记录','import-history')}${btn('完成','dismiss','','primary')}</div></div>`,true)
    sheet.classList.add('watch-dialog')
  }
  function resolve(n){
    const idx=Number(n),select=sheet.querySelector('[data-resolve="'+idx+'"]')
    if(mock()||!select)return
    if(!select.value)return sheetError('请先选择要保留的条目')
    const oldCount=book.items.length
    try{save(resolveHold(book,idx,Number(select.value)))}catch(err){return sheetError(err.message)}
    if(book.items.length>oldCount)lastAdded.add(book.items.at(-1).key)
    receipt=`已确认 1 组 · 还有 ${book.holds.length} 组待确认`
    if(book.holds.length)review(reviewPage)
    else dismiss()
    render()
  }
  const handlers={
    'import-open':()=>openImport(false),'import-edit':()=>openImport(true),
    'choose-file':()=>sheet.querySelector('#watch-file')?.click(),
    'import-preview':()=>preview(),'import-confirm':confirmImport,
    'preview-page':v=>{if(draft){draft.page=Number(v);displayPreview()}},
    'preview-tab':v=>{if(draft){draft.page=0;draft.tab=v;displayPreview()}},
    'quick-group':v=>{const next=group===v?'any':v;resetView();group=next;showPage()},
    'watch-page':showPage,'query-page':requestPage,
    'close-receipt':()=>{receipt='';render()},
    'just-added':()=>{resetView();receipt='';group='latest';showPage()},
    'review-open':review,'resolve-one':resolve,'import-history':()=>history(),
    'local-info':info,'local-remove':remove,'local-drop':drop,
    'reset-list':()=>{resetView();showPage()},'find-clear':()=>{query='';showPage()},
    filter:v=>{resetView();state.filter=v;showPage()}
  }
  document.addEventListener('change',event=>{
    const el=event.target
    if(el.id==='watch-file')return readFile(el)
    if(el.id==='watch-group'){group=el.value;showPage();return}
    if(el.id==='history-batch')return history(el.value)
    if(el.dataset.page&&Object.hasOwn(handlers,el.dataset.page))return handlers[el.dataset.page](el.value)
    if(el.dataset.choice!==undefined&&draft){
      const index=Number(el.dataset.choice)
      if(el.value==='')draft.choices.delete(index)
      else draft.choices.set(index,Number(el.value))
      const scroll=sheet.scrollTop
      displayPreview()
      sheet.scrollTop=scroll
      sheet.querySelector('[data-choice="'+index+'"]')?.focus({preventScroll:true})
    }
  })
  // Large user-initiated plain-text pastes can be expensive if inserted line by line.
  // Only handle the current paste event. No programmatic clipboard permission or reads.
  sheet.addEventListener('paste',e=>{
    if(e.target.id!=='watch-paste'||!e.clipboardData)return
    const text=e.clipboardData.getData('text/plain'),input=e.target
    if(text.length<4096||typeof input.setRangeText!=='function')return
    e.preventDefault()
    if(text.length>TEXT_LIMIT||new TextEncoder().encode(text).length>TEXT_LIMIT)return sheetError('文本超过 512 KiB，请拆分后再导入')
    input.setRangeText(text,input.selectionStart,input.selectionEnd,'end')
    input.dispatchEvent(new Event('input',{bubbles:true}))
  })
  sheet.addEventListener('input',e=>{if(e.target.id==='watch-paste'){
    reading++;updateCount();sheet.querySelector('[data-watch-error]').textContent=''
  }})
  sheet.addEventListener('close',()=>{
    if(!sheet.open){
      draft=null;reading++
      if(sheet.classList.contains('watch-dialog'))sheet.replaceChildren()
    }
  })
  main.addEventListener('submit',e=>{
    if(e.target.id!=='watch-find')return
    e.preventDefault();query=e.target.querySelector('input').value.trim();showPage()
  })
  return {view,load,toggle,handlers,record:s=>bySymbol.get(s),
    total:()=>book.items.length,top:max=>book.items.slice(0,max).map((i,n)=>i.symbol?quoteRow(i.symbol,true,n):localRow(i,n,true)).join(''),
    unqueried:s=>bySymbol.has(s)&&!automatic.has(s)&&!checked.has(s)&&!state.quotes[s]&&state.network,
    // No import history, candidate names, or user annotations leave the watch editor.
    analysisList:()=>{
      if(readonly||localStorage.getItem(key())!==snapshot||localStorage.getItem(oldKey())!==legacy)throw Error('watch')
      return {held:book.holds.length,items:book.items.map((item,index)=>({
        index,symbol:item.symbol,label:String(originalCode(item)||item.symbol||'').slice(0,32),
        verify:item.verifyName===true
      }))}
    },
    applyAnalysis:rows=>{
      for(const r of rows){
        const s=r.symbol
        if(!s||!bySymbol.has(s))continue
        checked.add(s)
        if(r.quote){
          const q=state.quotes[s]
          if(!q||q.cached||Date.parse(q.asOf)<=Date.parse(r.quote.asOf))state.quotes[s]=r.quote
        }else if(state.quotes[s])state.quotes[s]={...state.quotes[s],cached:true}
      }
    },
    ordinary:()=>[...automatic],
    recent:()=>[...checked].slice(-PAGE),
    remember:s=>{if(bySymbol.has(s)&&!automatic.has(s))checked.add(s)}}
}
