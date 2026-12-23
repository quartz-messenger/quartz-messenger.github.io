'use strict';
// The isolated Pages worker is the only source of web updates. A waiting
// worker is activated only after an explicit click and durable draft/outbox
// flush; installing it never interrupts a composing or recording user.
const QuartzUpdate=(()=>{
 let registration=null,registering=null,bar=null,checking=false,activating=false,wantedWorker=null;
 function banner(available){
  if(!available){bar?.remove();bar=null;return}
  if(!bar){
   bar=E('aside','quartz-update-banner');bar.setAttribute('role','status');
   bar.append(E('span','','Доступно обновление QUARTZ'),button('Обновить',apply,'pill'),button('×',()=>{bar?.remove();bar=null},'quartz-update-dismiss','Позже'));
   document.body.append(bar);
  }
 }
 function watchWorker(worker){
  if(!worker)return;
  const check=()=>{if(worker.state==='installed'&&navigator.serviceWorker.controller)banner(true)};
  worker.addEventListener('statechange',check);check()
 }
 async function registrationReady(){
  if(!('serviceWorker'in navigator))throw Error('Этот браузер не поддерживает обновления PWA.');
  if(!registering)registering=navigator.serviceWorker.register('./sw.js',{scope:'./',updateViaCache:'none'}).then(reg=>{
   registration=reg;reg.addEventListener('updatefound',()=>watchWorker(reg.installing));watchWorker(reg.installing);
   if(reg.waiting&&navigator.serviceWorker.controller)banner(true);
   return reg
  }).catch(e=>{registering=null;throw e});
  return registering;
 }
 async function safeToReload(){
  if(busy||quartzQueuePersisting||quartzOutbox.running||QuartzMedia.isRecording()||modal.open&&modal.classList.contains('quartz-media-fullscreen')){notify('Заверши запись, просмотр или отправку, затем обнови.');return false}
  const draftOK=await QuartzDrafts.flush();
  if(!draftOK){notify('Не удалось сохранить черновики. Обновление отложено.');return false}
  if(quartzOutbox.pending().length&&(!quartzDurable.available||!await quartzDurable.save(quartzOutbox.items))){notify('Дождись сохранения или отправки сообщений.');return false}
  if(busy||quartzQueuePersisting||quartzOutbox.running||QuartzMedia.isRecording()||!await QuartzDrafts.flush())return false;
  return true;
 }
 async function apply(){
  if(activating)return;
  const reg=await registrationReady();
  if(!reg.waiting){if(!await safeToReload())return;location.reload();return}
  if(!await safeToReload())return;
  activating=true;wantedWorker=reg.waiting;
  // Do not reload on an unrelated controllerchange from another open window.
  wantedWorker.postMessage({type:'QUARTZ_APPLY_UPDATE'});
  setTimeout(()=>{if(activating){activating=false;wantedWorker=null;notify('Обновление пока не завершилось. Попробуй ещё раз.')}},10000);
 }
 async function check(manual=false){
  if(checking)return;
  checking=true;
  try{
   const reg=await registrationReady();
   if(reg.waiting&&navigator.serviceWorker.controller){banner(true);return}
   await reg.update();
   const installing=reg.installing;
   if(installing){
    await new Promise(resolve=>{const f=()=>{if(['installed','activated','redundant'].includes(installing.state)){installing.removeEventListener('statechange',f);resolve()}};installing.addEventListener('statechange',f);f();setTimeout(()=>{installing.removeEventListener('statechange',f);resolve()},10000)})
   }
   if(reg.waiting&&navigator.serviceWorker.controller)banner(true);
   else if(manual)notify(reg.installing?'Обновление загружается…':'Версия QUARTZ актуальна.');
  }catch{if(manual)notify('Не удалось проверить обновление. Проверь интернет.')}
  finally{checking=false}
 }
 function init(){
  if(!('serviceWorker'in navigator))return;
  let hadController=!!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange',async()=>{
   if(!activating){if(hadController&&registration?.active&&navigator.serviceWorker.controller)banner(true);hadController=!!navigator.serviceWorker.controller;return}
   const chosen=wantedWorker;activating=false;wantedWorker=null;
   if(chosen&&navigator.serviceWorker.controller?.scriptURL===chosen.scriptURL&&await safeToReload()){location.reload();return}
   banner(true);notify('Новая версия готова. Заверши действие и нажми «Обновить».');
  });
  void registrationReady().then(()=>check()).catch(()=>{});
  window.addEventListener('online',()=>void check());
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')void check()});
 }
 return Object.freeze({init,check,apply});
})();
