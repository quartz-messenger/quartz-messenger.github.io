'use strict';
// Material views use exactly the same authentication and media cache as the
// chat. Remote links are rendered as ordinary anchors, never fetched as previews.
function mountSharedMaterials(t,container,options={}){
 const epoch=serial,owner=me,scope={type:t.type,nick:t.nick},section=E('section','shared-materials'),out=E('div','shared-list'),tabs=E('div','shared-tabs');
 const footer=container.lastElementChild;container.insertBefore(section,footer);
 let galleryItems=[],kind='photo',cursor=null,generation=0,requesting=false,seen=new Set(),urls=[],observer=null;
 const valid=g=>serial===epoch&&me===owner&&section.isConnected&&(options.embedded||modal.open)&&g===generation;
 const get=m=>api('media/get',{id:m.id,...(scope.type==='room'?{room:true}:scope.type==='saved'?{saved:true}:{})},{},null,'blob');
 function resetThumbs(){observer?.disconnect();observer=null;for(const url of urls)URL.revokeObjectURL(url);urls=[]}
 function open(m,g){
  if(['photo','video'].includes(m.attachment?.kind))return QuartzUI17.mediaGallery(m,scope,galleryItems,options.onReturn||(()=>openSharedMaterials(t)));let closed=false;
  return QuartzMedia.showFullscreen(m,{modal,notify,error:fail,get,valid:()=>valid(g),close:()=>{
   closeModal();if(closed&&serial===epoch&&me===owner){if(options.onReturn)options.onReturn();else if(!options.embedded)openSharedMaterials(t)}closed=true;
  }});
 }
 function attachment(m,g){
  const a=m.attachment,cell=E('article','shared-item'),name=a.name||({photo:'Фото',video:'Видео',voice:'Голосовое',circle:'Видеокружок',sticker:'Стикер',file:'Файл'})[a.kind]||'Вложение';
  const date=E('small','',new Intl.DateTimeFormat('ru-RU',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}).format(m.sentAt||Date.now()));
  if(a.evicted){append(cell,E('div','shared-item-icon','×'),append(E('div','shared-info'),E('strong','',name),E('small','','Вложение очищено'),date));return cell}
  const photo=['photo','sticker'].includes(a.kind);
  const control=button('',()=>open(m,g),'shared-open',photo?'Открыть изображение':'Открыть '+name);
  if(photo){
   const thumb=E('span','shared-thumb'+(a.spoiler?' q17-spoiler-thumb':''),'▧');control.append(thumb);
   const load=async()=>{try{const blob=await get(m);if(!valid(g)||!thumb.isConnected)return;if(!['image/jpeg','image/png','image/gif','image/webp'].includes(blob.type))return;
    const url=URL.createObjectURL(blob);urls.push(url);const img=E('img');img.alt=name;img.loading='lazy';img.src=url;thumb.replaceChildren(img);
   }catch{/* Open button stays available for retry. */}};
   if('IntersectionObserver'in globalThis){observer??=new IntersectionObserver(es=>{for(const e of es)if(e.isIntersecting){observer?.unobserve(e.target);e.target._loadShared?.()}},{rootMargin:'60px'});thumb._loadShared=load;observer.observe(thumb)}
   else requestAnimationFrame(load);
  }else control.append(E('span','shared-item-icon',({video:'▶',circle:'◉',voice:'♪',file:'▤'})[a.kind]||'▤'));
  const info=append(E('span','shared-info'),E('strong','',name),date);
  control.append(info);cell.append(control);return cell;
 }
 async function page(reset=false){
  if(reset){generation++;requesting=false;cursor=null;seen=new Set();galleryItems=[];resetThumbs();out.replaceChildren()}
  const g=generation;if(requesting||!valid(g))return;
  requesting=true;out.querySelector('.more')?.remove();out.querySelectorAll('.shared-status').forEach(el=>el.remove());const status=E('p','shared-status','Загрузка…');out.append(status);
  try{
   const args=scope.type==='saved'?{nick:owner,saved:true}:{nick:scope.nick};
   // The server supports all/photo/file/links; the voice and sticker tabs
   // use the ordinary paginated history and filter locally.
   const filter=kind==='links'?'links':kind==='file'?'file':'all';
   const r=scope.type==='room'?await api('rooms/materials',{nick:scope.nick,kind:filter,...(cursor?{beforeId:cursor}:{})}):await api('history/search',{...args,query:'',filter,...(cursor?{cursor}:{})});
   if(!valid(g))return;
   status.remove();
   for(const m of r.items??[]){
    if(kind==='links'){
     for(const link of String(m.body??'').split(/\s+/u).map(quartzUrl).filter(Boolean)){
      if(seen.has(link.url))continue;seen.add(link.url);
      const a=E('a','shared-link',link.text);a.href=link.url;a.target='_blank';a.rel='noopener noreferrer';
      out.append(append(E('article','shared-item link'),a));
     }
     continue;
    }
    const a=m.attachment,include=a&&(kind==='photo'?['photo','video','circle','sticker'].includes(a.kind):kind==='voice'?['voice','circle'].includes(a.kind):kind==='file'&&a.kind==='file');
    if(include&&!seen.has(m.id)){seen.add(m.id);galleryItems.push(m);out.append(attachment(m,g))}
   }
   const next=scope.type==='room'?r.nextBeforeId:r.nextCursor;
   const earlier=cursor;cursor=next===earlier?null:next;
   if(cursor)out.append(button('Ещё материалы',()=>page(false),'more pill'));
   if(!out.children.length)out.append(E('p','empty','Материалов пока нет.'));
   else if(!seen.size&&cursor)out.prepend(E('small','shared-status','В этой части истории материалов нет.'));
  }catch(e){if(valid(g)){status.textContent=e?.message||'Не удалось загрузить';out.append(button('Повторить',()=>page(reset),'more pill'))}}
  finally{if(g===generation)requesting=false}
 }
 function choose(k){kind=k;for(const el of tabs.children)el.setAttribute('aria-pressed',String(el.dataset.kind===k));void page(true)}
 for(const [k,l] of [['photo','Фото и видео'],['links','Ссылки'],['file','Файлы'],['voice','Голосовые']]){
  const el=button(l,()=>choose(k),'pill');el.dataset.kind=k;tabs.append(el);
 }
 section.append(E('h3','',options.label||'Общие материалы'),tabs,out);choose(kind);
 const removal=new MutationObserver(()=>{if(!section.isConnected||(!options.embedded&&!modal.open)){generation++;resetThumbs();removal.disconnect()}});
 removal.observe(root,{childList:true,subtree:true});removal.observe(modal,{childList:true,subtree:true,attributes:true,attributeFilter:['open']});
}
function openSharedMaterials(t){dialog('Общие материалы · '+(t.title||'@'+t.nick));mountSharedMaterials(t,modal)}
