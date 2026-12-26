// Keeps the game on the phone, so it opens without internet. Pictures come from the phone; code is refreshed in the background.
const NAME='quiet-bonsai-1';
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('quiet-bonsai-')&&x!==NAME).map(x=>caches.delete(x)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{ const u=new URL(e.request.url); if(e.request.method!=='GET'||u.origin!==location.origin) return;
  e.respondWith((async()=>{ const c=await caches.open(NAME), had=await c.match(e.request,{ignoreSearch:true}); const net=()=>fetch(e.request).then(r=>{ if(r.ok&&r.status===200) c.put(e.request,r.clone()); return r; });
    if(had){ if(!/\/assets\//.test(u.pathname)) e.waitUntil(net().catch(()=>{})); return had; } return net(); })()); });
