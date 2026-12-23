'use strict';
// Entitlement is checked against server-owned SKU. Selection and overrides are device-local.
const QuartzSeason18=(()=>{
 const SKU='seasonal-themes';
 const themes=[
  {id:'new-year',name:'Новый год',dates:'23 декабря – 10 января',start:1223,end:110,light:'#256052',dark:'#285d4f',accent:'#c9ae71',profile:'#284c40',icon:'✧',features:'Хвоя и мягкое золото · гирлянда аватара · негромкие колокольчики'},
  {id:'valentine',name:'День влюблённых',dates:'12–15 февраля',start:212,end:215,light:'#99475d',dark:'#893b56',accent:'#efa9bc',profile:'#854055',icon:'♡',features:'Приглушённая роза · сердца · нежная рамка'},
  {id:'defender',name:'День защитника',dates:'21–24 февраля',start:221,end:224,light:'#59643e',dark:'#505b3c',accent:'#c6d09b',profile:'#48543e',icon:'◇',features:'Оливковый и графит · геометрия · сдержанная рамка'},
  {id:'spring',name:'Весна',dates:'6–9 марта',start:306,end:309,light:'#795586',dark:'#634c7b',accent:'#ddc4f1',profile:'#78577d',icon:'✿',features:'Сирень и свежая зелень · цветы · мягкая рамка'},
  {id:'fools',name:'Первое апреля',dates:'31 марта – 2 апреля',start:331,end:402,light:'#86602f',dark:'#775423',accent:'#ffd78e',profile:'#76552f',icon:'◈',features:'Тёплый янтарь · игривые фигуры · яркие детали'},
  {id:'cosmonaut',name:'День космонавтики',dates:'10–13 апреля',start:410,end:413,light:'#375c94',dark:'#345383',accent:'#b1c9ff',profile:'#344c79',icon:'✦',features:'Космическая палитра · звёзды и орбиты · рамка'},
  {id:'victory',name:'День Победы',dates:'7–10 мая',start:507,end:510,light:'#756048',dark:'#5b5146',accent:'#e3c9a0',profile:'#574d43',icon:'✧',features:'Тёплый графит · деликатный золотой акцент'},
  {id:'summer',name:'Летнее солнцестояние',dates:'19–23 июня',start:619,end:623,light:'#216d76',dark:'#24606a',accent:'#a6e2d5',profile:'#285f65',icon:'☀',features:'Море и солнце · бирюзовый мотив · летняя рамка'},
  {id:'knowledge',name:'День знаний',dates:'30 августа – 2 сентября',start:830,end:902,light:'#80553b',dark:'#76503c',accent:'#f2cea1',profile:'#684935',icon:'▤',features:'Осенний янтарь · тихий узор страниц · рамка'},
  {id:'halloween',name:'Хэллоуин',dates:'29 октября – 1 ноября',start:1029,end:1101,light:'#805132',dark:'#70432b',accent:'#ffc28d',profile:'#653b2e',icon:'☾',features:'Тыквенный акцент · тёмные геометрические мотивы · рамка'}
 ];
 const byId=id=>themes.find(x=>x.id===id),hex=x=>typeof x==='string'&&/^#[a-f0-9]{6}$/i.test(x);
 const frameIds=new Set(['frame-neon','frame-gold','frame-crystal','frame-cosmos','frame-moon']);
 const palette={iris:'#5B3FA1',ocean:'#2555A5',pine:'#2C6545',coral:'#963D53'};
 let owner=null,epoch=-1,entitled=false,mode='none',activeKey=null,overrides={},preview=null,timer=null,notice=null,settingsRegion=null,initialized=false,lastRendered='',particlesEnabled=true,particleId=null;
 function moscowDate(date=new Date()){const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Moscow',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date),v=Object.fromEntries(parts.map(x=>[x.type,x.value]));return {year:Number(v.year),day:Number(v.month)*100+Number(v.day)}}
 function calendar(date=new Date()){const {year,day}=moscowDate(date);const t=themes.find(x=>x.start>x.end?(day>=x.start||day<=x.end):(day>=x.start&&day<=x.end));return t?{theme:t,key:t.id+':'+(t.start>t.end&&day<=t.end?year-1:year)}:null}
 function key(){return 'season18:'+owner}
 function sanitize(x){const o={};if(hex(x?.accent)||x?.accent===null)o.accent=x.accent;if(hex(x?.profileColor)||x?.profileColor===null)o.profileColor=x.profileColor;if(frameIds.has(x?.frame)||x?.frame===null)o.frame=x.frame;return o}
 function persist(){if(owner&&entitled)storageWrite(key(),JSON.stringify({mode,activeKey,overrides}))}
 function reset(){clearTimeout(timer);timer=null;owner=null;epoch=-1;entitled=false;mode='none';activeKey=null;overrides={};preview=null;notice?.remove();notice=null;settingsRegion=null;particleId=null;particlesEnabled=true;apply()}
 function sync(s){if(!me){reset();return}if(owner!==me||epoch!==sessionEpoch){reset();owner=me;epoch=sessionEpoch;let saved;try{saved=JSON.parse(storageRead(key(),'null'))}catch{}particlesEnabled=storageRead(key()+':particles','on')!=='off';if(saved){mode=saved.mode==='auto'?'auto':'none';activeKey=typeof saved.activeKey==='string'?saved.activeKey:null;overrides=sanitize(saved.overrides)}else mode='auto'}if(s){entitled=(s.owned??[]).includes(SKU);if(!entitled){activeKey=null;overrides={}}}refresh()}
 function activeState(){if(preview&&Date.now()<preview.until)return {theme:byId(preview.id),overrides:preview.overrides,isPreview:true};if(!entitled||mode!=='auto')return null;const c=calendar();return c?{theme:c.theme,overrides,isPreview:false}:null}
 function active(){return activeState()?.theme||null}
 function dark(){const m=document.documentElement.dataset.mode;return m==='dark'||(m!=='light'&&matchMedia('(prefers-color-scheme: dark)').matches)}
 function textOn(c){const [r,g,b]=c.slice(1).match(/../g).map(x=>parseInt(x,16));return r*.299+g*.587+b*.114>155?'#151218':'#fff'}
 function baseColors(){const s=QuartzCommerce.remembered();return {accent:getComputedStyle(document.documentElement).getPropertyValue('--accent').trim(),bubble:hex(s?.theme)?s.theme:'#963d53'}}
 function decorateAvatar(el,p){if(!el)return el;if(p?.nick===me&&me){el.dataset.q18OwnAvatar='1';const id=p?.commerceProfile?.avatarFrame??p.avatarFrame;if(frameIds.has(id))el.dataset.q18BaseFrame=id;else delete el.dataset.q18BaseFrame}else if(p?.nick){delete el.dataset.q18OwnAvatar;delete el.dataset.q18BaseFrame;delete el.dataset.q18SeasonFrame}
  if(el.dataset.q18OwnAvatar==='1'){delete el.dataset.q18FrameSig;applyAvatar(el,activeState())}return el
 }
 function applyAvatar(el,st){const sign=JSON.stringify([st?.theme?.id??null,st?.overrides?.frame??null,!!st&&Object.hasOwn(st.overrides,'frame'),el.dataset.q18BaseFrame]);if(el.dataset.q18FrameSig===sign&&(!st||Object.hasOwn(st.overrides,'frame')||el.dataset.q18SeasonFrame===st.theme.id))return;el.dataset.q18FrameSig=sign;for(const id of frameIds)el.classList.remove('q-frame-'+id.slice(6));el.classList.remove('q-has-frame');delete el.dataset.q18SeasonFrame;
  const id=st?Object.hasOwn(st.overrides,'frame')?st.overrides.frame:null:el.dataset.q18BaseFrame;
  if(st&&!Object.hasOwn(st.overrides,'frame')){el.dataset.q18SeasonFrame=st.theme.id;return}
  if(frameIds.has(id)){el.classList.add('q-has-frame','q-frame-'+id.slice(6))}
 }
 function ownProfile(card,p){if(p?.nick===me&&me)card.dataset.q18OwnProfile='1';else delete card.dataset.q18OwnProfile;return card}
 function ensureParticles(){
  if(!root)return;
  const st=activeState(),id=particlesEnabled&&st?.theme?.id,old=root.querySelector(':scope > .q18-particles');if(!id){old?.remove();particleId=null;return}
  if(old&&old.dataset.id===id)return;old?.remove();
  const layer=E('div','q18-particles');layer.dataset.id=id;layer.setAttribute('aria-hidden','true');
  const motifs={'new-year':['❄','·','✧'],valentine:['♡','♥'],defender:['◇','·'],spring:['❀','✿','·'],fools:['◈','✦'],cosmonaut:['·','✦','⋆'],victory:['·','◇'],summer:['☀','·'],knowledge:['◇','·'],halloween:['☾','·']}[id]||['·'];
  for(let i=0;i<10;i++){const node=E('span','',motifs[i%motifs.length]);node.style.left=((i*37+7)%96)+'%';node.style.setProperty('--q18-fall-duration',(18+(i*7)%13)+'s');node.style.setProperty('--q18-fall-delay',(-i*3.1)+'s');node.style.setProperty('--q18-fall-drift',((i%3-1)*25)+'px');node.style.setProperty('--q18-flake-size',(8+i%4*3)+'px');layer.append(node)}
  root.prepend(layer);particleId=id
 }
 function apply(){const doc=document.documentElement,st=activeState();if(!st?.theme){delete doc.dataset.seasonActive;delete doc.dataset.seasonOverrideAccent;for(const k of ['--season-accent','--season-bubble','--season-onbubble','--season-profile','--season-profile-on'])doc.style.removeProperty(k)}else{const t=st.theme,o=st.overrides,b=hex(o.accent)?o.accent:(dark()?t.dark:t.light);doc.dataset.seasonActive=t.id;doc.dataset.seasonOverrideAccent=o.accent===null?'base':'season';doc.style.setProperty('--season-bubble',b);doc.style.setProperty('--season-onbubble',textOn(b));doc.style.setProperty('--season-accent',hex(o.accent)?(dark()?mix(b,255,.62):mix(b,0,.24)):(dark()?t.accent:mix(t.light,0,.18)));
   const pc=hex(o.profileColor)?o.profileColor:o.profileColor===null?(dark()? '#2c292e':'#f3edf5'):t.profile;doc.style.setProperty('--season-profile',pc);doc.style.setProperty('--season-profile-on',textOn(pc))
  }
  for(const a of document.querySelectorAll('[data-q18-own-avatar]'))applyAvatar(a,st);ensureParticles();
  if(preview&&Date.now()<preview.until){const left=Math.max(1,Math.ceil((preview.until-Date.now())/1000));if(!notice){notice=E('aside','q18-preview-banner');notice.append(E('span'),button('Завершить',()=>stopPreview(),'pill'));document.body.append(notice)}notice.firstElementChild.textContent='Предпросмотр · '+left+' с'}else{notice?.remove();notice=null}
 }
 function mix(c,goal,a){return '#'+c.slice(1).match(/../g).map(x=>Math.round(parseInt(x,16)*(1-a)+goal*a).toString(16).padStart(2,'0')).join('')}
 function refresh(){if(preview&&Date.now()>=preview.until)preview=null;const next=entitled&&mode==='auto'?calendar()?.key??null:null;if(next!==activeKey){activeKey=next;overrides={};persist()}apply();updateSettings()}
 function setMode(next){if(!entitled)return;mode=next==='auto'?'auto':'none';activeKey=null;overrides={};preview=null;persist();refresh()}
 function startPreview(id){if(!byId(id))return;preview={id,until:Date.now()+60000,overrides:{}};refresh();notify('Предпросмотр на 60 секунд')}
 function stopPreview(){preview=null;refresh()}
 function override(layer,value){const st=activeState();if(!st)return false;if(layer==='profileColor'&&palette[value])value=palette[value];if(layer==='frame'&&value!==null&&!frameIds.has(value))return false;if(layer!=='frame'&&value!==null&&!hex(value))return false;st.overrides[layer]=value;if(!st.isPreview)persist();apply();return true}
 function restoreLayer(layer){const st=activeState();if(!st)return false;delete st.overrides[layer];if(!st.isPreview)persist();apply();return true}
 function updateSettings(){if(!settingsRegion?.isConnected){settingsRegion=null;lastRendered='';return}const st=activeState(),sig=JSON.stringify([entitled,mode,st?.theme?.id,st?.isPreview,QuartzCommerce.remembered()?.catalog?.find(i=>i.id===SKU)?.price]);if(sig===lastRendered)return;lastRendered=sig;drawSettings(settingsRegion)}
 function drawSettings(region){const s=QuartzCommerce.remembered(),item=s?.catalog?.find(i=>i.id===SKU),st=activeState();region.replaceChildren(E('p','q18-season-help','Темы включаются автоматически по датам. Примеряй любую на 1 минуту и меняй её цвета и рамку по отдельности. Личные обои сохраняются. Одна покупка открывает все темы.'));
  if(entitled){const owned=button('Все сезонные темы открыты ✓',()=>{},'pill');owned.disabled=true;region.append(owned)}else{const price=item&&Number.isSafeInteger(item.price)?item.price:899,buy=button('Открыть все темы · '+price+' Q',()=>{if(item?.active)QuartzCommerce.confirmBuy(item)},'primary');buy.disabled=!item?.active;region.append(buy)}
  const control=append(E('section','card q18-season-controls'),button('Без темы',()=>setMode('none'),'pill'),button('Автоматически по датам',()=>setMode('auto'),'pill'));for(const [i,b] of [...control.children].entries()){b.disabled=!entitled;b.setAttribute('aria-pressed',String(entitled?mode===(i?'auto':'none'):i===0))}region.append(control,toggleSwitch('Анимация сезонных частиц',particlesEnabled,v=>{particlesEnabled=v;if(owner)storageWrite(key()+':particles',v?'on':'off');ensureParticles()}));
  for(const t of themes){const card=E('article','q18-season-card');card.dataset.seasonPreview=t.id;card.style.setProperty('--season-card-bg',t.light);card.style.setProperty('--season-card-ink',t.accent);
   const previewTile=append(E('div','q18-season-thumb'),E('span','',t.icon));previewTile.setAttribute('aria-hidden','true');
   const label=st?.theme?.id===t.id?(st.isPreview?'Предпросмотр':'Активна'):'Предпросмотр 60 с';
   const b=button(label,()=>st?.theme?.id===t.id&&st.isPreview?stopPreview():startPreview(t.id),'pill');if(st?.theme?.id===t.id&&!st.isPreview)b.disabled=true;
   card.append(previewTile,append(E('div','q18-season-info'),E('strong','',t.name),E('small','',t.dates),E('small','',t.features),b));region.append(card)
  }
 }
 async function settings(){const ready=modalGuard();let s;try{s=await QuartzCommerce.load(true)}catch(e){if(!ready())return;s=QuartzCommerce.remembered()}if(!ready())return;sync(s);const region=E('div','q18-season-list');dialog('Сезонные темы',region);settingsRegion=region;lastRendered='';updateSettings()}
 function init(){if(initialized)return;initialized=true;new MutationObserver(()=>{if(me)ensureParticles()}).observe(root,{childList:true});setInterval(()=>{if(me)refresh()},1000);document.addEventListener('visibilitychange',()=>{document.documentElement.dataset.seasonPaused=String(document.visibilityState!=='visible');if(me&&document.visibilityState==='visible')refresh()});matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change',()=>{if(me)apply()})}
 const sound=kind=>active()?.id==='new-year'&&['send','receive'].includes(kind)?'./season18_'+kind+'.wav':null;
 return {init,sync,reset,active,calendar,moscowDate,settings,override,restoreLayer,ownProfile,decorateAvatar,sound,refresh,hasEntitlement:()=>entitled}
})();
