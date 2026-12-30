import {POLICY,SOL,ASTRA,DEPTHS,estimate,makePacket} from './ai.js'
import {refreshSnapshot} from './snapshot.js'
import {resolveSource} from './providers.js'
import {browserDevice,validKey,validPass} from './ai-secure.js'

const messages={
  unsafe:'请在见微官方 HTTPS 页面独立打开。嵌入窗口和普通局域网 HTTP 仅可复制。',
  unsupported:'当前浏览器缺少安全加密或跨页锁，已停用付费发送。',
  storage:'无法可靠访问本机存储，已停止操作。请检查浏览器设置与剩余空间。',
  damaged:'本机密文损坏。可清除或替换 Key，自选和持仓不会被清除。',
  counter:'本机计数异常或系统日期回退。请核对时间，暂不能发送。',
  changed:'状态已变化，请重新预览。不会自动重发。',
  unlock:'口令不符或密文损坏，未发送。忘记口令请重新配置 Key。',
  limit:'本机今日次数已用完。北京时间次日重计，仍可免费复制。',
  offline:'当前离线，联网后请重新预览。复制功能仍可用。',
  invalid:'没有可安全展示的结果，未自动重试。',
  budget:'推理与正文已用尽总上限。可能只有推理消耗而无正文，仍可能计费。未自动增加预算或重试。',
  unavailable:'所选模型不可见或无访问权限。请核对项目权限，未切换其他模型。',
  unsupportedModel:'不支持所选模型、推理档位或请求参数。请核对项目权限，未自动切换模型或档位。',
  incomplete:'返回内容不完整，可能达到输出上限。请勿把片段作为结论。',
  refused:'模型未提供分析，本次请求可能计费。',
  auth:'OpenAI 未接受 Key，请检查授权或替换 Key。',
  denied:'访问被拒绝，请核对项目权限和地区支持。未切换模型，请勿绕过限制。',
  rate:'请求受限或额度不足，请在 OpenAI 核实用量和限制。',
  provider:'OpenAI 暂未返回可用结果。请在官方账户核对用量。',
  network:'直连失败，可能是网络、跨域策略或地区限制。请勿绕过限制，可改用复制。',
  timeout:'等待超时，已停止接收。服务端仍可能处理并计费。'
}
const note='不会自动重试。已发起的请求计入本机次数，可能产生费用。'
const check=(id,label)=>`<label class="ai-consent"><input type="checkbox" id="${id}" autocomplete="off"><span>${label}</span></label>`
const field=(id,label,placeholder,max=128)=>`<label class="ai-field" for="${id}">${label}<input id="${id}" type="password" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" translate="no" maxlength="${max}" placeholder="${placeholder}"></label>`
const notice='<p class="ai-message" role="status" aria-live="polite"></p>'
const risk=`<div class="ai-risk"><strong>前端存 Key 有风险</strong><p>OpenAI 不建议在浏览器使用密钥。此站与其他页面共用域名，同域脚本、扩展或被控制的设备可能窃取输入和解锁后的 Key。建议使用专用、低额度、权限受限的项目 Key。不接受风险请仅用复制。</p></div>`

export function analysisUI({state,desk,storagePrefix,modal,sheet,action,icon,btn,link,toast,render,html,lotsUnavailable}){
  const device=browserDevice(storagePrefix)
  const mock=()=>state.mode==='mock'
  const status=()=>mock()?{issue:'demo',configured:false}:device.status()
  const reason=s=>mock()?'模拟模式只可复制，不连接 OpenAI。':s.issue?messages[s.issue]:
    !s.configured?'未配置 Key，AI 分析已停用。':!navigator.onLine?messages.offline:
    s.used>=POLICY.attempts?messages.limit:''
  const query=s=>sheet.querySelector(s)
  let sourceChanged=false
  const copyButton=(frozen=false)=>btn('复制给 Muse',frozen?'ai-copy-preview':'ai-copy','','secondary ai-copy','copy')
  const settingsLabel=s=>s.stored!=null?'管理 Key':'配置 Key'
  function bar(){
    const s=status(),block=reason(s)
    return `<section class="ai-strip" aria-label="分析工具">
      <div class="ai-info"><strong>分析摘要</strong><span>${mock()?'合成示例 · 只可复制':s.issue?'仅支持复制':!navigator.onLine?'当前离线':s.configured?'今天还可发 '+(POLICY.attempts-s.used)+' 次':'未配置 Key'} · 点按后向行情源查询全部自选代码</span></div>
      <div class="ai-pair"><button class="btn primary ai-launch" type="button" ${action('ai-open')} ${block?'disabled':''} title="${html(block||'先预览，再确认发送')}">${icon('twinkle',17)}AI分析</button>${copyButton()}</div>
      <div class="ai-options">${link('预览摘要','ai-view','','eye')}${mock()?'':link(settingsLabel(s),'ai-settings','','lock')}</div>
    </section>`
  }
  function setting(){
    const s=status()
    return `<button class="setting" ${action(mock()?'ai-view':'ai-settings')}><div><strong>AI 分析与 Key</strong>
      <small>${mock()?'模拟中仅预览和复制':s.issue?'暂不可发送 · 查看原因':s.configured?'本机已加密保存 · 替换或清除':'未配置 · OpenAI 直连须逐次确认'}</small></div>${icon('right')}</button>`
  }
  let session=null
  function clean(){
    if(!session)return
    clearTimeout(session.expiry)
    session.controller?.abort()
    session.cancelCopy?.()
    session=null
    sheet.querySelectorAll('.ai-body input').forEach(el=>{el.value='';el.checked=false})
    if(!sheet.open&&sheet.classList.contains('ai-dialog'))sheet.replaceChildren()
  }
  function show(title,content){
    clean()
    modal(title,`<div class="ai-body">${content}</div>`,true)
    sheet.classList.add('ai-dialog')
    session={}
    return session
  }
  const active=s=>s===session&&sheet.open&&sheet.classList.contains('ai-dialog')
  function tell(s,text){
    if(!active(s))return
    const el=query('.ai-message')
    if(el){el.textContent=text;if(text)el.scrollIntoView({block:'nearest'})}
  }
  function settings(){
    if(mock())return preview()
    const old=status(),existing=old.stored!=null
    const writable=['damaged',undefined].includes(old.issue)
    const s=show('AI 分析与 Key',`<div class="ai-row"><strong>OpenAI · Sol / Astra</strong><span class="ai-chip">${old.configured?'仅存本机密文':'未配置'}</span></div>
      ${risk}${old.issue?'<p class="ai-info-text">'+messages[old.issue]+'</p>':''}
      ${existing?`<div class="ai-row"><span>原 Key 不回显。替换后原密文失效。</span>${btn('清除 Key','ai-clear','','subtle','trash')}</div>`:''}
      ${writable?`<div class="ai-fields">
        ${field('ai-secret',existing?'新 OpenAI API Key':'OpenAI API Key','仅填写本人专用 Key',383)}
        ${field('ai-local','本机加密口令','至少 10 个字符，请独立设置')}
        ${field('ai-again','确认口令','每次发送时需重新输入')}
      </div>
      <p>仅在当前浏览器的 localStorage 加密保存 Key。口令不保存，忘记后需重新配置。请勿交给密码管理器、同步服务或聊天工具。</p>
      ${check('ai-accept','我了解前端存储风险和 API 另行收费，选择在本机保存。')}
      ${notice}<div class="ai-actions">${btn('取消','dismiss')}<button type="button" class="btn primary" id="ai-save" disabled>${existing?'确认替换':'加密保存'}</button></div>`:''}
      <small>保存不验证 Key，不发起网络请求。Key 仅在你单独确认分析或查询模型目录时随授权头直达 OpenAI，绝不写入摘要。</small>`)
    if(!writable)return
    const key=query('#ai-secret'),pass=query('#ai-local'),again=query('#ai-again'),accept=query('#ai-accept'),save=query('#ai-save')
    for(const el of [key,pass,again,accept])el.addEventListener('input',()=>{
      save.disabled=s.busy||!accept.checked||!key.value||!pass.value||!again.value
    })
    save.addEventListener('click',async e=>{
      if(!e.isTrusted||!active(s)||s.busy||!accept.checked)return
      if(!validKey(key.value))return tell(s,'请核对 OpenAI API Key 格式，不要粘贴其他类型凭据或空格。')
      if(!validPass(pass.value)||key.value.includes(pass.value)||pass.value.includes(key.value))return tell(s,'请使用独立的本机口令，至少 10 个字符。')
      if(pass.value!==again.value)return tell(s,'两次输入的本机口令不一致。')
      s.busy=true;save.disabled=true
      const pending=device.change(old,key.value,pass.value,()=>active(s)&&!document.hidden)
      key.value=pass.value=again.value='';accept.checked=false
      tell(s,'正在本机加密…')
      const result=await pending
      if(!active(s))return
      s.busy=false
      if(!result.saved)return tell(s,messages[result.issue])
      sheet.close();clean();render();toast('Key 已加密保存在本机，未联网验证')
    })
  }
  function clear(){
    if(mock()||!session)return
    const old=status()
    if(old.stored==null)return settings()
    const s=show('清除本机 Key',`<p>仅删除本浏览器的 Key 密文。计数、持仓、自选和预警不变。此操作不会撤销 OpenAI 的 Key。如担心泄露，请同时在 OpenAI 撤销。</p>
      ${notice}<div class="ai-actions">${btn('取消','ai-settings')}<button type="button" id="ai-delete" class="btn primary">确认清除</button></div>`)
    query('#ai-delete').addEventListener('click',async e=>{
      if(!e.isTrusted||s.busy||!active(s))return
      s.busy=true
      const result=await device.change(old,null,'',()=>active(s))
      if(!active(s))return
      s.busy=false
      if(!result.saved)return tell(s,messages[result.issue])
      sheet.close();clean();render();toast('本机 Key 已清除')
    })
  }
  function choices(){
    return `<div class="ai-options-box">
      <div class="ai-models" role="group" aria-label="分析模型">
        <button type="button" data-ai-choice="sol"><span>日常</span><b>${SOL.name}</b></button>
        <button type="button" data-ai-choice="astra"><span>深度</span><b>${ASTRA.name}</b></button>
      </div>
      <div class="ai-levels" role="group" aria-label="Astra 推理档位" hidden>
        ${DEPTHS.map(p=>`<button type="button" data-ai-level="${p.effort}">${p.label}</button>`).join('')}
      </div>
      <div class="ai-spec"><span id="ai-reason"></span><span id="ai-rates"></span></div>
    </div>`
  }
  function pricing(s,input){
    const {bytes,tokens}=estimate(input,SOL)
    const quota=Number.isInteger(s.used)?(POLICY.attempts-s.used)+' / '+POLICY.attempts:mock()?'仅复制':'不可用'
    return `<div class="ai-pricing">
      <div class="ai-metrics" aria-live="polite"><div><small>本次预估</small><b id="ai-cost"></b></div><div><small>合计剩余</small><b>${quota}</b></div><div><small>总输出上限</small><b><span id="ai-cap"></span> <i>token</i></b></div></div>
      <p class="ai-combined">推理与正文共用上限。额度耗尽可能没有正文，仍可能计费。不会自动加额、换模型或重试。</p>
      <p>两模型在本机每天共用 ${POLICY.attempts} 次，按北京时间重计。发出后失败也计次，非云端硬预算，换设备或清除网站数据会重计。</p>
      <details><summary>估算依据与数据留存</summary>
        <p id="ai-basis"></p>
        <p>按 ${bytes} 个 UTF‑8 字节加 128 估作 ${tokens} 个输入 token，输出按所选总上限计。缓存、地区和价格变化可能影响费用，以 OpenAI 账单为准。</p>
        <p>浏览器直连 OpenAI Responses API，关闭响应存储（store=false）。安全监测日志通常最长保留 30 天，依法或出于安全需要可能更久。跨域、地区和生成权限未实测。</p>
        <a href="https://developers.openai.com/api/docs/pricing" target="_blank" rel="noopener noreferrer">查阅 OpenAI 价格表 ↗</a>
      </details></div>`
  }
  function permission(snapshot,plan){
    if(mock()||sourceChanged||!navigator.onLine)return
    const before=snapshot.before
    const s=show('检查模型权限',`<div class="ai-row"><strong>${plan.name}</strong><span class="ai-chip">仅查目录</span></div>
      <p>只查询 OpenAI 模型目录中的 ${plan.model}。使用 Key 授权，不发送摘要，不执行推理，不占分析次数。</p>
      <p>目录可见不保证能生成内容或使用某一档位。受限 Key 也可能只有生成权限。不会自动调用分析。</p>
      <div id="ai-probe-fields" class="ai-fields">
      ${field('ai-probe-pass','本机加密口令','仅为这次查询解锁')}
      ${check('ai-probe-confirm','我同意用本机 Key 查询一次所选模型的目录信息。')}</div>
      ${notice}<div class="ai-actions"><button type="button" class="btn secondary" id="ai-back">返回预览</button>
      <button type="button" class="btn primary" id="ai-probe" disabled>仅查一次</button></div>`)
    const pass=query('#ai-probe-pass'),accept=query('#ai-probe-confirm'),go=query('#ai-probe')
    const valid=()=>active(s)&&!document.hidden&&!mock()&&!sourceChanged&&snapshot.current()
    query('#ai-back').addEventListener('click',e=>{
      if(!e.isTrusted||!active(s))return
      if(!valid()){close();toast('预览已失效，请重新打开');return}
      openPreview(snapshot,plan)
    })
    for(const el of [pass,accept])el.addEventListener('input',()=>{
      go.disabled=!!s.busy||!accept.checked||!validPass(pass.value)
    })
    go.addEventListener('click',async e=>{
      if(!e.isTrusted||s.busy||go.disabled||!accept.checked||!validPass(pass.value))return
      if(!valid()){pass.value='';accept.checked=false;go.disabled=true;tell(s,'预览已失效，请重新打开。');return}
      s.busy=true
      pass.disabled=accept.disabled=go.disabled=true
      s.controller=new AbortController()
      const pending=device.probe(before,pass.value,valid,s.controller.signal,plan)
      pass.value='';accept.checked=false
      const timer=setTimeout(()=>s.controller.abort(),20000)
      tell(s,'正在查询模型目录…')
      const result=await pending
      clearTimeout(timer)
      if(!active(s))return
      if(result.issue==='unlock'){
        s.busy=false;pass.disabled=accept.disabled=false
        tell(s,messages.unlock);return
      }
      go.hidden=query('#ai-probe-fields').hidden=true
      tell(s,result.visible?'该模型在目录中可见。生成权限和推理档位尚未验证。':
        result.issue==='timeout'?'目录查询超时，未发起分析。':messages[result.issue]||'未确认模型可见性。')
    })
  }
  function coverage(scan){
    const label=scan.offline?'当前离线':scan.mock?'模拟快照':scan.missing?scan.count?'部分数据缺失':'暂无有效涨跌':scan.total?'逐项核对完成':'自选为空'
    return `<section class="ai-coverage" aria-label="本轮行情覆盖">
      <div class="ai-row"><strong>行情覆盖</strong><span class="ai-quality${scan.missing?' limited':''}">${label}</span></div>
      <div class="ai-summary"><div><b>${scan.count}<i> / ${scan.total}</i></b><small>有效涨跌 / 自选</small></div>
        <div><b>${scan.missing}</b><small>数据不可用</small></div>
        <div><b>${scan.top.length}</b><small>列入异动</small></div></div>
      <div class="ai-track" aria-hidden="true"><span style="width:${scan.total?100*scan.count/scan.total:0}%"></span></div>
      ${scan.held?'<p>另有 '+scan.held+' 组同码冲突待确认，未计入自选和查询。</p>':''}
      ${scan.missing?'<p>无来源或待核 '+scan.unsupported+' 条 · 查询或校验失败 '+scan.failed+' 条。缺失不计作平盘。</p>':''}
      ${scan.total?'<details id="ai-check"><summary>逐项核对 · 仅本机可见</summary><p>有效涨跌包含平盘。按市场当地时间显示最近可核实的快照，收盘数据发布时间可能晚于收市。</p><div class="ai-audit"></div></details>':''}
    </section>`
  }
  function bindRows(scan){
    const box=query('#ai-check')
    if(!box)return
    const inner=box.querySelector('.ai-audit')
    let failed=scan.missing>0,page=0
    function draw(){
      const all=failed?scan.rows.filter(r=>r.reason):scan.rows
      const last=Math.max(0,Math.ceil(all.length/12)-1)
      page=Math.max(0,Math.min(last,page))
      const rows=all.slice(page*12,page*12+12)
      const node=(tag,text='',cls='')=>{
        const el=document.createElement(tag)
        el.textContent=text
        if(cls)el.className=cls
        return el
      }
      const button=(id,label,disabled=false)=>{
        const el=node('button',label)
        el.type='button';el.dataset.qnav=id;el.disabled=disabled
        return el
      }
      const header=node('div','','ai-row'),list=node('ol'),pager=node('div','','ai-row')
      header.append(node('strong',(failed?'数据不可用':'全部自选')+' · '+all.length))
      if(scan.missing)header.append(button('filter',failed?'查看全部':'只看缺失'))
      for(const r of rows){
        const line=node('li'),id=node('span')
        id.append(node('i',String(r.index+1)),r.label||r.symbol||'待核')
        const label=r.reason?'数据不可用':(r.change>0?'+':'')+r.change.toFixed(2)+'%'
        line.append(id,node('b',label),node('small',r.reason||[r.source,r.zone,r.date,r.time,r.phase].join(' · ')))
        list.append(line)
      }
      pager.append(button('prev','上一页',!page),node('span',(page+1)+' / '+(last+1)),button('next','下一页',page>=last))
      inner.replaceChildren(header,list,pager)
    }
    box.addEventListener('toggle',()=>{if(box.open&&!inner.children.length)draw()})
    inner.addEventListener('click',e=>{
      const act=e.target.closest('[data-qnav]')?.dataset.qnav
      if(!e.isTrusted||!act)return
      if(act==='filter'){failed=!failed;page=0}
      else page+=act==='next'?1:-1
      draw();box.scrollIntoView({block:'start'})
    })
  }
  // Safari requires a clipboard write to begin within the original tap. Resolve its text only
  // after the complete scan. A cancelled operation rejects the pending item instead of copying blanks.
  function reserveCopy(s){
    try{if(!navigator.clipboard?.write||!window.ClipboardItem)return null}catch{return null}
    let resolve,reject
    const part=new Promise((yes,no)=>{resolve=yes;reject=no})
    part.catch(()=>{})
    try{
      const receipt=navigator.clipboard.write([new ClipboardItem({'text/plain':part})]).then(()=>true,()=>false)
      s.cancelCopy=()=>reject(Error('cancelled'))
      return async text=>{
        s.cancelCopy=null
        resolve(new Blob([text],{type:'text/plain'}))
        return receipt
      }
    }catch{reject(Error('unavailable'));return null}
  }
  function preview(){return start(false)}
  async function start(transfer){
    if(session?.loading||session?.busy)return
    if(sourceChanged)return toast('自选、持仓或隐私状态有变化，请刷新页面后重试')
    let book
    try{book=desk.analysisList()}catch{return toast('无法可靠读取本机自选，未查询或发送。请先核对存储。')}
    const online=navigator.onLine&&state.network,demo=mock(),n=book.items.length
    const s=show('正在核对自选',`<section class="ai-scan">
      <div class="ai-row"><strong>${demo?'本地模拟':online?'刷新全部自选':'离线核对'}</strong><span class="ai-chip">${transfer?'复制给 Muse':'发送前预览'}</span></div>
      <div id="ai-done" role="status" aria-live="polite">0 / ${n}</div>
      <progress id="ai-progress" max="${Math.max(1,n)}" value="0" aria-label="核对进度"></progress>
      <div id="ai-batches"></div>
      <p>${demo?'仅查询本地合成样本。':online?'每批最多 40 个公开代码，最多两批并行。行情源只收到公开代码，不含持仓明细或 Key。':'离线时不使用旧报价填补本轮数据。'}</p>
      <p>${transfer?'完成后复制同一摘要，含最多 30 个异动代码。剪贴板可能跨设备同步。':'完成后先预览。未确认不调用模型，不扣分析次数。'}</p>
      </section><div class="ai-actions">${btn('取消核对','dismiss')}</div>`)
    s.loading=true
    s.controller=new AbortController()
    const transferItem=transfer?reserveCopy(s):null
    const valid=()=>active(s)&&!s.controller.signal.aborted&&!sourceChanged&&demo===mock()
    const progress=p=>{
      if(!valid())return
      query('#ai-done').textContent=p.done+' / '+p.total
      query('#ai-progress').value=p.done
      query('#ai-batches').textContent='已完成 '+p.finished+' / '+p.batches+' 批 · 收到报价 '+p.received+
        ' · 无来源或待核 '+p.unsupported+(p.done===p.total?' · 正在核对时点与情绪':'')
    }
    let scan,summary
    try{
      scan=await refreshSnapshot(book,resolveSource(state.mode).feed,{online,mock:demo,signal:s.controller.signal,progress})
      if(!valid())return
      summary=makePacket({mode:state.mode,lots:state.lots,hidden:state.hidden,quotes:state.quotes,
        lotsUnavailable:lotsUnavailable()},scan)
    }catch{
      if(!active(s))return
      close();toast('本轮数据未通过核对，未复制或发送，请重新预览。');return
    }
    if(!valid())return
    if(!scan.offline){desk.applyAnalysis(scan.rows);render()}
    const {input,useful}=summary,expires=performance.now()+300000,wall=Date.now()+300000
    const snapshot={input,useful,scan,before:status(),expires,current:()=>performance.now()<expires&&Date.now()<wall}
    const reserved=transferItem?.(input)
    openPreview(snapshot,SOL)
    if(transfer)await copy(reserved,true)
  }
  function openPreview(snapshot,initial){
    const {input,before,scan}=snapshot,block=reason(before)||(!snapshot.useful?'无有效行情、持仓估值或情绪依据，已暂停付费发送。':'')
    const s=show('AI 分析 · 发送前预览',`${choices()}${coverage(scan)}
      <div class="ai-row ai-packet-head"><strong>本次摘要 · ${estimate(input,SOL).bytes} / 2048 字节</strong><span class="ai-chip">尚未发送</span></div>
      <div class="ai-paper"><pre id="ai-packet" tabindex="0"></pre></div>
      <div class="ai-row"><span>含最多 30 个异动代码和涨跌幅，不标明哪些是持仓。不含名称、金额、账号或 Key。剪贴板可能同步。</span>${copyButton(true)}</div>
      ${pricing(before,input)}
      ${block?`<div class="ai-row ai-block"><p>${html(block)}</p>${mock()?'':btn(settingsLabel(before),'ai-settings','','subtle','lock')}</div>`:
        `<div class="ai-row"><span>摘要冻结 5 分钟。更换选项需重新确认。</span><button type="button" class="link" id="ai-access">检查模型权限${icon('right',14)}</button></div>
         ${field('ai-unlock','本机加密口令','仅用于本机解锁，不发送')}
         ${check('ai-confirm','<span id="ai-approval"></span>')}`}
      ${notice}${mock()?'':`<div class="ai-actions">${btn('取消','dismiss')}<button type="button" id="ai-send" class="btn primary" disabled>确认发送一次</button></div>`}`)
    s.input=input
    query('#ai-packet').textContent=input
    bindRows(scan)
    const pass=query('#ai-unlock'),consent=query('#ai-confirm'),send=query('#ai-send')
    const models=Array.from(sheet.querySelectorAll('[data-ai-choice]'))
    const levels=Array.from(sheet.querySelectorAll('[data-ai-level]'))
    const access=query('#ai-access'),price=p=>'$'+estimate(input,p).usd.toFixed(6)
    const title=p=>p.name+' · '+p.label+'推理'
    const approval=p=>`确认将上方摘要（含 ${scan.top.length} 个异动代码，有涨跌 ${scan.count}/${scan.total}）发给 OpenAI，使用 ${title(p)} 分析一次。预估 ${price(p)}，我愿意承担实际费用。`
    let selected
    function select(p){
      if(s.busy||selected===p)return
      selected=p
      if(pass){pass.value='';consent.checked=false;send.disabled=true}
      tell(s,'')
      models.forEach(el=>el.setAttribute('aria-pressed',String((el.dataset.aiChoice==='sol')===(p===SOL))))
      query('.ai-levels').hidden=p===SOL
      levels.forEach(el=>el.setAttribute('aria-pressed',String(p!==SOL&&el.dataset.aiLevel===p.effort)))
      query('#ai-reason').textContent='推理 · '+p.label+' ('+p.effort+')'
      query('#ai-rates').textContent=`每百万 token 输入 $${p.inputPrice} · 输出 $${p.outputPrice}`
      query('#ai-cost').textContent=price(p)
      query('#ai-cap').textContent=String(p.output)
      query('#ai-basis').textContent=`${p.model} 标准短上下文价（${POLICY.asOf}），每百万 token 输入 $${p.inputPrice.toFixed(2)}、输出 $${p.outputPrice.toFixed(2)}。`
      if(pass)query('#ai-approval').textContent=approval(p)
    }
    select(initial)
    models.forEach(el=>el.addEventListener('click',e=>{
      if(!e.isTrusted||!active(s))return
      if(el.dataset.aiChoice==='sol')select(SOL)
      else if(selected===SOL)select(ASTRA)
    }))
    levels.forEach((el,i)=>el.addEventListener('click',e=>{
      if(e.isTrusted&&active(s)&&selected!==SOL)select(DEPTHS[i])
    }))
    if(block)return
    const canSend=()=>active(s)&&!document.hidden&&snapshot.current()&&!mock()&&!sourceChanged&&
      navigator.onLine&&query('#ai-packet')?.textContent===input&&query('#ai-approval')?.textContent===approval(selected)&&
      query('#ai-cost')?.textContent===price(selected)&&query('#ai-cap')?.textContent===String(selected.output)
    access.addEventListener('click',e=>{
      if(e.isTrusted&&!s.busy&&canSend())permission(snapshot,selected)
    })
    s.expiry=setTimeout(()=>{
      if(!active(s)||s.busy)return
      pass.value='';consent.checked=false;send.disabled=access.disabled=true
      tell(s,'预览已过期，请关闭后重新打开。')
    },Math.max(0,snapshot.expires-performance.now()))
    for(const el of [pass,consent])el.addEventListener('input',()=>{
      send.disabled=s.busy||!canSend()||!validPass(pass.value)||!consent.checked
    })
    send.addEventListener('click',async e=>{
      if(!e.isTrusted||send.disabled||s.busy||!consent.checked||!validPass(pass.value))return
      if(!canSend()){
        pass.value='';consent.checked=false;send.disabled=true
        tell(s,'预览已过期或内容已变化，请关闭后重新打开。')
        return
      }
      s.busy=true
      const plan=selected
      send.disabled=pass.disabled=consent.disabled=true
      const switches=[...models,...levels,access,query('[data-do="ai-copy-preview"]')]
      switches.forEach(el=>el.disabled=true)
      s.controller=new AbortController()
      const pending=device.send(before,input,pass.value,()=>canSend()&&selected===plan,s.controller.signal,plan)
      pass.value='';consent.checked=false
      const timer=setTimeout(()=>s.controller.abort(),plan===SOL?90000:240000)
      query('.ai-chip').textContent='处理中'
      send.textContent='分析中…'
      tell(s,'正在解锁并直连 OpenAI。关闭会停止等待，已发出的请求仍可能计费。')
      const result=await pending
      clearTimeout(timer)
      render()
      if(!active(s))return
      if(result.issue==='unlock'){
        s.busy=false;pass.disabled=consent.disabled=false
        query('.ai-chip').textContent='尚未发送'
        send.textContent='确认发送一次'
        switches.forEach(el=>el.disabled=false)
        tell(s,messages.unlock)
        return
      }
      const outcome=show(result.text?'GPT 分析结果':'未取得分析结果',`<div class="ai-row"><strong>${title(plan)}</strong><span class="ai-chip">仅本次查看</span></div>
        <div class="ai-outlook"><strong>有涨跌 ${scan.count} / ${scan.total}</strong> · 异动 ${scan.top.length} 条
        <p>${scan.missing?'数据不可用 '+scan.missing+' 条，仅限可核样本。':'仅限本次快照。'}跨市场时点不同，不能推断个别持仓或整个市场。</p></div>
        <small>推理与正文总上限 ${plan.output} token · 发送预估 ${price(plan)}</small>
        ${result.text?'<pre id="ai-answer" class="ai-paper" translate="no"></pre><p>AI 生成内容可能有误，请对照原始数据核实。不构成投资建议。</p>':
          `<div class="ai-risk"><p>${html(messages[result.issue]||messages.invalid)}</p></div><small>${note}</small>`}
        ${result.usage?`<small id="ai-usage">服务返回用量 · 输入 ${result.usage.input}，输出 ${result.usage.output} token${result.usage.reasoning!==null?'（含推理 '+result.usage.reasoning+'）':''}。费用以账单为准。</small>`:''}
        <small>${Number.isInteger(status().used)?'本机今日剩余 '+(POLICY.attempts-status().used)+' / '+POLICY.attempts+' 次':'本机计数暂不可用'} · 仅本次查看</small>
        <details><summary>查看本次摘要</summary><pre id="ai-packet"></pre></details>
        <div class="ai-actions">${copyButton(true)}${btn('完成','dismiss','','primary')}</div>`)
      outcome.input=input
      query('#ai-packet').textContent=input
      if(result.text)query('#ai-answer').textContent=result.text
    })
  }
  async function copy(reserved=null,fromEntry=false){
    if(sourceChanged)return toast('本机数据已变化，请重新预览')
    const prev=session,input=prev?.input
    if(!input||!active(prev)||query('#ai-packet')?.textContent!==input)return toast('摘要已变化，请重新预览')
    try{
      if(reserved){
        if(!await reserved)throw Error('gesture')
      }else await navigator.clipboard.writeText(input)
      if(prev!==session||prev.busy)return
      if(query('.ai-message')){
        const label='已复制摘要，请自行粘贴给 Muse。没有自动上传。'
        if(fromEntry){
          query('.ai-message').textContent=label
          query('.ai-chip').textContent='已复制 · 未发送'
          const feedback=document.createElement('p')
          feedback.setAttribute('role','status')
          feedback.className='ai-copied';feedback.textContent='已复制到剪贴板，请自行粘贴给 Muse。'
          query('.ai-body').prepend(feedback)
        }else tell(prev,label)
      }else toast('已复制摘要，请自行粘贴给 Muse')
    }catch{
      if(prev!==session||!active(prev)||prev.busy)return
      const fallback=show('手动复制给 Muse',`<p>浏览器未授权自动复制。请点下方按钮重试，或长按选中全部摘要后自行复制。未发送数据。</p>
        <textarea id="ai-manual" readonly aria-label="可复制的摘要" spellcheck="false"></textarea>${notice}
        <div class="ai-actions">${btn('完成','dismiss')}<button type="button" class="btn primary" id="ai-recopy">复制这份摘要</button></div>`)
      const target=query('#ai-manual')
      target.value=input;target.focus();target.select()
      query('#ai-recopy').addEventListener('click',async e=>{
        if(!e.isTrusted||!active(fallback)||sourceChanged)return
        try{await navigator.clipboard.writeText(input);tell(fallback,'已复制，请自行粘贴给 Muse。')}
        catch{if(active(fallback)){target.focus();target.select();tell(fallback,'请使用系统复制。')}}
      })
    }
  }
  function close(){
    if(session){sheet.close();clean()}
  }
  sheet.addEventListener('close',()=>{if(!sheet.open)clean()})
  window.addEventListener('pagehide',close)
  window.addEventListener('offline',()=>{
    if(session?.loading&&!mock()){close();toast('网络已断开，本轮刷新已取消。可重新预览离线摘要。')}
  })
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden&&session&&(session.loading||query('input[type=password]')))close()
  })
  window.addEventListener('storage',e=>{
    if(e.storageArea!==window.localStorage)return
    const changed=e.key===null||e.key===storagePrefix+'hidden'||e.key===storagePrefix+'real.lots'||
      e.key===storagePrefix+'real.watch.batch.v2'||e.key===storagePrefix+'real.watch'
    if(changed)sourceChanged=true
    if(changed||device.related(e.key)){
      if(session){close();toast('本机数据已变化，请刷新后重新预览')}
      if(!changed&&['home','positions','profile'].includes(state.page))render()
    }
  })
  return {bar,setting,handlers:{'ai-open':preview,'ai-view':preview,'ai-settings':settings,
    'ai-clear':clear,'ai-copy':()=>start(true),'ai-copy-preview':()=>copy()}}
}
