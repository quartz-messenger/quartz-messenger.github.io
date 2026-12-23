'use strict';
// QUARTZ Pages media helpers. Uses only authenticated API and same-origin local JS.
globalThis.QuartzMedia=(()=>{
 const MAX=15*1024*1024, STICKER_MAX=1024*1024, MAX_STICKERS=50;
 let account=null,aes=null,generation=0,memory=[],dbPromise=null,record=null,mode='voice';
 const make=(tag,cls,label)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(label!==undefined)n.textContent=label;return n};
 const durationLabel=ms=>{const s=Math.floor((ms||0)/1000);return Math.floor(s/60)+':'+String(s%60).padStart(2,'0')};
 const imageType=x=>['image/jpeg','image/png','image/gif','image/webp'].includes(x);
 const bad=()=>{throw new Error('Записанный MP4 не совместим с Кварцем')};
 // MediaRecorder on WebKit often writes fragmented MP4 with zero mvhd duration.
 // Compute the duration from actual fragment sample tables, then fill the header.
 // Do not change sizes, packet offsets or encoded samples.
 function normalizeMp4(input,kind){
  const b=input instanceof Uint8Array?new Uint8Array(input):new Uint8Array(input);
  if(b.length<32||b.length>MAX)bad();
  const v=new DataView(b.buffer,b.byteOffset,b.byteLength),u32=i=>v.getUint32(i),u64=i=>Number(v.getBigUint64(i)),tag=i=>String.fromCharCode(...b.subarray(i,i+4));
  let seen=0;
  function boxes(s,e){const a=[];for(let p=s;p<e;){if(++seen>(kind==='voice'?24000:4096)||p+8>e)bad();let n=u32(p),h=8;if(n===1){if(p+16>e)bad();n=u64(p+8);h=16}else if(n===0)n=e-p;if(!Number.isSafeInteger(n)||n<h||p+n>e)bad();a.push({t:tag(p+4),s:p+h,e:p+n});p+=n}return a}
  const children=x=>boxes(x.s,x.e),one=(a,t)=>a.find(x=>x.t===t),need=(x,n)=>{if(!x||x.s+n>x.e)bad();return x.s};
  const top=boxes(0,b.length);if(top[0]?.t!=='ftyp'||!top.some(x=>x.t==='mdat'&&x.e>x.s))bad();
  const moov=one(top,'moov'),movie=moov&&children(moov),mvhd=movie&&one(movie,'mvhd');
  const p=need(mvhd,20),wide=b[p]===1;if(!wide&&b[p]!==0)bad();if(wide)need(mvhd,32);
  const scale=u32(p+(wide?20:12)),pos=p+(wide?24:16);if(!scale)bad();
  const tracks=new Map(),defaults=new Map();
  for(const tram of movie.filter(x=>x.t==='trak')){
   const tr=children(tram),tk=one(tr,'tkhd'),mdia=one(tr,'mdia');if(!tk||!mdia)bad();
   const k=need(tk,20),kw=b[k]===1;if(kw)need(tk,24);else if(b[k]!==0)bad();
   const id=u32(k+(kw?20:12)),md=children(mdia),mh=one(md,'mdhd'),h=one(md,'hdlr');
   const m=need(mh,20),mw=b[m]===1;if(mw)need(mh,32);else if(b[m]!==0)bad();
   const timescale=u32(m+(mw?20:12)),ht=tag(need(h,12)+8);
   if(!id||!timescale||tracks.has(id))bad();
   const minf=one(md,'minf'),stbl=minf&&one(children(minf),'stbl'),stsd=stbl&&one(children(stbl),'stsd');
   let codec='';if(stsd){const d=need(stsd,16);if(u32(d+4)>0)codec=tag(d+12)}
   tracks.set(id,{timescale,ht,codec,total:0,first:Infinity,last:0});
  }
  const audio=[...tracks.values()].some(t=>t.ht==='soun'&&t.codec==='mp4a'),video=[...tracks.values()].some(t=>t.ht==='vide'&&['avc1','avc3'].includes(t.codec));
  const hasVideo=[...tracks.values()].some(t=>t.ht==='vide');
  if(!audio||(kind==='voice'?hasVideo:!video))bad();
  let seconds=(wide?u64(pos):u32(pos))/scale;
  if(seconds===0){
   const mvex=one(movie,'mvex');if(!mvex)bad();
   for(const t of children(mvex).filter(x=>x.t==='trex')){const q=need(t,24);defaults.set(u32(q+4),u32(q+12))}
   let samples=0;
   for(const moof of top.filter(x=>x.t==='moof')){
    for(const traf of children(moof).filter(x=>x.t==='traf')){
     const parts=children(traf),tf=one(parts,'tfhd'),r=need(tf,8),flags=u32(r)&0xffffff,id=u32(r+4),track=tracks.get(id);if(!track)bad();
     let off=r+8;const skip=n=>{if(off+n>tf.e)bad();off+=n};
     if(flags&1)skip(8);if(flags&2)skip(4);
     let def=defaults.get(id)||0;if(flags&8){if(off+4>tf.e)bad();def=u32(off);skip(4)}
     if(flags&16)skip(4);if(flags&32)skip(4);
     const td=one(parts,'tfdt');let start=track.last;
     if(td){const q=need(td,8);if(b[q]===1){need(td,12);start=u64(q+4)}else if(b[q]===0)start=u32(q+4);else bad();}
     if(!Number.isSafeInteger(start)||start<0)bad();let local=0;
     for(const run of parts.filter(x=>x.t==='trun')){
      const q=need(run,8),f=u32(q)&0xffffff,count=u32(q+4);if((samples+=count)>100000)bad();let idx=q+8;
      if(f&1)idx+=4;if(f&4)idx+=4;
      for(let j=0;j<count;j++){
       if(idx>run.e)bad();let duration=def;
       if(f&0x100){if(idx+4>run.e)bad();duration=u32(idx);idx+=4}
       if(f&0x200)idx+=4;if(f&0x400)idx+=4;if(f&0x800)idx+=4;
       if(idx>run.e||!duration||!Number.isSafeInteger(local+=duration))bad();
      }
     }
     if(local){track.first=Math.min(track.first,start);track.last=Math.max(track.last,start+local);track.total+=local;}
    }
   }
   seconds=Math.max(0,...[...tracks.values()].filter(t=>t.total>0).map(t=>Math.max(t.total,t.last-t.first)/t.timescale));
   if(!Number.isFinite(seconds)||seconds<=0||seconds>(kind==='voice'?600:60))bad();
   const ticks=Math.ceil(seconds*scale);if(!Number.isSafeInteger(ticks)||(!wide&&ticks>0xffffffff))bad();
   if(wide)v.setBigUint64(pos,BigInt(ticks));else v.setUint32(pos,ticks);
   seconds=ticks/scale;
  }
  if(!Number.isFinite(seconds)||seconds<=0||seconds>(kind==='voice'?600:60))bad();
  return {bytes:b,durationMs:Math.round(seconds*1000)};
 }
 function req(r){return new Promise((ok,no)=>{r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)})}
 function txDone(tx){return new Promise((ok,no)=>{tx.oncomplete=ok;tx.onerror=()=>no(tx.error);tx.onabort=()=>no(tx.error||new Error('База стикеров недоступна'))})}
 function db(){
  if(!globalThis.indexedDB)throw Error('Локальное хранилище недоступно');
  if(!dbPromise){const r=indexedDB.open('quartz-pages-stickers-v1',1);r.onupgradeneeded=()=>{r.result.createObjectStore('accounts',{keyPath:'owner'});r.result.createObjectStore('stickers',{keyPath:['owner','id']}).createIndex('owner','owner')};dbPromise=req(r).catch(e=>{dbPromise=null;throw e})}return dbPromise;
 }
 async function unlock(owner,password){
  clear();const g=generation;account=owner;
  let secret;
  try{
   const d=await db(),tx=d.transaction('accounts','readwrite'),done=txDone(tx),s=tx.objectStore('accounts');let meta=await req(s.get(owner));
   if(!meta){meta={owner,salt:crypto.getRandomValues(new Uint8Array(16))};s.put(meta)}
   await done;if(g!==generation)return;
   let key;
   if(typeof password==='string'){
    secret=new TextEncoder().encode(password);
    const base=await crypto.subtle.importKey('raw',secret,{name:'PBKDF2'},false,['deriveKey']);
    key=await crypto.subtle.deriveKey({name:'PBKDF2',salt:meta.salt,iterations:310000,hash:'SHA-256'},base,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
   }else{
    if(!password?.key||password.key.extractable!==false||String(password.salt)!==String(meta.salt))throw Error('Sticker key unavailable');
    key=password.key;
   }
   if(g===generation){aes=key;return {key,salt:meta.salt}}
  }catch{if(g===generation)aes=null}finally{secret?.fill(0)}
 }
 function clear(){generation++;account=null;aes=null;memory=[];cancelRecording();stopVoice();disposeInline();releaseDialog();}
 function aad(owner,id){return new TextEncoder().encode('quartz-sticker-v1:'+owner+':'+id)}
 async function records(owner,key){
  const d=await db(),tx=d.transaction('stickers','readonly'),done=txDone(tx),rows=await req(tx.objectStore('stickers').index('owner').getAll(owner));await done;
  return Promise.all(rows.map(async x=>{try{const bytes=await crypto.subtle.decrypt({name:'AES-GCM',iv:x.iv,additionalData:aad(owner,x.id)},key,x.cipher);return {id:x.id,blob:new Blob([bytes],{type:'image/png'}),added:x.added}}catch{return {id:x.id,locked:true,added:x.added}}}))
 }
 async function list(){
  const g=generation,owner=account,key=aes;if(!owner)return [];
  let out=memory.slice();if(key){try{out=await records(owner,key)}catch{out=memory.slice()}}
  return generation===g?out.sort((a,b)=>a.added-b.added):[];
 }
 async function save(blob){
  const owner=account,key=aes,g=generation;if(!owner)throw Error('Войди в аккаунт');
  if(blob.type!=='image/png'||!blob.size||blob.size>STICKER_MAX)throw Error('Стикер: PNG до 1 МБ');
  const rows=await list();if(g!==generation)throw new DOMException('Obsolete request','AbortError');if(rows.length>=MAX_STICKERS)throw Error('Не более 50 стикеров');
  const id=crypto.randomUUID(),added=Date.now();
  if(!key){memory.push({id,added,blob});return false}
  const iv=crypto.getRandomValues(new Uint8Array(12)),cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad(owner,id)},key,await blob.arrayBuffer());
  if(g!==generation)throw new DOMException('Obsolete request','AbortError');
  const d=await db();if(g!==generation)throw new DOMException('Obsolete request','AbortError');const tx=d.transaction('stickers','readwrite'),done=txDone(tx),s=tx.objectStore('stickers');
  const count=await req(s.index('owner').count(owner));if(count>=MAX_STICKERS){tx.abort();await done.catch(()=>{});throw Error('Не более 50 стикеров')}
  s.add({owner,id,iv,cipher,added});await done;return true;
 }
 async function remove(id){
  const owner=account,g=generation;if(!owner)return;memory=memory.filter(x=>x.id!==id);
  if(aes){const d=await db();if(g!==generation)return;const tx=d.transaction('stickers','readwrite'),done=txDone(tx);tx.objectStore('stickers').delete([owner,id]);await done}
 }
 async function decodeImage(blob){const url=URL.createObjectURL(blob);try{const im=new Image();im.src=url;await im.decode();if(im.naturalWidth<1||im.naturalHeight<1||im.naturalWidth*im.naturalHeight>50000000)throw Error('Слишком большое изображение');return im}finally{URL.revokeObjectURL(url)}}
 async function cropSticker(blob,zoom=1,dx=0,dy=0){
  if(!imageType(blob.type)||!blob.size||blob.size>MAX)throw Error('Выбери PNG, JPEG, GIF или WebP до 15 МБ');
  const im=await decodeImage(blob),w=im.naturalWidth,h=im.naturalHeight,side=Math.min(w,h)/Math.max(1,zoom),x=(w-side)/2+(w-side)/2*dx,y=(h-side)/2+(h-side)/2*dy;
  const c=make('canvas');c.width=c.height=320;c.getContext('2d').drawImage(im,x,y,side,side,0,0,320,320);
  const png=await new Promise(r=>c.toBlob(r,'image/png'));if(!png||png.size>STICKER_MAX)throw Error('Не удалось создать стикер до 1 МБ');return png;
 }
 function icon(recMode){const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('width','24');svg.setAttribute('height','24');svg.setAttribute('aria-hidden','true');const path=document.createElementNS(svg.namespaceURI,'path');path.setAttribute('d',recMode==='voice'?'M12 15a3 3 0 003-3V6a3 3 0 00-6 0v6a3 3 0 003 3z M5 11v1a7 7 0 0014 0v-1 M12 19v3 M9 22h6':'M3 7a2 2 0 012-2h10a2 2 0 012 2v10a2 2 0 01-2 2H5a2 2 0 01-2-2z M17 10l4-3v10l-4-3');path.setAttribute('fill','none');path.setAttribute('stroke','currentColor');path.setAttribute('stroke-width','1.8');path.setAttribute('stroke-linecap','round');path.setAttribute('stroke-linejoin','round');svg.append(path);return svg}
 function recorderMime(kind){
  if(!globalThis.MediaRecorder||!navigator.mediaDevices?.getUserMedia)return null;
  const choices=kind==='voice'?['audio/mp4;codecs=mp4a.40.2','audio/mp4']:['video/mp4;codecs=avc1.42001e,mp4a.40.2','video/mp4'];
  return choices.find(x=>MediaRecorder.isTypeSupported(x))||null;
 }
 let preferredFacing='user',finishing=0;
 const videoConstraints=facing=>({facingMode:{exact:facing},width:{ideal:480},height:{ideal:480},frameRate:{ideal:24,max:30}});
 const preferredConstraints=facing=>({...videoConstraints(facing),facingMode:{ideal:facing}});
 function stopTracks(s){s?.getTracks().forEach(t=>t.stop())}
 function stopRecordingTracks(r){cancelAnimationFrame(r.drawFrame||0);r.preview?.pause?.();if(r.preview)r.preview.srcObject=null;for(const stream of new Set([r.stream,r.cameraStream,r.stableStream,r.canvasStream]))stopTracks(stream)}
 function releaseRecording(r){clearTimeout(r.limit);clearInterval(r.timer);clearInterval(r.activityTimer);r.overlay?.remove();stopRecordingTracks(r)}
 function cancelRecording(){if(record){const r=record;record=null;r.discard=true;r.held=false;releaseRecording(r);if(r.rec?.state==='recording')try{r.rec.stop()}catch{}}}
 function stableCircle(r){
  // MediaRecorder must see the same tracks from start to finish. Replacing
  // a stream's video track mid-recording is not portable. A square canvas
  // track remains stable while the camera-only input changes.
  const canvas=make('canvas');canvas.width=canvas.height=480;
  const c=canvas.getContext('2d',{alpha:false});
  if(!c||typeof canvas.captureStream!=='function'||typeof MediaStream!=='function')return null;
  c.fillStyle='#000';c.fillRect(0,0,480,480);
  let stream;
  try{
   stream=canvas.captureStream(24);if(!stream.getVideoTracks().length)throw Error('No canvas track');
   const stable=new MediaStream([...r.stream.getAudioTracks(),...stream.getVideoTracks()]);
   r.canvasStream=stream;r.stableStream=stable;
   const draw=()=>{
    if(record!==r||!r.held&&!r.locked||r.discard)return;
    const v=r.preview;
    if(v?.readyState>=2&&v.videoWidth&&v.videoHeight){
     const side=Math.min(v.videoWidth,v.videoHeight);
     try{c.drawImage(v,(v.videoWidth-side)/2,(v.videoHeight-side)/2,side,side,0,0,480,480)}catch{}
    }
    r.drawFrame=requestAnimationFrame(draw);
   };
   draw();return stable;
  }catch{stopTracks(stream);r.canvasStream=null;r.stableStream=null;return null}
 }
 async function switchCamera(r){
  if(record!==r||r.kind!=='circle'||!r.held||r.switching||!r.stableStream||r.rec?.state!=='recording')return;
  r.switching=true;r.flip.disabled=true;
  const prior=r.cameraStream||r.stream,old=prior.getVideoTracks()[0],oldFacing=r.facing,next=oldFacing==='user'?'environment':'user';
  // iOS commonly allows only one physical capture camera at a time. Stop
  // video only, retain microphone and frozen last canvas frame while opening.
  const priorId=old?.getSettings?.().deviceId;old?.stop();
  let incoming;
  try{
   incoming=await navigator.mediaDevices.getUserMedia({audio:false,video:videoConstraints(next)});
   if(record!==r||!r.held||r.discard){stopTracks(incoming);return}
   const track=incoming.getVideoTracks()[0],got=track?.getSettings?.().facingMode,deviceId=track?.getSettings?.().deviceId;
   if(!track||got&&got!==next||priorId&&deviceId&&priorId===deviceId){stopTracks(incoming);incoming=null;throw Error('Camera unchanged')}
   r.cameraStream=incoming;r.facing=next;preferredFacing=next;
   r.preview.srcObject=incoming;r.preview.classList.toggle('rear',next==='environment');r.preview.play().catch(()=>{});
   r.ctx.notify(next==='user'?'Фронтальная камера':'Задняя камера');
  }catch{
   stopTracks(incoming);
   if(record!==r||!r.held||r.discard)return;
   try{
    // Do not lose the recorded segment if the other lens is unavailable.
    const restored=await navigator.mediaDevices.getUserMedia({audio:false,video:priorId?{...preferredConstraints(oldFacing),deviceId:{exact:priorId}}:preferredConstraints(oldFacing)});
    if(record!==r||!r.held||r.discard){stopTracks(restored);return}
    r.cameraStream=restored;r.preview.srcObject=restored;r.preview.play().catch(()=>{});r.ctx.notify('Другая камера недоступна. Запись продолжается.');
   }catch{if(record===r){r.ctx.notify('Камера недоступна. Нажми «Отправить» или «Отмена».');r.locked=true}}
  }finally{if(record===r){r.switching=false;r.flip.disabled=false;const audio=r.stream.getAudioTracks()[0];if(audio?.readyState==='ended'){r.ctx.notify('Микрофон отключился при смене камеры');finishRecording(false,r)}}}
 }
 async function startRecording(kind,ctx){
  if(record)return;const mime=recorderMime(kind);if(!mime){ctx.notify('Браузер не поддерживает совместимую запись MP4. На iPhone открой Safari.');return}
  const r={kind,ctx,held:true,locked:false,discard:false,chunks:[],bytes:0,facing:preferredFacing};record=r;
  try{
   r.stream=await navigator.mediaDevices.getUserMedia(kind==='voice'?{audio:{channelCount:{ideal:1},echoCancellation:true,noiseSuppression:true},video:false}:{audio:true,video:preferredConstraints(r.facing)});
   if(record!==r||!r.held||!ctx.valid()){stopTracks(r.stream);if(record===r)record=null;return}
   const overlay=make('div','quartz-record-overlay'),line=make('div','quartz-record-line','● 0:00 · отпусти, чтобы отправить');r.overlay=overlay;
   const controls=make('div','quartz-record-controls');
   const action=(text,handler)=>{const b=make('button','pill',text);b.type='button';b.addEventListener('click',handler);controls.append(b);return b};
   let recorderStream=r.stream;
   if(kind==='circle'){
    const preview=make('video','quartz-record-preview');r.preview=preview;r.cameraStream=r.stream;
    r.facing=r.stream.getVideoTracks()[0]?.getSettings?.().facingMode||r.facing;
    preview.srcObject=r.stream;preview.muted=true;preview.autoplay=true;preview.playsInline=true;preview.classList.toggle('rear',r.facing==='environment');overlay.append(preview);
    r.flip=action('↻ Камера',()=>void switchCamera(r));r.flip.setAttribute('aria-label','Переключить камеру во время записи');
   }
   overlay.append(line,controls);document.body.append(overlay);r.preview?.play().catch(()=>{});
   if(kind==='circle')recorderStream=stableCircle(r)||r.stream;
   const options={mimeType:mime,audioBitsPerSecond:kind==='voice'?40000:64000,...(kind==='circle'?{videoBitsPerSecond:950000}:{})};
   try{r.rec=new MediaRecorder(recorderStream,options)}catch(e){
    if(recorderStream===r.stream)throw e;
    cancelAnimationFrame(r.drawFrame||0);stopTracks(r.canvasStream);r.canvasStream=null;r.stableStream=null;
    r.rec=new MediaRecorder(r.stream,options);
   }
   if(kind==='circle'&&!r.stableStream){r.flip.disabled=true;r.flip.title='Браузер не поддерживает смену камеры во время записи';r.flip.textContent='Камеру можно выбрать до записи'}
   r.send=action('Отправить',()=>finishRecording(true,r));action('Отмена',()=>finishRecording(false,r));
   r.rec.ondataavailable=e=>{if(e.data.size){r.chunks.push(e.data);r.bytes+=e.data.size;if(r.bytes>MAX-512*1024&&r.rec.state==='recording')finishRecording(r.bytes<=MAX,r)}};
   r.rec.onerror=()=>{ctx.notify('Ошибка записи. Если камера не переключается, выбери её до записи.');finishRecording(false,r)};
   r.rec.onstop=async()=>{
    finishing++;releaseRecording(r);ctx.activity?.(null);if(record===r)record=null;
    try{if(r.discard||!ctx.valid()||performance.now()-r.started<420)return;const blob=new Blob(r.chunks);if(blob.size>MAX||!blob.size)throw Error('Запись должна быть до 15 МБ');const normalized=normalizeMp4(await blob.arrayBuffer(),kind);if(!ctx.valid())return;const file=new File([normalized.bytes],kind==='voice'?'Голосовое.m4a':'Видеокружок.mp4',{type:kind==='voice'?'audio/mp4':'video/mp4'});await ctx.upload(file,{kind,durationMs:normalized.durationMs,clientId:crypto.randomUUID()})}
    catch(e){ctx.error(e)}finally{finishing--}
   };
   r.started=performance.now();r.rec.start(500);ctx.activity?.(kind);r.activityTimer=setInterval(()=>ctx.activity?.(kind),4500);r.limit=setTimeout(()=>finishRecording(true,r),kind==='voice'?598000:58000);r.timer=setInterval(()=>{line.textContent='● '+durationLabel(performance.now()-r.started)+(r.locked?' · запись закреплена':' · отпусти для отправки, свайп ↑ — закрепить')},250);
  }catch(e){if(record===r)record=null;releaseRecording(r);if(r.held)ctx.notify(e.name==='NotAllowedError'?'Разреши микрофон и камеру в настройках Safari':'Не удалось начать запись')}
 }
 function finishRecording(send,r=record){if(!r||record!==r)return;r.held=false;r.locked=false;r.discard=!send;clearTimeout(r.limit);clearInterval(r.timer);clearInterval(r.activityTimer);if(!r.rec){record=null;stopRecordingTracks(r);return}if(r.rec.state==='recording')r.rec.stop()}
 function recordButton(ctx){
  const b=make('button','primary send quartz-record-button'),flip=make('button','attach quartz-camera-choice','↻');b.type=flip.type='button';let hold=null,pressed=false,didHold=false,startY=0;
  let inputHasText=false;
  const label=()=>{b.replaceChildren(icon(mode));b.setAttribute('aria-label',mode==='voice'?'Голосовое сообщение. Нажми для переключения, удерживай для записи':'Видеокружок. Нажми для переключения, удерживай для записи');b.title=mode==='voice'?'Голосовое · удерживай':'Видеокружок · удерживай';flip.hidden=mode!=='circle'||inputHasText;flip.setAttribute('aria-label',preferredFacing==='user'?'Фронтальная камера, изменить на заднюю':'Задняя камера, изменить на фронтальную')};
  label();
  flip.addEventListener('click',()=>{if(record)return;preferredFacing=preferredFacing==='user'?'environment':'user';label();ctx.notify(preferredFacing==='user'?'Фронтальная камера выбрана':'Задняя камера выбрана')});
  b.addEventListener('pointerdown',e=>{if(e.button!==0||pressed||record)return;e.preventDefault();pressed=true;didHold=false;startY=e.clientY;b.setPointerCapture?.(e.pointerId);hold=setTimeout(()=>{if(!pressed)return;didHold=true;if(ctx.valid())startRecording(mode,ctx)},320)});
  b.addEventListener('pointermove',e=>{if(pressed&&didHold&&record?.ctx===ctx&&record.rec?.state==='recording'&&startY-e.clientY>50)record.locked=true;});
  function release(send){if(!pressed)return;pressed=false;clearTimeout(hold);if(didHold){if(record?.ctx===ctx&&(!record.locked||!send))finishRecording(send);return}if(send){mode=mode==='voice'?'circle':'voice';label();ctx.notify(mode==='voice'?'Голосовое: удерживай кнопку':'Видеокружок: удерживай кнопку')}}
  b.addEventListener('pointerup',()=>release(true));b.addEventListener('pointercancel',()=>release(false));b.addEventListener('lostpointercapture',()=>release(false));b.addEventListener('contextmenu',e=>e.preventDefault());
  b.addEventListener('click',e=>{if(e.detail!==0)return;if(record?.ctx===ctx)finishRecording(true);else startRecording(mode,ctx)});
  return {b,flip,setHasText:has=>{inputHasText=has;label()}};
 }
 if(typeof document!=='undefined')document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')cancelRecording()});
 const inlineUrls=new Map(),dialogUrls=new Set();let observer=null,fullDialog=null;
 // One session-owned audio element lives outside the replaceable app DOM.
 let voice=null,voiceToken=0;
 function voiceKey(m){return JSON.stringify([me,target?.type,target?.nick,target?.createdAt??null,m.id])}
 function voiceButtons(){for(const b of document.querySelectorAll('[data-q18-voice-key]')){const same=voice&&b.dataset.q18VoiceKey===voice.key;b.textContent=(same&&!voice.player.paused?'Ⅱ ':'▶ ')+b.dataset.duration;b.setAttribute('aria-label',same&&!voice.player.paused?'Поставить голосовое на паузу':'Воспроизвести голосовое')}}
 function sessionHandler(action,handler){try{navigator.mediaSession?.setActionHandler(action,handler)}catch{}}
 function stopVoice(){voiceToken++;const old=voice;voice=null;if(old){old.player.pause();old.player.removeAttribute('src');old.player.load();old.bar.remove();URL.revokeObjectURL(old.url)}document.body?.classList.remove('q18-voice-active');try{if(navigator.mediaSession){navigator.mediaSession.metadata=null;navigator.mediaSession.playbackState='none'}}catch{}for(const a of ['play','pause','seekbackward','seekforward','seekto','stop'])sessionHandler(a,null);voiceButtons()}
 function stopVoiceForRoom(nick){if(voice?.scope?.type==='room'&&voice.scope.nick===nick)stopVoice()}
 function voiceSession(v){const p=v.player;try{if(navigator.mediaSession&&typeof MediaMetadata==='function')navigator.mediaSession.metadata=new MediaMetadata({title:'Голосовое сообщение',artist:'QUARTZ',artwork:[{src:new URL('./icon-192.png',location.href).href,sizes:'192x192',type:'image/png'}]})}catch{}
  sessionHandler('play',()=>{if(voice===v)p.play().catch(()=>{})});sessionHandler('pause',()=>{if(voice===v)p.pause()});sessionHandler('seekbackward',d=>{if(voice===v)p.currentTime=Math.max(0,p.currentTime-(d.seekOffset||10))});sessionHandler('seekforward',d=>{if(voice===v)p.currentTime=Math.min(p.duration||Infinity,p.currentTime+(d.seekOffset||10))});sessionHandler('seekto',d=>{if(voice===v&&Number.isFinite(d.seekTime))p.currentTime=d.seekTime});sessionHandler('stop',()=>{if(voice===v)stopVoice()})
 }
 async function startVoice(m,ctx,wrap,play){
  const key=voiceKey(m),existing=voice;if(existing?.key===key){if(existing.player.paused)existing.player.play().catch(()=>{});else existing.player.pause();if(!wrap.querySelector('.quartz-waveform'))void addWaveform(wrap,existing.player,existing.blob,ctx);return}
  const scope={type:target?.type,nick:target?.nick},owner=me,e=sessionEpoch;stopVoice();const token=++voiceToken;play.disabled=true;
  try{const b=await ctx.get(m);if(token!==voiceToken||e!==sessionEpoch||owner!==me||!ctx.valid()||!wrap.isConnected)return;if(!['audio/mp4','audio/x-m4a','audio/m4a'].includes(b.type))throw Error('Формат не поддерживается');
   const u=URL.createObjectURL(b),p=make('audio','q18-voice-player');p.src=u;p.controls=true;p.playsInline=true;p.preload='metadata';
   const bar=make('aside','q18-voice-bar'),close=make('button','q18-voice-close','×');close.type='button';close.setAttribute('aria-label','Остановить голосовое');close.addEventListener('click',stopVoice);bar.append(p,close);document.body.append(bar);document.body.classList.add('q18-voice-active');
   const v={key,scope,owner,epoch:e,url:u,player:p,bar,blob:b};voice=v;voiceSession(v);
   for(const event of ['play','pause','ended'])p.addEventListener(event,()=>{if(voice!==v)return;voiceButtons();try{if(navigator.mediaSession)navigator.mediaSession.playbackState=p.paused?'paused':'playing'}catch{}if(event==='ended')stopVoice()});
   p.addEventListener('error',()=>{if(voice===v){stopVoice();ctx.notify('Не удалось воспроизвести голосовое')}});
   p.play().catch(()=>{if(voice===v)ctx.notify('Нажми ▶ в проигрывателе')});voiceButtons();void addWaveform(wrap,p,b,ctx)
  }catch(err){if(token===voiceToken&&ctx.valid())ctx.error(err)}finally{play.disabled=false}
 }
 function rememberInline(box,url){let urls=inlineUrls.get(box);if(!urls){urls=new Set();inlineUrls.set(box,urls)}urls.add(url)}
 function releaseInlineBox(box){for(const node of box.querySelectorAll('.quartz-picture'))observer?.unobserve(node);for(const node of box.querySelectorAll('audio,video'))node.pause?.();for(const url of inlineUrls.get(box)||[])URL.revokeObjectURL(url);inlineUrls.delete(box)}
 function dialogURL(blob){const url=URL.createObjectURL(blob);dialogUrls.add(url);return url}
 function releaseDialog(){for(const url of dialogUrls)URL.revokeObjectURL(url);dialogUrls.clear();fullDialog?.classList.remove('quartz-media-fullscreen');fullDialog=null}
 function disposeInline(){observer?.disconnect();observer=null;for(const box of [...inlineUrls.keys()])releaseInlineBox(box)}
 function waveformBars(samples,count=44){
  if(!samples?.length||!Number.isInteger(count)||count<=0)return [];
  const bars=[];let peak=0;
  for(let i=0;i<count;i++){
   const start=Math.floor(samples.length*i/count),end=Math.floor(samples.length*(i+1)/count);
   let square=0,n=0;const stride=Math.max(1,Math.floor((end-start)/512));
   for(let j=start;j<end;j+=stride){const v=samples[j];if(Number.isFinite(v)){square+=v*v;n++}}
   const rms=n?Math.sqrt(square/n):0;bars.push(rms);peak=Math.max(peak,rms)
  }
  return bars.map(x=>peak?x/peak:0);
 }
 async function addWaveform(wrap,player,blob,ctx){
  const AC=globalThis.AudioContext||globalThis.webkitAudioContext;if(!AC)return;
  let decoder;
  // Playback is started first, so decoding never intercepts the iOS play gesture.
  try{
   decoder=new AC();const audio=await decoder.decodeAudioData(await blob.arrayBuffer());
   if(!ctx.valid()||!wrap.isConnected||!audio.length||!audio.duration)return;
   const bars=waveformBars(audio.getChannelData(0));if(!bars.length)return;
   const wave=make('div','quartz-waveform'),canvas=make('canvas'),seek=make('input','quartz-waveform-seek');canvas.width=220;canvas.height=34;canvas.setAttribute('aria-hidden','true');
   seek.type='range';seek.min='0';seek.max=String(audio.duration);seek.step='0.05';seek.value='0';seek.setAttribute('aria-label','Перемотка голосового сообщения');
   const c=canvas.getContext('2d');if(!c)return;
   const draw=()=>{
    if(!canvas.isConnected)return;
    const frac=Math.min(1,Math.max(0,player.currentTime/audio.duration||0));c.clearRect(0,0,canvas.width,canvas.height);
    seek.value=String(Math.min(audio.duration,player.currentTime||0));
    const accent=getComputedStyle(wrap).color;
    bars.forEach((v,i)=>{const h=3+Math.max(0,Math.min(1,v))*28;c.globalAlpha=(i+.5)/bars.length<=frac?1:.4;c.fillStyle=accent;c.fillRect(i*5+1,17-h/2,3,h)});c.globalAlpha=1;
   };
   seek.addEventListener('input',()=>{try{player.currentTime=Number(seek.value);draw()}catch{}});
   player.addEventListener('timeupdate',draw);player.addEventListener('loadedmetadata',draw);player.addEventListener('seeked',draw);
   wave.append(canvas,seek);wrap.append(wave);draw();
  }catch{/* Fragment decoding unavailable: native controls remain functional. */}
  finally{try{await decoder?.close()}catch{}}
 }
 function inlineAsset(box,m,ctx){
  const a=m.attachment,kind=a.kind;
  if(a.evicted){box.append(make('span','quartz-media-unavailable','Вложение очищено'));return}
  if(kind==='sticker'||kind==='photo'){
   box.classList.add(kind==='sticker'?'quartz-sticker-bubble':'quartz-photo-bubble');
   const button=make('button','quartz-picture '+(kind==='sticker'?'quartz-sticker-picture':''),'Открыть '+(kind==='sticker'?'стикер':'фото'));button.type='button';if(a.spoiler)button.classList.add('q17-spoiler-thumb');button.addEventListener('click',()=>ctx.show(m).catch(ctx.error));box.append(button);
   const load=async()=>{try{const blob=await ctx.get(m);if(!button.isConnected||!ctx.valid()||!imageType(blob.type))return;const url=URL.createObjectURL(blob);rememberInline(box,url);const im=make('img');im.alt=kind==='sticker'?'Стикер':'Фото';im.loading='lazy';im.src=url;button.replaceChildren(im)}catch{}};
   if('IntersectionObserver'in globalThis){observer??=new IntersectionObserver(es=>{for(const e of es)if(e.isIntersecting){observer?.unobserve(e.target);e.target._quartzLoad?.()}},{rootMargin:'160px'});button._quartzLoad=load;observer.observe(button)}else setTimeout(load,0);return
  }
  if(kind==='video'){
   box.classList.add('quartz-photo-bubble');const button=make('button','quartz-picture q17-video-thumb'+(a.spoiler?' q17-spoiler-thumb':''),'▶ Видео');button.type='button';button.addEventListener('click',()=>ctx.show(m).catch(ctx.error));box.append(button);
   const load=async()=>{try{const blob=await ctx.get(m);if(!button.isConnected||!ctx.valid()||!['video/mp4','video/webm'].includes(blob.type))return;const u=URL.createObjectURL(blob);rememberInline(box,u);const v=make('video');v.src=u;v.muted=true;v.playsInline=true;v.preload='metadata';v.setAttribute('aria-hidden','true');v.addEventListener('loadedmetadata',()=>{try{v.currentTime=Math.min(.1,v.duration/2)}catch{}},{once:true});button.replaceChildren(v,make('span','q17-video-play','▶'))}catch{}};
   if('IntersectionObserver'in globalThis){observer??=new IntersectionObserver(es=>{for(const e of es)if(e.isIntersecting){observer?.unobserve(e.target);e.target._quartzLoad?.()}},{rootMargin:'140px'});button._quartzLoad=load;observer.observe(button)}else setTimeout(load,0);return
  }
  if(kind==='voice'){
   box.classList.add('quartz-voice-bubble');const wrap=make('div','quartz-media-inline'),play=make('button','quartz-inline-play','▶ '+durationLabel(a.durationMs));play.type='button';play.dataset.q18VoiceKey=voiceKey(m);play.dataset.duration=durationLabel(a.durationMs);play.setAttribute('aria-label','Воспроизвести голосовое');wrap.append(play);box.append(wrap);if(voice?.key===play.dataset.q18VoiceKey){play.textContent=(voice.player.paused?'▶ ':'Ⅱ ')+play.dataset.duration;requestAnimationFrame(()=>{if(voice?.key===play.dataset.q18VoiceKey&&wrap.isConnected)void addWaveform(wrap,voice.player,voice.blob,ctx)})}play.addEventListener('click',()=>startVoice(m,ctx,wrap,play));return
  }
  if(kind==='circle'){
   box.classList.add(kind==='circle'?'quartz-circle-bubble':'quartz-voice-bubble');
   const wrap=make('div','quartz-media-inline'),play=make('button','quartz-inline-play',kind==='voice'?'▶ '+durationLabel(a.durationMs):'▶ '+durationLabel(a.durationMs));
   play.type='button';play.setAttribute('aria-label',kind==='voice'?'Воспроизвести голосовое':'Воспроизвести видеокружок');
   if(kind==='circle')wrap.classList.add('quartz-circle');wrap.append(play);box.append(wrap);
   play.addEventListener('click',async()=>{play.disabled=true;try{const b=await ctx.get(m);if(!ctx.valid()||!wrap.isConnected)return;if(kind==='voice'&&!['audio/mp4','audio/x-m4a','audio/m4a'].includes(b.type)||kind==='circle'&&b.type!=='video/mp4')throw Error('Формат не поддерживается');const u=URL.createObjectURL(b);rememberInline(box,u);const player=make(kind==='voice'?'audio':'video',kind==='circle'?'quartz-circle-player':'quartz-voice-player');player.src=u;player.controls=true;player.playsInline=true;player.preload='metadata';wrap.replaceChildren(player);if(kind==='circle'){const full=make('button','quartz-circle-full','Полный экран');full.type='button';full.addEventListener('click',()=>ctx.show(m).catch(ctx.error));player.addEventListener('play',()=>wrap.classList.add('playing'));player.addEventListener('pause',()=>wrap.classList.remove('playing'));player.addEventListener('ended',()=>wrap.classList.remove('playing'));wrap.append(full)}player.play().catch(()=>{});if(kind==='voice')addWaveform(wrap,player,b,ctx)}catch(e){play.disabled=false;ctx.error(e)}});return;
  }
  const button=make('button','media-button',a.name||m.body||'Вложение');button.type='button';if(a.spoiler)button.classList.add('q17-spoiler-thumb');button.addEventListener('click',()=>ctx.show(m).catch(ctx.error));box.append(button);
 }
 async function showFullscreen(m,ctx){
  const a=m.attachment;if(a.evicted){ctx.notify('Вложение уже очищено');return}const b=await ctx.get(m);if(!ctx.valid())return;
  const safe=(imageType(b.type)||['video/mp4','video/webm','audio/mp4','audio/x-m4a','audio/m4a'].includes(b.type))&&a.kind!=='file';
  const dialog=ctx.modal;
  ctx.close();const url=dialogURL(safe?b:new Blob([b],{type:'application/octet-stream'}));fullDialog=dialog;dialog.classList.add('quartz-media-fullscreen');
  const bar=make('div','quartz-fullscreen-bar'),title=make('strong','',a.name||'Вложение'),save=make('a','quartz-media-download','Сохранить');save.href=url;save.download=a.name||'quartz-file';const back=make('button','','Закрыть');back.type='button';back.addEventListener('click',ctx.close);
  bar.append(title,save,back);const center=make('div','quartz-fullscreen-center');
  if(safe){const player=make(b.type.startsWith('image/')?'img':b.type.startsWith('video/')?'video':'audio','quartz-fullscreen-content');player.src=url;if(player.tagName==='IMG')player.alt='Фото';else{player.controls=true;player.playsInline=true;player.preload='metadata'}center.append(player);if(player.tagName==='VIDEO'){const full=make('button','','Развернуть видео');full.type='button';full.addEventListener('click',()=>{try{if(player.webkitEnterFullscreen)player.webkitEnterFullscreen();else if(player.requestFullscreen)player.requestFullscreen().catch(()=>{})}catch{}});bar.append(full)}}
  else center.append(make('p','','Файл доступен для скачивания'));
  dialog.replaceChildren(bar,center);
  dialog.showModal();
 }
 return {unlock,clear,list,save,remove,cropSticker,recordButton,cancelRecording,isRecording:()=>!!record||finishing>0,disposeInline,releaseInlineBox,dialogURL,releaseDialog,inlineAsset,showFullscreen,normalizeMp4,durationLabel,recorderMime,waveformBars,stopVoice,stopVoiceForRoom};
})();
