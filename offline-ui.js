'use strict';
const quartzMediaCache=new QuartzOffline.PrivateMediaCache();
const quartzDurable=new QuartzDurableOutbox.EncryptedOutbox();
let quartzPersisted=Promise.resolve(false),quartzRestoreInProgress=false,quartzQueuePersisting=false;
const quartzDraftFallback=new Map();
const quartzOutbox=new QuartzOffline.TextQueue({changed:()=>{
 for(const [id,draft] of quartzDraftFallback){
  const item=quartzOutbox.items.find(q=>q.id===id);
  if(item?.status==='accepted'){quartzDraftFallback.delete(id);void QuartzDrafts.consume(draft.target,draft.text)}
  else if(!item)quartzDraftFallback.delete(id);
 }
 renderOfflineQueue();
 if(!quartzRestoreInProgress&&quartzDurable.available&&quartzOutbox.account===me){
  quartzPersisted=quartzDurable.save(quartzOutbox.items);
  quartzPersisted.then(ok=>{if(!ok)renderOfflineQueue()});
 }
}});
async function unlockOffline(account,password){
 quartzRestoreInProgress=true;
 quartzDurable.close();quartzOutbox.clear();quartzOutbox.start(account);
 try {
  const recovered=await quartzDurable.unlock(account,password);
  if(recovered===null){notify('Не удалось открыть сохранённую очередь. Новые сообщения сохраняются только до закрытия приложения.');return;}
  if(me!==account)return;
  quartzOutbox.restore(recovered);
  if(recovered.length)notify('Восстановлены ожидающие сообщения: '+recovered.length);
  const {key,salt,iterations}=quartzDurable.active;return {key,salt,iterations};
 }catch(e){if(e?.name!=='AbortError')notify('Зашифрованное хранилище недоступно');}
 finally{quartzRestoreInProgress=false;renderOfflineQueue();}
}
function closeOffline(){quartzDraftFallback.clear();quartzDurable.close();quartzOutbox.clear();quartzMediaCache.clear();}
async function allowOfflineLogout(){
 // Flush the latest accepted-state snapshot too; a restored older snapshot can
 // only retry the same client ID, but persisting acknowledgement avoids it.
 const hasPending=quartzOutbox.pending().length>0;
 const ok=quartzDurable.available&&await quartzDurable.save(quartzOutbox.items);
 if(ok||!hasPending)return true;
 return window.confirm('В очереди есть сообщения, которые не удалось надёжно сохранить. При выходе эта очередь будет потеряна. Выйти?');
}

function offlineStatus(item) {
 if(item.status==='accepted')return '✓ Отправлено';
 if(item.status==='sending')return 'Отправляем…';
 if(item.status==='failed')return 'Не отправлено · '+(item.error||'Ошибка');
 if(navigator.onLine===false)return '⏳ Нет связи · ждёт отправки';
 return item.attempts?'⏳ Повторяем отправку':'⏳ Ожидает отправки';
}
function offlineItemCard(item,inChat=false) {
 const card=E('article',inChat?'msg mine':'card quartz-pending-card');
 if(!inChat)card.append(E('strong','',item.target.type==='saved'?'Избранное':(item.target.title||'@'+item.target.nick)));
 card.append(E('div','',item.data.body),E('small','pending-status',offlineStatus(item)));
 if(!['sending','accepted'].includes(item.status)) {
  const actions=E('div','pending-actions');
  if(!item.terminal&&(item.status==='failed'||item.attempts>0))actions.append(button('Повторить',()=>{quartzOutbox.retry(item.id);if(!inChat)showOfflineQueue();queuePump()}));
  actions.append(button('Убрать из очереди',()=>{
   // A previous attempt may already have reached the server; removing the retry is not unsending.
   if(item.attempts>0&&!window.confirm('Запрос мог уже дойти до сервера. Убрать только повторную отправку?'))return;
   quartzOutbox.remove(item.id);
   if(!inChat)showOfflineQueue();
  }));
  card.append(actions);
 }
 return card;
}
function showOfflineQueue(){
 const items=quartzOutbox.pending(),actions=[];
 if(quartzDurable.blocked)actions.push(button('Удалить недоступную сохранённую очередь',async()=>{
  if(!window.confirm('Старую зашифрованную очередь не удалось открыть. Удалить её навсегда? Текущие сообщения сохранятся в памяти до выхода.'))return;
  try{await quartzDurable.discardBlocked();notify('Старая очередь удалена. Войди снова, чтобы включить сохранение.');showOfflineQueue()}
  catch{notify('Не удалось удалить сохранённую очередь')}
 }));
 dialog('Очередь сообщений',E('small','','Удаление из очереди не отзывает уже доставленное сообщение. '+(quartzDurable.available?'Очередь зашифрована и восстанавливается после входа.':'Хранилище недоступно: очередь действует только до закрытия приложения.')),...actions,...(items.length?items.map(item=>offlineItemCard(item)):[E('p','','Нет ожидающих сообщений')]));
}
function renderOfflineQueue(){
 const old=document.getElementById('quartz-offline-banner');if(old)old.remove();
 let panel=document.getElementById('quartz-pending-panel');
 if(!me||!['chat','chats'].includes(view)){panel?.remove();return;}
 if(view==='chat'&&target) {
  quartzOutbox.acknowledge(target,cache?.items);
  const items=quartzOutbox.forChat(target),composer=document.getElementById('composer');
  if(!items.length||!composer){panel?.remove();panel=null;}
  else {
   if(!panel){panel=E('div','quartz-pending');panel.id='quartz-pending-panel';composer.before(panel);}
   panel.replaceChildren(...items.map(item=>offlineItemCard(item,true)));
  }
 } else panel?.remove();
 const pending=quartzOutbox.pending();
 if(navigator.onLine!==false&&!pending.length&&!quartzDurable.blocked)return;
 const header=root.querySelector('header');if(!header)return;
 const banner=E('div','quartz-offline-banner');banner.id='quartz-offline-banner';
 if(navigator.onLine===false)banner.append(E('span','','Нет связи'));
 if(pending.length||quartzDurable.blocked)banner.append(button('В очереди: '+pending.length,showOfflineQueue));
 header.after(banner);
}
async function queuePump(){
 if(!me||quartzRestoreInProgress||quartzQueuePersisting||busy||refreshing||quartzOutbox.running||document.visibilityState==='hidden')return;
 if(!quartzOutbox.pending().length)return;
 const owner=me,epoch=sessionEpoch;
 await quartzOutbox.flush(async(path,data)=>{
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),20000);
  try{const result=await api(path,data,{},null,'json',controller.signal);playQuartzSound('send');return result;}
  finally{clearTimeout(timer);}
 },{online:()=>navigator.onLine!==false&&!busy&&document.visibilityState==='visible',guard:()=>me===owner&&sessionEpoch===epoch});
 if(me===owner&&sessionEpoch===epoch){await refresh();renderOfflineQueue();}
}
async function queueSendText(){
 if(quartzQueuePersisting||busy||!target||!me)return;
 const input=document.getElementById('compose'),body=input?.value.trim();
 if(!body)return;
 const owner=me,epoch=sessionEpoch,pendingReply=reply?.id;
 const sendButton=document.getElementById('send');
 quartzQueuePersisting=true;if(sendButton)sendButton.disabled=true;
 try {
  quartzOutbox.start(me);
  const draftText=input.value,draftTarget={...target};
  const effectId=target.type==='saved'?null:QuartzPremium16.effectForSend();const queued=quartzOutbox.enqueue(target,body,pendingReply,{effectId});QuartzPremium16.resetEffect();
  quartzDraftFallback.set(queued.id,{target:draftTarget,text:draftText});
  // Clear synchronously after successful enqueue, before asynchronous encryption.
  // This cannot erase new text typed while encryption/IndexedDB is in progress.
  input.value='';const event=new Event('input',{bubbles:true});event.quartzQueueClear=true;input.dispatchEvent(event);
  reply=null;const p=document.getElementById('reply');if(p)p.hidden=true;
  retry=null;renderOfflineQueue();
  if(quartzDurable.available){const saved=await quartzPersisted;if(me===owner&&sessionEpoch===epoch){if(saved){quartzDraftFallback.delete(queued.id);await QuartzDrafts.consume(draftTarget,draftText)}else notify('Очередь только в памяти. Черновик сохранён до отправки.')}}
  if(me!==owner||sessionEpoch!==epoch)return;
  if(navigator.onLine===false)notify(quartzDurable.available?'Сообщение в зашифрованной очереди':'Сообщение в очереди. Не закрывай веб-приложение.');
 } finally {
  quartzQueuePersisting=false;if(sendButton&&sendButton.isConnected)sendButton.disabled=false;
  queuePump().catch(fail);
 }
}

async function queuePremiumSticker(id){if(quartzQueuePersisting||busy||!target||!me||target.type==='saved')return notify('Стикер доступен в личных чатах и группах');if(!QuartzPremium16.knownSticker(id)||!QuartzPremium16.owned('stickerpack-'+id.split('-')[0]))throw Error('Сначала открой набор');quartzQueuePersisting=true;try{quartzOutbox.start(me);quartzOutbox.enqueue(target,'Стикер',reply?.id,{stickerId:id});reply=null;const r=document.getElementById('reply');if(r)r.hidden=true;if(quartzDurable.available)await quartzPersisted;renderOfflineQueue()}finally{quartzQueuePersisting=false;queuePump().catch(fail)}}
function initOffline(){
 window.addEventListener('online',()=>{renderOfflineQueue();queuePump().catch(fail);});
 window.addEventListener('offline',()=>renderOfflineQueue());
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'){renderOfflineQueue();queuePump().catch(fail);}});
 setInterval(()=>queuePump().catch(fail),4500);
}
