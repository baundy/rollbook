const C='aura-v6';
const F=['./','index.html','style.css','store.js','ui.js','home.js','academics.js','modules.js','system.js','cloud.js','docs.js','effects.js','app.js','firebase-config.js','manifest.webmanifest','icon-192.png','icon-512.png'];
self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(caches.open(C).then(c=>c.addAll(F)))});
// Remove Rollbook's old offline cache (this only deletes cached app files, never your records)
self.addEventListener('activate',e=>e.waitUntil(caches.delete('rollbook-v1').then(()=>self.clients.claim())));
// Network first so updates arrive; cache when offline
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET'||!e.request.url.startsWith(self.registration.scope))return;
  e.respondWith(fetch(e.request,{cache:'no-cache'}).then(r=>{if(r.ok){const x=r.clone();caches.open(C).then(c=>c.put(e.request,x))}return r}).catch(()=>caches.match(e.request)));
});

// Background alert: the push is empty, so ask the backend for the counts
self.addEventListener('push',e=>e.waitUntil((async()=>{
  let n={};
  try{
    const api=await (await (await caches.open('aura-config')).match('api')).text();
    const sub=await self.registration.pushManager.getSubscription();
    n=await (await fetch(api+'/push/latest',{method:'POST',body:JSON.stringify({endpoint:sub.endpoint})})).json();
  }catch{}
  await self.registration.showNotification(n.title||'AURA',{body:n.body||'Open AURA to check for updates.',icon:'icon-192.png',tag:'aura'});
})()));
self.addEventListener('notificationclick',e=>{e.notification.close();e.waitUntil(clients.openWindow('./?refresh'))});
