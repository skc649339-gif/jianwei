// Install a verified immutable shell. Only this app's allowlist may be served offline.
const root=new URL('./',self.registration.scope)
const cacheName='jianwei:static:'+root.pathname+':r7-e473e971eb6e'
const assets={
  "apple-touch-icon.png": "eebe0c490ee6f588f0535b4badf6732bc5d74abc9b54d8fd583de6e4fd6e49d3",
  "assets/r7-e473e971eb6e/ai-secure.js": "f490e9f1e8ac8b4356107a6df54ee35635bf35ccf463696ba6f029dbef95ef77",
  "assets/r7-e473e971eb6e/ai-ui.js": "3b40dc3772bbf6b8805d701c0f2c1d1ebc085013e4903c86405206389d7d0e4f",
  "assets/r7-e473e971eb6e/ai.css": "b85d0233e233ab6f22194bcf769add20006fd907c7b66cea6758a1a9445710ed",
  "assets/r7-e473e971eb6e/ai.js": "b2c29dbd0ba1697402beaf4ed229c9dbd572e619bc77e136d3eaff56924c5b57",
  "assets/r7-e473e971eb6e/charts.js": "a28044ee4a5cf8a59eef2951a0750ba870ef75e75ca977f451d6b9a2a966ac3c",
  "assets/r7-e473e971eb6e/daily-view.js": "fbbd6a2ab4acf2acb6cd8dedb5676c804ff86470f32ff2ddc19207a7b6fd1abd",
  "assets/r7-e473e971eb6e/daily.css": "8af42f6c28cbfb2baf47cc3cbfd471775240421d7f5b65519790ab48ea64bb09",
  "assets/r7-e473e971eb6e/daily.js": "b93463a7d1995c84128e2692ae2590f2f2607dcc1cd9ff848dd75eb9af80623a",
  "assets/r7-e473e971eb6e/domain.js": "596d9b666c11b1ea252f015432db5b761f88547e749ce34cc2188c4db1e140d6",
  "assets/r7-e473e971eb6e/main.js": "db25181f7be38c9cb8049a9e5409c5d40c4828f090e16e719d175f0c0a305da5",
  "assets/r7-e473e971eb6e/providers.js": "2a18e51581675c3dd0c9c88eec3fdad9b58687b7363f6f02c1081541dd875c10",
  "assets/r7-e473e971eb6e/quotes.js": "f88e76ac33f39371171c2e2b0532c0339f0b967a1387a394bb768b1c9f4d3089",
  "assets/r7-e473e971eb6e/shell.txt": "6cf791ea4a103ebed05e8b7e31dc906801dc05fd8dd49b309b0f775088a18986",
  "assets/r7-e473e971eb6e/snapshot.js": "4b465ac3486517e438e43d6e546dc2fb4b000c52ad2b71bbc217cc371c47eacb",
  "assets/r7-e473e971eb6e/theme.css": "525ffa0b5a0239cb70083e940fe1dd49954d8180de594fc7009f0e50149d17ba",
  "assets/r7-e473e971eb6e/trading-days.js": "71a43ebfdb2bfc6501d98f99b07b9283fe68521873859f0bde3b49e39423d3f5",
  "assets/r7-e473e971eb6e/watch-ui.js": "04d07d2266d96d7da3cd400df36b29bb25bbe365b21937f4ce1e34ecc892728e",
  "assets/r7-e473e971eb6e/watch.css": "44281fc10d932962c214e28a7398f9e1e5555335b9e89b372eadbd4c3ca7a2f6",
  "assets/r7-e473e971eb6e/watch.js": "861bf466c711d21925bbee3802b4c20a77eec05a003dcf5793ddb3f894ef7f96",
  "default-list.js": "421078fa4731f64416087daa43ff0f4c57de1dc8960a4866b82c1fe069690a34",
  "icon-192.png": "2794f476fd6d16c5f374ec0350a3c59a3ad1592b0eb44f494e2bb3a4a603170d",
  "icon-512.png": "1b7facae60da9375d8d955cc2441b095148c8f3909a6ff92eab4247e7c50f3ed",
  "manifest.webmanifest": "6c39ed33e19725cf3eb3cad88db813d1fe2b7e2086dce05e487e71069fe96251",
  "mark.svg": "54e6fde4d2acf2a268aba427c85224b6e5a186b603ff3d42ba6408c80e6c0d63"
}
const entry='assets/r7-e473e971eb6e/shell.txt'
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
