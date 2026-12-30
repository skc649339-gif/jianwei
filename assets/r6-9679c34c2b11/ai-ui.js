import {POLICY,MODEL,estimate,makePacket} from './ai.js'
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
  incomplete:'返回内容不完整，可能达到输出上限。请勿把片段作为结论。',
  refused:'模型未提供分析，本次请求可能计费。',
  auth:'OpenAI 未接受 Key，请检查授权或替换 Key。',
  denied:'服务拒绝访问，请确认项目权限和地区支持。请勿绕过限制。',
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
  const packet=()=>{
    if(sourceChanged)throw Error('refresh')
    return makePacket({mode:state.mode,lots:state.lots,hidden:state.hidden,watch:state.watch,
    quotes:state.quotes,breadth:state.breadth,lotsUnavailable:lotsUnavailable()},desk.total())
  }
  const copyButton=(frozen=false)=>btn('复制给Claude',frozen?'ai-copy-preview':'ai-copy','','secondary ai-copy','copy')
  const settingsLabel=s=>s.stored!=null?'管理 Key':'配置 Key'
  function bar(){
    const s=status(),block=reason(s)
    return `<section class="ai-strip" aria-label="分析工具">
      <div class="ai-info"><strong>分析摘要</strong><span>${mock()?'合成示例 · 只可复制':s.issue?'仅支持复制':!navigator.onLine?'当前离线':s.configured?'今天还可发 '+(POLICY.attempts-s.used)+' 次':'未配置 Key'} · 复制不上传</span></div>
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
    const s=show('AI 分析与 Key',`<div class="ai-row"><strong>OpenAI · GPT‑6 Luna</strong><span class="ai-chip">${old.configured?'仅存本机密文':'未配置'}</span></div>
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
      <small>保存不验证 Key，不发起网络请求。Key 只在你确认分析时随授权头直达 OpenAI，绝不写入摘要。</small>`)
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
  function pricing(s,input){
    const estimateNow=estimate(input),amount='$'+estimateNow.usd.toFixed(6)
    const quota=Number.isInteger(s.used)?(POLICY.attempts-s.used)+' / '+POLICY.attempts:mock()?'仅复制':'不可用'
    return `<div class="ai-pricing">
      <div class="ai-metrics"><div><small>发送预估</small><b>${amount}</b></div><div><small>今日剩余</small><b>${quota}</b></div><div><small>输出上限</small><b>${POLICY.output} <i>token</i></b></div></div>
      <p>本机每天最多 ${POLICY.attempts} 次，按北京时间重计。失败也计次，非云端硬预算，换设备或清除网站数据会重计。</p>
      <details><summary>估算依据与数据留存</summary>
        <p>${MODEL} 标准短上下文价（${POLICY.asOf}），每百万 token 输入 $${POLICY.inputPrice.toFixed(2)}、输出 $${POLICY.outputPrice.toFixed(2)}。按 ${estimateNow.bytes} 个 UTF‑8 字节加 128 估作 ${estimateNow.tokens} 个输入 token，输出按上限计。实际用量、价格和费用以 OpenAI 账单为准。</p>
        <p>浏览器直连 OpenAI Responses API，关闭响应存储（store=false）。服务商仍可能保留安全监测日志，通常最长 30 天，法律要求时可能更久。直连受跨域、地区、模型权限等限制，未实测付费调用。</p>
        <a href="https://developers.openai.com/api/docs/models/gpt-6-luna" target="_blank" rel="noopener noreferrer">查阅 OpenAI 模型与价格 ↗</a>
      </details></div>`
  }
  function preview(){
    if(sourceChanged)return toast('自选、持仓或隐私状态有变化，请刷新页面后重试')
    let input
    try{input=packet()}catch{return toast('无法安全生成摘要，未复制或发送')}
    const before=status(),block=reason(before)
    const s=show('AI 分析 · 发送前预览',`<div class="ai-row"><strong>OpenAI · GPT‑6 Luna</strong><span class="ai-chip">尚未发送</span></div>
      <div class="ai-paper"><pre id="ai-packet" tabindex="0"></pre></div>
      <div class="ai-row"><span>不含名称、代码、金额、账号或 Key。复制免费，剪贴板可能跨设备同步。</span>${copyButton(true)}</div>
      ${pricing(before,input)}
      ${block?`<div class="ai-row ai-block"><p>${html(block)}</p>${mock()?'':btn(settingsLabel(before),'ai-settings','','subtle','lock')}</div>`:
        `<p>仅发送上方快照给 OpenAI，不自动更新。请确认内容后在 5 分钟内解锁。</p>
         ${field('ai-unlock','本机加密口令','仅用于本机解锁，不发送')}
         ${check('ai-confirm','我确认将以上摘要发给 OpenAI 分析一次，并承担 API 费用。')}`}
      ${notice}${mock()?'':`<div class="ai-actions">${btn('取消','dismiss')}<button type="button" id="ai-send" class="btn primary" disabled>确认发送一次</button></div>`}`)
    s.input=input
    query('#ai-packet').textContent=input
    if(block)return
    const pass=query('#ai-unlock'),consent=query('#ai-confirm'),send=query('#ai-send')
    const expires=performance.now()+300000,wall=Date.now()+300000
    const canSend=()=>active(s)&&!document.hidden&&performance.now()<expires&&Date.now()<wall&&!mock()&&query('#ai-packet')?.textContent===input
    s.expiry=setTimeout(()=>{
      if(!active(s)||s.busy)return
      pass.value='';consent.checked=false;send.disabled=true
      tell(s,'预览已过期，请关闭后重新打开。')
    },300000)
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
      send.disabled=pass.disabled=consent.disabled=true
      query('[data-do="ai-copy-preview"]').disabled=true
      s.controller=new AbortController()
      const pending=device.send(before,input,pass.value,canSend,s.controller.signal)
      pass.value='';consent.checked=false
      const timer=setTimeout(()=>s.controller.abort(),45000)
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
        query('[data-do="ai-copy-preview"]').disabled=false
        tell(s,messages.unlock)
        return
      }
      const outcome=show(result.text?'GPT 分析结果':'未取得分析结果',`<div class="ai-row"><strong>OpenAI · GPT‑6 Luna</strong><span class="ai-chip">仅本次查看</span></div>
        ${result.text?'<pre id="ai-answer" class="ai-paper" translate="no"></pre><p>AI 生成内容可能有误，请对照原始数据核实。不构成投资建议。</p>':
          `<div class="ai-risk"><p>${html(messages[result.issue]||messages.invalid)}</p></div><small>${note}</small>`}
        <details><summary>查看本次摘要</summary><pre id="ai-packet"></pre></details>
        <div class="ai-actions">${copyButton(true)}${btn('完成','dismiss','','primary')}</div>`)
      outcome.input=input
      query('#ai-packet').textContent=input
      if(result.text)query('#ai-answer').textContent=result.text
    })
  }
  async function copy(frozen=false){
    if(sourceChanged)return toast('自选、持仓或隐私状态有变化，请刷新页面后重试')
    const prev=session
    let input
    try{input=frozen?prev?.input:packet()}catch{}
    if(!input||frozen&&!active(prev))return toast('摘要不可用，请重新预览')
    try{
      await navigator.clipboard.writeText(input)
      if(prev!==session)return
      if(prev&&query('.ai-message'))tell(prev,'已复制摘要，请自行粘贴。不会自动上传。')
      else if(prev&&query('.ai-chip'))query('.ai-chip').textContent='摘要已复制'
      else toast('已复制摘要，请粘贴给 Claude · 未上传')
    }catch{
      if(prev!==session)return
      show('手动复制给 Claude',`<p>浏览器未授权复制。请长按选中下方摘要并复制，再自行粘贴。未发送数据。</p>
        <textarea id="ai-manual" readonly aria-label="可复制的摘要" spellcheck="false"></textarea>${btn('完成','dismiss','','primary')}`)
      const target=query('#ai-manual')
      target.value=input;target.focus();target.select()
    }
  }
  function close(){
    if(session){sheet.close();clean()}
  }
  sheet.addEventListener('close',()=>{if(!sheet.open)clean()})
  window.addEventListener('pagehide',close)
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden&&session&&query('input[type=password]'))close()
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
    'ai-clear':clear,'ai-copy':()=>copy(),'ai-copy-preview':()=>copy(true)}}
}
