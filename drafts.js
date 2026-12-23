'use strict';
// Draft contents and peer names are never persisted in plaintext. Uses the
// account's stable nonextractable local-feature key (AAD domain is distinct
// from aliases); the active sealed session already retains this key.
const QuartzDrafts=(()=>{
 const utf=new TextEncoder(),dec=new TextDecoder('utf-8',{fatal:true});
 const b64=bytes=>btoa(String.fromCharCode(...new Uint8Array(bytes)));
 const unb64=value=>Uint8Array.from(atob(value),x=>x.charCodeAt(0));
 const hash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',utf.encode(s))),v=>v.toString(16).padStart(2,'0')).join('');
 const scope=t=>{
  if(!t||!['direct','room','saved'].includes(t.type)||!/^[a-z0-9_]{3,24}$/.test(t.nick))return null;
  if(t.type==='room'&&(!Number.isSafeInteger(t.createdAt)||t.createdAt<=0))return null;
  return QuartzOffline.roomKey(t);
 };
 let state=null,epoch=0,tail=Promise.resolve(true),memory=new Map(),dirty=new Set(),locked=new Set(),warned=false;
 function close(){epoch++;state=null;memory.clear();dirty.clear();locked.clear();warned=false;tail=Promise.resolve(true)}
 async function open(owner,featureKey){
  close();const n=epoch;
  if(!/^[a-z0-9_]{3,24}$/.test(owner))return;
  // Seal the alias salt even if no alias was changed; otherwise a subsequent
  // password login could generate a new salt and orphan draft ciphertext.
  const key=featureKey?.key;
  let durable=false;
  try{durable=key?.extractable===false&&await localAliases.save()}catch{}
  if(n!==epoch)return;
  state={owner,key:durable?key:null};
 }
 function recordName(s,k){return hash(JSON.stringify(['QUARTZ-DRAFT-v1',new URL('.',location.href).href,s.owner,k])).then(h=>'quartz-draft-v1:'+h)}
 async function get(t){
  const k=scope(t),s=state,n=epoch;if(!k||!s)return '';
  if(memory.has(k))return memory.get(k);
  if(!s.key)return '';
  try{
   const name=await recordName(s,k);if(n!==epoch)return '';
   const raw=localStorage.getItem(name);if(!raw)return '';
   const x=JSON.parse(raw);
   if(x.v!==1||typeof x.iv!=='string'||typeof x.cipher!=='string'||x.cipher.length>14000)throw Error('Invalid draft');
   const iv=unb64(x.iv);if(iv.length!==12)throw Error('Invalid IV');
   const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:utf.encode(name)},s.key,unb64(x.cipher));
   const value=dec.decode(plain);new Uint8Array(plain).fill(0);
   if(value.length>2000)throw Error('Invalid draft length');
   if(n!==epoch)return '';
   if(!memory.has(k))memory.set(k,value);
   return memory.get(k);
  }catch{if(n===epoch){locked.add(k);notify('Не удалось открыть сохранённый черновик. Старый черновик не перезаписывается.')}return ''}
 }
 function set(t,value){
  const k=scope(t),s=state,n=epoch;if(!k||!s||typeof value!=='string')return Promise.resolve(false);
  value=value.slice(0,2000);memory.set(k,value);
  if(!s.key||locked.has(k)){
   if(value){dirty.add(k);if(!warned){warned=true;notify('Черновик сохранён только до закрытия приложения.')}}
   else dirty.delete(k);
   return Promise.resolve(!value);
  }
  dirty.add(k);
  const write=async()=>{
   if(n!==epoch||state!==s||!s.key||locked.has(k))return false;
   try{
    // Coalesce writes from rapid input into the most recent text.
    const name=await recordName(s,k);
    if(n!==epoch)return false;
    const latest=memory.get(k);
    if(latest===''){localStorage.removeItem(name)}
    else{
     const iv=crypto.getRandomValues(new Uint8Array(12)),plain=utf.encode(latest);
     let cipher;try{cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:utf.encode(name)},s.key,plain)}finally{plain.fill(0)}
     if(n!==epoch)return false;
     localStorage.setItem(name,JSON.stringify({v:1,iv:b64(iv),cipher:b64(cipher)}));
    }
    if(memory.get(k)===latest)dirty.delete(k);
    return true;
   }catch{if(n===epoch&&!warned){warned=true;notify('Не удалось записать черновик на устройство. Не закрывай приложение.')}return false}
  };
  tail=tail.catch(()=>false).then(write);return tail;
 }
 const flush=async()=>{await tail.catch(()=>false);return dirty.size===0};
 const localOnly=()=>dirty.size>0;
 // Do not clear the encrypted draft until the outbox is durably written
 // (or the server has accepted the message). Do not erase subsequent typing.
 const consume=(t,original)=>{const k=scope(t);if(k&&memory.get(k)===original)return set(t,'');return Promise.resolve(true)};
 return Object.freeze({open,close,get,set,flush,localOnly,consume});
})();
