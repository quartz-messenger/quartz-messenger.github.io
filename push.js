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
 const update=async(verify=true)=>{
  if(!supported){status.textContent='Установи Кварц через Safari → Поделиться → На экран «Домой», iOS 16.4 или новее.';return}
  if(Notification.permission==='denied'){status.textContent='Разреши уведомления в системных настройках.';return}
  try{const mgr=await qpManager(),sub=await mgr.getSubscription();
   if(!sub){status.textContent='Подписки нет. Нажми «Включить уведомления».';return}
   if(verify)await qpBind(api,sub,qpPreview());
   status.textContent='Подписка подтверждена сервером. Проверь получение уведомления.';
  }catch(e){status.textContent='Не удалось подтвердить подписку'+(e?.status?' (HTTP '+e.status+')':'')+': '+e.message;}
 };
 const persist=()=>localStorage.setItem(QP_PREVIEW,check.checked?'on':'off');
 const enable=button('Включить уведомления',async()=>{
  if(!supported)throw Error('Открой установленное веб-приложение на экране «Домой».');
  // Permission request must happen from the direct tap, not an automatic login/startup.
  const permission=Notification.permission==='granted'?'granted':await Notification.requestPermission();
  if(permission!=='granted'){await update();throw Error('Уведомления не разрешены.')}
  const mgr=await qpManager();
  const config=await api('push/key');if(!config.publicKey)throw Error('Сервер уведомлений ещё не настроен.');
  const expected=qpDecode(config.publicKey);
  let sub=await mgr.getSubscription();
  if(sub?.options?.applicationServerKey&&qpB64(sub.options.applicationServerKey)!==qpB64(expected)){
   await api('push/unsubscribe',{endpoint:sub.endpoint}).catch(()=>{});
   await sub.unsubscribe();sub=null;
  }
  if(!sub)sub=await mgr.subscribe({userVisibleOnly:true,applicationServerKey:expected});
  try{await qpBind(api,sub,check.checked)}catch(e){status.textContent='Ошибка регистрации на сервере'+(e?.status?' (HTTP '+e.status+')':'')+'.';throw e}
  persist();
  await update(false);notify('Уведомления включены.');
 },'primary');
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
 const disable=button('Выключить уведомления',async()=>{await quartzPushOff(api,nick);await update();notify('Уведомления выключены.');},'pill');
 if(!supported){enable.disabled=true;save.disabled=true;disable.disabled=true;test.disabled=true}
 dialog('Уведомления',status,label,E('small','','Если показ текста выключен, на экране будет только «Новое сообщение». Системные параметры iOS также управляют показом.'),enable,test,save,disable);
 void update();
}
