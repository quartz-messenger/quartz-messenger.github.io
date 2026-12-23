/* Private session-memory cache + idempotent outgoing text queue.
 * No storage, CacheStorage, or service worker access to private bytes or tokens. */
(() => {
 'use strict';
 const denied = new Set([401,403,404,410]);
 const transient = error => !error?.status || [408,425,429].includes(error.status) || error.status >= 500;
 const abort = () => new DOMException('Session changed','AbortError');
 const validTag = s => /^"[a-f0-9]{64}"$/i.test(s || '');
 const cacheKey = d => JSON.stringify([d.room?'room':d.saved?'saved':'direct',Number(d.id)]);
 const roomKey = t => t.type === 'room' ? 'room:'+t.nick+':'+Number(t.createdAt) : t.type+':'+t.nick;
 class PrivateMediaCache {
  constructor(maxBytes = 96*1024*1024) { this.maxBytes=maxBytes;this.map=new Map();this.bytes=0;this.generation=0; }
  delete(k) { const e=this.map.get(k);if(e){this.bytes-=e.blob.size;this.map.delete(k);} }
  clear() { this.generation++;this.map.clear();this.bytes=0; }
  has(k) { return this.map.has(k); }
  store(k,blob,etag) {
   this.delete(k);
   if(!validTag(etag)||!blob.size||blob.size>this.maxBytes)return;
   while(this.bytes+blob.size>this.maxBytes&&this.map.size)this.delete(this.map.keys().next().value);
   this.map.set(k,{blob,etag});this.bytes+=blob.size;
  }
  async get(data,fetchResponse,sessionGuard=()=>true) {
   const k=cacheKey(data),generation=this.generation;
   const check=()=>{if(generation!==this.generation||!sessionGuard())throw abort();};
   check();
   try {
    let entry=this.map.get(k);
    if(entry) {
     const probe=await fetchResponse(data,{'Range':'bytes=0-0'});
     check();
     const tag=probe.headers.get('etag');
     if(probe.status===206) {
      // Consume the complete one-byte response: server must release its media lease.
      const one=await probe.arrayBuffer();
      check();
      if(tag===entry.etag&&probe.headers.get('content-range')===`bytes 0-0/${entry.blob.size}`&&one.byteLength===1&&probe.headers.get('content-type')===entry.blob.type) {
       // A previous concurrent request could have evicted it, so account for LRU anew.
       this.store(k,entry.blob,entry.etag);
       return entry.blob;
      }
      this.delete(k);
     } else if(probe.status===200) {
      const blob=await probe.blob();check();this.store(k,blob,tag);return blob;
     } else { this.delete(k);throw Object.assign(new Error('Некорректный ответ вложения'),{status:probe.status}); }
    }
    const response=await fetchResponse(data,{});
    check();
    if(response.status!==200)throw Object.assign(new Error('Некорректный ответ вложения'),{status:response.status});
    const blob=await response.blob();check();
    this.store(k,blob,response.headers.get('etag'));
    return blob;
   } catch(error) {
    if(generation===this.generation&&denied.has(error?.status))this.delete(k);
    throw error; // Deliberately never return stale media on auth or network failure.
   }
  }
 }
 class TextQueue {
  constructor({clock=()=>Date.now(),id=()=>crypto.randomUUID(),limit=100,changed=()=>{}}={}) {
   this.clock=clock;this.id=id;this.limit=limit;this.changed=changed;this.items=[];this.account=null;this.generation=0;this.running=false;
  }
  start(account) {if(this.account!==account){this.clear();this.account=account;}}
  clear() {this.generation++;this.items=[];this.account=null;this.running=false;this.changed();}
  enqueue(target,body,replyToId=null,visual={}) {
   if(!this.account)throw new Error('Необходим вход');
   if(!target||!['direct','room','saved'].includes(target.type)||!target.nick||!body?.trim())throw new Error('Некорректное сообщение');
   if(target.type==='room'&&(!Number.isSafeInteger(target.createdAt)||target.createdAt<=0||target.canPost===false))throw new Error('Сначала дождись загрузки чата и прав на отправку');
   if(target.type==='saved'&&target.nick!==this.account)throw new Error('Необходим вход');
   if(this.items.length>=this.limit)throw new Error('Очередь заполнена, дождись отправки сообщений');
   const now=this.clock(),clientId=this.id();
   const data={nick:target.nick,body:body.trim(),clientId,...(visual.stickerId?{stickerId:visual.stickerId}:{}),...(visual.effectId?{effectId:visual.effectId}:{}),...(replyToId?{replyToId}:{}),...(target.type==='saved'?{saved:true}:{}),...(target.type==='room'?{roomCreatedAt:target.createdAt}:{})};
   const item={id:clientId,key:roomKey(target),target:{...target},path:target.type==='room'?'rooms/send':'send',data,status:'waiting',createdAt:now,attempts:0,nextAt:now};
   this.items.push(item);this.changed();return item;
  }
  remove(id) {const item=this.items.find(x=>x.id===id);if(!item||item.status==='sending')return false;this.items=this.items.filter(x=>x!==item);this.changed();return true;}
  retry(id) {const item=this.items.find(x=>x.id===id);if(!item||['sending','accepted'].includes(item.status)||item.terminal)return false;item.status='waiting';item.error=null;item.nextAt=this.clock();this.changed();return true;}
  acknowledge(target,history) {
   const ids=new Set((history||[]).map(x=>Number(x.id))),key=roomKey(target);
   const length=this.items.length;
   this.items=this.items.filter(x=>!(x.status==='accepted'&&x.key===key&&ids.has(x.serverId)));
   return this.items.length!==length;
  }
  restore(items) {
   if(!this.account||!Array.isArray(items)||items.length>this.limit)throw new Error('Некорректная очередь');
   this.items=items;this.changed();
  }
  pending() {return this.items.filter(x=>x.status!=='accepted');}
  forChat(target) {return this.items.filter(x=>x.key===roomKey(target));}
  async flush(send,{online=()=>true,guard=()=>true}={}) {
   if(this.running||!this.account||!online()||!guard())return;
   const generation=this.generation;
   const current=()=>generation===this.generation&&guard();
   this.running=true;
   try {
    this.items=this.items.filter(x=>x.status!=='accepted'||this.clock()-x.acceptedAt<120000);
    // Don't starve other chats, but preserve strict FIFO within a chat.
    const seen=new Set();
    for(const item of [...this.items]) {
     if(!current()||!online())break;
     if(!this.items.includes(item)||item.status==='accepted')continue;
     if(seen.has(item.key))continue;
     seen.add(item.key);
     if(item.status==='failed'||item.nextAt>this.clock())continue;
     item.status='sending';item.attempts++;this.changed();
     try {
      const result=await send(item.path,item.data);
      if(!current())return;
      if(!Number.isSafeInteger(Number(result?.id))||Number(result.id)<=0)throw new Error('Некорректный ответ отправки');
      item.status='accepted';item.serverId=Number(result.id);item.acceptedAt=this.clock();item.error=null;
      // The next queued message for this scope may be sent only after this success.
      seen.delete(item.key);
     } catch(error) {
      if(!current()||error?.name==='AbortError')return;
      item.error=error?.message||'Ошибка соединения';
      if(transient(error)) {
       item.status='waiting';
       item.nextAt=this.clock()+Math.min(30000,2000*2**Math.min(4,item.attempts-1));
      } else {
       item.status='failed';item.terminal=[400,403,404,409,410,413,415].includes(error?.status);
      }
     }
     this.changed();
    }
   } finally {if(generation===this.generation)this.running=false;}
  }
 }
 globalThis.QuartzOffline=Object.freeze({PrivateMediaCache,TextQueue,roomKey});
})();
