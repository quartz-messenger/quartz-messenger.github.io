'use strict';
const QuartzEditor17=(()=>{
 const active=new Set();function clean(){for(const url of active)URL.revokeObjectURL(url);active.clear()}
 function url(blob){const u=URL.createObjectURL(blob);active.add(u);return u}
 function range(label,min,max,value,step){const n=E('input');n.type='range';n.min=min;n.max=max;n.step=step;n.value=value;n.setAttribute('aria-label',label);return n}
 const label=(title,node)=>append(E('label','q17-editor-control',title),node);
 const bound=(v,a,b)=>Math.max(a,Math.min(v,b));
 async function canvasBlob(canvas,type='image/jpeg',quality=.88){const blob=await new Promise(r=>canvas.toBlob(r,type,quality));if(!blob?.size)throw Error('Не удалось сохранить изображение');return blob}
 async function photo(file,mask='none',done,back=closeModal){
  const epoch=sessionEpoch,user=me,screen=serial,src=new Image();src.src=url(file);await src.decode();if(epoch!==sessionEpoch||user!==me||screen!==serial)return;
  if(src.naturalWidth*src.naturalHeight>50000000)throw Error('Слишком большое изображение');
  const canvas=E('canvas','q17-photo-canvas'),wrap=append(E('div','q17-edit-preview'+(mask==='avatar'?' q17-circle-mask':'')),canvas),zoom=range('Масштаб',1,4,1,.05),horizontal=range('Смещение по горизонтали',-1,1,0,.03),vertical=range('Смещение по вертикали',-1,1,0,.03),ratio=selectField([['original','Исходный'],['1','1:1'],['0.75','3:4'],['1.33333','4:3'],['1.77778','16:9']],mask==='none'?'original':'1');
  ratio.hidden=mask!=='none';const color=E('input');color.type='color';color.value='#ff3366';const width=range('Толщина кисти',2,32,8,1);let strokes=[],redo=[],current=null,drawing=false;
  const drawButton=button('Кисть',()=>{drawing=!drawing;drawButton.setAttribute('aria-pressed',String(drawing));canvas.classList.toggle('drawing',drawing)},'pill');drawButton.setAttribute('aria-pressed','false');
  function render(){const sw=src.naturalWidth,sh=src.naturalHeight,r=ratio.value==='original'?sw/sh:Number(ratio.value),cw=Math.min(sw,sh*r)/Number(zoom.value),ch=cw/r,sx=(sw-cw)*(Number(horizontal.value)+1)/2,sy=(sh-ch)*(Number(vertical.value)+1)/2,scale=Math.min(1,(mask==='none'?1800:512)/Math.max(cw,ch));const w=Math.max(1,Math.round(cw*scale)),h=Math.max(1,Math.round(ch*scale));if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}const c=canvas.getContext('2d');c.clearRect(0,0,w,h);if(mask!=='sticker'){c.fillStyle='#fff';c.fillRect(0,0,w,h)}c.drawImage(src,sx,sy,cw,ch,0,0,w,h);
   for(const s of [...strokes,...(current?[current]:[])]){c.strokeStyle=s.color;c.fillStyle=s.color;c.lineWidth=s.width*w/400;c.lineCap='round';c.lineJoin='round';c.beginPath();for(const [i,p] of s.points.entries()){const x=(p[0]-sx)/cw*w,y=(p[1]-sy)/ch*h;i?c.lineTo(x,y):c.moveTo(x,y)}if(s.points.length===1){const p=s.points[0];c.arc((p[0]-sx)/cw*w,(p[1]-sy)/ch*h,c.lineWidth/2,0,Math.PI*2);c.fill()}else c.stroke()}
   canvas._crop={sx,sy,cw,ch};undo.disabled=!strokes.length;redoButton.disabled=!redo.length
  }
  function point(e){const rect=canvas.getBoundingClientRect(),{sx,sy,cw,ch}=canvas._crop;return [sx+bound((e.clientX-rect.x)/rect.width,0,1)*cw,sy+bound((e.clientY-rect.y)/rect.height,0,1)*ch]}
  canvas.addEventListener('pointerdown',e=>{if(!drawing)return;e.preventDefault();canvas.setPointerCapture(e.pointerId);current={color:color.value,width:Number(width.value),points:[point(e)]};render()});canvas.addEventListener('pointermove',e=>{if(current){current.points.push(point(e));render()}});for(const n of ['pointerup','pointercancel'])canvas.addEventListener(n,()=>{if(current){strokes.push(current);current=null;redo=[];render()}});
  const undo=button('↶',()=>{if(strokes.length)redo.push(strokes.pop());render()},'pill','Отменить штрих'),redoButton=button('↷',()=>{if(redo.length)strokes.push(redo.pop());render()},'pill','Повторить штрих');for(const n of [zoom,horizontal,vertical,ratio])n.addEventListener('input',render);
  const apply=button('Готово',async()=>{if(epoch!==sessionEpoch||me!==user||screen!==serial)return;apply.disabled=true;try{const blob=await canvasBlob(canvas,mask==='sticker'?'image/png':'image/jpeg');if(blob.size>15*1048576)throw Error('Изображение больше 15 МБ');await done(new File([blob],mask==='sticker'?'Стикер.png':'Фото.jpg',{type:blob.type}))}finally{apply.disabled=false}},'primary');
  dialog(mask==='avatar'?'Аватар':mask==='sticker'?'Стикер':'Редактор фото',wrap,ratio,label('Масштаб',zoom),label('Горизонталь',horizontal),label('Вертикаль',vertical),append(E('div','actions q17-brush'),drawButton,color,width,undo,redoButton),apply,button('Отмена',back,'pill'));render()
 }
 async function video(file,done,back){const epoch=sessionEpoch,user=me,screen=serial,v=E('video','q17-video-preview');v.src=url(file);v.muted=true;v.playsInline=true;v.controls=true;v.preload='metadata';await new Promise((ok,no)=>{if(v.readyState>=1)ok();else{v.addEventListener('loadedmetadata',ok,{once:true});v.addEventListener('error',()=>no(Error('Видео не поддерживается')),{once:true})}});if(epoch!==sessionEpoch||me!==user||screen!==serial)return;
  const d=v.duration;if(!Number.isFinite(d)||d<=0)throw Error('Видео не поддерживается');const start=range('Начало',0,d,0,.1),end=range('Конец',0,d,d,.1),ratio=selectField([['original','Исходный'],['1','Квадрат'],['0.75','3:4'],['1.77778','16:9']],'original');
  const AC=window.AudioContext||window.webkitAudioContext,types=['video/mp4','video/webm;codecs=vp8,opus','video/webm'],mime=typeof MediaRecorder==='function'?types.find(x=>MediaRecorder.isTypeSupported(x)):null;
  const support=typeof HTMLCanvasElement.prototype.captureStream==='function'&&typeof AC==='function'&&!!mime;
  const info=E('p','',support?'Обрежь начало, конец и кадр. Видео и звук обработаются на устройстве в реальном времени (до 3 минут). Не сворачивай приложение.':'Этот браузер не умеет локально перекодировать видео со звуком. Можно оставить видео без изменений или отменить.');
  start.addEventListener('input',()=>{if(Number(start.value)>=Number(end.value))start.value=String(Math.max(0,Number(end.value)-.1));v.currentTime=Number(start.value)});end.addEventListener('input',()=>{if(Number(end.value)<=Number(start.value))end.value=String(Math.min(d,Number(start.value)+.1));v.currentTime=Number(end.value)});for(const n of [start,end,ratio])n.disabled=!support;
  const apply=button(support?'Готово':'Оставить исходное',async()=>{
   if(!support||Number(start.value)===0&&Math.abs(Number(end.value)-d)<.15&&ratio.value==='original'){await done(file);return}
   const a=Number(start.value),b=Number(end.value);if(b-a>180)throw Error('Локальное редактирование: до 3 минут');
   apply.disabled=true;let audio=null,stream=null,source=null,rec=null,abort=false,check=0,frame=0;
   try{
    // Do not depend on HTMLMediaElement.captureStream(), absent in some WebKit versions.
    // Web Audio preserves the actual soundtrack while canvas supplies the cropped video.
    audio=new AC();await audio.resume();source=audio.createMediaElementSource(v);
    const dest=audio.createMediaStreamDestination();source.connect(dest);v.muted=false;
    const c=E('canvas'),r=ratio.value==='original'?v.videoWidth/v.videoHeight:Number(ratio.value),cw=Math.min(v.videoWidth,v.videoHeight*r),ch=cw/r,f=Math.min(1,960/Math.max(cw,ch));c.width=Math.max(2,Math.floor(cw*f/2)*2);c.height=Math.max(2,Math.floor(ch*f/2)*2);const ctx=c.getContext('2d',{alpha:false});
    v.pause();if(Math.abs(v.currentTime-a)>.03){await new Promise(ok=>{v.addEventListener('seeked',ok,{once:true});v.currentTime=a;setTimeout(ok,1500)})}
    if(epoch!==sessionEpoch||screen!==serial||!v.isConnected)throw new DOMException('Obsolete request','AbortError');
    const draw=()=>ctx.drawImage(v,(v.videoWidth-cw)/2,(v.videoHeight-ch)/2,cw,ch,0,0,c.width,c.height);draw();
    stream=c.captureStream(24);for(const track of dest.stream.getAudioTracks())stream.addTrack(track);
    if(!stream.getAudioTracks().length||!stream.getVideoTracks().length)throw Error('Браузер не смог сохранить видео со звуком');
    rec=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:650000,audioBitsPerSecond:64000});const parts=[],finished=new Promise((ok,no)=>{rec.ondataavailable=e=>{if(e.data.size)parts.push(e.data)};rec.onstop=()=>ok();rec.onerror=()=>no(Error('Не удалось обработать видео'))});
    const stop=bad=>{if(rec.state==='inactive')return;abort=bad;v.pause();rec.stop()};
    rec.start(250);try{await v.play()}catch(e){stop(true);await finished;throw Error('Браузер не разрешил воспроизвести видео для обработки')}
    const active=()=>epoch===sessionEpoch&&screen===serial&&me===user&&modal.open&&v.isConnected&&document.visibilityState==='visible';
    check=setInterval(()=>{if(!active())stop(true);else if(v.currentTime>=b||v.ended)stop(false)},80);
    function tick(){if(rec.state==='inactive')return;if(!active()){stop(true);return}if(v.currentTime>=b||v.ended){stop(false);return}draw();info.textContent='Обработка '+Math.min(100,Math.round((v.currentTime-a)/(b-a)*100))+'%';frame=requestAnimationFrame(tick)}tick();
    await finished;if(abort||!active())return;
    const type=(rec.mimeType||mime).startsWith('video/mp4')?'video/mp4':'video/webm',blob=new Blob(parts,{type});
    if(!blob.size||blob.size>15*1048576)throw Error('Обработанное видео больше 15 МБ или пустое');await done(new File([blob],'Видео.'+(type.endsWith('mp4')?'mp4':'webm'),{type}))
   }finally{
    clearInterval(check);cancelAnimationFrame(frame);if(rec?.state==='recording')try{rec.stop()}catch{};v.pause();for(const tr of stream?.getTracks()||[])tr.stop();try{source?.disconnect()}catch{};try{await audio?.close()}catch{};apply.disabled=false
   }
  },'primary');
  dialog('Редактор видео',v,info,label('Начало',start),label('Конец',end),ratio,apply,button('Отмена',back,'pill'))
 }
 function install(){modal.addEventListener('close',()=>{if(!modal.open)clean()})}
 return {photo,video,install}
})();
