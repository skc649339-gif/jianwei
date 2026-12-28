// Install a verified immutable shell. Only this app's allowlist may be served offline.
const root=new URL('./',self.registration.scope)
const cacheName='jianwei:static:'+root.pathname+':daily-ce5b500e73af'
const assets={
  "apple-touch-icon.png": "eebe0c490ee6f588f0535b4badf6732bc5d74abc9b54d8fd583de6e4fd6e49d3",
  "assets/daily-ce5b500e73af/charts.js": "a28044ee4a5cf8a59eef2951a0750ba870ef75e75ca977f451d6b9a2a966ac3c",
  "assets/daily-ce5b500e73af/daily-view.js": "fbbd6a2ab4acf2acb6cd8dedb5676c804ff86470f32ff2ddc19207a7b6fd1abd",
  "assets/daily-ce5b500e73af/daily.css": "8af42f6c28cbfb2baf47cc3cbfd471775240421d7f5b65519790ab48ea64bb09",
  "assets/daily-ce5b500e73af/daily.js": "b93463a7d1995c84128e2692ae2590f2f2607dcc1cd9ff848dd75eb9af80623a",
  "assets/daily-ce5b500e73af/domain.js": "596d9b666c11b1ea252f015432db5b761f88547e749ce34cc2188c4db1e140d6",
  "assets/daily-ce5b500e73af/main.js": "67bcf1952dad86669ffbd99afcc8679ca6531dc8db2150fb050c4f2317b04225",
  "assets/daily-ce5b500e73af/providers.js": "2a18e51581675c3dd0c9c88eec3fdad9b58687b7363f6f02c1081541dd875c10",
  "assets/daily-ce5b500e73af/quotes.js": "6215a400ac0dda539d938d196abfc5a4579b22b9b0abbb29e6296b527a576773",
  "assets/daily-ce5b500e73af/shell.txt": "0a5935c4811f1870c121e6c4121527b472e632ad0a1910eb6195abf91e5a3be4",
  "assets/daily-ce5b500e73af/theme.css": "525ffa0b5a0239cb70083e940fe1dd49954d8180de594fc7009f0e50149d17ba",
  "assets/daily-ce5b500e73af/trading-days.js": "71a43ebfdb2bfc6501d98f99b07b9283fe68521873859f0bde3b49e39423d3f5",
  "assets/daily-ce5b500e73af/watch-ui.js": "ca5c0f486f17090a089ec2b73a88270b49416cb1bd25346fcd09669d5febec32",
  "assets/daily-ce5b500e73af/watch.css": "44281fc10d932962c214e28a7398f9e1e5555335b9e89b372eadbd4c3ca7a2f6",
  "assets/daily-ce5b500e73af/watch.js": "861bf466c711d21925bbee3802b4c20a77eec05a003dcf5793ddb3f894ef7f96",
  "default-list.js": "421078fa4731f64416087daa43ff0f4c57de1dc8960a4866b82c1fe069690a34",
  "icon-192.png": "2794f476fd6d16c5f374ec0350a3c59a3ad1592b0eb44f494e2bb3a4a603170d",
  "icon-512.png": "1b7facae60da9375d8d955cc2441b095148c8f3909a6ff92eab4247e7c50f3ed",
  "manifest.webmanifest": "6c39ed33e19725cf3eb3cad88db813d1fe2b7e2086dce05e487e71069fe96251",
  "mark.svg": "54e6fde4d2acf2a268aba427c85224b6e5a186b603ff3d42ba6408c80e6c0d63"
}
const entry='assets/daily-ce5b500e73af/shell.txt'
const url=name=>new URL(name,root).href
const entries=new Set([url('./'),url('index.html')])
const allowed=new Set([...entries,...Object.keys(assets).filter(name=>name!==entry).map(url)])
async function verified(name){
  const response=await fetch(url(name),{cache:'reload',mode:'same-origin',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer'})
  if(!response.ok||response.redirected)throw Error('离线资源暂未就绪')
  const body=await response.clone().arrayBuffer()
  const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',body))
  if(Array.from(hash,x=>x.toString(16).padStart(2,'0')).join('')!==assets[name])throw Error('页面版本尚未同步')
  return {name,response,body}
}
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const work=Object.keys(assets)
  const ready=[]
  async function load(){
    while(work.length)ready.push(await verified(work.shift()))
  }
  await Promise.all([load(),load(),load(),load()])
  const local=await caches.open(cacheName)
  for(const {name,response,body} of ready){
    if(name===entry){
      for(const dest of entries)await local.put(dest,new Response(body.slice(0),{
        headers:{'Content-Type':'text/html; charset=utf-8','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'}
      }))
    }else await local.put(url(name),response)
  }
  await self.skipWaiting()
})()))
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()))
self.addEventListener('fetch',event=>{
  const req=event.request
  if(req.method!=='GET')return
  const target=new URL(req.url)
  if(target.origin!==root.origin||!target.pathname.startsWith(root.pathname))return
  target.search='';target.hash=''
  if(!allowed.has(target.href))return
  event.respondWith((async()=>{
    const hit=await (await caches.open(cacheName)).match(target.href)
    return hit||fetch(req)
  })())
})
