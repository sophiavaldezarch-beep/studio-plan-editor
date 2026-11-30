// Offline: keep the app files on the device. Your drawings live in IndexedDB and are never touched by this file.
const V='studio-v17';
const FILES=['./','./index.html','./editor.html','./editor-shim.js','./sync.js','./condense.js','./manifest.webmanifest','./icon-192.png','./icon-512.png',
 'https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js','https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/controls/OrbitControls.js'];
self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(caches.open(V).then(c=>Promise.all(FILES.map(f=>c.add(new Request(f,{mode:f.startsWith('http')?'no-cors':'same-origin',cache:f.startsWith('http')?'default':'reload'})).catch(()=>{})))))});
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==V).map(x=>caches.delete(x)))).then(()=>self.clients.claim())));
// App pages: try the network first so updates arrive, fall back to the saved copy offline. Libraries and fonts: saved copy first.
self.addEventListener('fetch',e=>{const r=e.request;if(r.method!=='GET')return;const u=new URL(r.url);if(u.hostname==='api.github.com')return;const same=u.origin===location.origin;
  const keep=res=>{if(res&&(res.ok||res.type==='opaque')){const cp=res.clone();caches.open(V).then(c=>c.put(r,cp))}return res};
  if(same)e.respondWith(fetch(r,{cache:'no-cache'}).then(keep).catch(()=>caches.match(r,{ignoreSearch:true}).then(x=>x||caches.match('./index.html'))));
  else e.respondWith(caches.match(r).then(x=>x||fetch(r).then(keep)));
});
