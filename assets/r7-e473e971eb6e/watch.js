// Local parsing only. No files, storage or network are accessed in this module.
import {INDEX,NAMES,validSymbol,marketOf,isIndex,exchangeETF} from './domain.js'
import {DEFAULT_LIST} from '../../default-list.js'

export const LIMIT=2000, BATCH_LIMIT=2000, TEXT_LIMIT=524288, PAGE=20
export const GROUPS={sh:'沪市主板',sz:'深市主板',star:'科创板',gem:'创业板',bj:'北交所 / 新三板',
  hk:'港股',us:'美股',leveraged:'杠杆 ETF',etf:'ETF',fund:'基金 / LOF',index:'指数',sector:'板块',future:'期货',bond:'债券',coin:'加密资产',other:'其他待核'}
const norm=s=>String(s??'').normalize('NFKC').trim()
const upper=s=>norm(s).toUpperCase()
const compact=s=>upper(s).replace(/\s+/g,'')
const codes={
  SHCOMP:'上证指数|上证综指|上证综合指数|上证|沪指|000001.SH|SH000001|1A0001|^SSEC|SSEC|SSECOMP',
  SZCOMP:'深证成指|深成指|深证成份指数|深证成份|深证成分指数|399001|SZ399001|399001.SZ',
  STAR50:'科创50|科创50指数|上证科创板50成份指数|1B0688|SH000688|000688.SH|000688.SS',
  CHINEXT:'创业板指|创业板指数|创业板|399006|399006.SZ|SZ399006',
  HSI:'恒生指数|恒指|恒生|^HSI|HKHSI|HSI.HK',IXIC:'纳斯达克|纳指|纳斯达克综合指数|纳斯达克综指|纳斯达克指数|^IXIC|.IXIC|US.IXIC',
  DJI:'道指|道琼斯|道琼斯指数|道琼斯工业平均指数|^DJI|.DJI|US.DJI|DJIA',
  N225:'日经|日经225|日经225指数|^N225',KOSPI:'韩国综合|韩国综合指数|^KS11|KS11',
  GOLD:'纽约黄金',WTI:'WTI原油',BTC:'比特币|BTC/USD',ETH:'以太坊|ETH/USD'
}
const aliases=new Map(Object.entries(codes).flatMap(([s,t])=>[s,...t.split('|')].map(k=>[compact(k),s])))
const knownOther={
  '000300':'沪深300|沪深300指数|CSI300|SH000300|000300.SH|399300|399300.SZ|SZ399300','000905':'中证500|中证500指数|CSI500','000852':'中证1000|中证1000指数|CSI1000',
  '000016':'上证50|上证50指数','000985':'中证全指','399106':'深证综指|深证综合指数',
  '899050':'北证50|北证50指数','HSTECH':'恒生科技|恒生科技指数','SPX':'标普500|标普500指数|^GSPC|GSPC|SP500|S&P500|.SPX|^SPX','NDX':'纳斯达克100|纳指100|^NDX|.NDX|纳斯达克100指数'
}
const more=new Map(Object.entries(knownOther).flatMap(([k,n])=>[...n.split('|'),...(/^\d/.test(k)?[]:[k])].map(n=>[n,k])))
for(const k of Object.keys(knownOther)){
  if(k.startsWith('000'))for(const spelling of ['SH'+k,k+'.SH',k+'.SS'])more.set(spelling,k)
}
const knownUsETF=new Set('SPY QQQ QQQM IWM DIA VOO VTI GLD TLT ARKK SOXX SMH VGT IVV EEM SCHD'.split(' '))
const leveraged=new Set(['YANG','WTID'])
const ordinaryUs=new Set('MU KO SNDK LITE GOOG NVDA TSLA AAPL AMZN MSFT AMD TSM BRK.B GOOGL META INTC NFLX AVGO DIS ORCL COIN PLTR BABA PDD JD BIDU NIO PYPL IBM JPM UNH'.split(' '))
const markets={SH:'SH',SS:'SH',SSE:'SH',XSHG:'SH',沪:'SH',沪市:'SH',上海:'SH',上交所:'SH',沪A:'SH',
  SZ:'SZ',SZSE:'SZ',XSHE:'SZ',深:'SZ',深圳:'SZ',深市:'SZ',深交所:'SZ',深A:'SZ',
  HK:'HK',HKEX:'HK',港股:'HK',香港:'HK',US:'US',NASDAQ:'US',NYSE:'US',美股:'US',OQ:'US',N:'US',
  BJ:'BJ',北交所:'BJ',北京:'BJ',OF:'OF',场外:'OF',FUND:'OF',THS:'THS',同花顺板块:'THS',板块:'THS',BK:'THS',
  SGE:'FUT',CME:'FUT',COMEX:'FUT',NYMEX:'FUT',ICE:'FUT',HKFE:'FUT',CBOT:'FUT',SHFE:'FUT',DCE:'FUT',CZCE:'FUT',INE:'FUT',CFFEX:'FUT',CFE:'FUT',GFEX:'FUT',SHF:'FUT',ZCE:'FUT',DCEI:'FUT',期货:'FUT'}
const venue=s=>Object.hasOwn(markets,compact(s))?markets[compact(s)]:''
const cleanCode=s=>upper(s).replace(/^['’]/,'').replace(/^="([A-Z0-9.^:/_-]+)"$/,'$1')
const marketHint=(s,field)=>{
  let loc=venue(field),code=cleanCode(s),bad=!!field&&!loc&&!/^(?:沪深|A股|国内|CN|中国|指数|海外|基金|ETF|股票|港美股|LOF|场外基金)$/i.test(field)
  function set(v,k){if(loc&&v!==loc)bad=true;loc=v;code=k}
  const prefix=code.match(/^(SH|SZ|SS|HK|BJ|THS|BK|OF|沪|深|港)(\d{1,8})$/)
  const suffix=code.match(/^(.+)[.:_-]([^.:_-]+)$/)
  const leading=code.match(/^([^.:_-]+)[.:_-](.+)$/)
  if(prefix)set(prefix[1]==='港'?'HK':venue(prefix[1]),prefix[2])
  else if(leading&&venue(leading[1])&&leading[1]!=='N')set(venue(leading[1]),leading[2])
  else if(suffix&&venue(suffix[2])&&!(suffix[2]==='N'&&!field&&suffix[1].length===1))set(venue(suffix[2]),suffix[1])
  return {code,loc,bad}
}
const noMarket='市场或品种不明确，暂不查询'
const noFeed='当前无此类行情，已在本地保留'
const clash='代码与市场或名称不符，需核对'
const looksFund=/基金|FUND|联接|混合|债券型|指数增强|发起式|货币型|LOF|FOF|QDII|场外|分级/
const looksBoard=/板块|行业分类|概念板|同花顺概念|同花顺行业|^概念$|^行业$/
const looksFuture=/期货|主力合约|主力连续|主连|加权连续|连续合约|期权|^(?:[A-Z]{1,4})(?:\d{3,4}|0{1,2}|L[089]|M[0-9]|主力|连续)$/
const looksIndex=/指数|综指|成指|综合股价|^INDEX$/
const listedShares=c=>/^(?:60[0135]|68[89]|00[0123]|30[01])\d{3}$/.test(c)
const shareGroup=c=>c.startsWith('68')?'star':c.startsWith('30')?'gem':c.startsWith('6')?'sh':'sz'
const instrumentGroup=s=>s==='BTC'||s==='ETH'?'coin':s==='GOLD'||s==='WTI'?'future':'index'
export function legacyItem(s){
  if(!validSymbol(s))throw Error('原有自选代码无法核对')
  const market=marketOf(s)
  const group=isIndex(s)?instrumentGroup(s):market==='US'?(leveraged.has(s)?'leveraged':knownUsETF.has(s)?'etf':'us'):market==='HK'?'hk':exchangeETF(s)?'etf':shareGroup(s)
  return {key:'q:'+s,code:s,name:INDEX[s]?.[0]||NAMES[s]||'',market,group,symbol:s,reason:'',imported:false}
}
export function identify(raw,name='',market='',type=''){
  const original=cleanCode(raw),title=norm(name),label=compact(title),kind=compact(type||(/^(?:指数|基金|ETF|LOF|场外基金|股票|A股)$/i.test(market)?market:'')),description=(label+' '+kind).trim()
  const {code,loc,bad}=marketHint(original,market)
  const scope={SH:'CN',SZ:'CN',BJ:'BJ',US:'US',HK:'HK',OF:'CN',THS:'CN',FUT:'FUT'}[loc]||''
  const make=(group,codeText,venueName,symbol,reason,key='')=>({
    key:symbol?'q:'+symbol:'p:'+(key||group+':'+(loc||venueName)+':'+codeText),
    code:codeText,name:title,market:venueName,group,symbol,reason,imported:true})
  const pending=(g='other',r=noFeed,k=original,v=scope,id='')=>make(g,k,v,null,r,id)
  const quote=(s,g,display=code)=>make(g,display,marketOf(s),s,'')
  const index=s=>quote(s,instrumentGroup(s),INDEX[s][2])
  if(!original||original.length>60||title.length>120||bad)return pending('other',bad?clash:noMarket)
  if(/^[=+@-]|[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(original))return pending('other',noMarket)
  if(/^0+$/.test(code))return pending('other',noMarket)
  if(loc==='US'&&/^\d+$/.test(code)||loc==='HK'&&/^\d{6,}$/.test(code))return pending('other',clash)
  if(/^(?:沪深|A股|国内|CN|中国)$/.test(compact(market))&&
    (loc&&!['SH','SZ','BJ','OF','THS'].includes(loc)||!loc&&(/^[A-Z]{1,6}$/.test(code)&&!['SHCOMP','SZCOMP'].includes(code)||/^\d{5}$/.test(code))))return pending('other',clash)
  if(loc==='THS'||/^88\d{4}$/.test(code)||/^BK\d{3,6}$/.test(code)||looksBoard.test(description))
    return pending('sector','板块代码不作为股票查询',original,'CN','sector:'+code)
  if(code==='GC0W'||code==='BRNOW'||loc==='FUT'||(!aliases.has(code)&&!more.has(code)&&looksFuture.test(code))||looksFuture.test(description)||/(?:主力|主连|连续)$/.test(label))
    return pending('future','未接入该期货合约',original,'FUT')
  if(code==='160422'||loc==='OF'||/联接|场外/.test(description))return pending('fund',noFeed,original,'CN')
  if(/可转债|转债|债券$/.test(description.trim())||/^(?:11[03-8]|12[378])\d{3}$/.test(code))return pending('bond',noFeed,original,'CN')
  const fund=looksFund.test(description)||/^(?:15[0-8]|16\d|50[0-9]|519)\d{3}$/.test(code)
  const etf=/ETF|交易型开放式/.test(description)||exchangeETF(code)||knownUsETF.has(code)
  if((fund||etf)&&!['HK','US'].includes(loc)&&/^\d{6}$/.test(code)){
    if(exchangeETF(code)&&!/(?:LOF|场外|联接|FOF|混合|债券型|指数增强)/.test(description)){
      if(/^(?:股票|个股|STOCK)$/.test(kind))return pending('other',clash)
      if(loc&&loc!==(code[0]==='5'?'SH':'SZ'))return pending('etf',clash)
      return quote(code,'etf')
    }
    return pending(fund&&!/ETF/.test(description)?'fund':'etf',noFeed,original,'CN')
  }
  const fromTitle=aliases.get(label), alias=aliases.get(original)||aliases.get(code)||
    (code==='000688'&&(loc==='SH'||!loc&&fromTitle==='STAR50')?'STAR50':null)
  if(alias){
    if(alias==='STAR50'&&/股票|个股|STOCK/.test(kind))return pending('other',clash)
    if(code==='000001'&&(label==='平安银行'||/股票|个股|STOCK/.test(kind)))return pending('other',clash)
    if((kind==='ETF'||kind==='基金')&&!['GOLD','WTI'].includes(alias))return pending('other',clash)
    const target=marketOf(alias)
    const required={SHCOMP:'SH',STAR50:'SH',SZCOMP:'SZ',CHINEXT:'SZ'}[alias]||target
    if(loc&&required!==loc||fromTitle&&fromTitle!==alias||more.has(label))return pending('index',clash)
    return index(alias)
  }
  if(code==='000001'&&(loc==='SH'||!loc&&fromTitle==='SHCOMP')){
    if(label==='平安银行'||loc==='SH'&&/股票|个股/.test(kind))return pending('other',clash)
    return index('SHCOMP')
  }
  if(loc==='SZ'&&code==='000001'&&fromTitle==='SHCOMP')return pending('other',clash)
  const other=more.get(original)||more.get(code)||more.get(label)
  if(other){
    if(/^\d+$/.test(code)&&other!==code&&!(code==='399300'&&other==='000300')||loc==='SZ'&&other.startsWith('000')&&code!=='399300')return pending('other',clash)
    return pending('index',noFeed,other,/^\d+$/.test(other)?'CN':'','index:'+other)
  }
  if(fromTitle&&!aliases.has(code))return pending('other',clash)
  if(/^399\d{3}$/.test(code)||loc==='SH'&&/^000\d{3}$/.test(code)||code==='899050'||/^(\^|\.)([A-Z]+)/.test(code)||
     looksIndex.test(description.trim())&&!etf&&!fund)
    return pending('index',noFeed,original,scope||(/^\d+$/.test(code)?'CN':''),'index:'+code)
  if(loc==='BJ'||/^(?:4[03]|8[2379]|92)\d{4}$/.test(code))return pending('bj',noFeed,original,'BJ')
  if(!loc&&/^[1-9]\d{4}$/.test(code))return pending('other','五位代码市场待核，港股请加 HK 前缀')
  if(loc==='HK'||!loc&&/^\d{5}$/.test(code)){
    if(!/^\d{1,5}$/.test(code)||/^0+$/.test(code))return pending('other',noMarket)
    const hk=code.padStart(5,'0')
    if(/窝轮|牛熊证|认购证|认沽证/.test(description))return pending('other',noFeed)
    return quote(hk,etf?'etf':fund?'fund':'hk',hk)
  }
  if(loc==='US'||!loc&&/^[A-Z]{1,6}(?:\.[A-Z])?$/.test(code)){
    if(!/^[A-Z]{1,6}(?:\.[A-Z])?$/.test(code)||!loc&&/^(?:SH|HK|SZ|OF|BJ|BK|THS|FUND|US|ETF|LOF|CODE|NAME|SSE|FOREX|NA|NULL|NAN|ERROR|DAX|SPYIDX|NDX|VIX|CFFEX|SHFE|CME|NASDAQ|CNY|USD|EUR|JPY|XAUUSD|USDCNY)$/.test(code))
      return pending('other',noMarket)
    if(leveraged.has(code))return quote(code,'leveraged')
    if((etf||fund)&&(ordinaryUs.has(code)||Object.hasOwn(NAMES,code)))return pending('other',clash)
    if(!loc&&/^(?:IF|IC|IM|IH|TF|TS|TL|RB|AU|AG|CU|RU|CF|SR|CL|GC|ES|NQ|YM|WT|NI|AL|ZN|PB|SN|FU|SC|JM|FG|TA|MA|OI|IO|HC|PP|EB|EG|LH|PG|AP|CJ|SA|UR|PF|JD|PK|SI|LC|BR|EC)$/.test(code))return pending('other','可能是期货或美股，请标明市场')
    if(!loc&&!ordinaryUs.has(code)&&!Object.hasOwn(NAMES,code)&&!knownUsETF.has(code))
      return pending('other','字母代码可能跨市场，请核对后加 US 前缀')
    return quote(code,etf?'etf':fund?'fund':'us')
  }
  if(/^000\d{3}$/.test(code)&&!loc&&!/^(?:股票|个股|STOCK|A股)$/.test(kind)&&(code==='000001'&&label!=='平安银行'||code==='000688'||Object.hasOwn(knownOther,code)))
    return pending('other','沪深可能同码，请加 SH 或 SZ 前缀',original,'CN')
  if(listedShares(code)){
    if(loc&&loc!==(code[0]==='6'?'SH':'SZ'))return pending('other',clash)
    return quote(code,shareGroup(code))
  }
  return pending('other',noMarket)
}

export function decodeText(bytes){
  const b=bytes instanceof Uint8Array?bytes:new Uint8Array(bytes)
  if(b.length>TEXT_LIMIT)throw Error('文件超过 512 KiB，请拆成小文件')
  const bom=b[0]===255&&b[1]===254?'utf-16le':b[0]===254&&b[1]===255?'utf-16be':''
  for(const enc of (bom?[bom]:['utf-8','gb18030'])){
    try{
      const s=new TextDecoder(enc,{fatal:true}).decode(b)
      if(!s.includes('\0'))return s
    }catch{/* Try a legacy Chinese text encoding. */}
  }
  throw Error('文件编码无法识别，请另存为 UTF-8 纯文本')
}
const heads={code:['代码','证券代码','股票代码','基金代码','代码编号','自选代码','标的代码','合约代码','品种代码','指数代码','板块代码','交易代码','SYMBOL','TICKER','CODE'],
  name:['名称','证券名称','证券简称','股票名称','股票简称','基金名称','标的名称','指数名称','板块名称','合约名称','品种名称','NAME','简称'],
  market:['市场','市场代码','交易市场','交易所','EXCHANGE','MARKET'],
  type:['品种','类别','类型','证券类型','TYPE','品种类型']}
function fields(raw){
  let s=raw.trim().replace(/^\ufeff/,'')
  const sep=s.includes('\t')?'\t':s.includes(',')?',':s.includes('，')?'，':s.includes('|')?'|':s.includes(';')?';':s.includes('；')?'；':''
  if(!sep){
    s=s.replace(/^(?:\d{1,4}(?:[、)）]\s*|\.(?:\s+|(?=\d{5,6})))|[•●·*]\s+)(?=[A-Za-z0-9])/,'')
    return s.split(/\s+/)
  }
  const result=[]
  let field='',quoted=false
  for(let i=0;i<s.length;i++){
    if(s[i]==='"'){
      if(quoted&&s[i+1]==='"'){field+='"';i++;continue}
      if(quoted||!field.trim()){quoted=!quoted;continue}
    }
    if(!quoted&&s[i]===sep){result.push(field.trim());field=''}
    else field+=s[i]
  }
  return quoted?null:[...result,field.trim()]
}
function header(cells){
  const idx=Object.fromEntries(Object.entries(heads).map(([k,names])=>[k,cells.findIndex(f=>names.includes(compact(f)))]))
  if(idx.code<0||cells.length>1&&[idx.name,idx.market,idx.type].every(i=>i===-1)&&cells.some((f,i)=>i!==idx.code&&f.trim()&&!/^(?:序号|最新价|涨跌幅|现价|价格|涨幅|分组|涨跌)$/.test(f)))return null
  idx.hint=({'基金代码':'基金','合约代码':'期货','板块代码':'板块','指数代码':'指数','股票代码':'股票'})[compact(cells[idx.code])]||''
  return idx
}
const role=s=>/^(?:股票|A股|指数|板块|期货|基金|ETF|LOF|债券|个股|场外基金|同花顺板块|INDEX|FUND|STOCK)$/.test(compact(s))
const numberedInstrument=s=>/^(?:(?:SH|SS|SZ|BJ|HK|OF|THS|BK)[.:-]?)?\d{5,6}(?:[.:-](?:SH|SS|SZ|BJ|HK|OF|THS|BK))?$/.test(cleanCode(s))
const resembles=s=>/^(?:[A-Z]{0,6}[.:-]?\d{3,8}(?:[.:-][A-Z]{1,6})?|[A-Z]{1,6}(?:[.:-][A-Z]{1,6})?|\^[A-Z]+)$/.test(cleanCode(s))
function splitRecord(cells,layout){
  if(layout)return {raw:cells[layout.code],name:cells[layout.name],market:cells[layout.market],type:cells[layout.type]||layout.hint}
  const fields=cells.slice()
  if(fields.length>=2&&/^\d{1,4}[.、)）]?$/.test(fields[0])&&!venue(fields[1])&&/^(?:[a-zA-Z]{0,2}\d{5,6}[.a-zA-Z]*|[a-zA-Z]{1,6})$/.test(fields[1]))fields.shift()
  let market='',type=''
  if(fields.length>1&&venue(fields[0])&&resembles(fields[1]))market=fields.shift()
  if(fields.length>1&&role(fields[0])&&resembles(fields[1]))type=fields.shift()
  for(let i=0;i<2&&fields.length>1&&resembles(fields[0]);i++){
    if(!market&&venue(fields.at(-1)))market=fields.pop()
    else if(!type&&role(fields.at(-1)))type=fields.pop()
    else break
  }
  if(fields.length>1&&!resembles(fields[0])&&resembles(fields.at(-1))&&(!aliases.has(compact(fields[0]))||/\d/.test(fields.at(-1))))return {raw:fields.pop(),name:fields.join(' '),market,type}
  const raw=fields.shift()
  if(fields.length>1&&fields.slice(1).every(s=>!s||/^[-+\d.,%]+$/.test(s))&&fields.slice(1).some(s=>/[.%+-]/.test(s)))fields.splice(1)
  return {raw,name:fields.join(' '),market,type}
}
export function parseSource(text){
  if(typeof text!=='string'||!text.trim())throw Error('请先选择文件或粘贴清单')
  if(text.length>TEXT_LIMIT||new TextEncoder().encode(text).length>TEXT_LIMIT)throw Error('文本超过 512 KiB，请拆分后再导入')
  if(text.includes('\0'))throw Error('请使用纯文本，不能包含二进制内容')
  const lines=text.split(/\r\n?|\n/),rows=[]
  let layout=null,headCount=0
  for(let i=0;i<lines.length;i++){
    const raw=lines[i]
    if(!raw.trim())continue
    if(raw.length>1024)throw Error(`第 ${i+1} 行过长，请把每条记录单独放在一行`)
    const cols=fields(raw),info=cols&&header(cols)
    if(info){layout=info;headCount++;continue}
    if(rows.length>=BATCH_LIMIT)throw Error('每次最多 '+BATCH_LIMIT+' 条，已停止，未写入任何记录')
    const parts=cols?splitRecord(cols,layout):{}
    const token=cleanCode(parts.raw)
    let item
    const tooMany=!layout&&cols?.length>1&&cols.filter(numberedInstrument).length>1
    if(!token||!cols||tooMany){
      const key=norm(raw)
      item={key:'u:'+key,code:'待核',name:key.slice(0,90),market:'',group:'other',symbol:null,reason:'列或引号无法解析，请核对原文',imported:true}
    }else item=identify(parts.raw,parts.name,parts.market,parts.type)
    rows.push({line:i+1,original:raw,item,token})
  }
  if(!rows.length)throw Error('没有找到可预览的记录，请检查表头和内容')
  return {rows,headCount,text}
}

const labelOf=item=>compact(item.name)
const distinctKey=item=>item.key+'\n'+labelOf(item)
export function prepare(book,text){
  const parsed=parseSource(text)
  // A canonical quote can have several input spellings. The very same input token
  // may also carry conflicting names or instrument types. Unite both cases.
  const links=new Map(),sets=parsed.rows.map((_,i)=>i)
  const root=i=>{while(sets[i]!==i){sets[i]=sets[sets[i]];i=sets[i]}return i}
  parsed.rows.forEach(({item,token},i)=>{
    const keys=[item.key]
    if(token&&!item.key.startsWith('u:'))keys.push('input:'+token)
    for(const k of keys){
      if(links.has(k))sets[root(i)]=root(links.get(k))
      else links.set(k,i)
    }
  })
  const groups=new Map()
  parsed.rows.forEach((line,i)=>{
    const k=root(i)
    if(!groups.has(k))groups.set(k,[])
    groups.get(k).push(line)
  })
  const active=new Map(book.items.map(i=>[i.key,i]))
  const pending=new Map(book.holds.flatMap(h=>h.options.map(i=>[i.key,h])))
  const entries=[]
  for(const lines of groups.values()){
    const existing=lines.map(l=>active.get(l.item.key)).find(Boolean)
    const earlier=[...new Set(lines.map(l=>pending.get(l.item.key)).filter(Boolean))]
    const all=[...earlier.flatMap(h=>h.options),...lines.map(l=>l.item)]
    const unique=[...new Map(all.map(i=>[distinctKey(i),i])).values()]
    const named=new Set(unique.filter(i=>i.name).map(i=>i.key))
    const options=unique.filter(i=>i.name||!named.has(i.key))
    const names=new Set([...options,...(existing?[existing]:[])].map(labelOf).filter(Boolean))
    const conflict=names.size>1||new Set(options.map(i=>i.key)).size>1||earlier.length>0
    const seen=new Set()
    for(const line of lines){
      const id=distinctKey(line.item)
      line.repeat=seen.has(id)||!!existing&&(!line.item.name||!existing.name||labelOf(existing)===labelOf(line.item))
      seen.add(id)
    }
    const duplicate=lines.filter(l=>l.repeat).length
    const id=entries.length
    entries.push({id,lines,existing,earlier,options,conflict,duplicate,item:options[0]})
  }
  return {...parsed,entries,book,at:Date.now(),conflicts:entries.filter(e=>e.conflict),duplicates:entries.reduce((n,g)=>n+g.duplicate,0)}
}
export function project(plan,choices=new Map()){
  const {book,entries,text,at}=plan
  const used=new Set(book.items.map(i=>i.key)),added=[],holds=[],consumed=new Set()
  let skipped=0,resolved=0
  for(const e of entries){
    const picked=choices.get(e.id)
    for(const h of e.earlier)consumed.add(h)
    if(e.conflict){
      const accepted=e.existing?picked===-1:Number.isInteger(picked)&&picked>=0&&picked<e.options.length
      if(!accepted){holds.push({options:e.options});continue}
      resolved++
    }
    if(e.existing){skipped++;continue}
    const selected=e.conflict?e.options[picked]:e.item
    if(!used.has(selected.key)){added.push(selected);used.add(selected.key)}
  }
  const items=[...book.items,...added]
  const nextHolds=[...book.holds.filter(h=>!consumed.has(h)),...holds]
  const archive=book.history.some(h=>h.raw===text)?book.history:[{at,raw:text,count:plan.rows.length},...book.history]
  const next={v:2,items,holds:nextHolds,history:archive}
  const count=items.length+nextHolds.length
  return {next,added:added.length,skipped,held:holds.length,resolved,count,overflow:count>LIMIT,unavailable:added.filter(i=>!i.symbol).length}
}
export function resolveHold(book,idx,choice){
  const hold=book.holds[idx]
  if(!hold)throw Error('待核项目已经变化，请重新打开')
  const existing=book.items.find(i=>hold.options.some(o=>o.key===i.key))
  const item=hold.options[choice]
  if(existing?choice!==-1:!item)throw Error('请确认保留项')
  return {...book,items:existing?book.items:[...book.items,item],holds:book.holds.filter((_,i)=>i!==idx)}
}
export function fromLegacy(symbols){
  return {v:2,items:[...new Set(symbols.filter(validSymbol))].map(legacyItem),holds:[],history:[]}
}
function safeItem(i){
  if(!i||typeof i.group!=='string'||!Object.hasOwn(GROUPS,i.group)||typeof i.imported!=='boolean')return false
  if(!['key','name','market','code','reason'].every(k=>typeof i[k]==='string'&&i[k].length<=1300))return false
  if(i.verifyName===true)return i.symbol===null&&i.preset===true&&i.imported&&i.code==='688825'&&
    i.key==='q:'+i.code&&i.name==='有研新材'&&!!i.reason
  if(i.symbol==null)return i.symbol===null&&i.imported&&/^[pu]:/.test(i.key)&&!!i.reason
  return validSymbol(i.symbol)&&i.key==='q:'+i.symbol&&i.market===marketOf(i.symbol)&&!i.reason&&
    (!i.imported||i.code===i.symbol||isIndex(i.symbol)&&i.code===INDEX[i.symbol][2])
}
export function validateBook(book){
  if(!book||book.v!==2||!['items','holds','history'].every(k=>Array.isArray(book[k])))return false
  if(book.items.length+book.holds.length>LIMIT||!book.items.every(safeItem)||new Set(book.items.map(i=>i.key)).size!==book.items.length)return false
  return book.holds.every(h=>h&&Array.isArray(h.options)&&h.options.length>0&&h.options.every(i=>safeItem(i)&&i.imported))&&
    book.history.every(h=>h&&Number.isFinite(h.at)&&typeof h.raw==='string'&&Number.isInteger(h.count)&&h.count>0&&h.count<=BATCH_LIMIT)
}
export function serialize(book){
  if(!validateBook(book))throw Error('合并结果未通过校验，没有修改原记录')
  const json=JSON.stringify(book)
  if(json.length>1700000)throw Error('本地自选与原文占用过大，未写入，请缩小导入范围')
  return json
}

// Presets use the same local, on-demand path as imported rows, without an import archive.
const skipReasons={
  '688825':'清单名称与行情源返回的证券名称不一致。请核对代码和名称，当前暂停报价',
  '881157':'同花顺证券板块没有已核对的同口径报价，不用证券 ETF 代替',
  '886099':'同花顺 AI 智能体板块没有已核对的同口径报价',
  GC0W:'未核实纽约金主连的同口径报价，不以其他合约代替',
  BRNOW:'未核实布伦特原油主连的同口径报价，不以 WTI 或当月合约代替',
  '160422':'场外联接基金未接入净值源，不使用场内 ETF 的成交价'
}
export const isSpecial=i=>['IXIC','STAR50','CHINEXT'].includes(i.symbol)||
  (!i.symbol&&['881157','GC0W','BRNOW'].includes(i.code))
export const originalCode=i=>i?.preset===true&&i.symbol==='STAR50'?'1B0688':
  i?.preset===true&&i.symbol==='CHINEXT'?'399006':i?.code
export const productGroup=i=>leveraged.has(i.symbol)?'leveraged':i.group
export const leveragedInfo=s=>s==='YANG'?'杠杆 ETF · 反向 3×，每日重置':
  s==='WTID'?'杠杆 ETF 组 · 反向 3× ETN（交易所交易票据）':''
export function defaultBook(){
  const items=DEFAULT_LIST.map(([code,name])=>{
    const i=identify(code,name)
    // Keep a name/code conflict local. It must not resolve to a different issuer.
    if(code==='688825'&&name==='有研新材'){
      i.symbol=null;i.verifyName=true
    }
    const skip=Object.hasOwn(skipReasons,code)
    if(skip!==!i.symbol)throw Error('默认行情映射异常')
    return {...i,preset:true,reason:skip?skipReasons[code]:''}
  })
  const book={v:2,items,holds:[],history:[]}
  if(!validateBook(book))throw Error('默认自选校验失败')
  return book
}
