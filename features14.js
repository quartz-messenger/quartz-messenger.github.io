'use strict';
// Local UI additions. Device media is only available after a user gesture and
// OS picker; PWA cannot enumerate the photo library or bypass iOS permissions.
const QuartzFeatures=(()=>{
 const stickers=[['hello','Привет'],['love','Люблю'],['laugh','Смешно'],['cry','Грустно'],['angry','Злюсь'],['surprise','Ого!'],['sleep','Спокойной ночи'],['cool','Круто!'],['yes','Да!'],['no','Нет!'],['thanks','Спасибо'],['party','Ура!']];
 const avatars=new Map();let avatarGeneration=0,active=0,queue=[], avatarBudget=[],pumpTimer=null;
 function clear(){avatars.clear();avatarGeneration++;queue=[];active=0;avatarBudget=[];clearTimeout(pumpTimer)}
 function avatarFor(el,nick,version){if(!version||!nick)return;const key=nick+':'+version,entry=avatars.get(key);if(entry?.data){el.replaceChildren(...profileAvatar(entry.data).childNodes);return}
  const job=entry||{nodes:new Set(),data:null};job.nodes.add(el);if(entry&&Date.now()<(entry.retryAt||Infinity))return;if(entry){job.retryAt=null;}avatars.set(key,job);queue.push({key,job,nick,g:avatarGeneration});if(avatars.size>64){for(const [k,v] of avatars)if(v.data&&k!==key){avatars.delete(k);break}}pump()
 }
 function pump(){clearTimeout(pumpTimer);avatarBudget=avatarBudget.filter(t=>Date.now()-t<60000);while(active<2&&queue.length&&avatarBudget.length<5){const {job,nick,g,key}=queue.shift();if(g!==avatarGeneration)continue;active++;avatarBudget.push(Date.now());api('profile/get',{nick}).then(p=>{if(g!==avatarGeneration||p.nick!==nick)return;job.data=p;for(const e of job.nodes)if(e.isConnected)e.replaceChildren(...profileAvatar(p).childNodes);job.nodes.clear()}).catch(()=>{if(g===avatarGeneration){job.retryAt=Date.now()+60000;job.nodes.clear()}}).finally(()=>{if(g===avatarGeneration){active--;pump()}})}if(queue.length&&avatarBudget.length>=5)pumpTimer=setTimeout(pump,Math.max(100,60000-(Date.now()-avatarBudget[0])))}
 const previewKinds={photo:'Фото',video:'Видео',voice:'Голосовое сообщение',circle:'Видеокружок',sticker:'Стикер',file:'Файл',link:'Ссылка',expired:'Вложение очищено'};
 function preview(last){if(!last)return 'Сообщений пока нет';return (last.outgoing?'Вы: ':'')+(previewKinds[last.kind]||String(last.text||'Сообщение').replace(/\s+/gu,' ').trim())}
 function chatRow(title,nick,last,fn,badge,avatarVersion,verified){const r=row(title,'@'+nick,fn,badge);r.classList.add('q-chat-row');r.querySelector('.identity').append(E('span','q-chat-preview',preview(last)));if(verified)verifiedName(r.querySelector('.identity strong'),title,{verified:true});avatarFor(r.querySelector('.avatar'),nick,avatarVersion);return r}
 function reactions(box,m,t){const p=E('div','q-inline-reactions');for(const r of m.reactions??[]){const caption=r.emoji+' '+r.count;const el=button(caption,async()=>{if(t.type!=='direct')return;await api('message/react',{peer:t.nick,id:m.id,emoji:r.mine?null:r.emoji});await refresh()},'q-reaction'+(r.mine?' mine-reaction':''),caption);if(t.type!=='direct')el.disabled=true;el.setAttribute('aria-pressed',String(!!r.mine));p.append(el)}if(p.children.length)box.append(p)}
 function status(){const b=button('',()=>{}, 'pill connection');b.replaceChildren(E('span','q-status-caption','На связи'),E('small','q-status-details',''));b.setAttribute('aria-expanded','false');
  b.addEventListener('click',async()=>{if(!b.isConnected)return;const expanded=b.getAttribute('aria-expanded')==='true';b.setAttribute('aria-expanded',String(!expanded));const detail=b.querySelector('.q-status-details');if(expanded)return;detail.textContent='quartz.host67.app · Проверка…';const stamp=sessionEpoch;const start=performance.now();try{await QuartzCommerce.ping();if(stamp===sessionEpoch&&b.isConnected)detail.textContent='quartz.host67.app · '+Math.round(performance.now()-start)+' мс'}catch(e){if(stamp===sessionEpoch&&b.isConnected)detail.textContent='quartz.host67.app · Не отвечает'}});
  return b
 }
 function setStatus(b,ok){const caption=b?.querySelector('.q-status-caption');if(caption)caption.textContent=ok?'На связи':'Нет связи';b?.classList.toggle('bad',!ok)}
 document.addEventListener('pointerdown',e=>{const b=document.querySelector('.connection[aria-expanded=true]');if(b&&!b.contains(e.target))b.setAttribute('aria-expanded','false')});
 function tabs(selected){const nav=E('div','q-tabs');for(const [k,l] of [['emoji','Эмодзи'],['quartz','QUARTZ'],['mine','Мои']]){const b=button(l,()=>stickerMenu(k),'pill');b.setAttribute('aria-pressed',String(k===selected));nav.append(b)}return nav}
 async function stickerMenu(kind='emoji'){const ctx=QuartzMediaUI.context();if(!ctx.valid())return;const grid=E('div',kind==='emoji'?'q-emoji-grid':'quartz-sticker-grid');
  if(kind==='mine')return QuartzMediaUI.stickers();
  dialog('Стикеры и эмодзи',tabs(kind),grid);
  if(kind==='emoji'){for(const x of ['😀','😂','❤️','👍','🔥','😢','😮','👎','🤔','😍','🥰','😎','👏','🎉','😴','💎','✨','🤩','🙏','🥳','😅','🙃','😜','😇','😡','😭','🤍','🫶','💜','💚'])grid.append(button(x,()=>{if(!ctx.valid())return;const el=document.getElementById('compose');el.value+=x;el.dispatchEvent(new Event('input'));closeModal()},'q-emoji',x));return}
  for(const [id,title] of stickers){const cell=button('',async()=>{if(!ctx.valid())return;const r=await fetch('./stickers/'+id+'.png',{credentials:'omit',cache:'default'});if(!r.ok)throw Error('Стикер недоступен');const b=await r.blob();if(!ctx.valid()||b.type!=='image/png'||b.size>1048576)throw Error('Не удалось загрузить стикер');closeModal();await ctx.upload(new File([b],title+'.png',{type:'image/png'}),{kind:'sticker',clientId:uuid()})},'q-default-sticker',title);const im=E('img');im.alt=title;im.src='./stickers/'+id+'.png';cell.append(im,E('small','',title));grid.append(cell)}
 }
 function mediaPicker(){const ctx=QuartzMediaUI.context(),grid=E('div','q-media-grid');if(!ctx.valid())return;
  const camera=E('input'),photos=E('input'),files=E('input');for(const f of [camera,photos,files]){f.type='file';f.hidden=true}
  camera.accept='image/*';camera.setAttribute('capture','environment');photos.accept='image/*,video/*';photos.multiple=true;files.multiple=true;
  const selection=E('div','q-chosen-media');let chosen=[];const send=button('Отправить',async()=>{const parts=chosen.slice();if(!ctx.valid())return;closeModal();for(const f of parts){if(!ctx.valid())break;if(!f.size||f.size>15*1048576){notify('Файл превышает лимит 15 МБ');continue}await ctx.upload(f)}},'primary');send.disabled=true;
  function redraw(){selection.replaceChildren();for(const [i,f] of chosen.entries()){const cell=append(E('div','q-picked'),E('small','',f.name),button('×',()=>{chosen.splice(i,1);redraw()},'','Убрать '+f.name));if(/^image\/(jpeg|png|gif|webp)$/.test(f.type)&&f.size<=15*1048576){const im=E('img');im.alt='';im.src=QuartzMedia.dialogURL(f);cell.prepend(im)}selection.append(cell)}send.disabled=chosen.length===0;send.textContent=chosen.length?'Отправить · '+chosen.length:'Отправить'}
  for(const f of [camera,photos,files])f.addEventListener('change',()=>{chosen=[...chosen,...[...f.files].filter(x=>x.size>0&&x.size<=15*1048576)].slice(0,8);if([...f.files].some(x=>x.size>15*1048576))notify('Некоторые файлы больше 15 МБ');f.value='';redraw()});
  for(const [glyph,title,f] of [['📷','Камера',camera],['▧','Фото и видео',photos],['▤','Файлы',files]])grid.append(append(button('',()=>f.click(),'q-media-tile',title),E('span','',glyph),E('strong','',title)));
  dialog('Вложения',grid,camera,photos,files,E('small','','До 15 МБ на файл. Выбери фото или видео в медиатеке устройства.'),selection,send)
 }
 return {clear,chatRow,preview,reactions,status,setStatus,tabs,stickerMenu,mediaPicker}
})();
