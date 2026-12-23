const ROOT=new URL(self.registration.scope);
const PREFIX='quartz-pages-shell:'+ROOT.pathname+':';
const CACHE=PREFIX+'v1.5.1';
const SHELL=new Map(['','index.html','app.js','commerce.js','features14.js','features14.css','stickers/hello.png','stickers/love.png','stickers/laugh.png','stickers/cry.png','stickers/angry.png','stickers/surprise.png','stickers/sleep.png','stickers/cool.png','stickers/yes.png','stickers/no.png','stickers/thanks.png','stickers/party.png','stickers/pack.json','drafts.js','shared.js','update.js','session.js','parity.js','push.js','style.css','media.js','media-ui.js','media.css','offline.js','offline-durable.js','offline-ui.js','offline.css','manifest.webmanifest','icon-192.png','icon-512.png','quartz_send.wav','quartz_receive.wav','quartz_warning.wav'].map(p=>{const url=new URL(p,ROOT).href;return [url,url]}));
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(async c=>{for(const url of SHELL.keys())await c.add(new Request(url,{cache:'reload',credentials:'omit'}))})));
self.addEventListener('message',e=>{if(e.data?.type==='QUARTZ_APPLY_UPDATE'&&e.source?.url?.startsWith(ROOT.href))e.waitUntil(self.skipWaiting())});
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith(PREFIX)&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
 const u=new URL(e.request.url);
 if(e.request.method!=='GET'||u.origin!==ROOT.origin||!SHELL.has(u.href))return;
 e.respondWith((async()=>{const cache=await caches.open(CACHE);return await cache.match(u.href)||await fetch(e.request).catch(()=>Response.error())})());
});
// Append to the Pages service worker (not a separate network import).
self.addEventListener('push',event=>{
 event.waitUntil((async()=>{
  let payload={};try{payload=event.data?.json()??{}}catch{}
  const visible=(s,max,fallback)=>typeof s==='string'&&s.trim()?Array.from(s).slice(0,max).join(''):fallback;
  const title=visible(payload.title,120,'Кварц'),body=visible(payload.body,180,'Новое сообщение');
  const tag=typeof payload.tag==='string'&&/^quartz-[0-9a-f]{20}$/.test(payload.tag)?payload.tag:'quartz-general';
  await self.registration.showNotification(title,{body,tag,icon:new URL('icon-192.png',self.registration.scope).href,data:{type:'quartz-chat'}});
 })());
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();
 event.waitUntil((async()=>{
  const root=self.registration.scope,clients=await self.clients.matchAll({type:'window',includeUncontrolled:false});
  // Navigate only to this installed PWA's fixed root, never trust URLs from payload.
  const existing=clients.find(c=>c.url.startsWith(root));
  if(existing){await existing.focus();existing.postMessage({type:'QUARTZ_FOCUS_LATEST'});return}
  await self.clients.openWindow(root);
 })());
});
