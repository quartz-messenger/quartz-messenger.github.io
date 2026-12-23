'use strict';
// Web Push opt-in. No access tokens, endpoints or keys are persisted by this helper.
const QP_PREVIEW='quartz-pages-push-preview';
const qpAvailable=()=>typeof Notification!=='undefined'&&'serviceWorker'in navigator&&'PushManager'in window;
const qpB64=buffer=>btoa(String.fromCharCode(...new Uint8Array(buffer))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/g,'');
const qpDecode=key=>Uint8Array.from(atob(key.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-key.length%4)%4)),c=>c.charCodeAt(0));
const qpPreview=()=>localStorage.getItem(QP_PREVIEW)!=='off';
async function qpRegistration(){
 if(!qpAvailable())throw Error('Для уведомлений установи Кварц на экран «Домой» и открой приложение (iOS 16.4+).');
 const sw=await Promise.race([navigator.serviceWorker.ready,new Promise((_,reject)=>setTimeout(()=>reject(Error('Не удалось запустить уведомления. Обнови приложение.')),5000))]);
 if(sw.scope!==new URL('./',location.href).href)throw Error('Не удалось подключить отдельный сервис Кварца. Обнови приложение.');
 return sw;
}
async function qpManager(){return (await qpRegistration()).pushManager;}
async function qpBind(api,sub,preview){
 const p=sub.getKey('p256dh'),a=sub.getKey('auth');
 if(!p||!a)throw Error('Браузер не создал ключи уведомлений.');
 return api('push/subscribe',{endpoint:sub.endpoint,p256dh:qpB64(p),auth:qpB64(a),preview});
}
async function quartzPushRestore(api,_nick){
 // No system permission prompt on login, only rebind an already opted-in device.
 if(!qpAvailable()||Notification.permission!=='granted')return;
 const mgr=await qpManager(),sub=await mgr.getSubscription();
 if(!sub)return;
 await qpBind(api,sub,qpPreview());
}
async function quartzPushOff(api,_nick){
 if(!qpAvailable())return;
 const mgr=await qpManager(),sub=await mgr.getSubscription();
 if(!sub)return;
 let failed=false;
 try{await api('push/unsubscribe',{endpoint:sub.endpoint})}catch{failed=true}
 await sub.unsubscribe();
 if(failed)throw Error('Уведомления отключены на устройстве. Сервер недоступен.');
}
function quartzPushSettings(api,nick,E,button,dialog,notify){
 const label=E('label','card'),check=E('input'),status=E('small','','Проверка уведомлений…');
 check.type='checkbox';check.checked=qpPreview();
 label.append(check,E('span','','Показывать имя отправителя и текст сообщения на экране блокировки'));
 const supported=qpAvailable();
 let prepared=null,preparing=false,running=false;
 const persist=()=>localStorage.setItem(QP_PREVIEW,check.checked?'on':'off');
 const enable=E('button','primary','Включить уведомления');enable.type='button';
 const update=async(verify=true)=>{
  if(!supported){status.textContent='Установи Кварц через Safari → Поделиться → На экран «Домой», iOS 16.4 или новее.';return}
  if(Notification.permission==='denied'){status.textContent='Разреши уведомления в системных настройках.';return}
  if(preparing)return;preparing=true;enable.disabled=true;
  try{
   // Load SW, existing subscription, and the public VAPID key BEFORE the user gesture.
   // Safari requires PushManager.subscribe itself to start during the tap.
   const [mgr,config]=await Promise.all([qpManager(),api('push/key')]);
   if(!config.publicKey)throw Error('Сервер уведомлений ещё не настроен.');
   const expected=qpDecode(config.publicKey),sub=await mgr.getSubscription();
   prepared={mgr,expected,sub};
   if(!sub){status.textContent='Нажми «Включить уведомления», чтобы зарегистрировать устройство.';return}
   if(sub.options?.applicationServerKey&&qpB64(sub.options.applicationServerKey)!==qpB64(expected)){status.textContent='Подписку нужно обновить. Нажми «Включить уведомления».';return}
   if(verify)await qpBind(api,sub,qpPreview());
   status.textContent='Подписка подтверждена сервером. Проверь получение уведомления.';
  }catch(e){status.textContent='Не удалось подтвердить подписку'+(e?.status?' (HTTP '+e.status+')':'')+'. '+(e.message||'Ошибка подключения');}
  finally{preparing=false;enable.disabled=!supported||running;}
 };
 async function finishEnable(sub){
  try{prepared.sub=await sub;await qpBind(api,prepared.sub,check.checked);persist();
   status.textContent='Подписка подтверждена сервером. Проверь получение уведомления.';notify('Уведомления включены.');
  }catch(e){status.textContent='Не удалось включить уведомления'+(e?.status?' (HTTP '+e.status+')':'')+'. '+(e?.name==='NotAllowedError'?'Проверь системное разрешение iOS.':e.message||'Ошибка подключения');}
  finally{running=false;enable.disabled=!supported;}
 }
 enable.addEventListener('click',()=>{
  if(!supported||running||preparing)return;
  if(Notification.permission==='denied'){status.textContent='Разреши уведомления в системных настройках.';return}
  if(!prepared){void update();return}
  const {mgr,expected,sub}=prepared;
  running=true;enable.disabled=true;
  if(sub?.options?.applicationServerKey&&qpB64(sub.options.applicationServerKey)!==qpB64(expected)){
   // Removing an old key takes async work; require a fresh tap for the new subscription.
   void (async()=>{try{await api('push/unsubscribe',{endpoint:sub.endpoint}).catch(()=>{});await sub.unsubscribe();prepared.sub=null;
     status.textContent='Старая подписка удалена. Нажми «Включить уведомления» ещё раз.';
    }catch(e){status.textContent='Не удалось обновить подписку. '+e.message}finally{running=false;enable.disabled=false}})();return;
  }
  // No await, permission prompt, key fetch, or timer before this call.
  try{const requested=sub||mgr.subscribe({userVisibleOnly:true,applicationServerKey:expected});void finishEnable(requested)}
  catch(e){running=false;enable.disabled=false;status.textContent='Не удалось начать подписку. '+e.message}
 });
 const save=button('Сохранить показ текста',async()=>{
  if(supported&&Notification.permission==='granted'){const sub=await (await qpManager()).getSubscription();if(sub)await qpBind(api,sub,check.checked)}
  persist();notify('Настройка сохранена.');
 },'pill');
 const test=button('Проверить уведомление',async()=>{
  if(Notification.permission!=='granted')throw Error('Сначала разреши уведомления.');
  const sw=await qpRegistration();
  await sw.showNotification('Кварц',{body:'Проверка уведомлений на этом устройстве',tag:'quartz-local-test',icon:new URL('icon-192.png',sw.scope).href,data:{type:'quartz-chat'}});
  notify('Тест передан iOS. Проверь Центр уведомлений.');
 },'pill');
 const disable=button('Выключить уведомления',async()=>{await quartzPushOff(api,nick);prepared=null;await update();notify('Уведомления выключены.');},'pill');
 if(!supported){enable.disabled=true;save.disabled=true;disable.disabled=true;test.disabled=true}
 dialog('Уведомления',status,label,E('small','','Если показ текста выключен, на экране будет только «Новое сообщение». Системные параметры iOS также управляют показом.'),enable,test,save,disable);
 void update();
}
