'use strict';
// Glue for the existing QUARTZ Pages app. All attachment loads go via api(),
// so authentication, scope, ETag and offline/cache rules stay centralized.
const QuartzMediaUI=(()=>{
 function context(){
  const stamp=serial,user=me,t=target&&{...target};
  return {modal,close:closeModal,notify,error:fail,
   valid:()=>view==='chat'&&stamp===serial&&me===user&&!!target&&!!t&&target.nick===t.nick&&target.type===t.type,
   get:m=>{if(view!=='chat'||serial!==stamp||me!==user||!t)throw new DOMException('Obsolete request','AbortError');return api('media/get',{id:m.id,...(t.type==='room'?{room:true}:t.type==='saved'?{saved:true}:{})},{},null,'blob')},
   activity:kind=>{if(view==='chat'&&stamp===serial&&me===user&&t?.type==='direct')api('dialog/activity',{nick:t.nick,activity:kind}).catch(()=>{})},show:showMedia,upload:(file,options)=>upload(file,options)};
 }
 async function crop(blob,ctx=context()){
  if(!ctx.valid())return;
  const zoom=E('input'),x=E('input'),y=E('input');
  for(const [el,min,max,value,aria] of [[zoom,'1','3','1','Масштаб'],[x,'-1','1','0','Смещение по горизонтали'],[y,'-1','1','0','Смещение по вертикали']]){
   el.type='range';el.min=min;el.max=max;el.step='0.05';el.value=value;el.setAttribute('aria-label',aria);
  }
  const preview=E('img','quartz-sticker-crop');preview.alt='Предпросмотр квадратного стикера';let previewBlob=null,previewURL=null,stamp=0,timer=null;
  const update=async()=>{const token=++stamp;try{const p=await QuartzMedia.cropSticker(blob,Number(zoom.value),Number(x.value),Number(y.value));if(token!==stamp||!ctx.valid()||!preview.isConnected)return;if(previewURL)URL.revokeObjectURL(previewURL);previewBlob=p;previewURL=QuartzMedia.dialogURL(p);preview.src=previewURL;saveButton.disabled=false}catch(e){ctx.error(e)}};
  for(const el of [zoom,x,y])el.addEventListener('input',()=>{stamp++;saveButton.disabled=true;clearTimeout(timer);timer=setTimeout(update,100)});
  const saveButton=button('В коллекцию',async()=>{if(!ctx.valid()||!previewBlob)throw Error('Дождись предпросмотра');const saved=await QuartzMedia.save(previewBlob);if(ctx.valid()){closeModal();notify(saved?'Стикер добавлен':'Стикер добавлен до выхода из аккаунта');await stickers()}},'primary');
  saveButton.disabled=true;dialog('Создать стикер',preview,append(E('label','quartz-crop-label','Масштаб'),zoom),append(E('label','quartz-crop-label','По горизонтали'),x),append(E('label','quartz-crop-label','По вертикали'),y),saveButton);
  await update();
 }
 async function stickers(){
  const ctx=context();if(!ctx.valid())return;
  const rows=await QuartzMedia.list();if(!ctx.valid())return;
  const picker=E('input');picker.type='file';picker.accept='image/png,image/jpeg,image/gif,image/webp';picker.hidden=true;picker.addEventListener('change',()=>{const blob=picker.files?.[0];if(blob)crop(blob,ctx).catch(fail);picker.value=''});
  const grid=E('div','quartz-sticker-grid');
  // Open the new dialog before allocating preview URLs. closeModal revokes old URLs.
  dialog('Мои стикеры',button('Эмодзи',emojiMenu,'pill'),button('+ Из изображения',()=>picker.click(),'pill'),picker,grid,E('small','','До 50 стикеров, по 1 МБ. Коллекция хранится на этом устройстве.'));
  if(!rows.length)grid.append(E('small','','Добавь стикер из изображения или сообщения.'));
  for(const row of rows){
   const cell=E('div','quartz-sticker-cell');
   if(row.locked)cell.append(E('small','','Старый пароль: стикер недоступен'));
   else{
    const send=button('',async()=>{if(!ctx.valid())return;closeModal();await ctx.upload(new File([row.blob],'Стикер.png',{type:'image/png'}),{kind:'sticker',clientId:uuid()})},'quartz-sticker-send','Отправить стикер');
    const im=E('img');im.alt='Стикер';im.src=QuartzMedia.dialogURL(row.blob);send.append(im);cell.append(send);
   }
   cell.append(button('×',()=>dialog('Убрать из коллекции?',button('Удалить',async()=>{await QuartzMedia.remove(row.id);if(ctx.valid())await stickers()},'primary'),button('Отмена',stickers)),'quartz-sticker-remove','Удалить стикер'));
   grid.append(cell);
  }
 }
 async function addFromMessage(m){
  const ctx=context();if(!ctx.valid()||m.attachment?.evicted||!['photo','sticker'].includes(m.attachment?.kind))return;
  const blob=await ctx.get(m);if(ctx.valid())await crop(blob,ctx);
 }
 async function show(m){return QuartzMedia.showFullscreen(m,context())}
 function recorder(input,send){
  const ctx=context(),controls=QuartzMedia.recordButton({...ctx,valid:()=>ctx.valid()&&!busy&&!input.value.trim()&&!document.getElementById('composer')?.hidden}),{b,flip}=controls;
  function sync(){const text=!!input.value.trim();send.hidden=!text;b.hidden=text;controls.setHasText(text)}
  input.addEventListener('input',sync);sync();return {b,flip,sync};
 }
 // Keyed reconciliation: untouched messages stay connected, so an incoming
 // message does not interrupt an active audio/video player in another bubble.
 function reconcile(list,nodes){
  const previous=new Map([...list.children].filter(n=>n.dataset.id).map(n=>[n.dataset.id,n]));
  const wanted=nodes.map(n=>{
   const old=previous.get(n.dataset.id);
   if(old&&n._quartzFingerprint!==undefined&&old._quartzFingerprint===n._quartzFingerprint){
    const oldDate=old.querySelector('.date'),newDate=n.querySelector('.date');if(oldDate&&newDate)oldDate.textContent=newDate.textContent;
    QuartzMedia.releaseInlineBox(n);return old;
   }
   return n;
  });
  const retained=new Set(wanted);
  for(const old of [...list.children])if(!retained.has(old)){QuartzMedia.releaseInlineBox(old);old.remove()}
  let cursor=list.firstElementChild;
  for(const node of wanted){if(node===cursor)cursor=cursor.nextElementSibling;else list.insertBefore(node,cursor)}
 }
 return {context,crop,stickers,addFromMessage,show,recorder,reconcile};
})();
