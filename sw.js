// One installation per site path. No price requests or device records enter this cache.
const root=new URL('./',self.registration.scope)
const cacheName='jianwei:static:'+root.pathname+':preset-5'
const files=['./','index.html','main.js','domain.js','charts.js','quotes.js','providers.js','watch.js','default-list.js','watch-ui.js','theme.css','watch.css',
  'manifest.webmanifest','mark.svg','icon-192.png','icon-512.png','apple-touch-icon.png']
const allowed=new Set(files.map(name=>new URL(name,root).href))
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const cache=await caches.open(cacheName)
  await cache.addAll([...allowed].map(url=>new Request(url,{
    cache:'reload',mode:'same-origin',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer'
  })))
  await self.skipWaiting()
})()))
// Leave older offline versions and sibling applications untouched.
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()))
self.addEventListener('fetch',event=>{
  const req=event.request
  if(req.method!=='GET')return
  const url=new URL(req.url)
  if(url.origin!==root.origin||!url.pathname.startsWith(root.pathname))return
  url.search='';url.hash=''
  if(!allowed.has(url.href))return
  event.respondWith((async()=>{
    const match=await (await caches.open(cacheName)).match(url.href)
    if(match)return match
    return fetch(req)
  })())
})
