'use strict';
const QuartzUI17=(()=>{
 let homeOwner=null,homeTab='chats',homeTimer=0,homeRequest=0,lastRows,press=null,wallDB=null,wallEpoch=0;
 const haptic=(n=12)=>{try{navigator.vibrate?.(n)}catch{}};
 function menu(title,...nodes){dialog(title,...nodes);modal.classList.add('q17-menu')}
 function setHomeTab(k){homeTab=k;const nav=root.querySelector('.q17-home-tabs');if(nav)for(const b of nav.querySelectorAll('[data-tab]'))b.setAttribute('aria-pressed',String(b.dataset.tab===k));if(homeOwner===me&&lastRows&&view==='chats'&&!document.querySelector('#query')?.value)listChats(...lastRows)}
 function filterRooms(chats,rooms){homeOwner=me;lastRows=[chats,rooms];return [homeTab==='groups'?{...chats,peers:[],archived:[]}:chats,homeTab==='groups'?rooms:{...rooms,rooms:[]}]}
 function homeControls(q,list){if(homeOwner!==me){homeTab='chats';lastRows=null;homeOwner=me}
  const nav=E('div','q17-home-tabs q-segments'),saved=button('★',()=>openChat({nick:me,type:'saved',title:'Избранное'}),'pill','Избранное');
  nav.append(saved);for(const [k,l] of [['chats','Чаты'],['groups','Группы']]){const b=button(l,()=>setHomeTab(k),'pill');b.dataset.tab=k;b.setAttribute('aria-pressed',String(k===homeTab));nav.append(b)}
  nav.append(button('☷',()=>menu('Фильтры и архив',button('Фильтры поиска',filters,'pill'),button(archive?'Выйти из архива':'Архив',async()=>{archive=!archive;selectedPeers.clear();renderHome();await refresh()},'pill')),'pill','Фильтры'));
  let x=0,y=0;list.addEventListener('touchstart',ev=>{const t=ev.touches[0];x=t.clientX;y=t.clientY},{passive:true});list.addEventListener('touchend',ev=>{const t=ev.changedTouches[0];if(!t||selectedPeers.size||q.value)return;let dx=t.clientX-x,dy=t.clientY-y;if(Math.abs(dx)>70&&Math.abs(dx)>Math.abs(dy)*1.5){setHomeTab(dx<0?'groups':'chats');haptic()}else if(dy>95&&Math.abs(dx)<55&&list.scrollTop===0){archive=!archive;haptic(20);renderHome();void refresh()}},{passive:true});
  q.addEventListener('input',()=>{clearTimeout(homeTimer);homeRequest++;globalSearchSerial++;const value=q.value.trim();if(!value){void refresh();return}const screen=serial;homeTimer=setTimeout(()=>{if(screen===serial&&q.isConnected&&view==='chats')search(value).catch(fail)},240)});
  return nav
 }
 async function prefix(q,nodes){if(!/^@?[a-z0-9_]{2,24}$/i.test(q))return;const r=await api('directory/search',{query:q.startsWith('@')?q:'@'+q});for(const item of r.items??[]){if(item.nick===me)continue;const data=item.type==='room'?item.room:item,nick=item.nick||data.nick,title=data.title||data.displayName||nick;const n=QuartzFeatures.chatRow(title,nick,null,()=>openChat(item.type==='room'?{...data,type:'room'}:{type:'direct',nick,title}),'',data.avatarVersion,false,data.avatarVisible!==false,item.type);if(data.avatarVisible===false)n.querySelector('.avatar')?.replaceChildren(Array.from(title)[0]?.toUpperCase()||'?');nodes.push(n)}}
 async function privacy(){
  const ready=modalGuard(),stamp=sessionEpoch;const p=await api('privacy/get');if(stamp!==sessionEpoch||!ready())return;
  const modeNames=[['all','Все'],['nobody','Никто'],['selected','Только выбранные'],['except','Все, кроме выбранных']];
  function section(key,title){const current=p[key]||{mode:'all',contacts:[]},sel=selectField(modeNames,current.mode),choices=E('div','q17-privacy-contacts'),set=new Set(current.contacts||[]);for(const c of p.contacts||[]){const cb=E('input');cb.type='checkbox';cb.checked=set.has(c.nick);cb.addEventListener('change',()=>cb.checked?set.add(c.nick):set.delete(c.nick));choices.append(append(E('label','q17-check'),cb,E('span','',c.displayName||'@'+c.nick),E('small','','@'+c.nick)))}const sync=()=>choices.hidden=!['selected','except'].includes(sel.value);sel.addEventListener('change',sync);sync();return {node:append(E('section','card'),E('strong','',title),sel,choices),value:()=>({mode:sel.value,contacts:['selected','except'].includes(sel.value)?[...set]:[]})}}
  const avatar=section('avatar','Кому виден аватар'),online=section('online','Кому виден статус в сети');menu('Конфиденциальность',avatar.node,online.node,button('Сохранить',async()=>{const valid=actionGuard();await api('privacy/set',{avatar:avatar.value(),online:online.value()});if(stamp!==sessionEpoch)return;QuartzFeatures.clear();if(!valid())return;closeModal();notify('Настройки сохранены')},'primary'))
 }
 function lastSeen(p){if(!p)return '';if(p.online)return 'В сети';if(!p.lastSeen)return 'Статус скрыт';const d=new Date(p.lastSeen),today=new Date(),yesterday=new Date(today);yesterday.setDate(yesterday.getDate()-1);const same=(a,b)=>a.toDateString()===b.toDateString();return 'Был(а) '+(same(d,today)?'сегодня':same(d,yesterday)?'вчера':new Intl.DateTimeFormat('ru-RU',{day:'numeric',month:'short'}).format(d))+' в '+fmt(d)}
 async function roomParticipants(t,owner=false){
  const ready=modalGuard(),epoch=serial,account=me,r=await api('rooms/participants',{nick:t.nick});if(epoch!==serial||account!==me||!ready())return;
  const participants=r.participants??[],owns=owner&&t.owner===me;
  const entries=participants.map(x=>append(E('div','q17-participant'),row(x.displayName||x.nick,'@'+x.nick+' · '+(x.role==='owner'?'Владелец':'Участник'),()=>peerProfile({nick:x.nick,type:'direct'})),...(owns&&x.nick!==me&&x.nick!=='quartz_support'&&x.role==='member'?[button('Передать',()=>confirmOwner(t,x),'pill','Передать владение @'+x.nick)]:[])));
  menu('Участники',...entries,button('К профилю',()=>roomProfile(t),'pill'))
 }
 function confirmOwner(t,x){
  const epoch=serial,account=me,kind=t.posting==='owner'?'канала':'группы',nickname='@'+x.nick;
  if(t.owner!==account)return notify('Передать владение может только владелец');
  const confirm=button('Подтвердить передачу',async()=>{
   if(epoch!==serial||account!==me||confirm.disabled)return;
   confirm.disabled=true;try{const r=await api('rooms/transfer-owner',{nick:t.nick,createdAt:t.createdAt,recipient:x.nick});if(epoch!==serial||me!==account)return;if(target?.type==='room'&&target.nick===t.nick)Object.assign(target,r.room||{owner:x.nick});notify('Владение передано '+nickname+'. Теперь ты участник.');closeModal();const next=actionGuard();await refresh();if(next())await roomProfile({...t,...r.room,owner:x.nick})}finally{confirm.disabled=false}
  },'primary');
  menu('Передать владение?',E('p','','Новый владелец '+kind+' «'+(t.title||'@'+t.nick)+'» — '+nickname+'. Ты потеряешь права владельца, но останешься участником. Вернуть права можно только с согласия нового владельца.'),confirm,button('Отмена',()=>roomParticipants(t,true),'pill'))
 }
 async function roomSettings(t){
  const ready=modalGuard(),epoch=serial,account=me,r=await api('rooms/profile',{nick:t.nick});if(epoch!==serial||account!==me||!ready())return;
  const p={...t,...r.room,type:'room'};if(p.owner!==account){notify('Настройки доступны только владельцу');return}
  const name=p.posting==='owner'?'Настройки канала':'Настройки группы';
  const write=selectField([['everyone','Все участники'],['owner','Только владелец']],p.posting);
  const permissions=append(E('section','q-settings-group'),append(E('h3','q-settings-heading'),E('span','','⚙'),E('span','','Права участников')),append(E('div','card'),E('strong','','Кто может писать'),write,button('Сохранить',async()=>{if(epoch!==serial||me!==account||p.owner!==account)return;const valid=actionGuard();await api('rooms/settings',{nick:p.nick,posting:write.value});if(epoch!==serial||me!==account||!valid())return;notify('Права обновлены');await refresh();if(valid())await roomSettings({...p,posting:write.value})},'primary')));
  const manage=append(E('section','q-settings-group'),append(E('h3','q-settings-heading'),E('span','','♙'),E('span','','Управление')),append(E('div','card'),button('Передать владение',()=>roomParticipants(p,true),'pill'),E('small','','Передача доступна существующему участнику.')));
  const channel=p.posting==='owner',removeLabel=channel?'Удалить канал':'Удалить группу';
  const remove=button(removeLabel,()=>{if(epoch!==serial||account!==me||p.owner!==account)return;const confirm=button('Удалить для всех',async()=>{if(epoch!==serial||me!==account||confirm.disabled)return;confirm.disabled=true;try{await api('rooms/delete',{nick:p.nick,createdAt:p.createdAt});QuartzMedia.stopVoiceForRoom(p.nick);quartzMediaCache.clear();QuartzFeatures.clear();if(epoch!==serial||me!==account)return;closeModal();notify(channel?'Канал удалён':'Группа удалена');await home('chats')}finally{confirm.disabled=false}},'q17-destructive');menu(removeLabel+'?',E('p','','«'+(p.title||'@'+p.nick)+'» будет удалён'+(channel?'':'а')+' у всех участников, вместе с историей. Это действие нельзя отменить.'),confirm,button('Отмена',()=>roomSettings(p),'pill'))},'q17-destructive');
  const danger=append(E('section','q-settings-group q17-danger-card'),append(E('h3','q-settings-heading'),E('span','','⚠'),E('span','','Удаление')),append(E('div','card'),E('small','','Удаление для всех участников без возможности восстановления.'),remove));
  menu(name,permissions,manage,danger,button('К профилю',()=>roomProfile(p),'pill'))
 }
 async function roomProfile(t){
  const ready=modalGuard(),epoch=serial;const r=await api('rooms/profile',{nick:t.nick});if(serial!==epoch||!ready())return;const p={...t,...r.room,type:'room'},own=p.owner===me;
  const card=append(E('div','card q17-room-profile'),profileHero({...p,displayName:p.title}),E('h2','',p.title),E('small','','@'+p.nick+' · '+(p.posting==='owner'?'Канал':'Группа')+' · '+(p.memberCount||0)+' участников'),E('p','',p.description||''));if(/^#[0-9a-f]{6}$/i.test(p.profileColor||''))card.style.setProperty('--q17-room-color',p.profileColor);
  const tools=[button('Участники',()=>roomParticipants(p,false),'pill')];if(own)tools.push(button('Редактировать',()=>roomEdit(p),'pill'),button(p.posting==='owner'?'Настройки канала':'Настройки группы',()=>roomSettings(p),'pill'));
  menu('Профиль группы',card,append(E('div','actions'),...tools));if(p.joined)mountSharedMaterials(p,modal)
 }
 function roomEdit(p){const title=field('Название','text',p.title||''),desc=field('Описание','text',p.description||''),color=E('input'),file=E('input');color.type='color';color.value=/^#[0-9a-f]{6}$/i.test(p.profileColor||'')?p.profileColor:'#445764';file.type='file';file.accept='image/*';file.hidden=true;let img,changed=false;const preview=profileAvatar({...p,displayName:p.title});file.addEventListener('change',()=>{const blob=file.files?.[0];if(blob)QuartzEditor17.photo(blob,'avatar',async out=>{img=await jpgImage(out,256,96*1024,true);changed=true;return editAgain()})});function editAgain(){menu('Редактировать группу',preview,title,desc,append(E('label','','Цвет профиля'),color),file,button('Выбрать аватар',()=>file.click(),'pill'),button('Убрать аватар',()=>{img=null;changed=true;preview.textContent=title.value[0]||'?'}),button('Сохранить',async()=>{const r=await api('rooms/profile/update',{nick:p.nick,createdAt:p.createdAt,title:title.value,description:desc.value,profileColor:color.value,...(changed?{avatarBase64:img}:{})});if(target?.nick===p.nick)Object.assign(target,r.room||{});closeModal();notify('Профиль обновлён');await decorateChat(target);await refresh()},'primary'));if(changed){preview.replaceChildren(...profileAvatar({...p,avatarBase64:img}).childNodes)}}
 editAgain()}
 // Personal wallpapers are explicitly local and account-scoped, not uploaded.
 function db(){if(wallDB)return wallDB;wallDB=new Promise((resolve,reject)=>{const r=indexedDB.open('quartz-local-wallpapers-17',1);r.onupgradeneeded=()=>r.result.createObjectStore('walls');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});return wallDB}
 const wallKey=t=>JSON.stringify([me,t.type,t.nick]);
 async function personal(t,value){const d=await db(),key=wallKey(t);return new Promise((resolve,reject)=>{const tx=d.transaction('walls',value===undefined?'readonly':'readwrite'),s=tx.objectStore('walls'),r=value===undefined?s.get(key):value===null?s.delete(key):s.put(value,key);tx.oncomplete=()=>resolve(r.result);tx.onerror=()=>reject(tx.error)})}
 async function wallpaperRefresh(t,version){if(!t||!['direct','room'].includes(t.type)||wallRequest||wallVersion===version)return;const epoch=serial,user=me;wallRequest=true;try{const local=await personal(t).catch(()=>null);if(epoch!==serial||user!==me)return;if(local){wallVersion=version;wallImage=local;showWallpaper(local);return}const r=await api(t.type==='room'?'rooms/wallpaper/get':'dialog/wallpaper/get',{nick:t.nick,quality:'hd'});if(epoch===serial&&me===user){wallVersion=r.wallpaperVersion;wallImage=r.wallpaper?.imageBase64??null;showWallpaper(wallImage)}}catch(e){if(epoch===serial&&wallVersion===null)wallVersion=version}finally{if(epoch===serial)wallRequest=false}}
 function wallpaper(t){const scope=selectField([['local','Только у меня'],...(t.type==='direct'||t.owner===me?[['shared','Общие для чата']]:[])],'local'),file=E('input');file.type='file';file.accept='image/*';const epoch=serial,user=me;async function apply(remove){const jpg=remove?null:await jpgImage(file.files[0],1440,480*1024);if(epoch!==serial||user!==me)return;if(scope.value==='local')await personal(t,jpg);else{await api(t.type==='room'?'rooms/wallpaper/set':'dialog/wallpaper/set',{nick:t.nick,...(t.type==='room'?{createdAt:t.createdAt}:{}),imageBase64:jpg,...(jpg?{quality:'hd',legacyImageBase64:await jpgImage(file.files[0],512,24*1024)}:{})});await personal(t,null).catch(()=>{})}if(epoch!==serial||user!==me)return;wallVersion=undefined;closeModal();await wallpaperRefresh(t,null);notify('Обои обновлены')}menu('Обои чата',scope,file,button('Установить',()=>{if(!file.files[0])throw Error('Выбери изображение');return apply(false)},'primary'),button('Убрать обои',()=>apply(true),'pill'))}
 function messageHold(box,m){let timer,x,y,fired=false;const cancel=()=>{clearTimeout(timer);box.classList.remove('q17-hold')};box.addEventListener('pointerdown',e=>{if(e.button!==0||e.target.closest('button,a,input,video,audio,textarea'))return;x=e.clientX;y=e.clientY;fired=false;box.classList.add('q17-hold');timer=setTimeout(()=>{fired=true;cancel();haptic(22);messageMenu(m);modal.classList.add('q17-message-pop')},520)});box.addEventListener('pointermove',e=>{if(Math.hypot(e.clientX-x,e.clientY-y)>10)cancel()});box.addEventListener('pointerup',cancel);box.addEventListener('pointercancel',cancel);box.addEventListener('click',e=>{if(fired){e.stopImmediatePropagation();fired=false}},true)}
 async function copyText(m,partial=false){if(partial){const f=E('textarea','q17-select-text');f.value=m.body||m.attachment?.caption||'';f.readOnly=true;menu('Выбрать текст',f,button('Копировать выделенное',async()=>{const s=f.value.slice(f.selectionStart,f.selectionEnd);if(s){await navigator.clipboard.writeText(s);notify('Скопировано');closeModal()}},'primary'));f.focus();return}await navigator.clipboard.writeText(m.body||m.attachment?.caption||'');closeModal();notify('Скопировано')}
 async function mediaGallery(initial,t,items,back=closeModal){
  const epoch=serial,user=me,valid=()=>epoch===serial&&me===user,scope={nick:t.nick,...(t.type==='saved'?{saved:true}:t.type==='room'?{room:true}:{})};
  let exhausted=false;let list=(items||[]).filter(m=>['photo','video'].includes(m.attachment?.kind)&&!m.attachment.evicted).sort((a,b)=>a.id-b.id);
  if(!list.some(m=>m.id===initial.id))list.push(initial);list.sort((a,b)=>a.id-b.id);let index=list.findIndex(m=>m.id===initial.id),gen=0,olderCursor=list[0].id,loadingOlder=false;
  async function render(){if(!valid())return;const token=++gen,m=list[index];const loader=E('p','','Загрузка…');dialog('Медиа',loader);modal.classList.add('quartz-media-fullscreen');const blob=await api('media/get',{id:m.id,...(t.type==='room'?{room:true}:t.type==='saved'?{saved:true}:{})},{},null,'blob');if(token!==gen||!valid()||!modal.open||!loader.isConnected)return;const u=QuartzMedia.dialogURL(blob),im=E(m.attachment.kind==='photo'?'img':'video','quartz-fullscreen-content');im.src=u;if(im.tagName==='VIDEO'){im.controls=true;im.playsInline=true}const pos=E('small','',new Intl.DateTimeFormat('ru-RU',{dateStyle:'medium',timeStyle:'short'}).format(m.sentAt||Date.now())+' · '+(index+1)+' / '+list.length),prev=button('‹',()=>switchTo(index-1),'pill','Предыдущее медиа'),next=button('›',()=>switchTo(index+1),'pill','Следующее медиа'),save=E('a','quartz-media-download','Сохранить');save.href=u;save.download=m.attachment.name||'quartz-media';prev.disabled=index===0&&exhausted;next.disabled=index===list.length-1;const stage=append(E('div','quartz-fullscreen-center'),im);let x,y;stage.addEventListener('touchstart',ev=>{x=ev.touches[0].clientX;y=ev.touches[0].clientY},{passive:true});stage.addEventListener('touchend',ev=>{const p=ev.changedTouches[0];if(p&&Math.abs(p.clientX-x)>60&&Math.abs(p.clientX-x)>Math.abs(p.clientY-y)*1.5)switchTo(index+(p.clientX<x?1:-1))},{passive:true});modal.replaceChildren(append(E('div','quartz-fullscreen-bar'),pos,save,button('Закрыть',()=>{gen++;closeModal();back()},'pill')),stage,append(E('div','q17-gallery-controls'),prev,next));}
  async function switchTo(n){
   if(n>=list.length||loadingOlder)return;
   if(n>=0){index=n;void render().catch(fail);return}
   if(exhausted||!valid())return;loadingOlder=true;const current=list[index].id,stamp=gen,stage=modal.querySelector('.quartz-fullscreen-center');
   try{
    for(let i=0;i<5;i++){
     if(!olderCursor){exhausted=true;break}
     const cursor=olderCursor;
     const r=await api(t.type==='room'?'rooms/materials':'history/search',t.type==='room'?{nick:t.nick,kind:'all',beforeId:cursor}:{...scope,query:'',filter:'all',cursor});
     if(!valid()||stamp!==gen||!stage?.isConnected)return;
     const known=new Set(list.map(m=>m.id)),older=(r.items||[]).filter(m=>m.id<cursor&&!known.has(m.id)&&['photo','video'].includes(m.attachment?.kind)&&!m.attachment.evicted);
     const next=t.type==='room'?r.nextBeforeId:r.nextCursor;
     olderCursor=next&&Number(next)<Number(cursor)?next:null;if(!olderCursor)exhausted=true;
     if(older.length){list=[...older,...list].sort((a,b)=>a.id-b.id);index=Math.max(0,list.findIndex(m=>m.id===current)-1);await render();return}
     if(exhausted)break
    }
    if(!valid()||stamp!==gen||!stage?.isConnected)return;
    notify(exhausted?'Более ранних материалов нет':'Загружена часть истории. Нажми ещё раз для поиска более ранних медиа');if(exhausted)await render()
   }catch(e){if(valid()&&stamp===gen)fail(e)}finally{loadingOlder=false}
  }
  await render()
 }
 function currency(){const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT,{acceptNode(n){const p=n.parentElement;if(!p||p.closest('script,style,input,textarea,.body-text,.q17-currency-icon,.auth,.q-chat-preview,.identity strong')||!p.closest('#app,#modal')||(!p.closest('.q-admin-body,.q-shop-card,.q-shop-grid,.q-shop-balance,.q-balance,.q-amount,.q-buy-card,.q-product,.q-gift-tile,.q-gift-detail,.q-notice-amount,.q-transfer-panel,.q-notice-amount,.q-profile-stats,.q-premium-card,.q-gift-card,.q-price,.q-currency,.q-buy-total,.q-pack-lock,.q-effect-pack,.q-frame-grid,.q-reaction-settings,.q-purchase-card,.q-checkout,#modal')&&!p.matches('button')))return NodeFilter.FILTER_REJECT;return /(?:\d|\+)\s*Q(?![A-Za-z])/u.test(n.data)?NodeFilter.FILTER_ACCEPT:NodeFilter.FILTER_REJECT}});const nodes=[];while(walker.nextNode())nodes.push(walker.currentNode);for(const n of nodes){const frag=document.createDocumentFragment(),chunks=n.data.split(/((?:\d|\+)\s*)Q(?![A-Za-z])/u);for(let i=0;i<chunks.length;i++){if(i%2===0)frag.append(document.createTextNode(chunks[i]));else{frag.append(document.createTextNode(chunks[i].trimEnd()+' '));const im=E('img','q17-currency-icon');im.src='./currency-64.png';im.alt='кварков';frag.append(im)}}n.replaceWith(frag)}}
 function stickerSheet(){modal.classList.add('q17-sticker-sheet');const active=modal.querySelector('.q-segments button[aria-pressed=true]');if(active){const n=active.parentElement;n.scrollLeft=Math.max(0,active.offsetLeft-n.offsetLeft-(n.clientWidth-active.offsetWidth)/2)};let x,y;modal.ontouchstart=e=>{x=e.touches[0].clientX;y=e.touches[0].clientY};modal.ontouchend=e=>{if(!modal.classList.contains('q17-sticker-sheet'))return;const p=e.changedTouches[0];if(!p||Math.abs(p.clientX-x)<60||Math.abs(p.clientX-x)<Math.abs(p.clientY-y)*1.5)return;const tabs=[...modal.querySelectorAll('.q-segments:first-of-type button')],i=tabs.findIndex(x=>x.getAttribute('aria-pressed')==='true');const n=i+(p.clientX<x?1:-1);if(n>=0&&n<tabs.length){haptic();tabs[n].click()}}}
 function dockGestures(){
  const pages=()=>['chats','profile','shop','settings',...(QuartzCommerce.remembered()?.admin===true?['admin']:[])];
  let gesture=null,suppress=null;
  root.addEventListener('touchstart',ev=>{
   gesture=null;if(modal.open||!pages().includes(view)||ev.touches.length!==1)return;
   const el=ev.target,t=ev.touches[0];
   if(t.clientX<22||t.clientX>innerWidth-22)return;
   const onDock=!!el.closest('nav');
   if(!onDock&&el.closest('.q17-home-tabs,.q-segments,.q-profile-content,.shared-materials,.q-shop-grid,.q-admin-grid,.list,.messages,input,textarea,select,button,a,video,audio,canvas,[contenteditable]'))return;
   if(!onDock&&!el.closest('header,.scroll'))return;
   gesture={identifier:t.identifier,x:t.clientX,y:t.clientY,view,screen:serial,time:Date.now(),onDock}
  },{passive:true});
  root.addEventListener('touchcancel',()=>gesture=null,{passive:true});
  root.addEventListener('touchend',ev=>{
   if(!gesture)return;const g=gesture;gesture=null;
   const t=[...ev.changedTouches].find(x=>x.identifier===g.identifier);
   if(!t||g.screen!==serial||g.view!==view||modal.open||Date.now()-g.time>1100)return;
   const dx=t.clientX-g.x,dy=t.clientY-g.y;if(Math.abs(dx)<75||Math.abs(dx)<Math.abs(dy)*1.6)return;
   const entries=pages(),i=entries.indexOf(view),next=entries[i+(dx<0?1:-1)];if(!next)return;
   if(ev.cancelable)ev.preventDefault();ev.stopPropagation();suppress={time:Date.now(),x:t.clientX,y:t.clientY};haptic();
   void home(next).catch(fail)
  },{passive:false});
  root.addEventListener('click',ev=>{
   if(!suppress)return;const s=suppress;suppress=null;if(Date.now()-s.time<350&&ev.detail>0&&Math.hypot(ev.clientX-s.x,ev.clientY-s.y)<40){ev.preventDefault();ev.stopImmediatePropagation()}
  },true)
 }
 function setup(){dockGestures();new MutationObserver(currency).observe(document.body,{subtree:true,childList:true,characterData:true});document.addEventListener('pointerdown',e=>{const b=e.target.closest('button');if(!b||b.closest('.q-segments,.q17-home-tabs,.shared-tabs,.q-sticker-tabs,nav,.messages,.list')||b.disabled)return;press=b;b.classList.add('q17-button-hold')});for(const evt of ['pointerup','pointercancel','scroll'])document.addEventListener(evt,()=>{press?.classList.remove('q17-button-hold');press=null},true);modal?.addEventListener('click',e=>{if(e.target===modal)closeModal()})}
 return {homeControls,filterRooms,setHomeTab,prefix,privacy,lastSeen,roomProfile,roomSettings,wallpaperRefresh,wallpaper,messageHold,copyText,setup,haptic,mediaGallery,stickerSheet}
})();
