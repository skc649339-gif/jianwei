import {finite,movingAverage} from './domain.js'
const ACCENT='#67d7ff', ALT='#f1b966', PURPLE='#bb9aff'
const UP='#ff737e', DOWN='#2cd6a1', GREY='#8497ac'
const price=(v,digits=2)=>finite(v)?v.toLocaleString('en-US',{minimumFractionDigits:digits,maximumFractionDigits:digits}):'—'
const pct=v=>(v>0?'+':'')+price(v)+'%'
const compact=v=>!finite(v)?'—':v>=100000000?price(v/100000000)+'亿':v>=10000?price(v/10000)+'万':price(v,0)
const tone=n=>n>0?UP:n<0?DOWN:GREY
const align=x=>Math.round(x)+.5
const deg=a=>Math.PI*a/180
const point=(a,r)=>[110+r*Math.cos(deg(a)),110+r*Math.sin(deg(a))]
export function gauge(value){
  const available=finite(value)
  const active=available?value/100:0
  let ticks=''
  for(let i=0;i<=60;i++){
    const a=155+i*(230/60), [x,y]=point(a,91),[x2,y2]=point(a,i%5===0?101:97)
    ticks+=`<line x1="${x}" y1="${y}" x2="${x2}" y2="${y2}" stroke="${available&&i/60<=active?'#88dcff':'#344558'}" stroke-width="${i%5===0?2.3:1.4}" stroke-linecap="round"/>`
  }
  const start=point(155,78), end=point(385,78), tip=point(155+230*active,78)
  const arc=`M ${start.join(' ')} A 78 78 0 1 1 ${end.join(' ')}`
  return `<div class="dial" aria-label="市场情绪 ${available?value+' 分':'数据不可用'}">
    <svg viewBox="0 0 220 165" aria-hidden="true" focusable="false">
      <defs><linearGradient id="thermo"><stop stop-color="#3f94ff"/><stop offset=".54" stop-color="#60d9ff"/><stop offset="1" stop-color="#bdeaff"/></linearGradient></defs>
      ${ticks}<path d="${arc}" fill="none" stroke="#22354a" stroke-width="11" stroke-linecap="round"/>
      ${available?`<path class="glow" d="${arc}" fill="none" pathLength="100" stroke-dasharray="${value} 101" stroke="url(#thermo)" stroke-width="11" stroke-linecap="round"/>
        <circle cx="${tip[0]}" cy="${tip[1]}" r="5" fill="#e2faff" stroke="#62ccff" stroke-width="3"/>`:''}
      <g class="dial-scale"><text x="23" y="163">0</text><text x="196" y="163">100</text></g>
    </svg>
    <div class="score"><strong>${available?value:'—'}</strong><small> / 100</small></div>
  </div>`
}

export function spark(rows,width=104,height=34){
  if(!rows||rows.length<2) return ''
  const vals=rows.map(v=>v.c), lo=Math.min(...vals), hi=Math.max(...vals)
  const path=vals.map((v,i)=>(i?'L':'M')+((width-4)*i/(vals.length-1)+2).toFixed(1)+' '+
    (height-3-(height-6)*(v-lo)/(hi-lo||1)).toFixed(1)).join(' ')
  return `<svg class="spark" viewBox="0 0 ${width} ${height}" aria-hidden="true" preserveAspectRatio="none">
   <path d="${path} L ${width-2} ${height} H 2 Z" fill="currentColor" fill-opacity=".08"/>
   <path d="${path}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>`
}

export function chartShell(id,title,kind='line'){
  return `<div class="chart-wrap ${kind}"><div id="${id}-info" class="chart-info" aria-live="off"></div>
    <div class="plot"><canvas id="${id}" tabindex="0" role="img" aria-label="${title}。指针、轻触或左右方向键查看明细"></canvas>
    <div id="${id}-tip" class="chart-tip" hidden></div></div></div>`
}

export function drawChart(id,config){
  const canvas=document.getElementById(id)
  const tip=document.getElementById(id+'-tip'), info=document.getElementById(id+'-info')
  if(!canvas||!config.rows?.length)return ()=>{}
  const ctx=canvas.getContext('2d')
  const {rows,kind,unit,ma=true,volume=true,benchmark='基准'}=config
  const k=kind==='candle', curve=kind==='curve'
  const intraday=rows[0].t.includes(' ')
  const dates=r=>intraday?r.t.slice(11,16):r.t.slice(5)
  const last=rows.length-1, averages=[5,10,20].map(n=>movingAverage(config.all||rows,n).slice(-rows.length))
  const colors=[ALT,ACCENT,PURPLE]
  let w,h,x0,x1,y0,y1,vy0,vy1,idx=last,hover=false
  const visibleVol=volume&&!curve&&rows.some(r=>finite(r.v)&&r.v>0)
  const maxVol=Math.max(1,...rows.map(r=>r.v||0))
  const points=rows.flatMap(r=>k?[r.h,r.l]:curve&&finite(r.benchmark)?[r.c,r.benchmark]:[r.c])
  if(k&&ma) points.push(...averages.flat().filter(finite))
  if(curve) points.push(0)
  const hi=Math.max(...points), lo=Math.min(...points), extra=(hi-lo||hi*.02||1)*.09
  const top=hi+extra, bottom=lo-extra, range=top-bottom||1
  const x=i=>x0+(x1-x0)*(k?i+.5:i)/(k?rows.length:Math.max(1,last))
  const y=v=>y0+(top-v)/range*(y1-y0)
  const axis=v=>curve?(v>0?'+':'')+price(v,1)+'%':price(v,hi>=1000?0:hi>=20?2:3)
  function line(xa,ya,xb,yb,color,lw=1,dashed=false){
    ctx.strokeStyle=color;ctx.lineWidth=lw;ctx.setLineDash(dashed?[3,4]:[])
    ctx.beginPath();ctx.moveTo(xa,ya);ctx.lineTo(xb,yb);ctx.stroke();ctx.setLineDash([])
  }
  function path(values,color,lw,fill=false,dashed=false){
    ctx.beginPath()
    let on=false
    values.forEach((v,i)=>{if(!finite(v)){on=false;return}
      if(on)ctx.lineTo(x(i),y(v));else ctx.moveTo(x(i),y(v));on=true})
    ctx.strokeStyle=color;ctx.lineWidth=lw;ctx.lineJoin='round';ctx.setLineDash(dashed?[5,4]:[]);ctx.stroke();ctx.setLineDash([])
    if(fill){
      const g=ctx.createLinearGradient(0,y0,0,y1)
      g.addColorStop(0,'rgba(72,186,255,.30)');g.addColorStop(1,'rgba(66,158,255,.008)')
      ctx.lineTo(x(last),y1);ctx.lineTo(x(0),y1);ctx.closePath();ctx.fillStyle=g;ctx.fill()
    }
  }
  function label(text,xx,yy,color=GREY,align='left'){
    ctx.fillStyle=color;ctx.textAlign=align;ctx.fillText(text,xx,yy)
  }
  function dot(xx,yy,color){
    ctx.beginPath();ctx.arc(xx,yy,5.5,0,Math.PI*2);ctx.fillStyle=color+'29';ctx.fill()
    ctx.beginPath();ctx.arc(xx,yy,3,0,Math.PI*2);ctx.fillStyle=color;ctx.fill()
  }
  function metrics(){
    const r=rows[idx]
    const field=(name,v,color='')=>`<span style="color:${color||'inherit'}">${name} <b>${v}</b></span>`
    if(k) info.innerHTML=`<b>${r.t}</b>`+(ma?[5,10,20].map((n,j)=>field('MA'+n,price(averages[j][idx]),colors[j])).join(''):'')+
      (visibleVol?field('量',compact(r.v)):'')
    else if(curve)info.innerHTML=`<b>${r.t}</b>`+field('组合',pct(r.c),ACCENT)+(finite(r.benchmark)?field(benchmark,pct(r.benchmark),ALT):'')
    else info.innerHTML=`<b>${r.t}</b>`+field(intraday?'价格':'收盘',price(r.c),ACCENT)+(visibleVol?field('量',compact(r.v)):'')
    if(!hover){tip.hidden=true;return}
    tip.hidden=false
    tip.innerHTML=`<strong>${r.t}</strong>`+(k?[['开盘',r.o],['最高',r.h],['最低',r.l],['收盘',r.c]].map(([a,b])=>field(a,price(b))).join(''):
      curve?field('资产',price(r.value/100))+field('组合',pct(r.c),ACCENT)+(finite(r.benchmark)?field(benchmark,pct(r.benchmark),ALT):''):
      field(intraday?'价格':'收盘',price(r.c)))+(visibleVol?field('成交量',compact(r.v)+' '+unit):'')
    tip.style.left=idx>last/2?'6px':'auto';tip.style.right=idx>last/2?'auto':'6px'
  }
  function paint(){
    if(!w||!h)return
    ctx.clearRect(0,0,w,h)
    ctx.font=`${w<400?10:11}px "Segoe UI",sans-serif`;ctx.textBaseline='middle'
    const divisions=y1-y0>210?5:4
    for(let i=0;i<=divisions;i++){
      const v=top-range*i/divisions,yy=align(y(v))
      line(x0,yy,x1,yy,'#273544',.85,true);label(axis(v),w-2,yy,GREY,'right')
    }
    const n=Math.min(last,w>660?6:w>395?4:3)
    for(let i=0;i<=n;i++){
      const j=Math.round(last*i/n),xx=align(x(j))
      if(i&&i!==n)line(xx,y0,xx,vy1,'#202d3d',.75,true)
      label(dates(rows[j]),xx,h-10,GREY,i===0?'left':i===n?'right':'center')
    }
    if(curve&&bottom<0&&top>0)line(x0,y(0),x1,y(0),'#56687f',1,true)
    const thick=Math.max(.65,Math.min(16,(x1-x0)/rows.length*.67))
    if(visibleVol){
      line(x0,vy0,x1,vy0,'#2a3646',.8)
      label(compact(maxVol),w-2,vy0+7,GREY,'right')
      label('0',w-2,vy1-4,GREY,'right')
      for(let i=0;i<=last;i++){
        const r=rows[i], diff=r.c-(r.o??rows[i-1]?.c??r.c)
        if(!finite(r.v))continue
        ctx.fillStyle=tone(diff)+'a8'
        ctx.fillRect(x(i)-thick/2,vy1,thick,-r.v/maxVol*(vy1-vy0-4))
      }
    }
    if(k){
      rows.forEach((r,i)=>{
        const xx=x(i), col=tone(r.c-r.o)
        line(align(xx),y(r.h),align(xx),y(r.l),col,1)
        const yy=Math.min(y(r.o),y(r.c)),height=Math.max(1,Math.abs(y(r.c)-y(r.o)))
        ctx.fillStyle=col
        ctx.fillRect(xx-thick/2,yy,thick,height)
      })
      if(ma) averages.forEach((values,i)=>path(values,colors[i],1.4))
    } else {
      path(rows.map(r=>r.c),ACCENT,1.85,true)
      if(curve&&finite(rows[0].benchmark)) path(rows.map(r=>r.benchmark),ALT,1.6,false,true)
      dot(x(last),y(rows[last].c),ACCENT)
    }
    if(hover){
      line(align(x(idx)),y0,align(x(idx)),vy1,'#9db4ca',1,true)
      line(x0,y(rows[idx].c),x1,y(rows[idx].c),'#9db4ca',1,true)
      dot(x(idx),y(rows[idx].c),'#edfbff')
    }
    metrics()
  }
  function resize(){
    const dpr=Math.min(devicePixelRatio||1,3)
    w=canvas.clientWidth;h=canvas.clientHeight
    if(w<100||h<50)return
    canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);ctx.setTransform(dpr,0,0,dpr,0,0)
    x0=3; x1=w-(w<390?51:65);y0=12;vy1=h-27
    y1=visibleVol?vy1-Math.max(48,h*.23):vy1;vy0=y1+11
    paint()
  }
  function move(e){
    const xx=e.clientX-canvas.getBoundingClientRect().left
    idx=Math.max(0,Math.min(last,Math.round((xx-x0)/(x1-x0)*(k?rows.length:last)-(k?.5:0))))
    hover=true;paint()
  }
  function leave(){hover=false;idx=last;paint()}
  canvas.onpointerdown=move;canvas.onpointermove=move
  canvas.onpointerleave=e=>{if(e.pointerType!=='touch')leave()}
  canvas.onblur=leave
  canvas.onkeydown=e=>{
    if(e.key==='Escape')leave()
    if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return
    e.preventDefault()
    idx=e.key==='Home'?0:e.key==='End'?last:Math.min(last,Math.max(0,idx+(e.key==='ArrowLeft'?-1:1)))
    hover=true;paint()
  }
  const observer=new ResizeObserver(resize);observer.observe(canvas);resize()
  return ()=>observer.disconnect()
}
