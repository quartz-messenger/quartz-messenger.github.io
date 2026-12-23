'use strict';
// Browser-specific UI helpers. Private photos, local aliases and old history remain in RAM.
const quartzPalettes=[['system','Системный'],['iris','Ирис'],['ocean','Океан'],['pine','Хвоя'],['coral','Коралл'],['amber','Янтарь'],['mint','Мята'],['sky','Лазурь'],['plum','Слива'],['orchid','Орхидея'],['copper','Медь'],['olive','Олива'],['graphite','Графит']];
const profileColors=['iris','ocean','pine','coral'];
const aliases=new Map();
let selectedPeers=new Set(),lastChatIndex=null,olderMessages=[],historyCursor=null,historyDone=false,lastHistory=null,typingTime=0,wallVersion=null,wallRequest=false,wallImage=null;
let globalFilters={kind:'any'},globalSearchSerial=0;
function storageRead(key,fallback){try{return localStorage.getItem('qrtx-quartz-web:'+key)??fallback}catch{return fallback}}
function storageWrite(key,value){try{localStorage.setItem('qrtx-quartz-web:'+key,value)}catch{}}
function applyAppearance(){
 const color='coral';
 const mode=storageRead('mode','auto');
 document.documentElement.dataset.color=quartzPalettes.some(x=>x[0]===color)?color:'coral';
 document.documentElement.dataset.mode=['light','dark','auto'].includes(mode)?mode:'auto';
}
function selectField(items,value){
 const f=E('select');for(const [v,label] of items){const o=E('option','',label);o.value=v;f.append(o)}f.value=value;return f;
}
function toggleSwitch(label,selected,change){
 const f=E('input');f.type='checkbox';f.checked=selected;f.addEventListener('change',()=>change(f.checked));return append(E('label','switch-row'),E('span','',label),f);
}
function isVerified(p){return p?.verified===true||p?.officialSupport===true}
function trustedDisplayName(p,fallback){const text=String(p?.displayName||fallback||p?.nick||'');return p?.officialSupport===true?text.replace(/\s+✓\s*$/u,''):text}
function verifiedName(el,text,p){
 el.replaceChildren(document.createTextNode(text));
 if(isVerified(p)){const badge=E('span','verified-mark','✓');badge.setAttribute('role','img');badge.setAttribute('aria-label','Подтверждённый профиль');badge.title='Подтверждённый профиль';el.append(badge)}
 const premium=QuartzCommerce.badge(p);if(premium)el.append(premium);const ultra=QuartzCommerce.ultraBadge(p);if(ultra)el.append(ultra);
 return el;
}
function profileAvatar(p){
 const a=avatar(p?.displayName||p?.nick||'?');
 if(p?.avatarBase64&&/^[A-Za-z0-9+/]+={0,2}$/.test(p.avatarBase64)&&p.avatarBase64.length<=132000){
  const img=E('img');img.alt='';img.src='data:image/jpeg;base64,'+p.avatarBase64;a.replaceChildren(img);
 }
 return QuartzPremium16.applyFrame(a,p);
}
async function jpgImage(file,maxSide,maxBytes,square=false){
 if(!file?.size||file.size>30*1024*1024)throw Error('Выбери изображение до 30 МБ');
 const image=new Image(),url=URL.createObjectURL(file);
 try{
  image.src=url;await image.decode();
  if(!image.naturalWidth||!image.naturalHeight||image.naturalWidth*image.naturalHeight>50000000)throw Error('Слишком большое изображение');
  let sw=image.naturalWidth,sh=image.naturalHeight,sx=0,sy=0;
  if(square){const side=Math.min(sw,sh);sx=(sw-side)/2;sy=(sh-side)/2;sw=sh=side}
  const factor=Math.min(1,maxSide/Math.max(sw,sh)),c=E('canvas');c.width=Math.max(1,Math.round(sw*factor));c.height=Math.max(1,Math.round(sh*factor));
  const ctx=c.getContext('2d',{alpha:false});ctx.fillStyle='#eee';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(image,sx,sy,sw,sh,0,0,c.width,c.height);
  for(const q of [.9,.78,.62,.48,.32,.2]){
   const encoded=c.toDataURL('image/jpeg',q).split(',')[1];if(encoded&&atob(encoded).length<=maxBytes)return encoded;
  }
  throw Error('Не удалось сжать изображение');
 }finally{URL.revokeObjectURL(url)}
}
function tintClass(p){return 'profile-card'+(profileColors.includes(p?.profileColor)?' profile-'+p.profileColor:'')}
function profileHero(p,avatarNode=profileAvatar(p)){return append(E('div','q-profile-hero'),E('div','q-profile-pattern'),avatarNode)}
function applyProfileStyle(card,p){
 clearTimeout(card._qStyleExpiry);card.className='card '+tintClass(p);
 const hero=card.querySelector('.q-profile-hero'),pattern=hero?.querySelector('.q-profile-pattern'),d=p.commerceProfile;
 card.style.removeProperty('--q-profile-color');card.style.removeProperty('--q-profile-oncolor');
 if(pattern)pattern.replaceChildren();hero?.classList.remove('q-pattern-on');
 if(!QuartzCommerce.premiumActive(d))return;
 const c=d.profileStyleColor;
 if(typeof c==='string'&&/^#[0-9a-f]{6}$/i.test(c)){
  const [r,g,b]=c.slice(1).match(/../g).map(x=>parseInt(x,16));card.classList.add('q-profile-custom');card.style.setProperty('--q-profile-color',c);card.style.setProperty('--q-profile-oncolor',r*.299+g*.587+b*.114>155?'#151218':'#fff');
 }
 if(pattern&&QuartzCommerce.singleEmoji(d.profilePattern)){
  pattern.setAttribute('aria-hidden','true');for(let i=0;i<12;i++)pattern.append(E('span','',d.profilePattern));hero.classList.add('q-pattern-on');
 }else hero?.classList.remove('q-pattern-on');
 if(d.premiumUntil&&!d.premiumLifetime){const delay=Number(d.premiumUntil)-Date.now();if(delay>0&&delay<2147483000){
   clearTimeout(card._qStyleExpiry);card._qStyleExpiry=setTimeout(()=>{if(card.isConnected)applyProfileStyle(card,{...p,commerceProfile:{...d,premium:false}})},delay+100)
 }}
}
function profileEditor(p){
 const f=field('Имя','text',p.displayName||'');f.maxLength=48;
 const color=selectField([['','По теме'],...quartzPalettes.filter(x=>profileColors.includes(x[0]))],p.profileColor||'');
 let nextAvatar=p.avatarBase64??null,changed=false,colorChanged=false;
 const preview=profileAvatar(p),file=E('input'),hero=profileHero(p,preview);file.type='file';file.accept='image/*';file.hidden=true;
 file.addEventListener('change',async()=>{try{if(file.files?.[0]){nextAvatar=await jpgImage(file.files[0],256,96*1024,true);changed=true;preview.replaceChildren(...profileAvatar({...p,avatarBase64:nextAvatar}).childNodes);}}catch(e){fail(e)}finally{file.value=''}});
 const card=append(E('div','card '+tintClass(p)),hero,verifiedName(E('strong'),trustedDisplayName(p,p.nick),p),E('small','','@'+p.nick),f,color,file,button('Выбрать аватар',()=>file.click(),'pill'),button('Убрать аватар',()=>{nextAvatar=null;changed=true;preview.textContent=Array.from(f.value||p.nick)[0].toUpperCase()}),button('Сохранить',async()=>{const r=await api('profile/update',{displayName:f.value,...(colorChanged?{profileColor:color.value||null}:{}),...(changed?{avatarBase64:nextAvatar}:{})});await QuartzCommerce.load(true).catch(()=>null);renderProfile(r);notify('Профиль обновлён')},'primary'));
 color.addEventListener('change',()=>{colorChanged=true;p.profileColor=color.value||null;p.commerceProfile={...p.commerceProfile,profileStyleColor:null};applyProfileStyle(card,p)});
 const decorate=(data)=>{if(!card.isConnected)return;p.commerceProfile=data;if(data?.profileStyleColor)colorChanged=false;applyProfileStyle(card,p)};
 if(QuartzCommerce.premiumActive(p.commerceProfile)){
  const tools=append(E('div','q-profile-style-controls'),button('Цвет профиля · Premium',()=>QuartzCommerce.profileStyleDialog('color',decorate),'pill'),button('Узор профиля · Premium',()=>QuartzCommerce.profileStyleDialog('pattern',decorate),'pill'));card.insertBefore(tools,file)
 }
 applyProfileStyle(card,p);return card;
}
function aliasFor(n,fallback){return aliases.get(n)||fallback||n}
async function peerProfile(t,lowerTab="gifts"){
 if(t.type==='room'){const p=t;dialog(p.title||p.nick,E('p','','@'+p.nick),E('p','',p.description||''),E('p','',(p.posting==='owner'?'Канал':'Группа')+' · @'+(p.owner||'')),button('Участники',async()=>{const r=await api('rooms/participants',{nick:t.nick});dialog('Участники',...r.participants.map(x=>row(x.displayName||x.nick,'@'+x.nick+' · '+(x.role==='owner'?'Владелец':'Участник'),()=>peerProfile({type:'direct',nick:x.nick}))))}));return}
 if(t.type==='saved')return;
 const epoch=serial,p=await api('profile/get',{nick:t.nick});
 if(serial!==epoch)return;
 const data=await QuartzCommerce.peer(t.nick).catch(()=>p.commerceProfile??null);if(serial!==epoch)return;p.commerceProfile=data;const shown=aliasFor(t.nick,trustedDisplayName(p,p.nick)),a=field('Имя только у меня','text',aliases.get(t.nick)||'');
 const card=append(E('div','card '+tintClass(p)),profileHero(p),verifiedName(E('strong'),shown,p),E('small','','@'+p.nick),E('small','',lastSeenCaption(p.peerState)),data?QuartzCommerce.profileStats(data):null,a,button('Сохранить локальное имя',async()=>{if(a.value.trim())aliases.set(t.nick,a.value.trim().slice(0,48));else aliases.delete(t.nick);if(target?.nick===t.nick){p.commerceProfile??=await QuartzCommerce.peer(t.nick).catch(()=>null);if(serial!==epoch||target?.nick!==t.nick)return;target.title=aliasFor(t.nick,trustedDisplayName(p,p.nick));const h=root.querySelector('header .title');if(h)verifiedName(h,target.title,p)}const stored=await localAliases.save();closeModal();notify(stored?'Имя изменено только у тебя':'Имя изменено до закрытия приложения')},'primary'));applyProfileStyle(card,p);dialog('Профиль',card);
 if(t.type==='direct'){modal.insertBefore(QuartzCommerce.showcasePanel(data,false,t),modal.lastElementChild);modal.insertBefore(QuartzCommerce.profileLower(data,false,t,lowerTab),modal.lastElementChild)}
}
function lastSeenCaption(p){if(!p)return '';if(p.online)return 'В сети';return p.lastSeen?'Был(а) '+new Intl.DateTimeFormat('ru-RU',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}).format(p.lastSeen):'Нет данных о последнем визите'}
async function decorateChat(t){
 if(t.type!=='direct')return;
 const epoch=serial;
 try{const p=await api('profile/get',{nick:t.nick});if(serial!==epoch||target?.nick!==t.nick)return;p.commerceProfile??=await QuartzCommerce.peer(t.nick).catch(()=>null);if(serial!==epoch||target?.nick!==t.nick)return;target.title=aliasFor(t.nick,trustedDisplayName(p,p.nick));const h=root.querySelector('header .title'),a=root.querySelector('header .avatar');if(h)verifiedName(h,target.title,p);if(a){a.replaceChildren(...profileAvatar(p).childNodes);QuartzPremium16.applyFrame(a,p)}}catch(e){if(e.name==='AbortError')return}
}
function startRoomView(){olderMessages=[];historyCursor=null;historyDone=false;lastHistory=null;wallVersion=null;wallRequest=false;wallImage=null;typingTime=0}
function resetParity(){localAliases.clear();selectedPeers.clear();lastChatIndex=null;globalFilters={kind:'any'};globalSearchSerial++;startRoomView()}
function showWallpaper(base64){
 const el=document.getElementById('chat-wallpaper');if(!el)return;
 if(base64&&/^[A-Za-z0-9+/]+={0,2}$/.test(base64)&&base64.length<700000){el.src='data:image/jpeg;base64,'+base64;el.hidden=false}else{el.removeAttribute('src');el.hidden=true}
}
async function refreshWallpaper(version){
 if(target?.type!=='direct'||wallRequest||wallVersion===version)return;
 const t=target,epoch=serial;wallRequest=true;
 try{const r=await api('dialog/wallpaper/get',{nick:t.nick,quality:'hd'});if(serial===epoch){wallVersion=r.wallpaperVersion;wallImage=r.wallpaper?.imageBase64??null;showWallpaper(wallImage)}}catch(e){if(serial===epoch&&wallVersion===null)wallVersion=version;}finally{if(serial===epoch)wallRequest=false}
}
function wallpaperPicker(t){
 const file=E('input');file.type='file';file.accept='image/*';
 const hint=E('p','','Обои будут общими для этого личного чата.');
 const apply=async payload=>{const epoch=serial;const r=await api('dialog/wallpaper/set',{nick:t.nick,...payload});if(epoch!==serial)return;wallVersion=null;closeModal();await refreshWallpaper(r.wallpaperVersion);notify('Обои обновлены')};
 dialog('Обои чата',hint,file,button('Установить',async()=>{const f=file.files?.[0];if(!f)throw Error('Выбери изображение');await apply({quality:'hd',imageBase64:await jpgImage(f,1440,480*1024),legacyImageBase64:await jpgImage(f,512,24*1024)})},'primary'),button('Убрать обои',()=>apply({imageBase64:null})));
}
const tlds=new Set('com org net ru xn--p1ai io me dev app online site info co uk edu gov mil int biz ai xyz tech cloud su de fr it es fi ca us au nl ch jp cn in tv cc ly store shop pro museum academy media social travel world news network today blog name mobi tel jobs cat eu be se no dk pl cz sk at nz br za tr gr pt ie by kz ua maps'.split(' '));
function quartzUrl(raw){
 let s=raw.replace(/^[\("'`\[<{«‹“‘]+/u,'').replace(/[`"'»›”’>.,;!?:]+$/u,'');
 for(const [a,b] of [['(',')'],['[',']'],['{','}']])while(s.endsWith(b)&&s.split(b).length>s.split(a).length)s=s.slice(0,-1);
 if(!s||s.length>400||/[\\\p{Cc}\p{Cf}<>]/u.test(s)||/%(?![\da-f]{2})/i.test(s))return null;
 const explicit=/^https?:\/\//i.test(s);const value=explicit?s:'https://'+s;
 try{const u=new URL(value);if(!['http:','https:'].includes(u.protocol)||u.username||u.password||!u.hostname)return null;
  const host=u.hostname.replace(/\.$/,'').toLowerCase();if(!explicit&&(!host.includes('.')||!tlds.has(host.split('.').at(-1))||s.includes('@')))return null;
  return {text:s,url:u.href}
 }catch{return null}
}
function richBody(body){
 const el=E('div','body-text');
 for(const word of String(body??'').split(/(\s+)/u)){const l=quartzUrl(word);if(!l){el.append(document.createTextNode(word));continue}const i=word.indexOf(l.text);el.append(document.createTextNode(word.slice(0,i)));const a=E('a','',l.text);a.href=l.url;a.target='_blank';a.rel='noopener noreferrer';el.append(a,document.createTextNode(word.slice(i+l.text.length)))}
 return el;
}
function scrollToId(id){const hit=document.querySelector('[data-id="'+Number(id)+'"]');if(!hit)return false;hit.scrollIntoView({block:'center',behavior:'smooth'});hit.classList.add('highlight');setTimeout(()=>hit.classList.remove('highlight'),1300);return true}
async function retrieveOlder(){
 if(!target||historyDone||!lastHistory)return;
 const t=target,epoch=serial,list=document.getElementById('messages');const oldHeight=list.scrollHeight,oldTop=list.scrollTop;
 const oldest=historyCursor??lastHistory.items?.at(-1)?.id;if(!oldest){historyDone=true;return}
 const r=t.type==='room'?await api('rooms/history',{nick:t.nick,beforeId:oldest}):await api('history/search',{...chatScope(),query:'',filter:'all',cursor:oldest});
 if(serial!==epoch)return;
 const unique=new Map(olderMessages.map(x=>[x.id,x]));
 for(const m of r.items??[])unique.set(m.id,m);
 olderMessages=[...unique.values()].sort((a,b)=>b.id-a.id);historyCursor=t.type==='room'?r.nextBeforeId:r.nextCursor;historyDone=!historyCursor;
 renderMessages(lastHistory);
 list.scrollTop=oldTop+Math.max(0,list.scrollHeight-oldHeight);
}
function mergeHistory(r){
 lastHistory=r;const unique=new Map(olderMessages.map(x=>[x.id,x]));
 for(const m of r.items??[])unique.set(m.id,m);
 return [...unique.values()].sort((a,b)=>b.id-a.id)
}
async function jumpHistory(id){
 if(scrollToId(id))return;for(let i=0;i<5&&!historyDone;i++){await retrieveOlder();if(scrollToId(id))return}notify('Пока не удалось загрузить исходное сообщение')
}
function onChatScroll(){
 const list=document.getElementById('messages'),btn=document.getElementById('jump-bottom');if(!list||!btn)return;
 const near=list.scrollHeight-list.scrollTop-list.clientHeight<80;btn.hidden=near;
 if(near&&lastHistory&&target&&!target.highlight&&target.type!=='saved'){
  const incoming=lastHistory.items.find(x=>x.sender!==me);
  if(incoming?.id>lastRead&&(target.type!=='room'||target.joined)){lastRead=incoming.id;api(target.type==='room'?'rooms/read':'read',{nick:target.nick,upToId:incoming.id}).catch(()=>{lastRead=0})}
 }
}
function typingOnInput(){if(target?.type!=='direct'||Date.now()-typingTime<3500)return;typingTime=Date.now();if(document.getElementById('compose')?.value.trim())api('dialog/activity',{nick:target.nick,activity:'typing'}).catch(()=>{})}
function historySearch(t,archiveMode=false){
 const query=field('Поиск в чате'),kind=selectField(archiveMode?[['all','Все'],['audio','Голосовые и кружки'],['photo','Фото и видео'],['links','Ссылки'],['file','Файлы']]:[['all','Все'],['photo','Фото и видео'],['file','Файлы'],['links','Ссылки']],'all');
 const sender=field('@Автор (необязательно)'),after=field('От','date'),before=field('До','date'),out=E('div','search-results');
 let cursor=null,more=false,busySearch=false,epoch=serial;
 const page=async(reset=true)=>{
  if(busySearch||serial!==epoch)return;busySearch=true;
  try{if(reset){cursor=null;out.replaceChildren();more=false}
   const floor=after.value?new Date(after.value+'T00:00:00').getTime():null,ceil=before.value?new Date(before.value+'T00:00:00').getTime()+86400000:null;
   if(floor!==null&&ceil!==null&&floor>=ceil)throw Error('Проверь даты');
   const args={...chatScope(),query:query.value.trim().slice(0,80),filter:kind.value==='audio'?'all':kind.value,...(floor?{after:floor}:{}),...(ceil?{before:ceil}:{}),...(cursor?{cursor}:{})};
   const r=t.type==='room'?await api('rooms/history',{nick:t.nick,...(cursor?{beforeId:cursor}:{})}):await api('history/search',args);
   if(serial!==epoch||!modal.open)return;
   out.querySelector('.more')?.remove();
   for(const m of r.items??[]){
    if(sender.value.trim()&&m.sender!==sender.value.trim().replace(/^@/,'').toLowerCase())continue;
    if(t.type==='room'){if(query.value&&!String(m.body).toLocaleLowerCase().includes(query.value.toLocaleLowerCase()))continue;if(floor&&m.sentAt<floor||ceil&&m.sentAt>=ceil)continue}
    const k=m.attachment?.kind;const links=String(m.body??'').split(/\s+/u).map(quartzUrl).filter(Boolean);
    if(kind.value==='audio'&&!['voice','circle'].includes(k)||kind.value==='photo'&&!['photo','video','circle'].includes(k)||kind.value==='file'&&k!=='file'||kind.value==='links'&&!links.length)continue;
    if(archiveMode){if(kind.value==='all'||kind.value==='links')for(const l of links){const a=E('a','archive-link',l.text);a.href=l.url;a.target='_blank';a.rel='noopener noreferrer';out.append(a)}if(k&&kind.value!=='links')out.append(button(m.attachment.name||k,()=>showMedia(m),'row'));}else out.append(button(m.body||m.attachment?.name||'Вложение',async()=>{closeModal();await jumpHistory(m.id)},'row'));
   }
   cursor=t.type==='room'?r.nextBeforeId:r.nextCursor;more=!!cursor;
   if(more)out.append(button('Ещё',()=>page(false),'more pill'));else if(!out.children.length)out.append(E('p','empty','Ничего не найдено'));
  }finally{busySearch=false}
 };
 dialog(archiveMode?'Общие материалы':'Поиск в чате',...(archiveMode?[]:[query,sender,after,before]),kind,button('Найти',()=>page(true),'primary'),out);
 if(archiveMode)void page(true).catch(fail);
}
function selectionPress(el,n){
 let timer=null,x=0,y=0,fired=false;
 el.addEventListener('pointerdown',e=>{if(e.button!==0)return;x=e.clientX;y=e.clientY;fired=false;timer=setTimeout(()=>{fired=true;if(selectedPeers.size<20)selectedPeers.add(n);refreshSelection()},500)});
 const cancel=()=>{clearTimeout(timer);timer=null};
 el.addEventListener('pointermove',e=>{if(Math.abs(e.clientX-x)>10||Math.abs(e.clientY-y)>10)cancel()});
 el.addEventListener('pointerup',cancel);el.addEventListener('pointercancel',cancel);
 el.addEventListener('contextmenu',e=>{e.preventDefault();cancel();fired=true;if(selectedPeers.size<20)selectedPeers.add(n);refreshSelection()});
 el.addEventListener('click',e=>{if(fired){e.stopImmediatePropagation();fired=false}},true);
}
function refreshSelection(){
 const list=document.getElementById('chat-list');if(!list)return;
 for(const n of list.querySelectorAll('[data-peer]')){n.classList.toggle('chosen',selectedPeers.has(n.dataset.peer));n.setAttribute('aria-pressed',String(selectedPeers.has(n.dataset.peer)))}
 let bar=document.getElementById('select-bar');if(!selectedPeers.size){bar?.remove();return}
 if(!bar){bar=E('div','actions selection');bar.id='select-bar';list.before(bar)}
 const manage=async action=>{const peers=[...selectedPeers];if(!peers.length)return;await api('chats/manage',{action,peers});selectedPeers.clear();refreshSelection();await refresh()};
 bar.replaceChildren(button('×',()=>{selectedPeers.clear();refreshSelection()}),E('span','',String(selectedPeers.size)),button(archive?'Вернуть':'Архив',()=>manage(archive?'unarchive':'archive'),'pill'),button('Прочитано',()=>manage('read'),'pill'),button('Удалить',()=>dialog('Убрать чаты из своего списка?',E('p','','У собеседников история останется.'),button('Удалить у себя',async()=>{closeModal();await manage('hide')},'primary'))));
}
function togglePeer(n){if(selectedPeers.has(n))selectedPeers.delete(n);else if(selectedPeers.size<20)selectedPeers.add(n);else notify('До 20 чатов');refreshSelection()}
// Device-only aliases: encrypted using an account-password-derived key, never
// share alias text or contact list with other apps on the same Pages origin.
const localAliases=(()=>{
 let state=null,epoch=0,tail=Promise.resolve();
 const b64=bytes=>btoa(String.fromCharCode(...new Uint8Array(bytes)));
 const unb64=value=>Uint8Array.from(atob(value),x=>x.charCodeAt(0));
 const utf=new TextEncoder();
 async function unlock(owner,password){
  const n=++epoch;state=null;aliases.clear();let raw;
  try{
   const digest=b64(await crypto.subtle.digest('SHA-256',utf.encode('quartz-aliases-v1:'+owner)));
   const keyName='qrtx-quartz-aliases-v1:'+digest,stored=JSON.parse(localStorage.getItem(keyName)||'null');
   const salt=stored?.salt?unb64(stored.salt):(typeof password==='string'?crypto.getRandomValues(new Uint8Array(16)):password?.salt);
   if(salt.length!==16)throw Error('invalid salt');
   let key;
   if(typeof password==='string'){
    raw=utf.encode(password);
    const imported=await crypto.subtle.importKey('raw',raw,'PBKDF2',false,['deriveKey']);
    key=await crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:310000,hash:'SHA-256'},imported,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
   }else{
    if(!password?.key||password.key.extractable!==false||String(password.salt)!==String(salt))throw Error('Alias key unavailable');
    key=password.key;
   }
   let values=[];
   if(stored?.cipher){const clear=await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(stored.iv),additionalData:utf.encode(keyName)},key,unb64(stored.cipher));values=JSON.parse(new TextDecoder().decode(clear))}
   if(n!==epoch)return;
   for(const pair of Array.isArray(values)?values.slice(0,200):[]){if(Array.isArray(pair)&&/^[a-z0-9_]{3,24}$/.test(pair[0])&&typeof pair[1]==='string'&&pair[1].length<=48)aliases.set(pair[0],pair[1])}
   state={keyName,key,salt};return {key,salt};
  }catch{if(n===epoch)state=null}finally{raw?.fill(0)}
 }
 function save(){
  const mine=state,n=epoch,values=[...aliases].slice(0,200);
  if(!mine)return Promise.resolve(false);
  const write=async()=>{try{if(n!==epoch||state!==mine)return false;const iv=crypto.getRandomValues(new Uint8Array(12));const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:utf.encode(mine.keyName)},mine.key,utf.encode(JSON.stringify(values)));if(n!==epoch)return false;localStorage.setItem(mine.keyName,JSON.stringify({salt:b64(mine.salt),iv:b64(iv),cipher:b64(cipher)}));return true}catch{return false}};
  tail=tail.catch(()=>{}).then(write);return tail;
 }
 function clear(){epoch++;state=null;aliases.clear()}
 return {unlock,save,clear};
})();
function setReplyUI(m){
 reply=m;const p=document.getElementById('reply'),input=document.getElementById('compose');
 if(!p||!input)return;p.hidden=false;p.replaceChildren(E('span','','Ответ: '+m.body),button('×',()=>{reply=null;p.hidden=true}));closeModal();input.focus();
}
function replySwipe(box,m){
 let start=null;
 box.addEventListener('pointerdown',e=>{if(e.button!==0||e.target.closest('button,a,input,audio,video'))return;start={x:e.clientX,y:e.clientY,id:e.pointerId}});
 box.addEventListener('pointercancel',()=>start=null);
 box.addEventListener('pointerup',e=>{if(!start||start.id!==e.pointerId)return;const x=e.clientX-start.x,y=e.clientY-start.y;start=null;if(x>70&&Math.abs(y)<35)setReplyUI(m)});
}
function playQuartzSound(kind){
 if(document.visibilityState!=='visible'||storageRead('sounds','on')==='off'||typeof Audio==='undefined')return;
 if(!['send','receive','warning'].includes(kind))return;
 try{const a=new Audio('./quartz_'+kind+'.wav');a.volume=.55;a.play().catch(()=>{})}catch{}
}
