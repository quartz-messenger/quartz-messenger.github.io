/* Password-encrypted durable outbox. The login password and plaintext bearer
 * are never persisted; a revocable device session can retain the non-extractable queue key. Storage is account + Pages-directory scoped; no private
 * plaintext, including nickname, is written to IndexedDB. */
(() => {
 'use strict';
 const VERSION=1, ITERATIONS=600000, LIMIT=100;
 const enc=new TextEncoder(),dec=new TextDecoder('utf-8',{fatal:true});
 const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
 const nick=/^[a-z0-9_]{3,24}$/;
 const cryptoApi=()=>globalThis.crypto;
 function rand(n){return cryptoApi().getRandomValues(new Uint8Array(n))}
 function bytes(x){if(x instanceof ArrayBuffer)return new Uint8Array(x);if(x instanceof Uint8Array)return x;throw Error('Invalid ciphertext')}
 function copyQueue(items,account,now=Date.now(),restore=false){
  if(!Array.isArray(items)||items.length>LIMIT)throw Error('Invalid queue size');
  const ids=new Set(),result=[];
  for(const item of items){
   if(item.status==='accepted'&&!restore)continue;
   const t=item.target,d=item.data;
   if(!t||!d||!nick.test(t.nick)||!['direct','room','saved'].includes(t.type)||t.type==='saved'&&t.nick!==account)throw Error('Invalid destination');
   if(t.type==='room'&&(!Number.isSafeInteger(t.createdAt)||t.createdAt<=0||d.roomCreatedAt!==t.createdAt))throw Error('Invalid room generation');
   if(typeof d.body!=='string'||!d.body.trim()||[...d.body].length>2000||d.nick!==t.nick||!uuid.test(d.clientId)||d.clientId!==item.id||ids.has(item.id))throw Error('Invalid message');
   if(d.stickerId!=null&&!/^(fox|cat|memes|emotions)-(0[1-9]|1[0-2])$/.test(d.stickerId))throw Error('Invalid sticker');
   if(d.effectId!=null&&!/^(love-(hearts|petals|sparks)|celebration-(confetti|stars|fireworks)|cosmos-(comets|glow|constellations)|magic-(crystals|runes|fireflies))$/.test(d.effectId))throw Error('Invalid effect');
   if(d.replyToId!=null&&(!Number.isSafeInteger(d.replyToId)||d.replyToId<=0))throw Error('Invalid reply');
   if(!['waiting','sending','failed'].includes(item.status))throw Error('Invalid status');
   ids.add(item.id);
   const target={type:t.type,nick:t.nick,title:String(t.title||'').slice(0,100),...(t.type==='room'?{createdAt:t.createdAt,canPost:t.canPost!==false}:{})};
   const data={nick:t.nick,body:d.body,clientId:d.clientId,...(d.stickerId?{stickerId:d.stickerId}:{}),...(d.effectId?{effectId:d.effectId}:{}),...(d.replyToId?{replyToId:d.replyToId}:{}),...(t.type==='saved'?{saved:true}:{}),...(t.type==='room'?{roomCreatedAt:t.createdAt}:{})};
   result.push({id:item.id,key:QuartzOffline.roomKey(target),target,path:t.type==='room'?'rooms/send':'send',data,status:item.status==='failed'?'failed':'waiting',
    createdAt:Number.isSafeInteger(item.createdAt)?item.createdAt:now,attempts:Math.max(0,Math.min(10000,Number.isSafeInteger(item.attempts)?item.attempts:0)),
    nextAt:restore?Math.min(now+30000,Math.max(now,Number.isSafeInteger(item.nextAt)?item.nextAt:now)):(Number.isSafeInteger(item.nextAt)?item.nextAt:now),
    terminal:item.status==='failed'&&!!item.terminal,error:item.status==='failed'?String(item.error||'Ошибка').slice(0,256):null});
  }
  return result;
 }
 class IndexedSealedQueue {
  constructor(name='quartz-encrypted-outbox-v1'){this.name=name;this.promise=null;}
  open(){
   if(!globalThis.indexedDB)return Promise.reject(Error('IndexedDB unavailable'));
   if(!this.promise)this.promise=new Promise((resolve,reject)=>{
    const req=indexedDB.open(this.name,1);
    req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains('sealed'))req.result.createObjectStore('sealed')};
    req.onsuccess=()=>{req.result.onversionchange=()=>{req.result.close();this.promise=null};resolve(req.result)};
    req.onerror=()=>reject(req.error||Error('IndexedDB open failed'));
    req.onblocked=()=>reject(Error('IndexedDB blocked'));
   });
   return this.promise;
  }
  async get(id){
   const db=await this.open();
   return new Promise((resolve,reject)=>{
    const tx=db.transaction('sealed','readonly'),req=tx.objectStore('sealed').get(id);
    tx.oncomplete=()=>resolve(req.result??null);
    tx.onerror=tx.onabort=()=>reject(tx.error||Error('IndexedDB read failed'));
   });
  }
  async put(id,record,expectedRev){
   const db=await this.open();
   return new Promise((resolve,reject)=>{
    const tx=db.transaction('sealed','readwrite'),os=tx.objectStore('sealed'),get=os.get(id);
    let conflict=false;
    get.onsuccess=()=>{
     if((get.result?.revision??null)!==expectedRev){conflict=true;tx.abort();return}
     os.put(record,id);
    };
    tx.oncomplete=()=>resolve();
    tx.onerror=tx.onabort=()=>reject(Error(conflict?'Outbox changed in another window':'IndexedDB write failed'));
   });
  }
  async remove(id,expectedRev){
   const db=await this.open();
   return new Promise((resolve,reject)=>{
    const tx=db.transaction('sealed','readwrite'),os=tx.objectStore('sealed'),get=os.get(id);
    let conflict=false;
    get.onsuccess=()=>{
     if((get.result?.revision??null)!==expectedRev){conflict=true;tx.abort();return}
     os.delete(id);
    };
    tx.oncomplete=()=>resolve();
    tx.onerror=tx.onabort=()=>reject(Error(conflict?'Outbox changed in another window':'IndexedDB delete failed'));
   });
  }
 }
 class EncryptedOutbox {
  constructor({adapter=new IndexedSealedQueue(),scope=globalThis.location?new URL('.',location.href).href:'https://fixture.invalid/quartz/',iterations=ITERATIONS}={}) {
   if(iterations<310000||iterations>2_000_000)throw Error('Unsafe KDF iterations');
   this.adapter=adapter;this.scope=scope;this.iterations=iterations;this.serial=Promise.resolve();this.generation=0;this.active=null;this.error=null;this.blocked=null;
  }
  close(){this.generation++;this.active=null;this.error=null;this.blocked=null;this.serial=Promise.resolve();}
  get available(){return !!this.active&&!this.error}
  async recordId(account){
   const hash=await cryptoApi().subtle.digest('SHA-256',enc.encode('QUARTZ-OUTBOX\0'+this.scope+'\0'+account));
   return [...new Uint8Array(hash)].map(x=>x.toString(16).padStart(2,'0')).join('');
  }
  aad(account,rev){return enc.encode(JSON.stringify(['QUARTZ-OUTBOX',VERSION,this.scope,account,rev]))}
  async derive(password,salt,iterations){
   const p=enc.encode(password);
   try {
    const raw=await cryptoApi().subtle.importKey('raw',p,'PBKDF2',false,['deriveKey']);
    return await cryptoApi().subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations},raw,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
   } finally {p.fill(0)}
  }
  async unlock(account,password){
   this.close();const generation=this.generation;
   if(!nick.test(account)||!password)throw Error('Invalid account');
   const guard=()=>{if(generation!==this.generation)throw new DOMException('Session changed','AbortError')};
   let id,record;
   try {
    id=await this.recordId(account);guard();
    record=await this.adapter.get(id);guard();
    const salt=record?bytes(record.salt):(typeof password==='string'?rand(16):bytes(password.salt)),iterations=record?.iterations??(typeof password==='string'?this.iterations:password.iterations);
    if(salt.byteLength!==16||!Number.isSafeInteger(iterations)||iterations<310000||iterations>2_000_000)throw Error('Invalid salt/KDF');
    if(record&&(record.version!==VERSION||!Number.isSafeInteger(record.revision)||record.revision<1||bytes(record.iv).byteLength!==12||bytes(record.ciphertext).byteLength>1024*1024))throw Error('Invalid encrypted queue');
    let key;
    if(typeof password==='string')key=await this.derive(password,salt,iterations);
    else {
     if(!password.key||password.key.extractable!==false||String(bytes(password.salt))!==String(salt)||password.iterations!==iterations)throw Error('Queue key unavailable');
     key=password.key;
    }
    guard();
    let items=[];
    if(record){
     const plain=await cryptoApi().subtle.decrypt({name:'AES-GCM',iv:bytes(record.iv),additionalData:this.aad(account,record.revision)},key,bytes(record.ciphertext));
     try{items=copyQueue(JSON.parse(dec.decode(plain)),account,Date.now(),true)}finally{new Uint8Array(plain).fill(0)}
    }
    guard();
    this.active={account,id,key,salt,iterations,revision:record?.revision??null};
    return items;
   } catch(error) {
    if(generation!==this.generation)throw new DOMException('Session changed','AbortError');
    this.error=error;
    // Keep an unreadable encrypted record until the account owner explicitly deletes it.
    if(record&&id)this.blocked={id,revision:record.revision};
    return null;
   }
  }
  async discardBlocked(){
   if(!this.blocked)return false;
   const b=this.blocked,generation=this.generation;
   await this.adapter.remove(b.id,b.revision);if(generation===this.generation)this.blocked=null;return true;
  }
  save(items){
   const active=this.active,generation=this.generation;
   if(!active||this.error)return Promise.resolve(false);
   let snapshot;
   try{snapshot=copyQueue(items,active.account)}catch(error){this.error=error;return Promise.resolve(false)}
   this.serial=this.serial.then(async()=>{
    if(generation!==this.generation||this.active!==active||this.error)return false;
    let plain;
    try {
     const next=(active.revision??0)+1,iv=rand(12);
     plain=enc.encode(JSON.stringify(snapshot));
     if(plain.byteLength>1024*1024)throw Error('Queue too large');
     const ciphertext=await cryptoApi().subtle.encrypt({name:'AES-GCM',iv,additionalData:this.aad(active.account,next)},active.key,plain);
     if(generation!==this.generation||this.active!==active)return false;
     const record={version:VERSION,revision:next,salt:active.salt.slice(),iterations:active.iterations,iv,ciphertext:new Uint8Array(ciphertext)};
     await this.adapter.put(active.id,record,active.revision);
     if(generation!==this.generation||this.active!==active)return false;
     active.revision=next;
     return true;
    } catch(error){
     if(generation===this.generation&&this.active===active)this.error=error;
     return false;
    } finally {plain?.fill(0)}
   });
   return this.serial;
  }
 }
 globalThis.QuartzDurableOutbox=Object.freeze({EncryptedOutbox,IndexedSealedQueue,copyQueue});
})();
