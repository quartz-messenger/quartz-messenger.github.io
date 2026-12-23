/* This isolated origin keeps a revocable seven-day server session on the device.
 * No password, plaintext bearer, or authentication data in localStorage. IndexedDB
 * holds a non-extractable wrapping key and encrypted bearer and feature-specific keys.
 * Origin compromise or an unlocked device can still use an active session. */
'use strict';
const QuartzSession=(()=>{
 const NAME='quartz-device-session-v1', ttl=7*24*60*60*1000, utf=new TextEncoder(), dec=new TextDecoder();
 let dbPromise, serial=Promise.resolve();
 const tomb=id=>'quartz-revoked-session:'+id;
 function open(){
  if(!globalThis.indexedDB)return Promise.reject(Error('Device storage unavailable'));
  if(!dbPromise)dbPromise=new Promise((ok,bad)=>{
   const r=indexedDB.open(NAME,1), timer=setTimeout(()=>bad(Error('Storage timeout')),3500);
   r.onupgradeneeded=()=>r.result.createObjectStore('sessions');
   r.onsuccess=()=>{clearTimeout(timer);r.result.onversionchange=()=>{r.result.close();dbPromise=null};ok(r.result)};
   r.onerror=r.onblocked=()=>{clearTimeout(timer);bad(r.error||Error('Storage unavailable'))};
  }).catch(e=>{dbPromise=null;throw e});
  return dbPromise;
 }
 async function operation(mode,fn){
  const db=await open();return await new Promise((ok,bad)=>{
   const tx=db.transaction('sessions',mode),os=tx.objectStore('sessions');
   let value;tx.oncomplete=()=>ok(value);tx.onerror=tx.onabort=()=>bad(tx.error||Error('Session storage failed'));
   try{fn(os,v=>value=v)}catch(e){tx.abort();bad(e)}
  });
 }
 const read=()=>operation('readonly',(os,set)=>{const r=os.get('active');r.onsuccess=()=>set(r.result||null)});
 const write=x=>operation('readwrite',os=>os.put(x,'active'));
 const remove=id=>operation('readwrite',(os,set)=>{const r=os.get('active');r.onsuccess=()=>{if(r.result?.id===id||id===null){os.delete('active');set(true)}else set(false)}});
 const run=fn=>{const p=serial.catch(()=>{}).then(fn);serial=p;return p};
 const aad=id=>utf.encode('QUARTZ-SESSION-v1:'+id);
 const valid=x=>x&&/^[a-f0-9]{64}$/.test(x.token)&&/^[a-z0-9_]{3,24}$/.test(x.nick)&&Number.isSafeInteger(x.expires);
 async function save({nick,token,keys},id=crypto.randomUUID(),guard=()=>true){
  const x={nick,token,expires:Date.now()+ttl};if(!valid(x))throw Error('Invalid session');
  const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  const iv=crypto.getRandomValues(new Uint8Array(12)), bytes=utf.encode(JSON.stringify(x));let cipher;
  try{cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad(id)},key,bytes)}finally{bytes.fill(0)}
  await run(()=>{if(!guard())throw new DOMException('Session changed','AbortError');return write({id,key,iv,cipher,keys})});
  return id;
 }
 async function load(){
  const record=await run(read);if(!record)return null;
  try{if(localStorage.getItem(tomb(record.id))==='1'){await forget(record.id);return null}}catch{}
  let plain;
  try{
   if(typeof record.id!=='string'||record.key?.extractable!==false)throw Error('Invalid key');
   plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:record.iv,additionalData:aad(record.id)},record.key,record.cipher);
   const x=JSON.parse(dec.decode(plain));if(!valid(x)||x.expires<=Date.now())throw Error('Expired or invalid');
   return {...x,id:record.id,keys:record.keys||{}};
  }catch{await run(()=>remove(record.id));return null}finally{if(plain)new Uint8Array(plain).fill(0)}
 }
 // Compare-and-delete: an older tab must never remove a newer login.
 const forget=async id=>{
  // A non-secret tombstone prevents re-opening a session if IndexedDB deletion fails.
  if(id!==null)try{localStorage.setItem(tomb(id),'1')}catch{}
  const removed=await run(()=>remove(id));
  if(id!==null)try{localStorage.removeItem(tomb(id))}catch{}
  return removed;
 };
 return Object.freeze({save,load,forget});
})();
