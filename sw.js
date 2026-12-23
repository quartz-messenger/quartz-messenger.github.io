const ROOT=new URL(self.registration.scope);
const PREFIX='quartz-pages-shell:'+ROOT.pathname+':';
const CACHE=PREFIX+'v1.8.0';
const SHELL=new Map(['','index.html','app.js','commerce.js','features14.js','features14.css','premium16.js','ui17.js','editor17.js','ui17.css','season18.js','season18.css','season18_send.wav','season18_receive.wav','seasons/cosmonaut-frame.svg','seasons/cosmonaut-pattern.svg','seasons/defender-frame.svg','seasons/defender-pattern.svg','seasons/fools-frame.svg','seasons/fools-pattern.svg','seasons/halloween-frame.svg','seasons/halloween-pattern.svg','seasons/knowledge-frame.svg','seasons/knowledge-pattern.svg','seasons/new-year-frame.svg','seasons/new-year-pattern.svg','seasons/spring-frame.svg','seasons/spring-pattern.svg','seasons/summer-frame.svg','seasons/summer-pattern.svg','seasons/valentine-frame.svg','seasons/valentine-pattern.svg','seasons/victory-frame.svg','seasons/victory-pattern.svg','currency-64.png','effects/celebration-confetti.png','effects/celebration-fireworks.png','effects/celebration-stars.png','effects/cosmos-comets.png','effects/cosmos-constellations.png','effects/cosmos-glow.png','effects/effects.json','effects/love-hearts.png','effects/love-petals.png','effects/love-sparks.png','effects/magic-crystals.png','effects/magic-fireflies.png','effects/magic-runes.png','frames/cosmos.png','frames/crystal.png','frames/gold.png','frames/moon.png','frames/neon.png','stickers/cat/cat-01.png','stickers/cat/cat-02.png','stickers/cat/cat-03.png','stickers/cat/cat-04.png','stickers/cat/cat-05.png','stickers/cat/cat-06.png','stickers/cat/cat-07.png','stickers/cat/cat-08.png','stickers/cat/cat-09.png','stickers/cat/cat-10.png','stickers/cat/cat-11.png','stickers/cat/cat-12.png','stickers/emotions/emotions-01.png','stickers/emotions/emotions-02.png','stickers/emotions/emotions-03.png','stickers/emotions/emotions-04.png','stickers/emotions/emotions-05.png','stickers/emotions/emotions-06.png','stickers/emotions/emotions-07.png','stickers/emotions/emotions-08.png','stickers/emotions/emotions-09.png','stickers/emotions/emotions-10.png','stickers/emotions/emotions-11.png','stickers/emotions/emotions-12.png','stickers/fox/fox-01.png','stickers/fox/fox-02.png','stickers/fox/fox-03.png','stickers/fox/fox-04.png','stickers/fox/fox-05.png','stickers/fox/fox-06.png','stickers/fox/fox-07.png','stickers/fox/fox-08.png','stickers/fox/fox-09.png','stickers/fox/fox-10.png','stickers/fox/fox-11.png','stickers/fox/fox-12.png','stickers/memes/memes-01.png','stickers/memes/memes-02.png','stickers/memes/memes-03.png','stickers/memes/memes-04.png','stickers/memes/memes-05.png','stickers/memes/memes-06.png','stickers/memes/memes-07.png','stickers/memes/memes-08.png','stickers/memes/memes-09.png','stickers/memes/memes-10.png','stickers/memes/memes-11.png','stickers/memes/memes-12.png','stickers/packs.json','stickers/hello.png','stickers/love.png','stickers/laugh.png','stickers/cry.png','stickers/angry.png','stickers/surprise.png','stickers/sleep.png','stickers/cool.png','stickers/yes.png','stickers/no.png','stickers/thanks.png','stickers/party.png','stickers/pack.json','drafts.js','shared.js','update.js','session.js','parity.js','push.js','style.css','media.js','media-ui.js','media.css','offline.js','offline-durable.js','offline-ui.js','offline.css','manifest.webmanifest','icon-192.png','icon-512.png','quartz_send.wav','quartz_receive.wav','quartz_warning.wav'].map(p=>{const url=new URL(p,ROOT).href;return [url,url]}));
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
