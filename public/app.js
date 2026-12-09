import {compareCopies} from './collection-sort.js';
import {generationFilter} from './generation-filter.js';
import {enterCustomCard,savedCustomReleases,customRelease} from './custom-card.js';
import {showAlbum, closeAlbum, dismissAlbumLayer} from './album.js';
import {ranked,searchEntry,searchRecordEntry} from './catalog-search.js';
import {styleSelect,choose as showChoices,dismissChoices} from './choices.js';
import {cardLabel,faceArt,paintFace,faceElement,paintOverlay,drawDlcBadge} from './card-face.js';
import {bindCardGloss} from './card-gloss.js';
import { currencies, money, exportBackup, importBackup, mergeBackup, physicalEditionKey } from './library.js';
import {language, defaultCurrency, t, gameTitle, localize} from './locale.js';
localize();
const el = id => document.getElementById(id);
/* 通知鸿蒙壳刷新返回键状态（SPA 的 pushState/popstate 不触发 onPageEnd） */
const notifyShellNav=()=>{try{if(window.HarmonyShell&&typeof window.HarmonyShell.navChanged==='function')window.HarmonyShell.navChanged()}catch(e){/* 非鸿蒙环境 */}};
try{
 const push=history.pushState.bind(history),replace=history.replaceState.bind(history);
 history.pushState=function(){const r=push.apply(history,arguments);setTimeout(notifyShellNav,30);return r};
 history.replaceState=function(){const r=replace.apply(history,arguments);setTimeout(notifyShellNav,30);return r};
 window.addEventListener('popstate',()=>setTimeout(notifyShellNav,30));
}catch(e){/* ignore */}

const glyphs = {
  more:'<circle cx="5" cy="12" r="1" fill="currentColor"/><circle cx="12" cy="12" r="1" fill="currentColor"/><circle cx="19" cy="12" r="1" fill="currentColor"/>',
  filter:'<path d="M4 5h16l-6.4 7.2V19l-3.2-1.6v-5.2L4 5Z"/>',
  globe:'<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/>',
  sound:'<path d="M4 9h4l5-4v14l-5-4H4zM17 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/>',
  export:'<path d="M12 15V3m-4 4 4-4 4 4M4 14v6h16v-6"/>',
  import:'<path d="M12 3v12m-4-4 4 4 4-4M4 16v4h16v-4"/>',
  close:'<path d="m6 6 12 12M18 6 6 18"/>',
  refresh:'<path d="M20 12a8 8 0 1 1-2.3-5.6M20 3v4h-4"/>',
  settings:'<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/>',github:'<path fill="currentColor" stroke="none" d="M12 2C6.48 2 2 6.58 2 12.26c0 4.53 2.87 8.37 6.84 9.73.5.1.68-.22.68-.49 0-.24-.01-.87-.01-1.7-2.78.62-3.37-1.37-3.37-1.37-.45-1.18-1.11-1.5-1.11-1.5-.91-.64.07-.62.07-.62 1 .07 1.53 1.06 1.53 1.06.89 1.56 2.34 1.11 2.91.85.09-.66.35-1.11.63-1.37-2.22-.26-4.56-1.14-4.56-5.07 0-1.12.39-2.03 1.03-2.75-.1-.26-.45-1.3.1-2.7 0 0 .84-.28 2.75 1.05a9.36 9.36 0 0 1 5 0c1.91-1.33 2.75-1.05 2.75-1.05.55 1.4.2 2.44.1 2.7.64.72 1.03 1.63 1.03 2.75 0 3.94-2.34 4.8-4.57 5.06.36.32.68.94.68 1.9 0 1.37-.01 2.47-.01 2.8 0 .27.18.6.69.49A10.02 10.02 0 0 0 22 12.26C22 6.58 17.52 2 12 2z"/>',
  banner:'<rect x="3" y="5" width="18" height="9" rx="2"/><path d="M3 18h18"/>',
  layers:'<path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="m3 12 9 5 9-5M3 16l9 5 9-5"/>',
  check:'<path d="m5 12 4 4L19 6"/>',
  cards:'<rect x="7" y="3" width="12" height="17" rx="3"/><path d="M4 7v12a4 4 0 0 0 4 4M10 6h6M11 16h4"/>',
  palette:'<path d="M21 11c0 3-2 4-4 4h-2c-1 0-2 1-1 2 1 2 0 4-3 4a9 9 0 1 1 10-10Z"/><path d="M7 9h.1M11 6h.1M16 8h.1" stroke-width="3"/>',
  search:'<circle cx="10" cy="10" r="6.5"/><path d="m15 15 5 5"/>',
  arrow:'<path d="m9 5 7 7-7 7"/>',back:'<path d="m14 5-7 7 7 7"/>',
  heart:'<path d="M20 5c-3-2-6-1-8 2-2-3-5-4-8-2-4 4-1 8 8 15 9-7 12-11 8-15Z"/>',
  date:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v5m10-5v5M3 11h18m-14 4h2m4 0h2"/>',
  wallet:'<rect x="3" y="6" width="18" height="13" rx="3"/><path d="M3 10h18M16 14h2"/>',
  sort:'<path d="M7 20V7M4 10l3-3 3 3M17 4v13M14 14l3 3 3-3"/>',
  view:'<rect x="4" y="4" width="7" height="7" rx="1.6"/><rect x="13" y="4" width="7" height="7" rx="1.6"/><rect x="4" y="13" width="7" height="7" rx="1.6"/><rect x="13" y="13" width="7" height="7" rx="1.6"/>',
  lock:'<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  star:'<path d="m12 3.2 2.6 5.5 6 .8-4.4 4.1 1.2 5.9-5.4-3-5.4 3 1.2-5.9L3.4 9.5l6-.8L12 3.2z"/>',
  pin:'<path d="M9 3h6l-.8 6.2 3.3 3.3H6.5l3.3-3.3L9 3z"/><path d="M12 12.5V21"/>',
  trash:'<path d="M4 7h16M9 7V4h6v3m-9 0 1 13h10l1-13M10 11v6m4-6v6"/>'
};
function icon(k){return '<svg aria-hidden="true" viewBox="0 0 24 24">'+glyphs[k]+'</svg>'}
document.querySelectorAll('[data-icon]').forEach(n=>n.innerHTML=icon(n.dataset.icon));
const regions={HK:'港版',TW:'台版',ASI:'亚洲版',AUS:'澳版',CHN:'国行版',CHT:'港台版',EUR:'欧版',JPN:'日版',KOR:'韩版',USA:'美版'};
const accountRegions={CHN:'国区',HK:'港区',TW:'台区',JPN:'日区',KOR:'韩区',USA:'美区',EUR:'欧区',ARG:'阿根廷区',TR:'土耳其区',RUS:'俄区'};
const releases=await fetch('library/releases.json').then(r=>r.json());
window.timelineCatalog=releases;
const catalog=new Map(releases.map(r=>[r.id,r]));

const storageKey='vault-library-v1';
const saved=await VaultLibrary.load() || localStorage.getItem(storageKey);
function persist(next){
 if(!VaultLibrary.write(JSON.stringify(next))){notice(t('保存失败，请检查设备剩余空间后重试。'));return false}
 try{VaultLibrary.entryReady?.()}catch{}
 records.splice(0,records.length,...next);syncLibrary();document.dispatchEvent(new Event('vault-sync-dirty'));return true
}
async function mergeLatestForSave(base, entry){
 try{
  if(!VaultLibrary.online())return null;
  const r=await fetch('/api/vault',{credentials:'same-origin',cache:'no-store'});
  if(!r.ok)return null;
  const latest=await r.json();
  if(!Array.isArray(latest))return null;
  const cur=latest.find(x=>x&&x.id===entry.id);
  const merged={...entry};
  if(cur&&base){
   for(const k of Object.keys(cur)){
    if(!(k in base)||JSON.stringify(base[k])===JSON.stringify(entry[k]))merged[k]=cur[k];
   }
  }
  if(entry.expenseId)merged.expenseId=entry.expenseId;
  const out=latest.map(x=>x&&x.id===entry.id?merged:x);
  if(!cur)out.push(merged);
  return out;
 }catch{return null}
}
function normTitle(s){return String(s||'').toLowerCase().replace(/[\s:：\-–—_・.,!?'"()（）【】\[\]™®]+/g,'').replace(/(标准版|豪华版|完整版|黄金版|年度版|终极版|普通版|数字版|deluxe|complete|gold|edition)/g,'');}
function recordTitle(rec){const r=catalog.get(rec&&rec.release);return (rec?.custom?.name)||r?.name||r?.english||'';}
function orphanKind(name){
 const n=String(name||'');
 if(/Original Sound|Soundtrack|\bOST\b/i.test(n))return 'ost';
 if(/通行证|Season Pass|\bPass\b/i.test(n))return 'pass';
 if(/升级|Upgrade/i.test(n))return 'upgrade';
 return 'dlc';
}
function attachOrphanDlcs(baseEntry,list){
 /* 新模型：孤儿 DLC 卡（有 dlcKind、没有 parentId）按标题匹配回挂到本体 */
 let bn=normTitle(recordTitle(baseEntry));
 if(bn==='土豆兄弟')bn='brotato';
 const moved=[];
 if(bn.length<3)return {records:list,moved};
 const out=list.map(r=>{
  if(!r||r.id===baseEntry.id||!r.dlcKind||r.parentId)return r;
  const n=normTitle(recordTitle(r));
  if(!(n&&(n.includes(bn)||bn.includes(n))))return r;
  moved.push(recordTitle(r));
  return {...r,parentId:baseEntry.id};
 });
 return {records:out,moved};
}
const records=saved?JSON.parse(saved):[];
if(!Array.isArray(records))throw new Error('Invalid library');
const migrated=records.some(r=>!r.id);
for(const record of records){
 record.id??=crypto.randomUUID().toUpperCase();
}
if(migrated&&!VaultLibrary.write(JSON.stringify(records)))throw new Error('Migration failed');
/* 旧数据迁移：内嵌 dlc 数组拆成未收藏的 DLC 卡（parentId 指向本体） */
(function migrateInlineDlc(){
 let changed=false;const add=[];
 for(const rec of records){
  const items=Array.isArray(rec.dlc)?rec.dlc:[];
  if(!items.length)continue;
  const gen=Number(String(rec.release||'').split('.').pop())||1;
  for(const d of items){
   const name=String(d&&d.name||'').trim();if(!name)continue;
   const id='custom-'+crypto.randomUUID().toLowerCase();
   const currency=(d.currency||rec.currency||defaultCurrency);
   const item={id,release:id+'.'+gen,custom:{name,platform:rec.platform||('NS'+gen)},
    parentId:rec.id,dlcKind:d.kind||'dlc',collected:false,
    platform:rec.platform||('NS'+gen),region:rec.region||'',currency,wish:false,
    addedAt:Date.now(),updatedAt:Date.now()};
   if(d.date)item.acquired=d.date;
   if(d.amount!=null&&Number(d.amount)>0)item.paid=currency+' '+d.amount;
   add.push(item);
  }
  delete rec.dlc;changed=true;
 }
 if(changed){records.push(...add);VaultLibrary.write(JSON.stringify(records));}
})();

/* 联网后壳桥把内联 dataURL 封面转存成 /uploads 地址：同步更新内存里的记录并重绘 */
document.addEventListener('vault-images-migrated',e=>{
 const pairs=e&&e.detail&&Array.isArray(e.detail.pairs)?e.detail.pairs:[];
 if(!pairs.length)return;
 for(const rec of records)for(const key of ['boxImage','cartImage']){
  if(typeof rec[key]!=='string')continue;
  const hit=pairs.find(p=>p.old===rec[key]);
  if(hit)rec[key]=hit.now;
 }
 syncLibrary();render();
});
const dataMarket=region=>['HK','TW'].includes(region)?'CHT':region;
function makeCard(release,region=''){
 const r=catalog.get(release);
 return {id:release+'-'+region,release,region,title:gameTitle(r),english:r.english,code:cardLabel(r,region),
  aliases:r.terms,generation:r.gen,platform:r.platform||undefined,date:r.dates[dataMarket(region)]||'—'};
}
const sortKeys={added:'添加时间',price:'价格（按币种）',purchased:'购买时间',name:'名称'};
let sort=localStorage.getItem('sort-key')||'added';
const _dirSaved=Number(localStorage.getItem('sort-dir'));
const _dirExplicit=localStorage.getItem('sort-dir-explicit')==='1';
let dir=_dirExplicit&&Number.isFinite(_dirSaved)&&_dirSaved!==0?_dirSaved:((sort==='added'||sort==='purchased')?-1:1);
const viewSizes=['large','medium','small'];
let viewSize=viewSizes.includes(localStorage.getItem('vault-view-size'))?localStorage.getItem('vault-view-size'):'medium';
const viewLabels={large:'大图',medium:'适中',small:'紧凑'};
const collator=new Intl.Collator(language,{numeric:true,sensitivity:'base'});
const games=new Map();
for(const release of releases){
 if(!games.has(release.game))games.set(release.game,{editions:[],terms:[]});
 const game=games.get(release.game);if(!game)continue;game.editions.push(release);game.terms.push(release.name,release.english,...release.terms);
}
for(const game of games.values()){
 game.lookup=searchEntry(game.editions[0],gameTitle(game.editions[0]),game.terms);
 game.byGeneration=new Map(game.editions.map(r=>[r.gen,game.editions.length===1?game.lookup:searchEntry(r,gameTitle(r))]));
}
let directory=[...games.values()].sort((a,b)=>collator.compare(gameTitle(a.editions[0]),gameTitle(b.editions[0])));
const personalDirectory=new Map();
const cards=[],owned=[],wishes=[];
function syncLibrary(){
 cards.length=owned.length=wishes.length=0;
 personalDirectory.clear();
 for(const [id,game] of games)if(game.editions[0].custom){games.delete(id);catalog.delete(game.editions[0].id)}
 directory=directory.filter(g=>!g.editions[0].custom);
 for(const release of savedCustomReleases(records)){
  catalog.set(release.id,release);
  const lookup=searchEntry(release,release.name),game={editions:[release],terms:[release.name],lookup,byGeneration:new Map([[release.gen,lookup]])};
  games.set(release.game,game);directory.push(game);
 }
 const physicalNames=new Map();
 for(const record of records){
  if(!catalog.has(record.release))continue;
  const c=Object.assign(makeCard(record.release,record.region),record);
  if(record.printedCode)c.code=record.printedCode;
  if(record.dlcKind&&!record.boxImage&&!record.cartImage&&!(record.custom&&record.custom.cover)&&record.parentId){
   const parent=records.find(r=>r.id===record.parentId);
   if(parent){
    c.boxImage=parent.boxImage||parent.cartImage||'';
    if(!c.boxImage){
     if(parent.custom&&parent.custom.cover)c.custom=Object.assign({},c.custom,{cover:parent.custom.cover});
     else if(catalog.has(parent.release))c.faceRelease=parent.release;
    }
   }
  }
  c.lookup=searchRecordEntry(catalog.get(c.release),c.title,c);
  cards.push(c);
  if(record.collected===false){/* 未收藏 DLC：只在本体详情可见 */}
  else (c.wish?wishes:owned).push(c);
  if(c.physicalEdition){
   const game=catalog.get(c.release).game;
   if(!physicalNames.has(game))physicalNames.set(game,new Map());
   const byGen=physicalNames.get(game);
   if(!byGen.has(c.generation))byGen.set(c.generation,new Set());
   byGen.get(c.generation).add(c.physicalEdition);
  }
 }
 for(const [id,names] of physicalNames){
  const game=games.get(id);if(!game||!game.editions.length)continue;
  const first=game.editions[0],byGen=new Map(),all=new Set();
  for(const release of game.editions){
   const recorded=names.get(release.gen);
   if(!recorded)continue;
   byGen.set(release.gen,searchEntry(release,gameTitle(release),[...recorded]));
   for(const name of recorded)all.add(name);
  }
  byGen.set(0,searchEntry(first,gameTitle(first),[...game.terms,...all]));
  personalDirectory.set(game,byGen);
 }
 owned.sort((a,b)=>compareCopies(a,b,sort,dir,collator,sortInitial));
}
const pinyinCollator=new Intl.Collator('zh-Hans-CN',{usage:'sort'});
const PINYIN_ANCHORS=[['A','阿'],['B','八'],['C','擦'],['D','搭'],['E','蛾'],['F','发'],['G','噶'],['H','哈'],['J','击'],['K','喀'],['L','拉'],['M','妈'],['N','拿'],['O','哦'],['P','趴'],['Q','期'],['R','然'],['S','撒'],['T','塔'],['W','挖'],['X','昔'],['Y','压'],['Z','匝']];
syncLibrary();
loadRates();
const names={shelf:'藏室',wish:'心愿单',expenses:'消费记录',timeline:'发售时间线'};
const state={tab:'shelf',gen:0,platforms:new Set(),selected:owned[0]?.id,fan:localStorage.getItem('vault-fan')==='true',search:false,query:'',detail:null,favOnly:false,recentOnly:false,wishView:'wish'};
let favPinOn=localStorage.getItem('cv-pin-favorites')!=='false',favExpanded=false;
let shelfItems=[],sortHintTimer=0,layoutSwap=localStorage.getItem('cv-layout-swap')==='1';
let albumKey='';
function sortInitial(text){
 const chars=[...String(text||'').normalize('NFKC')];
 for(const c of chars){
  if(/^[A-Za-z]$/.test(c))return c.toUpperCase();
  if(/^[0-9]$/.test(c))return '#';
  if(/^[\u3400-\u4dbf\u4e00-\u9fff]$/.test(c)){
   let best='#';
   for(const [letter,anchor] of PINYIN_ANCHORS){if(pinyinCollator.compare(c,anchor)>=0)best=letter}
   return best;
  }
 }
 return '#';
}
function monthLabel(ts){const d=new Date(Number(ts));if(!Number.isFinite(d.getTime()))return '未填';return d.getFullYear()+'.'+String(d.getMonth()+1).padStart(2,'0')}
function priceBucket(card){const paid=String(card.paid||'').trim();if(!paid)return '未填';const [cur,val]=paid.split(' ');const n=Number(val);if(!Number.isFinite(n))return paid;const ranges=[[0,100,'0-100'],[100,300,'100-300'],[300,500,'300-500'],[500,Infinity,'500+']];for(const [lo,hi,label] of ranges){if(n>=lo&&n<hi)return cur+' '+label}return cur+' 500+'}
function sortHintLabel(card){const key=sort;if(key==='name')return sortInitial(card.title);if(key==='added')return monthLabel(card.addedAt);if(key==='purchased')return card.acquired?String(card.acquired).slice(0,7).replace('-','.'):'未填';if(key==='price')return priceBucket(card);return sortInitial(card.title)}
const platformOf=c=>c.platform||('NS'+c.generation);
const PLATFORM_ICONS={NS1:'icons/platform-ns1.png',NS2:'icons/platform-ns2.png',PS5:'icons/platform-playstation.svg',PS:'icons/platform-playstation.svg',PLAYSTATION:'icons/platform-playstation.svg',STEAM:'icons/platform-steam.svg',EPIC:'icons/platform-epicgames.svg',EPICGAMES:'icons/platform-epicgames.svg',WEGAME:'icons/platform-wegame.svg',TENCENT:'icons/platform-wegame.svg',MIHOYO:'icons/platform-mihoyo.svg'};
const platformIcon=p=>PLATFORM_ICONS[String(p).toUpperCase()]||'';
const savePlatforms=()=>localStorage.setItem('vault-platforms',JSON.stringify([...state.platforms]));
let wide=false,viewer,version=0,returnFocus,scrollBeforeSearch=0;
let crop=localStorage.getItem('vault-cover-layout')==='crop';
const imgProxy=u=>'/api/image-proxy?url='+encodeURIComponent(u)+'&v=2';
const proxyCover=v=>v&&/^https?:\/\//i.test(v)?(imgProxy(v)):v;
const faceSpec=c=>{
 const relForFace=c&&c.faceRelease?catalog.get(c.faceRelease):catalog.get(c.release);
 const raw=c&&(c.boxImage||(c.custom&&c.custom.cover?'data:image/jpeg;base64,'+c.custom.cover:''));
 const cover=raw&&!/^data:/i.test(raw)?proxyCover(raw):raw;
 return {release:relForFace,region:c.region,code:c.code,crop,fan:state.fan,language,base:'library/',banner:localStorage.getItem('vault-banner')!=='false',fanImage:c&&c.fanImage||'',cover:cover||'',dlc:!!(c&&c.dlcKind)};
};
const cropDrafts={boxImage:null,cartImage:null};
let coverAspectDraft=null,editingSteam=false,editingPlatform='NS';
let msrpAutoValue='';
let editingAppid='';
let linkDrafts=[],tagDrafts=[];
let ratesCache=null;
try{ratesCache=JSON.parse(localStorage.getItem('vault-rates'))}catch{ratesCache=null}
function convertCNY(text){
  if(!ratesCache||!text)return null;
  const [unit,n]=text.split(' ');
  const rate=ratesCache.rates?.[unit],num=Number(n);
  if(!rate||!Number.isFinite(num))return null;
  return num/rate;
}
function renderCount(){
  if(state.search||state.tab!=='shelf')return;
  const approx=ratesCache?.source==='fallback';
  const fmt=n=>Math.round(n).toLocaleString(language);
  let p=0,pa=false,m=0,ma=false;
  for(const rec of owned){
    const pv=convertCNY(rec.paid);if(pv!=null){pa=true;p+=pv}
    const mv=convertCNY(rec.msrp);if(mv!=null){ma=true;m+=mv}
  }
  let paid,msrp;
  if(ratesCache){
    paid=(pa&&approx?'约 ':'')+'CNY '+fmt(pa?p:0);
    msrp=(ma&&approx?'约 ':'')+'CNY '+fmt(ma?m:0);
  }
  else{
    const amounts=new Map();
    for(const c of owned){if(c.paid){const [unit,n]=c.paid.split(' ');amounts.set(unit,(amounts.get(unit)||0)+Math.round(Number(n)*100))}}
    paid=amounts.size?Array.from(amounts,([unit,cents])=>unit+' '+(cents/100).toLocaleString(language)).join(' / '):'CNY 0';
    msrp='CNY 0';
  }
  el('count').textContent=[t('已拥有')+' '+owned.length,t('合计花费')+' '+paid,t('官方价值')+' '+msrp,t('心愿单')+' '+wishes.length].join(' · ');
}
async function loadRates(){
  try{
    const r=await fetch('/api/rates',{credentials:'same-origin'});
    const d=await r.json();
    if(!r.ok||!d.rates||!d.rates.CNY)throw new Error('bad rates');
    ratesCache=d;localStorage.setItem('vault-rates',JSON.stringify(d));
  }catch{}
  renderCount();
}
const clampN=(v,a,b)=>Math.max(a,Math.min(b,v));
function drawCropped(ctx,img,crop,x,y,w,h){
 const zoom=crop?.zoom||1,ox=crop?.ox||0,oy=crop?.oy||0;
 const base=Math.max(w/img.width,h/img.height),dw=img.width*base*zoom,dh=img.height*base*zoom;
 const dx=x+(w-dw)/2+ox*w,dy=y+(h-dh)/2+oy*h;
 ctx.save();ctx.beginPath();ctx.rect(x,y,w,h);ctx.clip();ctx.drawImage(img,dx,dy,dw,dh);ctx.restore();
}
async function croppedCanvas(url,crop,w,h){
 const im=await new Promise((res,rej)=>{const i=new Image();i.onload=()=>res(i);i.onerror=rej;i.src=/^https?:/i.test(url)?(imgProxy(url)):url});
 const c=document.createElement('canvas');c.width=w;c.height=h;drawCropped(c.getContext('2d'),im,crop,0,0,w,h);return c;
}
async function steamTexture(card,width){
 const src=steamCoverOf(card);const c=document.createElement('canvas');c.width=width;c.height=Math.round(width*992/672);const x=c.getContext('2d');x.scale(c.width/672,c.height/992);
 x.fillStyle='#0a0f14';x.fillRect(0,0,672,992);
 // 卡包内部错落：先画 3 张略偏移的内卡边缘，再盖主封面
 for(let i=3;i>=1;i--){x.beginPath();x.roundRect(49+i*3,72+i*3,576,804,27);x.fillStyle=i===3?'#0b1420':i===2?'#162736':'#22384a';x.fill();x.strokeStyle='rgba(255,255,255,.18)';x.lineWidth=1;x.stroke()}
 x.save();x.beginPath();x.roundRect(58,81,556,784,24);x.clip();x.fillStyle='#101b26';x.fillRect(58,81,556,784);
 let wideCover=false;
 if(src){try{const im=await loadArtImage(src);wideCover=im.naturalWidth>im.naturalHeight;if(wideCover){if(crop){drawCropped(x,im,card.cartCrop||card.boxCrop,58,81,556,784)}else{drawCropped(x,im,null,58,81+(784-196)/2,556,196)}}else{drawCropped(x,im,card.cartCrop||card.boxCrop,58,81,556,784)}}catch{}}
 x.restore();
 if(localStorage.getItem('vault-banner')!=='false'){
  x.save();x.beginPath();x.roundRect(58,81,556,196,[24,24,0,0]);x.clip();x.fillStyle='#1b6ec2';x.fillRect(58,81,556,196);
   try{const logo=await loadArtImage('icons/platform-steam.svg');const lc=document.createElement('canvas');lc.width=logo.naturalWidth;lc.height=logo.naturalHeight;const lx=lc.getContext('2d');lx.drawImage(logo,0,0);lx.globalCompositeOperation='source-in';lx.fillStyle='#fff';lx.fillRect(0,0,lc.width,lc.height);
   x.font='800 48px system-ui,sans-serif';x.textBaseline='middle';x.textAlign='left';const tw=x.measureText('STEAM').width;const ih=76,iw=ih*logo.naturalWidth/logo.naturalHeight,gap=16,total=iw+gap+tw,left=336-total/2;
   x.drawImage(lc,left,179-ih/2,iw,ih);x.fillStyle='#fff';x.fillText('STEAM',left+iw+gap,179);}catch{}
  x.restore();
 x.strokeStyle='#0a0f14';x.lineWidth=14;x.beginPath();x.roundRect(48,71,576,804,27);x.stroke();
 }
 if(card.dlcKind)drawDlcBadge(x,72,(localStorage.getItem('vault-banner')!=='false'?81+196:81)+14);
 const back=document.createElement('canvas');back.width=c.width;back.height=c.height;const bx=back.getContext('2d');bx.scale(back.width/672,back.height/992);bx.fillStyle='#14212e';bx.fillRect(0,0,672,992); try{const logo=await loadArtImage('icons/platform-steam.svg');const lc=document.createElement('canvas');lc.width=logo.naturalWidth;lc.height=logo.naturalHeight;const lx=lc.getContext('2d');lx.drawImage(logo,0,0);lx.globalCompositeOperation='source-in';lx.fillStyle='#fff';lx.fillRect(0,0,lc.width,lc.height);const ih=190,iw=ih*logo.naturalWidth/logo.naturalHeight;bx.drawImage(lc,336-iw/2,420-ih/2,iw,ih)}catch{}
 bx.fillStyle='#fff';bx.font='800 86px system-ui,sans-serif';bx.textAlign='center';bx.textBaseline='middle';bx.fillText('STEAM',336,650);card.__steamBack=back;
 return c;
}
async function steamInnerTexture(card,width){
 const src=steamCoverOf(card);const c=document.createElement('canvas');c.width=width;c.height=Math.round(width*992/672);const x=c.getContext('2d');x.scale(c.width/672,c.height/992);
 x.fillStyle='#0a0f14';x.fillRect(0,0,672,992);
 if(src){try{const im=await loadArtImage(src);const m=16;drawCropped(x,im,card.cartCrop||card.boxCrop,m,m,672-2*m,992-2*m)}catch{}}
 return c;
}
 const offlineCover=u=>{try{return window.VaultOfflineCover?window.VaultOfflineCover.resolve(u):u}catch{return u}};
 async function cardTexture(card,spec,width){
  if(platformOf(card)==='Steam'){try{card.__steamInner=await steamInnerTexture(card,width)}catch{}return steamTexture(card,width);}
  const rel=catalog.get(card.release);
  const art=rel?faceArt(rel,card.region):null;
  const hasFan=!!(spec.fan&&(art?.fan||rel?.fan));
  const customImage=card.cartImage||card.boxImage;
  if(!customImage||hasFan)return paintFace(spec,false,width);
  const im=await new Promise((resolve,reject)=>{const i=new Image();i.onload=()=>resolve(i);i.onerror=reject;i.src=offlineCover(/^https?:/i.test(customImage)?(imgProxy(customImage)):customImage)});
 const c=document.createElement('canvas');c.width=width;c.height=Math.round(width*992/672);const x=c.getContext('2d');x.scale(width/672,width*992/672/992);
 x.save();x.beginPath();x.roundRect(48,71,576,804,27);x.clip();x.restore();
 x.save();x.beginPath();x.rect(48,71,576,804);x.clip();drawCropped(x,im,card.cartCrop||card.boxCrop,58,81,556,784);x.restore();
 const release=catalog.get(card.release);
 const bannerOn=localStorage.getItem('vault-banner')!=='false';
 await paintOverlay(x,release,card.region,card.code,bannerOn);
 if(card.dlcKind)drawDlcBadge(x,62,(bannerOn?Math.round(804*.25):0)+85);
 return c;
}

window.timelineFaceSpec=(release,region)=>faceSpec(makeCard(release,region));
const norm=s=>s.normalize('NFKC').toLowerCase().trim();
const cardBy=id=>cards.find(c=>c.id===id);
const market=c=>{const steam=platformOf(c)==='Steam';const map=steam?accountRegions:regions;return t(map[c.region]||(steam?'未设置':'地区未记录'))};
const pool=()=>state.tab==='shelf'?owned:state.tab==='wish'?wishes:cards;
let wishTags=new Set();
const priceCache=new Map();
function isRecent(c){
 const bought=c.acquired?Date.parse(String(c.acquired)):NaN;
 const since=Number.isFinite(bought)?bought:Number(c.addedAt);
 return Number.isFinite(since)&&since<=Date.now()&&Date.now()-since<30*864e5;
}
const filtered=()=>pool().filter(c=>(!state.platforms.size||state.platforms.has(platformOf(c)))&&(!state.favOnly||c.favorite)&&(state.tab!=='shelf'||!state.recentOnly||isRecent(c)));
function sameVersion(r,c){
 const rp=r.platform||catalog.get(r.release)?.platform||'';
 const cp=c.platform||catalog.get(c.release)?.platform||'';
 return r.release===c.release&&(r.region||'')===(c.region||'')&&rp===cp;
}
async function toggleFavorite(c){
 const existing=records.find(r=>r.id===c.id)||records.find(r=>sameVersion(r,c));
 let message='';
 if(existing){
  const base={...existing},on=!existing.favorite;
  if(on){existing.favorite=true;existing.favoriteAt=Date.now()}else existing.favorite=false;
  existing.updatedAt=Date.now();
  const merged=await mergeLatestForSave(base,existing);
  if(!persist(merged||records.map(r=>r.id===existing.id?existing:r)))return;
  message=on?'已收藏':'已取消收藏';
 }else{
  const relDef=catalog.get(c.release);
  const entry={id:c.id,release:c.release,region:c.region,wish:true,favorite:true,favoriteAt:Date.now(),currency:defaultCurrency,updatedAt:Date.now()};
  if(relDef&&relDef.custom)entry.custom=relDef.custom;
  if(relDef&&relDef.platform)entry.platform=relDef.platform;
  const merged=await mergeLatestForSave(null,entry);
  if(!persist(merged||[...records,entry]))return;
  message='已收藏，并加入心愿单';
 }
 uiToast(message);
 if(state.detail===c.id){
  const cur=cardBy(c.id);
  if(cur)detailActions(cur);
 }else render();
}
function shelfOrder(list){
 if(!favPinOn)return list;
 const favs=list.filter(c=>c.favorite);
 if(!favs.length)return list;
 favs.sort((a,b)=>(b.favoriteAt||0)-(a.favoriteAt||0));
 const picked=favExpanded?favs:favs.slice(0,6);
 const pickedIds=new Set(picked.map(c=>c.id));
 return [...picked,...list.filter(c=>!pickedIds.has(c.id))];
}
function btn(cls,html,fn){const b=document.createElement('button');b.className=cls;b.innerHTML=html;b.onclick=fn;return b}
 function steamCoverOf(c){
 const raw=c?.cartImage||c?.boxImage||(c?.custom?.cover?'data:image/jpeg;base64,'+c.custom.cover:'');
 if(!raw)return '';
 try{const local=offlineCover(raw);if(local!==raw&&!/^https?:/i.test(local))return local}catch{}
 return /^https?:/i.test(raw)?(imgProxy(raw)):raw;
}
function coverWithProxy(img,url){try{if(url&&/^https?:/i.test(url)){img.addEventListener('error',()=>{if(img.dataset.proxy)return;img.dataset.proxy='1';img.src=imgProxy(url);},{once:true})}}catch{}}
function makeSteamCard(c,depth=24,banner=localStorage.getItem('vault-banner')!=='false'){
 const cover=steamCoverOf(c),half=depth/2;let layers='';
 for(let i=0;i<9;i++){const z=half-(depth*i/8);layers+='<div class="steam-layer" style="transform:translateZ('+z.toFixed(2)+'px)"></div>'}
 const node=document.createElement('div');node.className='steam-card';node.style.setProperty('--half',half+'px');
 node.innerHTML=layers+'<div class="steam-face steam-front"><img class="steam-cover" alt=""'+(cover?' src="'+cover+'"':' hidden')+'><div class="steam-shine"></div>'+(banner?'<div class="steam-banner"><span class="steam-banner-mark"></span><span>STEAM</span></div>':'')+'<div class="steam-rim"></div></div><div class="steam-face steam-back"><div class="steam-shine"></div><div class="steam-rim"></div><span class="steam-bigmark"></span><b>STEAM</b></div>';
 const ci=node.querySelector('.steam-cover');if(ci)coverWithProxy(ci,cover);
 return node;
}
function steamThumb(c,banner=false,threeD=false){const s=document.createElement('span');s.className='steam-thumb';const src=steamCoverOf(c);if(src)s.style.setProperty('--cover','url("'+src.replace(/"/g,'%22')+'")');
 if(threeD){s.classList.add('steam-3d');const card=makeSteamCard(c,24,banner);s.append(card);if(src){const probe=new Image();probe.onload=()=>{try{const wide=probe.naturalWidth>0&&probe.naturalWidth/probe.naturalHeight>1.05;if(wide){s.classList.add('wide-cover');card.classList.add(crop?'cover-tile':'cover-mask')}}catch{}};probe.src=src;const r=document.createElement('img');r.className='steam-reflection';r.src=src;r.alt='';s.append(r)}return s}
 if(src){const im=document.createElement('img');im.src=src;im.alt='';coverWithProxy(im,src);const mark=()=>{try{const wide=im.naturalWidth>0&&im.naturalWidth/im.naturalHeight>1.05;s.classList.toggle('wide-cover',wide);s.classList.toggle('cover-tile',wide&&crop);s.classList.toggle('cover-mask',wide&&!crop)}catch{}};im.onload=mark;if(im.complete)mark();s.append(im);const gl=document.createElement('span');gl.className='steam-gloss';s.append(gl)}if(banner&&localStorage.getItem('vault-banner')!=='false'){const b=document.createElement('span');b.className='steam-banner';b.innerHTML='<span class="steam-banner-mark"></span><span>STEAM</span>';s.append(b)}return s}
function cardFace(c,small){return platformOf(c)==='Steam'?steamThumb(c,false):faceElement({...faceSpec(c),banner:false},small)}
function isReleased(c){
 const n=new Date(),today=n.getFullYear()+'-'+String(n.getMonth()+1).padStart(2,'0')+'-'+String(n.getDate()).padStart(2,'0');
 const override=String(c.releaseDate||catalog.get(c.release)?.releaseDate||'').slice(0,10);
 if(override)return override<=today;
 const rel=catalog.get(c.release),ds=Object.values(rel?.dates||{}).filter(Boolean).map(String);
 return ds.some(d=>d.slice(0,10)<=today);
}
function cardFlag(c){
 if(c.wish&&isReleased(c))return t('已发售');
 if(!c.wish&&viewSize==='large'){
  const bought=c.acquired?Date.parse(String(c.acquired)):NaN;
  const since=Number.isFinite(bought)?bought:Number(c.addedAt);
  if(Number.isFinite(since)&&since<=Date.now()&&Date.now()-since<30*864e5)return t('近期入库');
 }
 return '';
}
function row(c,grid,action,detailArrow=false){
 const selected=c.id===state.selected;
 const b=grid?document.createElement('div'):btn(detailArrow?'row-select':'row','',()=>action(c));
 if(grid){b.className='gridcard';b.setAttribute('role','button');b.tabIndex=0;b.onclick=()=>action(c);b.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();action(c)}}}
 else b.onclick=()=>action(c);
 const entry=detailArrow?document.createElement('div'):b;
 if(detailArrow){entry.className='row shelf-row';entry.append(b)}
 entry.classList.toggle('on',selected);entry.setAttribute('aria-current',String(selected));entry.dataset.card=c.id;
 const img=cardFace(c,!grid);
  if(grid){const art=document.createElement('span');art.className='well'+(platformOf(c)==='Steam'?' steam-well':'');art.style.setProperty('--well',c.color||'#e2eae0');const holder=document.createElement('span');holder.className='cardart';holder.append(img);if(c.dlcKind&&platformOf(c)==='Steam'){const db=document.createElement('span');db.className='dlc-badge';db.textContent='DLC';holder.append(db)}art.append(holder);const flag=cardFlag(c);if(flag){const f=document.createElement('span');f.className='card-flag';f.textContent=flag;art.append(f)}if(c.favorite){const st=document.createElement('button');st.type='button';st.className='fav-badge';st.title=t('取消收藏');st.setAttribute('aria-label',t('取消收藏')+' · '+c.title);st.innerHTML='<i>'+icon('star')+'</i>';st.onpointerdown=e=>e.stopPropagation();st.onclick=e=>{e.preventDefault();e.stopPropagation();toggleFavorite(c)};art.append(st)}if(c.wish){const pt=document.createElement('span');pt.className='price-tag';pt.hidden=true;art.append(pt);const lt=document.createElement('span');lt.className='low-tag';lt.textContent=t('史低');lt.hidden=true;art.append(lt)}b.append(art)}else {const wrap=document.createElement('span');wrap.className='row-art';wrap.append(img);if(c.dlcKind&&platformOf(c)==='Steam'){const db=document.createElement('span');db.className='dlc-badge';db.textContent='DLC';wrap.append(db)}b.append(wrap)}
  const copy=document.createElement('span');copy.className='copy';
  const title=document.createElement('b');title.textContent=c.title;
  if(c.favorite){const st=document.createElement('span');st.className='fav-inline';st.title=t('已收藏');st.setAttribute('aria-hidden','true');st.innerHTML=icon('star');copy.append(st)}
 const lineParts=[platformOf(c),market(c),c.physicalEdition];
 if(c.paid&&!c.wish){const [unit,n]=c.paid.split(' ');lineParts.push(Number.isFinite(Number(n))?unit+' '+Number(n).toLocaleString(language):c.paid)}
 const line=document.createElement('small');line.textContent=lineParts.filter(Boolean).join(' · ');
 copy.append(title,line);b.append(copy);
 if(detailArrow){
  const detail=btn('end row-detail',icon('arrow'),()=>openDetail(c));
  detail.type='button';detail.setAttribute('aria-label',t('查看卡带详情')+' · '+c.title);entry.append(detail);
 }else if(!grid){
  const end=document.createElement('span');end.className='end';end.innerHTML=icon('arrow');b.append(end);
 }
 return entry
}
const rail = el('rail');
let indexCards,indexFan,indexView;
let shelfCards = [], step = 0, shown = -1, shelfFan;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
function scrollToCard(index, animate) {
 if(index<0 || !step)return;
 if(!animate && Math.abs(rail.scrollLeft-index*step)<0.5)return;
 rail.scrollTo({left:index*step, behavior:animate&&!reducedMotion.matches?'smooth':'instant'});
}
function choose(c){
 if(state.search||state.tab!=='shelf'){state.selected=c.id;openDetail(c);return}
 const index=shelfCards.indexOf(c);
 if(index>=0){
  if(index!==shown)play('shelf-step');
  updateCaption(index);
  scrollToCard(index,false);
  paintStack(index);
  if(!wide)el('pages').scrollTo({top:0,behavior:'auto'});
 }
 openDetail(c);
}
/* 刷新后停留在当前页面（tab 存 sessionStorage；详情页靠 hash 恢复） */
function reloadKeepState(){try{sessionStorage.setItem('cv-ui-tab',state.tab)}catch{}location.reload()}
function updateCaption(index){
 const card=shelfCards[index];if(!card)return;
 const previous=el('items').children[shown];
 if(previous){previous.classList.remove('on');previous.setAttribute('aria-current','false')}
 shown=index;state.selected=card.id;
 const row=el('items').children[index];
 if(row?.dataset.card===card.id){row.classList.add('on');row.setAttribute('aria-current','true')}
 el('meta').textContent=platformOf(card)+'　·　'+market(card)+'　　'+(index+1)+' / '+shelfCards.length;
 el('featured').textContent=card.title;
 el('showDetail').onclick=()=>openDetail(card);
}
let __noWebGL=null;
function noWebGL(){
 if(__noWebGL===null){
  const probe=document.createElement('canvas');
  __noWebGL=!(probe.getContext('webgl2')||probe.getContext('webgl')||probe.getContext('experimental-webgl'));
 }
 return __noWebGL;
}
// WebGL 不可用（如部分模拟器禁 GPU）或 viewer 初始化失败时，降级为 2D 卡面 + 倒影
async function face2dFallback(face,card){
 try{
  if(platformOf(card)==='Steam'){face.__holder.replaceChildren(steamThumb(card,localStorage.getItem('vault-banner')!=='false',true));face.__ready=true;return}
  const c=await paintFace(faceSpec(card),false,720);
  if(face.__card!==card)return;
  face.__holder.replaceChildren(c);
  let m=face.querySelector(':scope > canvas.mirror2d');
  if(!m){m=document.createElement('canvas');m.className='mirror2d';face.append(m)}
  m.width=c.width;m.height=c.height;
  const mc=m.getContext('2d');
  mc.setTransform(1,0,0,1,0,0);mc.clearRect(0,0,m.width,m.height);
  mc.translate(0,m.height);mc.scale(1,-1);mc.drawImage(c,0,0);
  face.__ready=true;
 }catch{/* 保持 __ready=false：该卡位空白但不影响其余功能 */}
}
function ensureFaceViewer(face,card,angle){
 if(face.__card===card)return;
 face.__card=card;face.__ready=false;face.__angle=angle;
 const holder=face.__holder;
 face.classList.toggle('steam-shelf',platformOf(card)==='Steam');
 if(noWebGL()){face2dFallback(face,card);return}
 loadViewer().then(async()=>{
  if(face.__card!==card)return;
  let texture;
  if(platformOf(card)==='Steam'||card.cartImage||card.boxImage){
   try{texture=await cardTexture(card,faceSpec(card),1344)}
   catch{texture=await paintFace(faceSpec(card),false,1344)}
  }else texture=await paintFace(faceSpec(card),false,1344);
  if(face.__card!==card)return;
  if(!face.__viewer){
   holder.replaceChildren();
   face.__viewer=new AndroidViewer.Viewer(holder,{animateReset:true});
   const mirror=document.createElement('canvas');mirror.className='mirror2d';face.append(mirror);
   const original=face.__viewer.render.bind(face.__viewer);
   face.__viewer.render=()=>{
    original();
    requestAnimationFrame(()=>{
     const src=holder.querySelector('canvas');
     if(!src||!mirror.isConnected)return;
     if(mirror.width!==src.width||mirror.height!==src.height){mirror.width=src.width;mirror.height=src.height}
     const ctx=mirror.getContext('2d');
     ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,mirror.width,mirror.height);
     ctx.translate(0,mirror.height);ctx.scale(1,-1);ctx.drawImage(src,0,0);
    });
   };
  }
  await face.__viewer.show(card,texture);
  if(face.__card!==card)return;
  face.__ready=true;
  face.__viewer.yaw.rotation.y=face.__angle*Math.PI/180;
  face.__viewer.render();
 }).catch(async(err)=>{
  console.error('vault viewer',err);window.__viewerError=String(err&&err.message||err);
  face2dFallback(face,card);
 });
}
const stack=el('stack'),faces=new Map(),facePool=[];
function clearStageCanvas(){
 for(const sel of ['#model','#stage']){
  const host=document.querySelector(sel);
  if(!host)continue;
  for(const c of [...host.querySelectorAll(':scope > canvas')])c.remove();
 }
}
function disposeViewer(v){
 if(!v)return;
 try{v.close?.()}catch(e){/* ignore */}
 try{v.renderer?.dispose?.()}catch(e){/* ignore */}
 try{v.renderer?.forceContextLoss?.()}catch(e){/* ignore */}
}
function resetShelfFaces(){for(const f of faces.values()){disposeViewer(f.__viewer);f.__viewer=null}for(const f of facePool){disposeViewer(f.__viewer);f.__viewer=null}faces.clear();facePool.length=0;stack.replaceChildren()}
let faceWidth=0,visibleRadius=0,paintFrame=0;
function paintStack(position){
 if(!faceWidth||!shelfCards.length)return;
 const start=Math.max(0,Math.ceil(position-visibleRadius)),end=Math.min(shelfCards.length-1,Math.floor(position+visibleRadius));
 for(const [i,face] of faces){
  if(i<start||i>end){
   faces.delete(i);
   if(face.__viewer){face.style.display='none';face.__free=true;facePool.push(face)}
   else face.remove();
  }
 }
 for(let i=start;i<=end;i++){
  const d=i-position,dist=Math.abs(d),near=Math.min(dist,1),turn=near*near*(3-2*near);
  const side=Math.sign(d),angle=-side*55*turn,scale=1-turn*.086;
  const dx=side*faceWidth*(near*.93+Math.max(0,dist-1)*.34);
  let face=faces.get(i);
  if(!face){
   face=facePool.pop();
   if(face){face.style.display='';face.__free=false}
   else{
    face=document.createElement('span');face.className='face';
    const holder=document.createElement('span');holder.className='face3d';face.append(holder);
    face.__holder=holder;stack.append(face);
   }
   face.dataset.index=i;
   if(shelfCards[i].generation===2)face.style.setProperty('--shell','#951829');else face.style.removeProperty('--shell');
   faces.set(i,face);
   ensureFaceViewer(face,shelfCards[i],angle);
  }
  face.style.zIndex=1000-Math.round(dist*10);
  face.__angle=angle;
  if(face.__viewer&&face.__ready){face.__viewer.yaw.rotation.y=angle*Math.PI/180;face.__viewer.render()}
  face.style.setProperty('--turn','0deg');
  face.style.transform='translate(-50%,-50%) translateX('+dx+'px) perspective('+faceWidth*7.5+'px) rotateX(var(--tilt-x,0deg)) rotateY(calc(var(--tilt-y,0deg) + var(--turn,0deg))) scale('+scale+')';
 }
}
rail.addEventListener('scroll',()=>{
 if(!step||state.tab!=='shelf'||state.search||paintFrame)return;
 paintFrame=requestAnimationFrame(()=>{
  paintFrame=0;const position=rail.scrollLeft/step,index=Math.round(position);
  paintStack(position);
  if(index!==shown&&shelfCards[index]){updateCaption(index);play('shelf-step')}
 });
},{passive:true});
function measureRail(){
 const w=rail.clientWidth,h=rail.clientHeight;if(!w||!h)return;
 const tall=h>w*1.3;
 faceWidth=Math.min(w*(tall?.62:.44),h*(tall?.55:.64),430);
 visibleRadius=Math.max(2,1+(w/2/faceWidth+.4-.93)/.34);
 step=Math.max(1,Math.round(faceWidth*.82));
 stack.style.setProperty('--face',faceWidth+'px');rail.style.setProperty('--step',step+'px');
 scrollToCard(shown,false);paintStack(Math.max(0,shown));
}
let railWidth=0,railHeight=0;
new ResizeObserver(()=>{
 const w=rail.clientWidth,h=rail.clientHeight;
 if(w===railWidth && h===railHeight)return;
 railWidth=w;railHeight=h;measureRail();
}).observe(rail);
function hitShelfCard(x,y){
 const position=rail.scrollLeft/step;
 const frontFirst=[...faces.keys()].sort((a,b)=>Math.abs(a-position)-Math.abs(b-position));
 return frontFirst.find(index=>{
  const r=faces.get(index).getBoundingClientRect();
  return x>=r.left&&x<=r.right&&y>=r.top&&y<=r.bottom;
 });
}
bindCardGloss(rail,e=>faces.get(hitShelfCard(e.clientX,e.clientY))?.querySelector('vault-face'),{touch:true});
bindCardGloss(el('other'),e=>e.target.closest('.gridcard vault-face, .gridcard .steam-thumb'),{touch:true});
// 桌面端鼠标靠近时的轻微 3D 倾斜，和光栅动效叠加。
let tiltFace=null;
function resetTilt(){if(tiltFace){const f=tiltFace;f.style.setProperty('--tilt-x','0deg');f.style.setProperty('--tilt-y','0deg');f.style.setProperty('--depth-y','0px');setTimeout(()=>f.classList.remove('tilting'),150);tiltFace=null}}
rail.addEventListener('pointermove',e=>{
 if(e.pointerType!=='mouse'||e.buttons||reducedMotion.matches){if(e.pointerType!=='mouse')resetTilt();return}
 const face=faces.get(hitShelfCard(e.clientX,e.clientY));
 if(!face){resetTilt();return}
 if(tiltFace&&tiltFace!==face)resetTilt();
 const b=face.getBoundingClientRect();if(!b.width||!b.height)return;
 const nx=Math.max(-1,Math.min(1,(e.clientX-b.left)/b.width*2-1));
 const ny=Math.max(-1,Math.min(1,(e.clientY-b.top)/b.height*2-1));
 const tiltX=-ny*6;
 face.classList.add('tilting');
 face.style.setProperty('--tilt-x',tiltX.toFixed(2)+'deg');
 face.style.setProperty('--tilt-y',(nx*8).toFixed(2)+'deg');
 face.style.setProperty('--depth-y',(b.width*.105*Math.tan(tiltX*Math.PI/180)).toFixed(2)+'px');
 tiltFace=face;
},{passive:true});
rail.addEventListener('pointerleave',resetTilt);
rail.addEventListener('scroll',resetTilt,{passive:true});
rail.addEventListener('click',event=>{
 const i=event.detail===0 ? event.target.closest('.tile')?.dataset.index : hitShelfCard(event.clientX,event.clientY);
 if(i===undefined)return;
 if(Number(i)===shown)openDetail(shelfCards[i]);else scrollToCard(Number(i),true);
});
function shelf(items,c){
 const index=items.indexOf(c);
 if(shelfFan!==state.fan||items.length!==shelfCards.length||items.some((card,i)=>card!==shelfCards[i])){
  shelfFan=state.fan;shelfCards=items;resetShelfFaces();
  rail.replaceChildren(...items.map((card,i)=>{
   const button=document.createElement('button');button.className='tile';button.dataset.index=i;
   button.setAttribute('aria-label',card.title);return button;
  }));
 }
 updateCaption(index);measureRail();
}
function showSortHint(label,index,total){
 let node=document.getElementById('sortHint');
 if(!node){node=document.createElement('div');node.id='sortHint';node.className='sort-hint';node.innerHTML='<b></b><small></small>';document.body.append(node)}
 node.querySelector('b').textContent=label;
 node.querySelector('small').textContent=(index+1)+' / '+total;
 node.classList.add('show');
 clearTimeout(sortHintTimer);sortHintTimer=setTimeout(()=>node.classList.remove('show'),400);
}
function onShelfScroll(){
 const list=el('items');
 if(state.tab!=='shelf'||state.search||!shelfItems.length)return;
 const rows=[...list.querySelectorAll('[data-card]')];
 if(!rows.length)return;
 /* 实际滚动容器是 #pages（#items 自身不滚动），用它的可视区判断当前第一张卡 */
 const scroller=el('pages');
 const top=(scroller||list).getBoundingClientRect().top+2;
 const first=rows.find(node=>node.getBoundingClientRect().bottom>top)||rows[0];
 const card=shelfItems.find(c=>c.id===first.dataset.card);
 if(card){
  const idx=Math.max(0,shelfItems.indexOf(card));
  let label=sortHintLabel(card);
  if(favPinOn){
   let pinCount=0;
   for(const x of shelfItems){if(!x.favorite)break;pinCount++}
   if(idx<pinCount)label=t('收藏');
  }
  showSortHint(label,idx,shelfItems.length);
 }
 if(list.scrollTop+list.clientHeight>=list.scrollHeight-240){const more=list.querySelector('.more');if(more)more.click()}
}
function applyLayout(){
 const frame=el('frame');if(frame)frame.classList.toggle('swap',layoutSwap);
 const mode=el('layoutMode');if(mode)mode.textContent=t(layoutSwap?'左侧':'右侧');
}
function pageRows(list,values,makeRow){
 list.replaceChildren();let count=0;
 function append(){
  const end=Math.min(count+80,values.length),fragment=document.createDocumentFragment();
  for(;count<end;count++)fragment.append(makeRow(values[count]));
  list.append(fragment);
  if(count<values.length){
   const more=textButton(t('显示更多'),()=>{more.remove();append()},'more');list.append(more);
  }
 }
 append();
}
function showSearchResults(){
 const q=norm(state.query);
 const results=ranked(pool(),q,c=>c.lookup);
 const list=el('results');pageRows(list,results,c=>row(c,false,choose));
 if(!results.length){
  const empty=document.createElement('p');empty.textContent=t('无匹配结果');list.append(empty);
  if(q)list.append(textButton(t('在全部游戏中搜索'),()=>openDirectory(state.query),'more'));
 }
 el('count').textContent=t('记录数')+' · '+results.length
}
function openSearch(){
 scrollBeforeSearch=el('pages').scrollTop;
 state.search=true;state.query='';history.pushState({screen:'search'},'','#search');render();el('query').focus()
}
function searchPage(){
 el('other').innerHTML='<button class="back" id="exitSearch">'+icon('back')+t('返回')+' '+t(names[state.tab])+'</button><label class="searchbar">'+icon('search')+'<input id="query" type="search" placeholder="名称、别名或卡号" aria-label="搜索词"></label><div id="results"></div>';
 el('query').setAttribute('aria-label',t('搜索卡带'));el('query').placeholder=t('搜索游戏、别名或卡号');el('query').value=state.query;el('query').oninput=e=>{state.query=e.target.value;showSearchResults()};el('exitSearch').onclick=()=>history.back();showSearchResults()
}
function applyWishPrice(c,price){
 const node=el('other').querySelector('[data-card="'+CSS.escape(c.id)+'"]');if(!node||!price)return;
 const pt=node.querySelector('.price-tag'),lt=node.querySelector('.low-tag');if(!pt)return;
 if(!(price.current>0)){pt.textContent='免费';pt.hidden=false;return}
 const off=price.initial>0?Math.round((1-price.current/price.initial)*100):0;
 const pref=price.currency&&price.currency!=='CNY'?price.currency+' ':'¥';
 pt.textContent=pref+price.current+(off>0?'  -'+off+'%':'');pt.hidden=false;
 if(price.isLowest&&lt)lt.hidden=false;
}
function wishPrice(c){
 const key=c.id;
 if(priceCache.has(key)){applyWishPrice(c,priceCache.get(key));return}
 priceCache.set(key,null);
 const appid=(c.custom&&c.custom.appid)||c.appid||'';
 fetch('/api/price?name='+encodeURIComponent(c.title||c.english||'')+(appid?'&appid='+encodeURIComponent(appid):''),{credentials:'same-origin'}).then(r=>r.json()).then(d=>{const p=d&&d.price||null;priceCache.set(key,p);applyWishPrice(c,p)}).catch(()=>{});
}
function wishSegBar(){
 const bar=document.createElement('div');bar.className='seg-switch';bar.setAttribute('role','group');bar.setAttribute('aria-label',t('心愿单/收藏切换'));
 for(const [key,label] of [['wish',t('心愿单')],['fav',t('收藏')]]){
  const b=document.createElement('button');b.type='button';b.textContent=label;
  b.classList.toggle('on',state.wishView===key);
  b.setAttribute('aria-pressed',String(state.wishView===key));
  b.onclick=()=>{if(state.wishView!==key){state.wishView=key;render()}};
  bar.append(b);
 }
 return bar;
}
function renderFavorites(seg){
 const favs=cards.filter(c=>c.favorite).sort((a,b)=>(b.favoriteAt||0)-(a.favoriteAt||0));
 el('count').textContent=t('收藏')+' · '+favs.length;
 if(!favs.length){
  const empty=document.createElement('div');empty.className='empty-state';
  empty.innerHTML='<p>'+t('还没有收藏')+'</p>';
  el('other').replaceChildren(seg,empty);return;
 }
 const page=document.createElement('div');page.className='fav-page';
 const groups=new Map([['Steam',[]],['NS1',[]],['NS2',[]],[t('其他'),[]]]);
 for(const c of favs){const p=platformOf(c);groups.get(groups.has(p)?p:t('其他')).push(c)}
 for(const [name,list] of groups){
  if(!list.length)continue;
  const sec=document.createElement('section');sec.className='fav-group';
  const h=document.createElement('h3');h.textContent=name+' · '+list.length;sec.append(h);
  const grid=document.createElement('div');grid.className='cardgrid wish-grid';sec.append(grid);
  pageRows(grid,list,c=>row(c,true,choose));
  page.append(sec);
 }
 el('other').replaceChildren(seg,page);
}
function render(){
 if(state.tab!=='wish')el('other').classList.remove('wish-open');
 const cal=state.tab==='timeline';el('calendar').hidden=!cal;el('pages').hidden=cal;
 if(cal&&!el('calendar').hasAttribute('src'))el('calendar').src='calendar.html?v=336';
 const pageList=!cal&&(state.tab==='wish'||state.tab==='expenses');
 const pgMain=document.querySelector('#pages main');
 if(pgMain)pgMain.classList.toggle('page-list',pageList);
 el('pages').classList.toggle('page-list',pageList);
 el('fan').setAttribute('aria-pressed',state.fan);el('nav').hidden=state.search;el('searchOpen').hidden=state.search;
 for(const n of el('nav').children){n.classList.toggle('on',n.dataset.tab===state.tab);n.setAttribute('aria-current',n.dataset.tab===state.tab?'page':'false')}
 el('heading').textContent=state.search?t('搜索')+' · '+t(names[state.tab]):t(state.tab==='shelf'?'我的藏室':names[state.tab]);
 el('count').textContent=t('记录数')+' · '+pool().length;
 if(state.tab==='shelf')renderCount();
 const isShelf=!state.search&&state.tab==='shelf';
 el('columns').hidden=!isShelf;el('other').hidden=isShelf;document.body.classList.toggle('view-large',isShelf&&viewSize==='large');
 if(state.search){searchPage();return}
 if(cal)return
  if(state.tab==='wish'){
   el('other').classList.add('wish-open');
   const seg=wishSegBar();
   if(state.wishView==='fav'){renderFavorites(seg);return}
   const allTags=[...new Set(wishes.flatMap(c=>c.tags||[]))].filter(Boolean).sort();
   const shown=wishes.filter(c=>!wishTags.size||(c.tags||[]).some(x=>wishTags.has(x)));
   el('other').replaceChildren(seg);
   const tagbar=document.createElement('div');tagbar.className='wish-tagbar';tagbar.id='wishTagbar';if(!allTags.length)tagbar.hidden=true;el('other').append(tagbar);
   const gridWrap=document.createElement('div');gridWrap.className='cardgrid wish-grid';el('other').append(gridWrap);
   if(allTags.length){
    const bar=el('wishTagbar');
    const all=document.createElement('button');all.type='button';all.className='filter-chip'+(wishTags.size?'':' on');all.textContent=t('重置');
    all.onclick=()=>{wishTags.clear();render()};bar.append(all);
    for(const tag of allTags){const b2=document.createElement('button');b2.type='button';b2.className='filter-chip'+(wishTags.has(tag)?' on':'');b2.textContent=tag;b2.onclick=()=>{wishTags.has(tag)?wishTags.delete(tag):wishTags.add(tag);render()};bar.append(b2)}
   }
   pageRows(gridWrap,shown,c=>row(c,true,choose));
   for(const c of shown)wishPrice(c);
   if(!wishes.length){
    const empty=document.createElement('div');empty.className='empty-state';
    const p=document.createElement('p');p.textContent=t('点击＋添加卡带');
    const add=textButton('+ '+t('添加卡带'),()=>el('add').click(),'action-chip');
    empty.append(p,add);el('other').append(empty);
   }
   else if(!shown.length){gridWrap.outerHTML='<p class="note">没有符合标签的心愿</p>'}
   return
  }
 if(state.tab==='expenses'){renderExpenses();return}
  const items=shelfOrder(filtered()),c=items.find(c=>c.id===state.selected)||items[0];
 shelfItems=items;
   if(!owned.length){el('columns').hidden=true;el('other').hidden=false;const empty=document.createElement('div');empty.className='empty-state';const p=document.createElement('p');p.textContent=t('点击＋添加卡带');empty.append(p);el('other').replaceChildren(empty);return}
  el('showcase').hidden=!c;
  if(c){state.selected=c.id;shelf(items,c)}
  else{el('items').textContent=t('无匹配结果');indexCards=null}

  el('indexTitle').textContent=t('收藏索引');
  const activeGroups=(state.recentOnly?1:0)+(state.favOnly?1:0)+(state.platforms.size?1:0);
  const filterBtn=btn('filter-btn'+(activeGroups?' on':''),icon('filter')+(activeGroups?'<span class="filter-badge">'+activeGroups+'</span>':''),openFilterPanel);
  filterBtn.title=t('筛选');filterBtn.setAttribute('aria-label',t('筛选'));filterBtn.setAttribute('aria-pressed',String(!!activeGroups));
  const chips=[];
  if(state.recentOnly)chips.push({label:t('近期入库'),clear:()=>{state.recentOnly=false;render()}});
  if(state.favOnly)chips.push({label:t('收藏'),clear:()=>{state.favOnly=false;render()}});
  for(const p of [...state.platforms])chips.push({label:p,clear:()=>{state.platforms.delete(p);render()}});
  const chipEls=chips.map(x=>{const b=btn('filter-chip on',x.label,x.clear);b.title=x.label;b.setAttribute('aria-label',x.label);return b});
  const pinBtn=btn('pin-toggle'+(favPinOn?' on':''),icon('pin'),()=>{favPinOn=!favPinOn;localStorage.setItem('cv-pin-favorites',String(favPinOn));favExpanded=false;render()});
  pinBtn.title=t('收藏置顶');pinBtn.setAttribute('aria-label',t('收藏置顶'));pinBtn.setAttribute('aria-pressed',String(favPinOn));
  const favTotal=filtered().filter(c=>c.favorite).length;
  const moreBtn=favPinOn&&favTotal>6?btn('more-favs',favExpanded?t('收起置顶收藏'):t('更多收藏')+' · '+(favTotal-6),()=>{favExpanded=!favExpanded;render()}):null;
  el('filters').replaceChildren(...[filterBtn,...chipEls,pinBtn,moreBtn,viewBtn].filter(Boolean));
  if(c&&(indexCards!==shelfCards||indexFan!==state.fan||indexView!==viewSize)){
   indexCards=shelfCards;indexFan=state.fan;indexView=viewSize;
   if(viewSize==='large'){el('items').className='cardgrid';pageRows(el('items'),items,c=>row(c,true,choose))}
   else if(viewSize==='small'){el('items').className='cardgrid smallgrid';pageRows(el('items'),items,c=>row(c,true,choose))}
   else{el('items').className='rows';pageRows(el('items'),items,c=>row(c,false,choose,true))}
  }

}
function moneyText(n){return '¥'+Number(n||0).toLocaleString(language,{minimumFractionDigits:2,maximumFractionDigits:2})}
function uiConfirm(msg){
 return new Promise(resolve=>{
  const d=document.createElement('dialog');d.className='sheet confirm-sheet';
  d.innerHTML='<div class="section"><h2>请确认</h2><button type="button" class="icon" data-close aria-label="关闭">×</button></div><p class="confirm-msg"></p><div class="actions"><button type="button" class="action-chip" data-no>取消</button><button type="button" class="action-chip" data-yes>确定</button></div>';
  d.querySelector('.confirm-msg').textContent=msg;
  const done=v=>{d.close();resolve(v)};
  d.querySelector('[data-close]').onclick=()=>done(false);
  d.querySelector('[data-no]').onclick=()=>done(false);
  d.querySelector('[data-yes]').onclick=()=>done(true);
  d.addEventListener('close',()=>resolve(false));
  document.body.append(d);d.showModal();
 });
}
function uiToast(msg){
 document.querySelectorAll('.cv-toast').forEach(n=>n.remove());
 const t=document.createElement('div');t.className='cv-toast';t.setAttribute('role','status');t.textContent=msg;
 document.body.append(t);setTimeout(()=>t.remove(),2600);
}

/* ---------------- 删除本地数据 ---------------- */
function confirmClearLocalData(){
 return new Promise(resolve=>{
  const d=document.createElement('dialog');d.className='sheet danger-sheet';d.id='clearConfirm';
  d.innerHTML='<div class="section"><h2>删除本地数据？</h2><button type="button" class="icon" data-close aria-label="关闭">×</button></div>'
   +'<p class="confirm-msg">将清除这台设备上的离线收藏副本、封面与相册缓存，以及尚未同步回服务器的本地改动。<b>服务器上的收藏不会被删除</b>，外观、语言等偏好设置会保留。清除后需要联网重新同步。</p>'
   +'<div class="actions"><button type="button" class="action-chip" data-no>取消</button><button type="button" class="action-chip danger" data-yes>删除</button></div>';
  const done=v=>{d.close();resolve(v)};
  d.querySelector('[data-close]').onclick=()=>done(false);
  d.querySelector('[data-no]').onclick=()=>done(false);
  d.querySelector('[data-yes]').onclick=()=>done(true);
  d.addEventListener('close',()=>resolve(false));
  document.body.append(d);d.showModal();
 });
}
async function wipeLocalData(){
 const keys=['vault-library-v1','vault-sync-base-v1','vault-offline-covers-v1','vault-expenses-v1','vault-expenses-base-v1','vault-expenses-deleted-v1','cv-expense-sync-report-v1','vault-rates','cv-calendar-cache-v1','cv-steam-calendar-v1','cv-heat-view'];
 keys.forEach(k=>{try{localStorage.removeItem(k)}catch{/* ignore */}});
 try{
  if(window.caches&&caches.keys){const list=await caches.keys();await Promise.all(list.map(k=>caches.delete(k)))}
 }catch{/* ignore */}
 for(const db of ['nsvault-sync','nsvault-game-albums']){
  try{await new Promise(done=>{const req=indexedDB.deleteDatabase(db);req.onsuccess=req.onerror=req.onblocked=()=>done()})}catch{/* ignore */}
 }
 try{window.CVShell?.clearStash?.()}catch{/* 非鸿蒙环境 */}
}
const clearLocalBtn=el('clearLocalData');
if(clearLocalBtn)clearLocalBtn.onclick=async()=>{
 if(!await confirmClearLocalData())return;
 clearLocalBtn.disabled=true;
 try{
  await wipeLocalData();
  el('options').close();
  uiToast('本地数据已删除');
  setTimeout(()=>location.reload(),600);
 }catch(e){
  clearLocalBtn.disabled=false;
  uiToast('删除失败：'+(e&&e.message||'请重试'));
 }
};
let expenseFilter={year:'',month:'',day:''};
let expenseSort='date-desc';
let expenseConflictList=[];

async function fetchExpenseConflicts(){
 if(!VaultLibrary.online())return [];
 try{
  const r=await fetch('/api/expenses/conflicts',{credentials:'same-origin',cache:'no-store'});
  if(!r.ok)return [];
  const d=await r.json();
  return Array.isArray(d&&d.conflicts)?d.conflicts:[];
 }catch{return []}
}
function expenseStateText(state,time){
 if(!state)return '已删除';
 const when=time?new Date(time).toLocaleString(language,{hour12:false}):'时间未知';
 const money=(state.currency==='CNY'?'¥':state.currency+' ')+Number(state.amount||0).toFixed(2);
 return (state.title||'（无标题）')+' · '+money+' · '+when;
}
function expenseSyncTime(time){
 try{return time?new Date(time).toLocaleString(language,{hour12:false}):''}catch{return ''}
}
function showExpenseSyncDialog(report){
 const d=document.createElement('dialog');d.className='sheet expense-dialog';
 d.innerHTML='<div class="section"><h2>消费记录同步</h2><button type="button" class="icon" data-close aria-label="关闭">×</button></div>'
  +'<p class="confirm-msg" id="expSyncMsg"></p><p id="expSyncHint" class="note"></p>'
  +'<div class="actions"><button type="button" class="action-chip" data-close2>知道了</button><button type="button" class="action-chip" id="expSyncConflicts" hidden></button></div>';
 const msg=d.querySelector('#expSyncMsg'),hint=d.querySelector('#expSyncHint');
 if(report.error){
  msg.textContent='同步失败：'+report.error;
  hint.textContent='离线数据已保留，下次连上服务器会自动重试。';
 }else{
  const s=report.stats||{};
  msg.textContent='新增 '+(s.added||0)+' · 更新 '+(s.updated||0)+' · 删除 '+(s.deleted||0)+' · 冲突 '+(s.conflicts||0);
  hint.textContent=(s.conflicts?'冲突已按“修改时间更晚的一方”自动采用，可点下面按钮逐条改为另一边。':'全部已同步，没有冲突。');
 }
 const cbtn=d.querySelector('#expSyncConflicts');
 const n=(report.conflicts||[]).length;
 if(n){cbtn.hidden=false;cbtn.textContent='处理冲突 ('+n+')';cbtn.onclick=()=>{d.close();openExpenseConflictDialog()}}
 d.querySelector('[data-close]').onclick=()=>d.close();
 d.querySelector('[data-close2]').onclick=()=>d.close();
 d.addEventListener('close',()=>d.remove());
 document.body.append(d);d.showModal();
}
async function openExpenseConflictDialog(){
 const list=await fetchExpenseConflicts();
 expenseConflictList=list;
 if(!list.length){uiToast('没有待处理的消费冲突');return}
 const d=document.createElement('dialog');d.className='sheet expense-dialog';
 d.innerHTML='<div class="section"><h2>消费记录冲突</h2><button type="button" class="icon" data-close aria-label="关闭">×</button></div>'
  +'<p class="note">共 '+list.length+' 条。默认已按修改时间较晚的一方采用，可逐条改用另一边。</p><div id="expConflictBody"></div>';
 const body=d.querySelector('#expConflictBody');
 const draw=()=>{
  body.replaceChildren();
  for(const c of expenseConflictList){
   const wrap=document.createElement('div');
   wrap.style.cssText='border:1px solid var(--line);border-radius:12px;padding:10px 12px;margin:8px 0;display:grid;gap:6px';
   const h=document.createElement('b');h.textContent=c.title||c.id;
   const s1=document.createElement('small');s1.textContent='服务器版：'+expenseStateText(c.server,c.serverTime);
   const s2=document.createElement('small');s2.textContent='离线版：'+expenseStateText(c.local,c.localTime);
   const s3=document.createElement('small');s3.style.color='var(--green)';s3.textContent='自动采用：'+(c.winner==='local'?'离线版':'服务器版')+'（'+expenseSyncTime(c.winner==='local'?c.localTime:c.serverTime)+'）';
   const acts=document.createElement('div');acts.className='actions';
   const b1=document.createElement('button');b1.type='button';b1.className='action-chip';b1.textContent='用服务器版';
   const b2=document.createElement('button');b2.type='button';b2.className='action-chip';b2.textContent='用离线版';
   const resolve=async(keep)=>{b1.disabled=b2.disabled=true;try{
    const r=await fetch('/api/expenses/conflicts/resolve',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:c.id,keep})});
    const d2=await r.json().catch(()=>({}));
    if(!r.ok)throw new Error(d2.error||'处理失败');
    expenseConflictList=Array.isArray(d2.conflicts)?d2.conflicts:[];
    uiToast('已应用'+(keep==='local'?'离线版':'服务器版'));
    if(!expenseConflictList.length){d.close();if(state.tab==='expenses')renderExpenses();return}
    draw();
    if(state.tab==='expenses')renderExpenses();
   }catch(e){uiToast('处理失败：'+String(e&&e.message||e));b1.disabled=b2.disabled=false}
   };
   b1.onclick=()=>resolve('server');b2.onclick=()=>resolve('local');
   acts.append(b1,b2);wrap.append(h,s1,s2,s3,acts);body.append(wrap);
  }
 };
 draw();
 d.querySelector('[data-close]').onclick=()=>d.close();
 d.addEventListener('close',()=>d.remove());
 document.body.append(d);d.showModal();
}
async function initExpenseSyncUi(){
 let report=null;
 try{const raw=localStorage.getItem('cv-expense-sync-report-v1');if(raw)report=JSON.parse(raw);localStorage.removeItem('cv-expense-sync-report-v1')}catch{/* ignore */}
 if(report)setTimeout(()=>showExpenseSyncDialog(report),700);
 if(VaultLibrary.online()){
  expenseConflictList=await fetchExpenseConflicts();
  if(expenseConflictList.length&&!report){
   const last=Number(localStorage.getItem('cv-expense-conflict-toast-at')||0);
   if(Date.now()-last>12*3600*1000){try{localStorage.setItem('cv-expense-conflict-toast-at',String(Date.now()))}catch{/* ignore */}setTimeout(()=>uiToast('有 '+expenseConflictList.length+' 条消费记录冲突待处理'),1200)}
  }
  if(state.tab==='expenses')renderExpenses();
 }
}
const HEAT_VIEW_KEY='cv-heat-view';
let heatView=['day','month','year'].includes(localStorage.getItem(HEAT_VIEW_KEY))?localStorage.getItem(HEAT_VIEW_KEY):'day';
const expenseCmp={
 'date-desc':(a,b)=>String(b.date||'').localeCompare(String(a.date||''))||String(b.createdAt||'').localeCompare(String(a.createdAt||'')),
 'date-asc':(a,b)=>String(a.date||'').localeCompare(String(b.date||''))||String(a.createdAt||'').localeCompare(String(b.createdAt||'')),
 'amount-desc':(a,b)=>Number(b.amount||0)-Number(a.amount||0),
 'amount-asc':(a,b)=>Number(a.amount||0)-Number(b.amount||0),
};
function expenseImagePlaceholder(w,h){
 const s=document.createElement('span');s.textContent='图';s.title='离线状态不加载服务器图片，联网后自动恢复';
 s.style.cssText='width:'+w+'px;height:'+h+'px;flex:none;display:grid;place-items:center;border:1px dashed var(--line);border-radius:8px;color:#7b8c82;font-size:11px;background:#f3f6f2';
 return s;
}
function expenseImageNode(url,className,w,h){
 if(!VaultLibrary.online()&&/^\/uploads\//.test(String(url||'')))return expenseImagePlaceholder(w,h);
 const im=document.createElement('img');if(className)im.className=className;im.alt='';im.src=url;
 im.onerror=()=>{try{im.replaceWith(expenseImagePlaceholder(w,h))}catch{/* ignore */}};
 return im;
}
async function renderExpenses(){
 el('other').innerHTML='<div class="expenses" id="expenseRoot">加载中…</div>';
 try{
  const all=await VaultExpenses.list();
  const root=el('expenseRoot');
  if(!all.length){
   root.innerHTML='<div class="empty-state"><p>还没有消费记录</p><button type="button" class="action-chip" id="emptyExpenseAdd">+ 记一笔</button></div>';
   el('emptyExpenseAdd').onclick=()=>openExpenseEditor();
    el('count').textContent='消费记录 · 0';return;
   }
   const years=[...new Set(all.map(x=>String(x.date||'').slice(0,4)).filter(Boolean))].sort().reverse();
  const heatYear=expenseFilter.year||years[0]||String(new Date().getFullYear());
  const match=x=>{const dt=String(x.date||'');if(expenseFilter.year&&dt.slice(0,4)!==expenseFilter.year)return false;if(expenseFilter.month&&dt.slice(5,7)!==expenseFilter.month)return false;if(expenseFilter.day&&dt.slice(8,10)!==expenseFilter.day)return false;return true};
  const shown=all.filter(match).sort(expenseCmp[expenseSort]||expenseCmp['date-desc']);
  const cny=shown.filter(x=>x.currency==='CNY').reduce((n,x)=>n+Number(x.amount||0),0);
  const yearOpts='<option value="">全部年份</option>'+years.map(y=>'<option value="'+y+'"'+(expenseFilter.year===y?' selected':'')+'>'+y+' 年</option>').join('');
  const monthOpts='<option value="">全部月份</option>'+Array.from({length:12},(_,i)=>{const v=String(i+1).padStart(2,'0');return '<option value="'+v+'"'+(expenseFilter.month===v?' selected':'')+'>'+(i+1)+' 月</option>'}).join('');
  const dayOpts='<option value="">全部日期</option>'+Array.from({length:31},(_,i)=>{const v=String(i+1).padStart(2,'0');return '<option value="'+v+'"'+(expenseFilter.day===v?' selected':'')+'>'+(i+1)+' 日</option>'}).join('');
  const sortOpts=[['date-desc','时间：新→旧'],['date-asc','时间：旧→新'],['amount-desc','价格：高→低'],['amount-asc','价格：低→高']].map(([v,l])=>'<option value="'+v+'"'+(expenseSort===v?' selected':'')+'>'+l+'</option>').join('');
  /* 年视图/月视图使用 CNY 折算金额（与合计口径一致）；CNY 记录不依赖汇率缓存 */
  const cnyOf=x=>{const unit=String(x.currency||'CNY').toUpperCase();const num=Number(x.amount||0);if(!Number.isFinite(num))return 0;if(unit==='CNY')return num;const v=convertCNY(unit+' '+num);return v==null?0:v};
  const lvOf=(v,max)=>v<=0?0:v>=max*.75?4:v>=max*.5?3:v>=max*.25?2:1;
  let heat='';
  if(heatView==='year'){
   const first=Number(years[years.length-1]||heatYear),last=Number(years[0]||heatYear);
   const sums=[];for(let y=first;y<=last;y++){let sum=0;for(const x of all)if(String(x.date||'').slice(0,4)===String(y))sum+=cnyOf(x);sums.push([y,sum])}
   const max=Math.max(1,...sums.map(v=>v[1]));const total=sums.reduce((a,b)=>a+b[1],0);
   let bars='';
   for(const [y,sum] of sums){
    const sel=expenseFilter.year===String(y);
    const px=sum>0?Math.max(6,Math.round(Math.sqrt(sum/max)*124)):3;
    bars+='<div class="exp-bar-col"><button type="button" class="exp-bar'+(sel?' sel':'')+'" data-l="'+lvOf(sum,max)+'" data-xv-year="'+y+'" style="height:'+px+'px" title="'+y+' 年 '+(sum?('¥'+sum.toFixed(2)):'无记录')+'"></button><span>'+y+'</span></div>';
   }
   heat='<div class="exp-heat"><h3><span>年度消费对比</span><span>合计 '+moneyText(total)+'</span></h3><div class="exp-bars">'+bars+'</div></div>';
  }else if(heatView==='month'){
   const ms=new Array(12).fill(0);
   for(const x of all){const dt=String(x.date||'');if(dt.slice(0,4)!==heatYear)continue;const m=Number(dt.slice(5,7));if(m>=1&&m<=12)ms[m-1]+=cnyOf(x)}
   const max=Math.max(1,...ms);const total=ms.reduce((a,b)=>a+b,0);
   let bars='';
   for(let m=1;m<=12;m++){
    const mm=String(m).padStart(2,'0'),v=ms[m-1];
    const sel=expenseFilter.year===heatYear&&expenseFilter.month===mm;
    const px=v>0?Math.max(6,Math.round(Math.sqrt(v/max)*124)):3;
    bars+='<div class="exp-bar-col"><button type="button" class="exp-bar'+(sel?' sel':'')+'" data-l="'+lvOf(v,max)+'" data-xv-month="'+mm+'" style="height:'+px+'px" title="'+heatYear+'-'+mm+' '+(v?('¥'+v.toFixed(2)):'无记录')+'"></button><span>'+m+'月</span></div>';
   }
   heat='<div class="exp-heat"><h3><span>'+heatYear+' 年月度合计</span><span>合计 '+moneyText(total)+'</span></h3><div class="exp-bars">'+bars+'</div></div>';
  }else{
   const byDate={};for(const x of all){const dt=String(x.date||'');if(dt.slice(0,4)===heatYear)byDate[dt]=(byDate[dt]||0)+Number(x.amount||0)}
   const vals=Object.values(byDate);const max=Math.max(1,...vals);const heatSum=vals.reduce((a,b)=>a+b,0);
   const lv=v=>lvOf(v,max);
   let cells='';
   for(let m=1;m<=12;m++){
    cells+='<span class="exp-heat-m">'+m+'月</span>';
    const days=new Date(Number(heatYear),m,0).getDate();
    for(let day=1;day<=31;day++){
     if(day>days){cells+='<span class="exp-heat-cell empty"></span>';continue}
     const mm=String(m).padStart(2,'0'),dd=String(day).padStart(2,'0'),ds=heatYear+'-'+mm+'-'+dd,v=byDate[ds]||0;
     const sel=expenseFilter.year===heatYear&&expenseFilter.month===mm&&expenseFilter.day===dd;
     cells+='<button type="button" class="exp-heat-cell'+(sel?' sel':'')+'" data-l="'+lv(v)+'" data-date="'+ds+'" title="'+ds+' '+(v?('¥'+v.toFixed(2)):'无记录')+'"></button>';
    }
   }
   heat='<div class="exp-heat"><h3><span>'+heatYear+' 年消费热力图</span><span>合计 '+moneyText(heatSum)+'</span></h3><div class="exp-heat-grid"><span></span>'+Array.from({length:31},(_,i)=>'<span class="exp-heat-d">'+((i===0||(i+1)%5===0)?(i+1):'')+'</span>').join('')+cells+'</div></div>';
  }
  const viewTabs='<div class="exp-heat-views" role="group" aria-label="热力图视图"><button type="button" data-hv="day"'+(heatView==='day'?' class="on"':'')+' aria-pressed="'+(heatView==='day')+'">日</button><button type="button" data-hv="month"'+(heatView==='month'?' class="on"':'')+' aria-pressed="'+(heatView==='month')+'">月</button><button type="button" data-hv="year"'+(heatView==='year'?' class="on"':'')+' aria-pressed="'+(heatView==='year')+'">年</button></div>';

  heat=viewTabs+heat;
  const conflictChip=expenseConflictList.length?'<button type="button" class="action-chip danger" id="expConflictBtn">冲突 '+expenseConflictList.length+' · 去处理</button>':'';
  root.innerHTML='<div class="expense-toolbar">'+conflictChip+'<label class="exp-filter">年<select id="expYear">'+yearOpts+'</select></label><label class="exp-filter">月<select id="expMonth">'+monthOpts+'</select></label><label class="exp-filter">日<select id="expDay">'+dayOpts+'</select></label><button type="button" class="action-chip" id="expAll">重置</button><label class="exp-filter">排序<select id="expSort">'+sortOpts+'</select></label><button type="button" class="action-chip" id="addExpense">+ 记一笔</button><span id="expenseTotal" class="expense-total">合计 '+moneyText(cny)+'</span></div>'+heat+'<div id="expenseList" class="expense-list"></div>';
  el('expYear').onchange=e=>{expenseFilter.year=e.target.value;if(!expenseFilter.year){expenseFilter.month='';expenseFilter.day=''}renderExpenses()};
  el('expMonth').onchange=e=>{expenseFilter.month=e.target.value;renderExpenses()};
  el('expDay').onchange=e=>{expenseFilter.day=e.target.value;renderExpenses()};
  el('expAll').onclick=()=>{expenseFilter={year:'',month:'',day:''};renderExpenses()};
  el('expSort').onchange=e=>{expenseSort=e.target.value;renderExpenses()};
  const conflictBtn=el('expConflictBtn');if(conflictBtn)conflictBtn.onclick=()=>openExpenseConflictDialog();
  el('addExpense').onclick=()=>openExpenseEditor();
  root.querySelectorAll('.exp-heat-cell[data-date]').forEach(btn=>{btn.onclick=()=>{const [y,m,day]=btn.dataset.date.split('-');expenseFilter={year:y,month:m,day};renderExpenses()}});
  root.querySelectorAll('.exp-heat-views button').forEach(btn=>{btn.onclick=()=>{heatView=btn.dataset.hv;localStorage.setItem(HEAT_VIEW_KEY,heatView);renderExpenses()}});
  root.querySelectorAll('.exp-bar[data-xv-month]').forEach(btn=>{btn.onclick=()=>{expenseFilter={year:heatYear,month:btn.dataset.xvMonth,day:''};renderExpenses()}});
  root.querySelectorAll('.exp-bar[data-xv-year]').forEach(btn=>{btn.onclick=()=>{expenseFilter={year:btn.dataset.xvYear,month:'',day:''};renderExpenses()}});
  el('count').textContent='消费记录 · '+shown.length;
  const list=el('expenseList');
  if(!shown.length){const p=document.createElement('p');p.className='note expense-empty';p.textContent='该时间段暂无记录';list.append(p);return}
  for(const x of shown){
   const row=document.createElement('div');row.className='expense-row';
   const date=document.createElement('span');date.className='expense-date';date.textContent=x.date||'';
   const main=document.createElement('span');main.className='expense-main';const b=document.createElement('b');b.textContent=x.title;const sm=document.createElement('small');sm.textContent=[x.kind,x.platform,x.note].filter(Boolean).join(' · ');main.append(b,sm);
   const imgs=(Array.isArray(x.noteImages)&&x.noteImages.length?x.noteImages:[x.noteImage]).filter(Boolean);
   if(imgs.length){const wrap=document.createElement('span');wrap.className='expense-thumbs';for(const u of imgs.slice(0,3)){wrap.append(expenseImageNode(u,'',40,40))}if(imgs.length>3){const more=document.createElement('span');more.className='expense-thumb-more';more.textContent='+'+(imgs.length-3);wrap.append(more)}main.append(wrap)}
   const amount=document.createElement('span');amount.className='expense-amount';amount.textContent=(x.currency==='CNY'?'¥':x.currency+' ')+Number(x.amount||0).toLocaleString(language,{minimumFractionDigits:2,maximumFractionDigits:2});
    const del=document.createElement('button');del.type='button';del.className='icon expense-del';del.setAttribute('aria-label','删除');del.textContent='×';
    del.onclick=async(e)=>{e.stopPropagation();if(!(await uiConfirm('删除这条消费记录？')))return;try{await VaultExpenses.remove(x.id);renderExpenses()}catch{uiToast('删除失败')}};
   row.tabIndex=0;row.setAttribute('role','button');row.setAttribute('aria-label','查看消费详情：'+x.title);
   row.onclick=()=>openExpenseDetail(x);
   row.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();openExpenseDetail(x)}};
   row.append(date,main,amount,del);list.append(row);
  }
 }catch(e){el('expenseRoot').textContent=String(e.message||e)}
}
function expenseLinkedCard(x){
 const norm=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/\s+/g,' ').trim();
 const byId=cards.find(c=>c.expenseId===x.id);
 if(byId)return byId;
 const title=norm(x.title),plat=String(x.platform||'').toLowerCase();
 return cards.find(c=>norm(c.title)===title&&(!plat||String(platformOf(c)).toLowerCase()===plat))||cards.find(c=>norm(c.title)===title);
}
function openExpenseDetail(x){
 const dlg=document.createElement('dialog');dlg.className='sheet expense-dialog';
 const linked=expenseLinkedCard(x);
 const amount=(x.currency==='CNY'?'¥':(x.currency||'')+' ')+Number(x.amount||0).toLocaleString(language,{minimumFractionDigits:2,maximumFractionDigits:2});
 dlg.innerHTML='<div class="section"><h2>消费详情</h2><button type="button" class="icon" data-close>×</button></div><dl class="expense-detail"></dl><div class="actions">'+(linked?'<button type="button" class="action-chip" data-open-card>查看游戏详情</button>':'')+'<button type="button" class="action-chip" data-edit>编辑</button><button type="button" class="action-chip" data-close2>关闭</button></div>';
 const dl=dlg.querySelector('.expense-detail');
 for(const [k,v] of [['日期',x.date],['类型',x.kind],['平台',x.platform],['名称',x.title],['金额',amount],['币种',x.currency],['备注',x.note]]){
  const d=document.createElement('div'),dt=document.createElement('dt'),dd=document.createElement('dd');
  dt.textContent=k;dd.textContent=v||'—';d.append(dt,dd);dl.append(d);
 }
 const imgs=(Array.isArray(x.noteImages)&&x.noteImages.length?x.noteImages:[x.noteImage]).filter(Boolean);if(imgs.length){const wrap=document.createElement('div');wrap.className='expense-detail-images';for(const u of imgs)wrap.append(expenseImageNode(u,'expense-detail-img',120,72));dlg.append(wrap)}
 dlg.querySelector('[data-close]').onclick=()=>dlg.close();
 dlg.querySelector('[data-close2]').onclick=()=>dlg.close();
 const openCard=dlg.querySelector('[data-open-card]');
 if(openCard)openCard.onclick=()=>{dlg.close();openDetail(cardBy(linked.id)||linked,true)};
 dlg.querySelector('[data-edit]').onclick=()=>{dlg.close();openExpenseEditor(x)};
 dlg.addEventListener('close',()=>dlg.remove());
 document.body.append(dlg);dlg.showModal();
}
function openExpenseEditor(item){
 const now=new Date();const today=new Date(now.getTime()-now.getTimezoneOffset()*60000).toISOString().slice(0,10);
 const dlg=document.createElement('dialog');dlg.className='sheet expense-dialog';
 dlg.innerHTML='<form><div class="section"><h2>'+(item?'编辑消费':'记一笔消费')+'</h2><button type="button" class="icon" data-close>×</button></div><label>日期<input name="date" type="date" value="'+today+'" required></label><label>类型<select name="kind"><option>购买</option><option>充值</option><option>其他</option></select></label><label>平台<input name="platform" placeholder="NS1 / PS5 / Steam / WeGame…"></label><label>名称<input name="title" placeholder="游戏或充值项目" required></label><label>金额<input name="amount" type="number" min="0.01" step="0.01" required></label><label>币种<input name="currency" value="CNY" maxlength="8"></label><label>备注<input name="note" placeholder="可选"></label><div class="expense-image-row"><button type="button" class="action-chip" id="expenseImagePick">上传图片</button><input type="file" id="expenseImageFile" accept="image/*" multiple hidden></div><div id="expenseImageList" class="expense-image-list"></div><p id="expenseError" role="alert"></p><div class="actions"><button type="button" class="action-chip" data-cancel>取消</button><button type="submit">保存</button></div></form>';
 document.body.append(dlg);dlg.showModal();
 dlg.querySelector('[data-close]').onclick=()=>dlg.close();dlg.querySelector('[data-cancel]').onclick=()=>dlg.close();
 const pick=dlg.querySelector('#expenseImagePick'),file=dlg.querySelector('#expenseImageFile'),list=dlg.querySelector('#expenseImageList');
 let images=item?(Array.isArray(item.noteImages)&&item.noteImages.length?item.noteImages.slice(0,9):[item.noteImage].filter(Boolean)):[];
 const drawImages=()=>{list.replaceChildren(...images.map((u,i)=>{const w=document.createElement('span');w.className='expense-image-item';w.append(expenseImageNode(u,'',72,72));const rm=document.createElement('button');rm.type='button';rm.className='expense-image-remove';rm.setAttribute('aria-label','移除图片');rm.textContent='×';rm.onclick=()=>{images.splice(i,1);drawImages()};w.append(rm);return w}));pick.textContent=images.length?'继续添加':'上传图片'};
 drawImages();
 if(item){const f=dlg.querySelector('form');f.querySelector('[name=date]').value=item.date||today;if(item.kind)f.querySelector('[name=kind]').value=item.kind;f.querySelector('[name=platform]').value=item.platform||'';f.querySelector('[name=title]').value=item.title||'';f.querySelector('[name=amount]').value=item.amount??'';f.querySelector('[name=currency]').value=item.currency||'CNY';f.querySelector('[name=note]').value=item.note||''}
 pick.onclick=()=>file.click();
 file.onchange=async()=>{const fs=[...file.files];if(!fs.length)return;pick.disabled=true;pick.textContent='上传中…';try{for(const f of fs){if(images.length>=9)break;const u=await VaultExpenses.uploadImage(f);if(u)images.push(u)}}catch(err){dlg.querySelector('#expenseError').textContent=String(err.message||err)}finally{pick.disabled=false;file.value='';drawImages()}};
  dlg.querySelector('form').onsubmit=async(e)=>{e.preventDefault();const f=new FormData(e.target);const body=Object.fromEntries(f);body.noteImages=images;body.noteImage=images[0]||'';try{await VaultExpenses.save(body,item?item.id:undefined);dlg.close();renderExpenses()}catch(err){dlg.querySelector('#expenseError').textContent=String(err.message||err)}};
 dlg.addEventListener('close',()=>dlg.remove());
}
window.__cvNet=window.__cvNet||{};
let shellNetSeq=0;
window.__cvNetReceive=function(id,ok,payload){const t=window.__cvNet&&window.__cvNet[id];if(t){delete window.__cvNet[id];t(ok,payload)}};
function shellFetchText(url){return new Promise((resolve,reject)=>{const id='t'+(++shellNetSeq);window.__cvNet[id]=(ok,payload)=>{ok?resolve(payload):reject(Error(payload||'请求失败'))};window.HarmonyShell.fetchText(url,id)})}
function shellFetchImage(url){return new Promise((resolve,reject)=>{const id='i'+(++shellNetSeq);window.__cvNet[id]=(ok,payload)=>{ok?resolve(payload):reject(Error(payload||'请求失败'))};window.HarmonyShell.fetchImage(url,id)})}
window.__cvFetchText=shellFetchText;window.__cvFetchImage=shellFetchImage;
async function openSteamDirectory(){
 const dlg=document.createElement('dialog');dlg.className='sheet';
 dlg.innerHTML='<div class="section"><h2>添加 Steam 游戏</h2><button type="button" class="icon" data-close>×</button></div><label class="searchbar"><input id="steamQuery" type="search" placeholder="输入 Steam 游戏名" aria-label="搜索 Steam 游戏"></label><div id="steamResults" class="steam-results"><p class="note">输入游戏名搜索 Steam 官方商店</p></div>';
 document.body.append(dlg);dlg.showModal();
 dlg.querySelector('[data-close]').onclick=()=>dlg.close();dlg.addEventListener('close',()=>dlg.remove());
 const input=dlg.querySelector('#steamQuery'),box=dlg.querySelector('#steamResults');let timer;let seq=0;
 const run=async()=>{const q=input.value.trim();if(!q){box.innerHTML='<p class="note">输入游戏名搜索 Steam 官方商店</p>';return}
 const online=VaultLibrary.online();
 const shell=!!window.HarmonyShell&&typeof window.HarmonyShell.fetchText==='function';
 if(!online&&!shell){box.textContent='离线模式暂不支持 Steam 商店搜索，请连接服务器后使用';return}
 box.textContent='搜索中…';const my=++seq;
 try{
  let d;
  if(online){const r=await fetch('/api/steam-search?q='+encodeURIComponent(q),{credentials:'same-origin'});d=await r.json();if(my!==seq)return;if(!r.ok)throw Error(d.error||'搜索失败')}
  else{const raw=await shellFetchText('https://store.steampowered.com/api/storesearch/?term='+encodeURIComponent(q)+'&l=english&cc=us');if(my!==seq)return;const j=JSON.parse(raw);d={results:(Array.isArray(j.items)?j.items:[]).slice(0,24).map(x=>({id:String(x.id),name:String(x.name||'').replace(/™|®/g,'').trim(),cover:String(x.tiny_image||'').replace(/^http:/,'https:'),url:'https://store.steampowered.com/app/'+x.id+'/'})).filter(x=>x.id&&x.name)}}
  box.replaceChildren();if(!d.results.length){box.textContent='没有找到';return}for(const x of d.results){const b=document.createElement('button');b.type='button';b.className='steam-result';const im=document.createElement('img');im.alt='';im.loading='lazy';
  if(online)im.src=x.cover;else{(async()=>{try{im.src=await shellFetchImage(x.cover)}catch{}})()}const t=document.createElement('span');t.textContent=x.name;b.append(im,t);b.onclick=async()=>{b.disabled=true;const release=customRelease('custom-'+crypto.randomUUID(),1,{name:x.name,platform:'Steam'});release.custom.appid=String(x.id);catalog.set(release.id,release);dlg.close();el('directory').close();editRecord(makeCard(release.id),state.tab==='wish');const bi=el('boxImage');if(bi&&!bi.value&&x.cover){bi.value=x.cover;syncArtPreviews()}const vertical='https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/'+x.id+'/library_600x900.jpg';(async()=>{let cover='';try{cover=await imageCoverData(vertical)}catch{}if(!cover){try{cover=await imageCoverData(x.cover)}catch{}}if(!cover)return;const data='data:image/jpeg;base64,'+cover;release.custom.cover=data;const bi2=el('boxImage');if(bi2&&document.querySelector('#saveForm')?.open&&(!bi2.value||bi2.value===x.cover)){bi2.value=data;syncArtPreviews()}})();(async()=>{if(!online)return;try{const rr=await fetch('/api/steam-appdetails?appid='+encodeURIComponent(x.id),{credentials:'same-origin'});const dd=await rr.json();if(!rr.ok||!dd.releaseDate)return;release.releaseDate=dd.releaseDate;const rd=el('releaseDate');if(rd&&!rd.value)rd.value=dd.releaseDate}catch{}})()};box.append(b)}}catch(e){if(my===seq)box.textContent=String(e.message||e)}};
 input.oninput=()=>{clearTimeout(timer);timer=setTimeout(run,350)};input.focus();
}
function openPlatformPicker(){
 const list=[...new Set(cards.map(platformOf))].sort();
 const dlg=document.createElement('dialog');dlg.className='sheet platform-dialog';
 dlg.innerHTML='<div class="section"><h2>平台类型</h2><button type="button" class="icon" data-close>×</button></div><div class="platform-list"></div><div class="actions"><button type="button" class="action-chip" data-clear>清除</button><button type="button" class="action-chip" data-ok>确定</button></div>';
 const box=dlg.querySelector('.platform-list');
 for(const p of list){const l=document.createElement('label');const cb=document.createElement('input');cb.type='checkbox';cb.value=p;cb.checked=state.platforms.has(p);l.append(cb);const src=platformIcon(p);if(src){const ic=document.createElement('span');ic.className='platform-icon';ic.style.setProperty('--src','url('+src+')');l.append(ic)}l.append(document.createTextNode(p));box.append(l)}
 document.body.append(dlg);dlg.showModal();
 dlg.querySelector('[data-close]').onclick=()=>dlg.close();
 dlg.querySelector('[data-clear]').onclick=()=>{for(const cb of box.querySelectorAll('input'))cb.checked=false};
 dlg.querySelector('[data-ok]').onclick=()=>{state.platforms=new Set([...box.querySelectorAll('input:checked')].map(cb=>cb.value));savePlatforms();dlg.close();render()};
 dlg.addEventListener('close',()=>dlg.remove());
}
function openFilterPanel(){
 const allPlatforms=[...new Set(cards.map(platformOf))].sort((a,b)=>String(a).localeCompare(String(b)));
 const staged={platforms:new Set(state.platforms),recent:state.recentOnly,fav:state.favOnly};
 const dlg=document.createElement('dialog');dlg.className='sheet filter-sheet';
 dlg.innerHTML='<div class="section"><h2>'+t('筛选')+'</h2><button type="button" class="icon" data-close aria-label="'+t('关闭')+'">×</button></div>'
  +'<div class="filter-body"><div class="filter-group"><h3>'+t('筛选范围')+'</h3><div class="filter-options" data-range></div></div>'
  +'<div class="filter-group"><h3>'+t('平台')+'</h3><div class="filter-platforms" data-platforms></div></div></div>'
  +'<div class="actions filter-actions"><button type="button" class="action-chip" data-reset>'+t('重置')+'</button><span></span><button type="button" class="action-chip" data-cancel>'+t('取消')+'</button><button type="button" class="action-chip" data-ok>'+t('完成')+'</button></div>';
 document.body.append(dlg);dlg.showModal();
 const range=dlg.querySelector('[data-range]'),box=dlg.querySelector('[data-platforms]');
 const mk=(label,cls,fn)=>{const b=document.createElement('button');b.type='button';b.className='filter-option'+(cls?' '+cls:'');b.textContent=label;b.onclick=fn;return b};
 const rangeAll=mk(t('全部'),'filter-master',()=>{staged.recent=false;staged.fav=false;sync()});
 const recentBtn=mk(t('近期入库'),'',()=>{staged.recent=!staged.recent;sync()});
 const favBtn=mk(t('收藏'),'',()=>{staged.fav=!staged.fav;sync()});
 range.append(rangeAll,recentBtn,favBtn);
 const checks=[];
 if(!allPlatforms.length){const p=document.createElement('p');p.className='note';p.textContent=t('暂无平台');box.append(p)}
 const platAll=mk(t('全选'),'filter-master',()=>{staged.platforms.clear();sync()});
 box.append(platAll);
 for(const p of allPlatforms){
  const label=document.createElement('label');label.className='filter-platform';
  const cb=document.createElement('input');cb.type='checkbox';cb.value=p;
  cb.onchange=()=>{
   if(staged.platforms.size===0)staged.platforms=new Set(allPlatforms);
   if(cb.checked)staged.platforms.add(p);else staged.platforms.delete(p);
   if(staged.platforms.size===0||staged.platforms.size===allPlatforms.length)staged.platforms.clear();
   sync();
  };
  const span=document.createElement('span');span.textContent=p;
  label.append(cb,span);box.append(label);checks.push({p,cb});
 }
 function sync(){
  const allPlatformsOn=staged.platforms.size===0||staged.platforms.size===allPlatforms.length;
  const noFilters=allPlatformsOn&&!staged.recent&&!staged.fav;
  rangeAll.classList.toggle('on',noFilters);rangeAll.setAttribute('aria-pressed',String(noFilters));
  platAll.classList.toggle('on',allPlatformsOn);platAll.setAttribute('aria-pressed',String(allPlatformsOn));
  for(const {p,cb} of checks)cb.checked=allPlatformsOn||staged.platforms.has(p);
  recentBtn.classList.toggle('on',staged.recent);recentBtn.setAttribute('aria-pressed',String(staged.recent));
  favBtn.classList.toggle('on',staged.fav);favBtn.setAttribute('aria-pressed',String(staged.fav));
 }
 sync();
 dlg.querySelector('[data-close]').onclick=()=>dlg.close();
 dlg.querySelector('[data-cancel]').onclick=()=>dlg.close();
 dlg.querySelector('[data-reset]').onclick=()=>{staged.platforms.clear();staged.recent=false;staged.fav=false;sync()};
 dlg.querySelector('[data-ok]').onclick=()=>{
  state.platforms=new Set(staged.platforms);state.recentOnly=staged.recent;state.favOnly=staged.fav;
  dlg.close();render();
 };
 dlg.addEventListener('close',()=>dlg.remove());
}
async function openDetail(c,push=true,keepView=false,navCtx=null){
 const keep=keepView&&viewer?{yaw:viewer.yaw.rotation.y,pitch:viewer.pitch.rotation.x}:null;
 const prevDetail=state.detail;
 const v=++version;if(push){returnFocus=document.activeElement;play('open-card')}state.detail=c.id;
 if(push)history.pushState(Object.assign({screen:'detail'},navCtx||{}),'','#card-'+c.id);
 el('app').inert=true;el('detail').hidden=false;el('detail').scrollTop=0;el('fields').parentElement.scrollTop=0;el('close').focus();
 el('detailTitle').textContent=c.title;el('english').textContent=c.english===c.title?'':c.english;
 const isSteam=(c.platform||'').toLowerCase()==='steam';
 el('detailGen').textContent=isSteam?'Steam · PC':'Nintendo Switch'+(c.generation===2?' 2':'')+' · '+market(c);
 const variants=catalog.get(c.release).variants,marketVariants=variants[dataMarket(c.region)]||[];
 const possibilities=new Set((marketVariants.length?marketVariants:Object.values(variants).flat()).map(item=>item.format));
 const format=catalog.get(c.release).custom?'original':marketVariants.find(v=>v.code===c.code)?.format||(possibilities.size===1?[...possibilities][0]:'varies');
 const kind={original:'实体游戏卡',switch2:'实体游戏卡',enhanced:'实体游戏卡（含二代升级内容）',gameKey:'游戏钥匙卡',varies:'卡带类型因发行版而异'};
 const releaseShown=cardBy(c.id)?.releaseDate||c.date;
 let rows=isSteam?[['平台','Steam'],['账号地区',market(c)],['发售日期',releaseShown]]:[['卡面编号',c.code],['卡带类型',t(kind[format])],['发售日期',releaseShown]];
 const currentRelease=catalog.get(c.release),packaging=currentRelease.regional[dataMarket(c.region)]?.package;
 if(packaging)rows.push(['地区包装',t(packaging)]);
 const record=cardBy(c.id);
 const isDlc=!!(record&&record.dlcKind)||!!c.dlcKind;
 if(isDlc){
  const kindName={dlc:'DLC',pass:'通行证',ost:'原声',upgrade:'升级'};
  rows=[['平台',platformOf(c)],['地区',market(c)],['类型',t(kindName[record?.dlcKind||c.dlcKind]||'DLC')]];
  const rdShow=record?.releaseDate||c.date;
  if(rdShow&&rdShow!=='—')rows.push(['发售日期',rdShow]);
  if(record?.paid)rows.push(['入手价',record.paid]);
  if(record?.acquired)rows.push(['购买日期',record.acquired]);
  if(record?.source)rows.push(['购买渠道',record.source]);
  if(record?.note)rows.push(['备注',record.note]);
  if(record?.msrp)rows.push(['官方价',record.msrp]);
  el('detailGen').textContent=platformOf(c)+' · '+market(c)+' · 附加内容';
 }
 const boxArt=el('detailBoxArt');
 if(boxArt){const src=record?.cartImage||record?.boxImage||('/api/boxart?release='+encodeURIComponent(c.release));boxArt.onerror=()=>{boxArt.hidden=true};boxArt.onload=()=>{boxArt.hidden=false};boxArt.hidden=true;
 if((record?.boxImage||record?.cartImage)&&(record.boxCrop||record.cartCrop)){croppedCanvas(src,record.boxCrop||record.cartCrop,120,160).then(c=>{boxArt.src=c.toDataURL('image/jpeg',0.85);boxArt.hidden=false}).catch(()=>{boxArt.src=artPreviewUrl(src)})}
 else boxArt.src=artPreviewUrl(src);
}

 if(record&&!isDlc){
  if(c.physicalEdition)rows.push(['实体版本',c.physicalEdition]);
   if(!c.wish)rows.push(['入手价',c.paid],['购买日期',c.acquired],['购买渠道',c.source],['备注',c.note]);
   if(c.msrp){
    const unit=String(c.msrp).split(' ')[0];
    const cny=convertCNY(c.msrp);
    const approx=ratesCache?.source==='fallback'?'约 ':'';
    rows.push(['官方价',unit==='CNY'||cny==null?c.msrp:approx+'CNY '+Math.round(cny)+'（'+c.msrp+'）']);
   }
   /* 总计花费 = 本体 + 该本体下已拥有的全部 DLC */
   if(!isDlc&&!record.wish){
    const kids=records.filter(r=>r.parentId===c.id&&!r.wish);
    const pays=[record.paid,...kids.map(r=>r.paid)].filter(Boolean);
    if(pays.length){
     if(ratesCache){
      let sum=0,any=false;
      for(const p of pays){const v=convertCNY(p);if(v!=null){sum+=v;any=true}}
      if(any)rows.push(['总计花费',(ratesCache.source==='fallback'?'≈ ':'')+'CNY '+Math.round(sum).toLocaleString(language)]);
     }else{
      const amounts=new Map();
      for(const p of pays){const [unit,n]=p.split(' ');amounts.set(unit,(amounts.get(unit)||0)+Math.round(Number(n)*100))}
      if(amounts.size)rows.push(['总计花费',Array.from(amounts,([unit,cents])=>unit+' '+(cents/100).toLocaleString(language)).join(' / ')]);
     }
    }
   }
 }
 if(!record || c.wish){const ov=cardBy(c.id)?.releaseDate;if(ov)rows.push(['发售日期',ov]);for(const [region,date] of Object.entries(catalog.get(c.release).dates))if(date!==ov)rows.push([regions[region]||region,date]);}
 el('fields').replaceChildren(...rows.map(([key,value])=>{
  const pair=document.createElement('div'),dt=document.createElement('dt'),dd=document.createElement('dd');
  dt.textContent=t(key);dd.textContent=value||'—';pair.append(dt,dd);return pair;
 }));
 const oldDlc=document.getElementById('dlcSection');if(oldDlc)oldDlc.remove();
 if(!isDlc){
  const children=records.filter(r=>r.parentId===c.id);
  const sec=document.createElement('section');sec.id='dlcSection';sec.className='detail-links dlc-section';
  const h=document.createElement('h3');h.textContent='附加内容'+(children.length?' · '+children.length:'');
  const addBtn=document.createElement('button');addBtn.type='button';addBtn.className='action-chip dlc-add';addBtn.textContent='添加 DLC';
  addBtn.onclick=()=>openDlcPicker(c);
  const headRow=document.createElement('div');headRow.className='dlc-head';headRow.append(h);
  const ownedKids=children.filter(r=>!r.wish);
  if(ownedKids.length){
   const total=document.createElement('small');total.className='dlc-total';
   if(ratesCache){
    let sum=0,any=false;
    for(const r of ownedKids){const v=convertCNY(r.paid);if(v!=null){sum+=v;any=true}}
    total.textContent='DLC总花费 '+(any&&ratesCache.source==='fallback'?'≈ ':'')+'CNY '+(any?Math.round(sum).toLocaleString(language):'0');
   }else{
    const amounts=new Map();
    for(const r of ownedKids){if(r.paid){const [unit,n]=r.paid.split(' ');amounts.set(unit,(amounts.get(unit)||0)+Math.round(Number(n)*100))}}
    total.textContent='DLC总花费 '+(amounts.size?Array.from(amounts,([unit,cents])=>unit+' '+(cents/100).toLocaleString(language)).join(' / '):'CNY 0');
   }
   headRow.append(total);
  }
  headRow.append(addBtn);sec.append(headRow);
  const kindName={dlc:'DLC',pass:'通行证',ost:'原声',upgrade:'升级'};
  for(const rec of children){
   const card=cards.find(x=>x.id===rec.id);if(!card)continue;
   const item=document.createElement('div');item.className='dlc-item';
   const open=document.createElement('button');open.type='button';open.className='detail-link';
   const nm=document.createElement('b');nm.textContent=card.title;
   const meta=document.createElement('small');
   const bits=[kindName[rec.dlcKind]||'DLC'];
   if(rec.acquired)bits.push(rec.acquired);
   if(rec.paid)bits.push(rec.paid);
   meta.textContent=bits.join(' · ');
   open.append(nm,meta);
   open.onclick=()=>openDetail(card,true,false,{fromParent:c.id});
   const unbind=document.createElement('button');unbind.type='button';unbind.className='dlc-act';unbind.textContent='解绑';
   unbind.setAttribute('aria-label','解绑 '+card.title);
   unbind.onclick=async()=>{if(!await uiConfirm('解绑后「'+card.title+'」会变成独立卡片，继续？'))return;if(!persist(records.map(r=>r.id===rec.id?{...r,parentId:undefined,collected:true}:r)))return;openDetail(c,false)};
   const del=document.createElement('button');del.type='button';del.className='dlc-act danger';del.textContent='删除';
   del.setAttribute('aria-label','删除 '+card.title);
   del.onclick=async()=>{if(!await uiConfirm('删除「'+card.title+'」？'))return;if(!persist(records.filter(r=>r.id!==rec.id)))return;openDetail(c,false)};
   item.append(open,unbind,del);sec.append(item);
  }
  if(!children.length){const p=document.createElement('p');p.className='detail-empty';p.textContent='暂无附加内容';sec.append(p)}
  el('fields').after(sec);
 }
 const bar=el('dlcParentBar');bar.replaceChildren();bar.hidden=!isDlc;
 if(isDlc&&record){
  if(record.parentId){
   const parent=cards.find(x=>x.id===record.parentId);
   if(parent){
    const b=document.createElement('button');b.type='button';b.className='action-chip dlc-back';b.textContent='返回《'+parent.title+'》';
    b.onclick=()=>{if(history.state&&history.state.fromParent===parent.id)history.back();else openDetail(parent,true)};
    bar.append(b);
   }
  }
  if(record.collected===false){
   const add=document.createElement('button');add.type='button';add.className='action-chip dlc-back';add.textContent='添加到藏室';
   add.onclick=()=>{if(persist(records.map(r=>r.id===record.id?{...r,collected:true}:r)))openDetail(c,true,false)};
   bar.append(add);
  }
 }

 const tags=[...new Set((c.tags||[]).filter(Boolean))];
 el('detailTags').hidden=!tags.length;
 el('detailTags').replaceChildren(...tags.map(tag=>{const s=document.createElement('span');s.textContent=tag;return s}));
  const gameLinks=[];{
   const seen=new Set();
   for(const rec of cards){
    const rel=catalog.get(rec.release);
    if(!rel||rel.game!==currentRelease.game)continue;
    for(const l of (rec.links||[]))if(l&&l.url&&!seen.has(l.url)){seen.add(l.url);gameLinks.push(l)}
   }
  }
  const linkHead=document.createElement('div');linkHead.className='album-header';
  const linkHeading=document.createElement('h3');linkHeading.textContent=t('游戏文章');linkHead.append(linkHeading);
  el('detailLinks').hidden=false;
  if(gameLinks.length){
   el('detailLinks').replaceChildren(linkHead,...gameLinks.map(l=>{
    const b=textButton(l.label||l.url,()=>VaultLibrary.openSource(l.url),'detail-link');
    b.setAttribute('aria-label',t('打开链接')+' · '+(l.label||l.url));
    return b;
   }));
  }else{
   const empty=document.createElement('p');empty.className='detail-empty';empty.textContent=t('暂无文章');
   el('detailLinks').replaceChildren(linkHead,empty);
  }
 if((!record || c.wish)&&!currentRelease.custom){
  const sheets=['1FNyvbbU64Pb9lheg28gC_5fMalIYJ0aD763T7M1QqF0','1LEIJUOanvkKq9kv1fSOnD40GdE1Jt5LzSYsg8yAPmb8'];
  const source=catalog.get(c.release).sources?.[dataMarket(c.region)] || 'https://docs.google.com/spreadsheets/d/'+sheets[c.generation-1]+'/edit';
  el('fields').append(textButton(t('查看发售来源'),()=>VaultLibrary.openSource(source),'back'));
 }
 el('gameAlbum').hidden=!!c.wish;
 if(c.wish){closeAlbum(el('gameAlbum'));albumKey=''}
 else if(prevDetail!==c.id||albumKey!==currentRelease.game){showAlbum(el('gameAlbum'),currentRelease.game,t);albumKey=currentRelease.game}
 detailActions(c);
 if(false){
  disposeViewer(viewer);viewer=undefined;el('model').classList.remove('model-ready');el('flat').hidden=true;
  const pack=el('steamPack');pack.hidden=false;
  const cover=record?.cartImage||record?.boxImage||(record?.custom?.cover?'data:image/jpeg;base64,'+record.custom.cover:'');
  const ratio=2/3;
  const maxW=pack.clientWidth*.72,maxH=pack.clientHeight*.62;
  let cw=maxW,ch=cw/ratio;if(ch>maxH){ch=maxH;cw=ch*ratio}
  const depth=Math.max(26,Math.min(52,Math.round(Math.min(cw,ch)*.10)));
  const card=makeSteamCard(c,depth,localStorage.getItem('vault-banner')!=='false');
  card.style.width=Math.max(60,cw)+'px';card.style.height=Math.max(60,ch)+'px';
  pack.replaceChildren(card);
  let drag=null,rotX=0,rotY=0;
  const apply=()=>{card.style.transform='rotateY('+rotY+'deg) rotateX('+rotX+'deg)'};
  card.addEventListener('pointerdown',e=>{e.preventDefault();drag={x:e.clientX,y:e.clientY,rx:rotX,ry:rotY};card.style.transition='none';card.style.cursor='grabbing';card.setPointerCapture(e.pointerId)});
  card.addEventListener('pointermove',e=>{if(!drag)return;rotY=drag.ry+(e.clientX-drag.x)*.45;rotX=drag.rx-(e.clientY-drag.y)*.35;apply()});
  card.addEventListener('pointerup',()=>{drag=null;card.style.cursor='grab';card.style.transition='transform .2s ease'});
  card.addEventListener('pointercancel',()=>{drag=null;card.style.cursor='grab'});
  card.addEventListener('dblclick',()=>{rotX=0;rotY=0;card.style.transition='transform .32s ease';apply();setTimeout(()=>{card.style.transition=''},340)});
  el('hint').textContent='Steam 游戏 · 拖动旋转，双击回正';
  return;
 }
 el('steamPack').hidden=true;el('flat').hidden=false;
 const stage=el('model'), poster=el('flat'), spec=faceSpec(c);
  viewer?.close();
 stage.classList.remove('model-ready');
 poster.replaceChildren();
 const selectedFace=shelfCards[shown]?.id===c.id ? faces.get(shown)?.querySelector('vault-face') : null;
 const source=selectedFace || document.querySelector('[data-card="'+CSS.escape(c.id)+'"] vault-face')
  || el('calendar').contentDocument?.querySelector('#items [data-id="'+CSS.escape(c.release)+'"] vault-face');
 if(source?.spec?.code===spec.code && source.spec.crop===spec.crop && source.spec.fan===spec.fan){
  const image=source.querySelector('canvas');
  if(image){
   const preview=document.createElement('canvas');
   preview.width=image.width;preview.height=image.height;
   preview.getContext('2d').drawImage(image,0,0);poster.append(preview);
  }
 }
 el('hint').textContent=t('正在载入模型…');
 const width=Math.min(1344,Math.max(672,Math.ceil(stage.clientHeight*devicePixelRatio*672/992)));
 const face=cardTexture(c,spec,width).then(image=>{
  if(version===v)poster.replaceChildren(image);
  return image;
 });
  try{
   // WebGL 不可用时不再加载 viewer.js，直接显示 2D 正面（与下方 catch 文案一致）
   if(noWebGL()){await face;if(version===v)el('hint').textContent=t('当前设备显示卡带正面');return}
   const [texture]=await Promise.all([face,loadViewer()]);
  if(version!==v)return;
  if(!viewer||viewer.stage!==stage){disposeViewer(viewer);clearStageCanvas();viewer=new AndroidViewer.Viewer(stage, {animateReset:true})}
  window.__vaultViewer=viewer;
  await viewer.show(c,texture);
  if(keep){viewer.yaw.rotation.y=keep.yaw;viewer.pitch.rotation.x=keep.pitch;viewer.render()}
  // The viewer schedules its first draw with requestAnimationFrame. Swap layers in
  // the same paint cycle, after that draw and only for the still-open cartridge.
  requestAnimationFrame(()=>{
   if(version!==v)return;
   stage.classList.add('model-ready');poster.replaceChildren();
   el('hint').textContent=t('单指拖动看背面 · 双击回正');
  });
 }catch{
  if(version===v)el('hint').textContent=t('当前设备显示卡带正面');
 }
}
function closeDetail(){
 closeAlbum(el('gameAlbum'));play('close-card');++version;disposeViewer(viewer);viewer=undefined;clearStageCanvas();state.detail=null;el('app').inert=false;el('detail').hidden=true;
 const scroll=el('pages').scrollTop;
 if(!state.search&&state.tab==='shelf')render();
 else if(state.search)showSearchResults();else if(state.tab==='wish')render();
 el('pages').scrollTop=scroll;
 if(returnFocus?.isConnected)returnFocus.focus({preventScroll:true});else el('pages').querySelector('[data-card="'+state.selected+'"]')?.focus({preventScroll:true})
}
window.onpopstate=e=>{
 if(releasePageEl){const rm=location.hash.match(/^#release-(.+)$/);if(!rm||decodeURIComponent(rm[1])!==releasePageKey)closeReleasePage();return}
 const m=location.hash.match(/^#card-(.+)$/);
 if(m){const c=cards.find(x=>x.id===m[1]);if(c){if(!state.detail)openDetail(c,false);else if(state.detail!==c.id)openDetail(c,false);else closeDetail();return}}
 if(state.detail)closeDetail();else if(state.search){state.search=false;state.query='';render();el('pages').scrollTop=scrollBeforeSearch;el('searchOpen').focus()}};
el('close').onclick=()=>history.back();
document.onkeydown=e=>{if(e.key==='Escape'&&(closeDetailMenu(true)||closeAppMenu(true))){e.preventDefault();return}if(e.key==='Escape'&&!document.querySelector('dialog[open]')&&(state.search||state.detail)){e.preventDefault();history.back()}};
el('searchOpen').onclick=()=>{if(state.tab==='timeline'){try{const q=el('calendar').contentDocument?.querySelector('#q');if(q){q.focus({preventScroll:true});q.scrollIntoView({block:'nearest',behavior:'smooth'});return}}catch{}}openSearch()};
el('fan').onclick=()=>{state.fan=!state.fan;localStorage.setItem('vault-fan',state.fan);render();el('calendar').contentWindow?.refreshCovers?.()};
const refreshBtn=document.getElementById('refreshBtn');
if(refreshBtn)refreshBtn.onclick=()=>reloadKeepState();
const connectServer=document.getElementById('connectServer');
if(connectServer){if(window.CVShell&&window.CVShell.isHarmony)connectServer.hidden=false;connectServer.onclick=()=>window.CVShell&&window.CVShell.openSettings()}
const prefsConnect=document.getElementById('prefsConnect');
if(prefsConnect){if(window.CVShell&&window.CVShell.isHarmony)prefsConnect.hidden=false;prefsConnect.onclick=()=>window.CVShell&&window.CVShell.openSettings()}
const bannerToggle=document.getElementById('bannerToggle');
if(bannerToggle){const sync=()=>bannerToggle.setAttribute('aria-pressed',String(localStorage.getItem('vault-banner')!=='false'));sync();bannerToggle.onclick=()=>{const on=localStorage.getItem('vault-banner')!=='false';localStorage.setItem('vault-banner',String(!on));sync();resetShelfFaces();render();if(state.detail){const dc=cardBy(state.detail);if(dc)openDetail(dc,false,true)}el('calendar').contentWindow?.refreshCovers?.()}}
const hdrBanner=document.getElementById('hdrBanner'),hdrFan=document.getElementById('hdrFan'),hdrSettings=document.getElementById('hdrSettings');
function syncHeaderTools(){
 if(hdrBanner)hdrBanner.setAttribute('aria-pressed',String(localStorage.getItem('vault-banner')!=='false'));
 if(hdrFan)hdrFan.setAttribute('aria-pressed',String(!!state.fan));
}
if(hdrBanner)hdrBanner.onclick=()=>{el('bannerToggle').click();syncHeaderTools()};
if(hdrFan)hdrFan.onclick=()=>{el('fan').click();syncHeaderTools()};
if(hdrSettings)hdrSettings.onclick=()=>el('settingsBtn').click();
if(el('hdrRefresh'))el('hdrRefresh').onclick=()=>reloadKeepState();
if(el('detailRefresh'))el('detailRefresh').onclick=()=>reloadKeepState();
let headerLayoutTimer;
function layoutHeaderTools(){
 const header=document.querySelector('#app header');if(!header)return;
 const brand=header.querySelector('.brand'),tools=header.querySelector('.tools');if(!brand||!tools)return;
 header.classList.remove('tools-collapsed');
 const vw=Math.min(window.innerWidth,document.documentElement.clientWidth);
 const overflowed=header.scrollWidth>header.clientWidth+1||tools.getBoundingClientRect().right>vw-8;
 const need=brand.getBoundingClientRect().width+tools.scrollWidth+24;
 const avail=vw-20;
 if(overflowed||need>avail-48||window.innerWidth<=720){header.classList.add('tools-collapsed');closeAppMenu()}
 const dt=el('detailTools');if(dt){const collapsed=window.innerWidth<=720;dt.classList.toggle('tools-collapsed',collapsed);if(collapsed===false)closeDetailMenu()}
 syncHeaderTools();
}
window.addEventListener('resize',()=>{clearTimeout(headerLayoutTimer);headerLayoutTimer=setTimeout(layoutHeaderTools,120)});
setTimeout(layoutHeaderTools,0);
window.addEventListener('load',layoutHeaderTools);
if(document.fonts&&document.fonts.ready)document.fonts.ready.then(layoutHeaderTools).catch(()=>{});
setTimeout(layoutHeaderTools,400);setTimeout(layoutHeaderTools,1500);
window.addEventListener('orientationchange',()=>setTimeout(layoutHeaderTools,200));
setTimeout(layoutHeaderTools,3000);

function closeAppMenu(restoreFocus=false){
  if(el('appMenu').hidden)return false;
  el('menuBtn').setAttribute('aria-expanded','false');
  el('appMenu').hidden=true;
  if(restoreFocus)el('menuBtn').focus({preventScroll:true});
  return true;
}
el('menuBtn').onclick=()=>{
  if(closeAppMenu())return;
  el('appMenu').hidden=false;
  el('menuBtn').setAttribute('aria-expanded','true');
  el('appMenu').firstElementChild?.focus({preventScroll:true});
};
el('appMenu').addEventListener('click',e=>{
  if(e.target instanceof Element&&e.target.closest('button'))closeAppMenu(true);
});
document.addEventListener('pointerdown',e=>{
  if(!el('menuWrap').contains(e.target))closeAppMenu();
});
for(const [k,g] of Object.entries({shelf:'cards',wish:'heart',expenses:'wallet',timeline:'date'})){
 const b=btn('','<span>'+icon(g)+'</span>'+t(names[k]),()=>{state.tab=k;el('pages').scrollTop=0;render()});
 b.dataset.tab=k;el('nav').append(b)
}

let viewerLoad;
function loadViewer(){
 if(window.AndroidViewer)return Promise.resolve();
 if(!viewerLoad) viewerLoad=new Promise((resolve,reject)=>{
  const script=document.createElement('script');script.src='library/viewer.js?v=336';script.onload=resolve;script.onerror=()=>{viewerLoad=null;reject()};document.head.append(script)
 });return viewerLoad
}
const sounds=new Map();
function play(name){
 if(localStorage.getItem('vault-sounds')!=='true')return;
 if(!sounds.has(name))sounds.set(name,new Audio(VaultLibrary.soundURL(name)||'sounds/'+name+'.wav'));
 const sound=sounds.get(name);sound.currentTime=0;sound.play().catch(()=>{});
}
function textButton(label,action,cls=''){
 const button=btn(cls,'',action);button.textContent=label;return button;
}
let directoryResults=[],directoryCount=0;
const directoryGen=generationFilter(el('directoryGen'),findGames);
function moreGames(){
 const list=el('gameList'),page=directoryResults.slice(directoryCount,directoryCount+40);
 list.querySelector('.more')?.remove();
 for(const game of page){
  const gen=directoryGen.value,editions=(game&&game.editions||[]).filter(r=>!gen||r.gen===gen),release=editions[0];if(!release)continue;
  list.append(textButton(gameTitle(release)+' · '+editions.map(r=>'NS'+r.gen).join(' / '),()=>{
   editRecord(makeCard(release.id),state.tab==='wish');
  }));
 }
 directoryCount+=page.length;
 if(directoryCount<directoryResults.length)list.append(textButton(t('显示更多'),moreGames,'more'));
 if(!directoryResults.length)list.textContent=t('无匹配结果');
}
function findGames(){
 const term=norm(el('gameQuery').value),gen=directoryGen.value;
 directoryResults=ranked(gen?directory.filter(game=>game.byGeneration.has(gen)):directory,term,
  game=>personalDirectory.get(game)?.get(gen) || (gen?game.byGeneration.get(gen):game.lookup));
 directoryCount=0;el('gameList').replaceChildren();el('gameList').scrollTop=0;moreGames();
}
function openDirectory(query='',gen=0){
 el('gameQuery').value=query;if(gen)directoryGen.set(gen);else directoryGen.reset();findGames();el('directory').showModal();
}
function showAddGameSheet(){
 const box=el('addGameChoices');box.replaceChildren();
 for(const o of [
   {key:'NS1',gen:1,icon:'icons/platform-ns1-red.png',sub:'搜索 Switch 游戏库'},
   {key:'NS2',gen:2,icon:'icons/platform-ns2-red.png',sub:'搜索 Switch 2 游戏库'},
   {key:'Steam',gen:0,icon:'icons/platform-steam.svg',sub:'搜索 Steam 商店'}
 ]){
  const b=document.createElement('button');b.type='button';b.className='add-game-option';
  b.setAttribute('aria-label',t('添加游戏')+'：'+o.key);
  const im=document.createElement('img');im.src=o.icon;im.alt='';im.loading='lazy';
  const lb=document.createElement('span');lb.className='add-game-label';lb.textContent=o.key;
  const sub=document.createElement('span');sub.className='add-game-sub';sub.textContent=t(o.sub);
  b.append(im,lb,sub);
  b.onclick=()=>{el('addGameSheet').close();o.gen?openDirectory(state.search?state.query:'',o.gen):openSteamDirectory()};
  box.append(b);
 }
 el('addGameSheet').showModal();
}
el('add').onclick=showAddGameSheet;
el('customAdd').onclick=()=>enterCustomCard(t,el('gameQuery').value,directoryGen.value,release=>{
  catalog.set(release.id,release);editRecord(makeCard(release.id),state.tab==='wish');
  el('saveForm').addEventListener('close',()=>{if(!games.has(release.game))catalog.delete(release.id)},{once:true});
});
el('gameQuery').oninput=findGames;
if(el('steamAdd'))el('steamAdd').onclick=openSteamDirectory;
function closeDetailMenu(restoreFocus=false){
 if(el('detailMenu').hidden)return false;
 el('detailMore').setAttribute('aria-expanded','false');
 el('detailMenu').hidden=true;
 if(restoreFocus)el('detailMore').focus();
 return true;
}
el('detailMore').onclick=()=>{
 if(closeDetailMenu())return;
 el('detailMenu').hidden=false;
 el('detailMore').setAttribute('aria-expanded','true');
 el('detailMenu').firstElementChild?.focus({preventScroll:true});
};
document.addEventListener('pointerdown',e=>{
 if(!el('detailTools').contains(e.target))closeDetailMenu();
});
function detailActions(c){
 const saved=cardBy(c.id),actions=el('actions'),menu=el('detailMenu');
 closeDetailMenu();menu.replaceChildren();
 const favOn=!!saved?.favorite;
 syncCoverModeButtons();
 const favHead=el('detailFav');
 if(favHead){
  favHead.hidden=!saved;
  favHead.className='icon fav-head'+(favOn?' on':'');
  favHead.setAttribute('aria-pressed',String(favOn));
  favHead.title=favOn?t('取消收藏'):t('收藏');
  favHead.setAttribute('aria-label',favOn?t('取消收藏'):t('收藏'));
  favHead.onclick=()=>{if(favHead.disabled)return;favHead.disabled=true;Promise.resolve(toggleFavorite(c)).finally(()=>{favHead.disabled=false})};
 }
 actions.replaceChildren();
 actions.hidden=!!saved;
 el('detailTools').hidden=false;
 const db=el('detailBanner');if(db){db.setAttribute('aria-pressed',String(localStorage.getItem('vault-banner')!=='false'))}
 const editBtn=el('detailEdit'),removeBtn=el('detailRemove');editBtn.hidden=removeBtn.hidden=!saved;
 const openRemove=()=>{
  el('removeTitle').textContent=t(saved.wish?'从心愿单移除？':'从收藏中移除？');
  el('removeName').textContent=c.title;el('removeForm').showModal();
  el('removeYes').onclick=()=>{
  const next=records.filter(r=>r.id!==c.id).map(r=>r.parentId===c.id?{...r,parentId:undefined,collected:true}:r);
  if(!persist(next))return;el('removeForm').close();history.back()};
 };
 editBtn.onclick=saved?()=>editRecord(c,saved.wish):null;removeBtn.onclick=saved?openRemove:null;
 const acquire=el('acquireWish');acquire.hidden=!saved?.wish;acquire.textContent='移到藏室';
 acquire.onclick=saved?.wish?()=>editRecord(c,false):null;
 if(!saved)actions.hidden=false;
 if(!saved)actions.append(textButton('加入藏室（已拥有）',()=>editRecord(c,false)));
 if(!saved)actions.append(textButton(t('加入心愿单'),()=>editRecord(c,true)));
 const mkMenu=(label,fn)=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=fn;return b};
 menu.append(mkMenu(t('横幅'),()=>{closeDetailMenu();el('detailBanner').click()}));
 menu.append(mkMenu(t('封面显示'),()=>{closeDetailMenu();el('detailCoverMode').click()}));
 if(saved)menu.append(mkMenu(t('移除'),()=>openRemove()));
 el('detailTools').classList.toggle('tools-collapsed',window.innerWidth<=720);
 el('detailMore').hidden=!menu.children.length;
 if(!saved)return;
}
el('currency').replaceChildren(...currencies.map(currency=>new Option(currency,currency)));
el('msrpCurrency').replaceChildren(...currencies.map(currency=>new Option(currency,currency)));
if(el('releaseAuto'))el('releaseAuto').onclick=async()=>{
 const rel=catalog.get(el('edition')?.value);const region=el('market')?.value;let d='';
 if(rel){d=rel.releaseDate||((rel.dates&&(rel.dates[dataMarket(region)]||Object.values(rel.dates).find(Boolean)))||'')}
 const dlcMode=!!el('dlcNameBlock')&&!el('dlcNameBlock').hidden;
 if(dlcMode){
  /* DLC：NS 用 nsuid 的港服日期；Steam 优先小黑盒国区日期（官方常与 Steam 美区差一天） */
  if(!d&&rel?.custom?.nsuid){try{const r=await fetch('/api/release-date?nsuid='+encodeURIComponent(rel.custom.nsuid),{credentials:'same-origin'});const j=await r.json();if(j&&j.date)d=j.date}catch{}}
  if(!d&&rel){try{const q=rel.english||rel.name||'';if(q){const r=await fetch('/api/release-date?name='+encodeURIComponent(q)+'&dlc=1',{credentials:'same-origin'});const j=await r.json();if(j&&j.date)d=j.date}}catch{}}
  if(!d&&(rel?.custom?.appid||editingAppid)){try{const r=await fetch('/api/release-date?appid='+encodeURIComponent(rel?.custom?.appid||editingAppid),{credentials:'same-origin'});const j=await r.json();if(j&&j.date)d=j.date}catch{}}
 }else{
  if(!d&&rel?.custom?.appid){try{const r=await fetch('/api/release-date?appid='+encodeURIComponent(rel.custom.appid),{credentials:'same-origin'});const j=await r.json();if(j&&j.date)d=j.date}catch{}}
  if(!d&&rel){try{const q=rel.english||rel.name||'';if(q){const r=await fetch('/api/release-date?name='+encodeURIComponent(q),{credentials:'same-origin'});const j=await r.json();if(j&&j.date)d=j.date}}catch{}}
 }
 if(d){el('releaseDate').value=String(d).slice(0,10);el('saveError').textContent=''}
 else{notice(dlcMode?'附加内容没有可用的发售日期数据，请手动填写。':'没有查到这款游戏的发售日期，请手动填写。')}
};
const syncEdition=styleSelect(el('edition'),t('卡带世代'));
const syncMarket=styleSelect(el('market'),()=>editingSteam?'账号地区':'卡带地区');
const syncCurrency=styleSelect(el('currency'),t('币种'));
const syncMsrpCurrency=styleSelect(el('msrpCurrency'),t('官方价币种'));
el('pickCode').onclick=()=>showChoices(t('卡带编号'),Array.from(el('codes').options,o=>({value:o.value,label:o.value})),el('printed').value,
 code=>{el('printed').value=code},el('pickCode'));
function updateCurrency(){
  syncCurrency();
  el('amount').step=['JPY','KRW'].includes(el('currency').value)?'1':'0.01';
}
function updateMsrpCurrency(){
  syncMsrpCurrency();
  el('msrp').step=['JPY','KRW'].includes(el('msrpCurrency').value)?'1':'0.01';
}
el('currency').onchange=updateCurrency;
el('msrpCurrency').onchange=updateMsrpCurrency;
function autoFetchMsrp(){
 const release=catalog.get(el('edition').value);if(!release)return;
 const hint=el('msrpHint');
 if(!VaultLibrary.online()){if(hint){hint.hidden=false;hint.textContent='离线模式暂不支持自动获取官方价，可手动填写。'}return}
 const isSteam=editingSteam||release.platform==='Steam';
 const q=String(release.english||release.name||'').trim();
 const alt=String(release.name||'').trim();
 const trad=String((release.titles&&release.titles['zh-Hant'])||'').trim();
 const appid=(release.custom&&release.custom.appid)||editingAppid||'';
 const nsuid=(release.custom&&release.custom.nsuid)||'';
 const dlcMode=!!el('dlcNameBlock')&&!el('dlcNameBlock').hidden;
 if(!q&&!appid&&!nsuid)return;
 if(hint){hint.hidden=false;hint.textContent='正在获取官方价…'}
 const params=new URLSearchParams({name:q,platform:isSteam?'steam':'ns'});
 if(alt&&alt!==q)params.set('alt',alt);
 if(trad&&trad!==q)params.set('trad',trad);
 if(appid)params.set('appid',appid);
 if(nsuid)params.set('nsuid',nsuid);
 if(dlcMode)params.set('dlc','1');
 fetch('/api/price?'+params.toString(),{credentials:'same-origin'}).then(r=>r.json()).then(d=>{
  const price=d&&d.price;
  const off=price&&price.official;
  const value=Number(off?off.amount:(price?Number(price.initial)>0?price.initial:price.current:0));
  const currency=String((off&&off.currency)||(price&&price.currency)||'CNY').toUpperCase();
  if(!price||!(value>0)){if(hint){hint.hidden=false;hint.textContent='没查到官方价，可以手动填写。'}return}
  const cur=el('msrp').value.trim();
  if(!cur||cur===msrpAutoValue){
   el('msrp').value=String(value);
   el('msrpCurrency').value=currency;
   updateMsrpCurrency();
   msrpAutoValue=el('msrp').value;
  }
  if(hint){
   const region=price.regionName||'';
   const sale=price.sale&&Number(price.sale.amount)>0&&Number(price.sale.amount)<value?('，现售 '+price.sale.currency+' '+price.sale.amount):'';
   const cny=convertCNY(currency+' '+value);
   const approx=ratesCache?.source==='fallback'?'约 ':'';
   hint.textContent=(currency!=='CNY'&&cny!=null)
    ? '官方价 ≈ '+approx+'CNY '+Math.round(cny)+'（'+currency+' '+value+' 原价'+(region?' · '+region:'')+'）'+sale+'，可手动修改'
    : '官方价 '+currency+' '+value+(region?'（'+region+'）':'')+sale+'，可手动修改';
  }
 }).catch(()=>{if(hint){hint.hidden=false;hint.textContent='官方价获取失败，可以手动填写。'}});
}
el('msrpAuto').onclick=autoFetchMsrp;
/* 编辑弹窗右上角：把能自动获取的字段一次性填上（只补空，封面不覆盖） */
async function autoFillAll(){
 const btn=el('autoFill');
 if(!btn||btn.disabled)return;
 const waitFor=async(fn,ms=6000)=>new Promise((resolve)=>{const t0=Date.now();(function loop(){let ok=false;try{ok=!!fn()}catch{}if(ok)return resolve(true);if(Date.now()-t0>ms)return resolve(false);setTimeout(loop,150)})()});
 btn.disabled=true;
 const out=[];
 try{
  if(!el('releaseDate').value.trim()){
   el('releaseAuto')?.click();
   out.push('日期'+(await waitFor(()=>el('releaseDate').value.trim(),7000)?'✓':'✗'));
  }else out.push('日期已有');
  if(!el('msrp').value.trim()){
   autoFetchMsrp();
   out.push('价格'+(await waitFor(()=>el('msrp').value.trim(),9000)?'✓':'✗'));
  }else out.push('价格已有');
  if(!el('boxImage').value.trim()){
   el('coverSearchBox')?.click();
   const hit=await waitFor(()=>document.querySelector('#boxResults .cover-result'),12000);
   let got=false;
   if(hit){document.querySelector('#boxResults .cover-result').click();got=await waitFor(()=>el('boxImage').value.trim(),5000)}
   out.push('封面'+(got?'✓':'✗'));
  }else out.push('封面已有');
  el('saveError').textContent='自动填充：'+out.join(' · ');
 }finally{btn.disabled=false}
}
el('autoFill').onclick=autoFillAll;

function drawLinks(){
 const list=el('linkList');list.replaceChildren();
 linkDrafts.forEach((l,i)=>{
  const row=document.createElement('div');row.className='link-row';
  const label=document.createElement('input');label.placeholder=t('名称（选填）');label.value=l.label;label.setAttribute('aria-label',t('链接名称'));
  const url=document.createElement('input');url.placeholder='https://…';url.value=l.url;url.inputMode='url';url.setAttribute('aria-label',t('链接地址'));
  label.oninput=()=>l.label=label.value;url.oninput=()=>l.url=url.value;
  const del=document.createElement('button');del.type='button';del.className='action-chip';del.textContent='×';del.setAttribute('aria-label',t('移除链接'));
  del.onclick=()=>{linkDrafts.splice(i,1);drawLinks()};
  row.append(label,url,del);list.append(row);
 });
}
function drawTags(){
 const box=el('tagChips');box.replaceChildren();
 tagDrafts.forEach((tag,i)=>{
  const b=document.createElement('button');b.type='button';b.className='tag-chip';b.textContent=tag;
  b.setAttribute('aria-label',t('移除标签')+' '+tag);
  b.onclick=()=>{tagDrafts.splice(i,1);drawTags()};
  box.append(b);
 });
}
function addTag(){
 const value=el('tagInput').value.trim();
 if(!value)return;
 if(!tagDrafts.includes(value)){tagDrafts.push(value);drawTags()}
 el('tagInput').value='';
}
el('addLink').onclick=()=>{linkDrafts.push({label:'',url:''});drawLinks();el('linkList').lastElementChild?.querySelector('input')?.focus()};
el('addTag').onclick=addTag;
el('tagInput').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();addTag()}});
function addDlcFor(parent,name,opts){
 const gen=parent.generation||1;
 const id='custom-'+crypto.randomUUID().toLowerCase();
 const platform=(opts&&opts.platform)||platformOf(parent);
 const rel=customRelease(id,gen,{name:String(name||'').trim()||'新附加内容',platform});
 catalog.set(rel.id,rel);
 const card=makeCard(rel.id,parent.region||'');
 editRecord(card,false,{parentId:parent.id,dlcKind:'dlc',platform,cover:opts&&opts.cover||'',appid:opts&&opts.appid||'',nsuid:opts&&opts.nsuid||'',wish:!!parent.wish,collected:!!parent.wish});
}

/** 添加附加内容：在线搜索 Steam DLC（仅 dlc），搜不到自定义 */
function openDlcPicker(parent){
 const dlg=document.createElement('dialog');dlg.className='sheet dlc-picker';
 dlg.innerHTML='<div class="section"><h2>添加附加内容</h2><button type="button" class="icon" data-close aria-label="关闭">×</button></div>'
  +'<label class="dlc-search"><input id="dlcQuery" type="search" placeholder="在线搜索 DLC 名称，找不到可自定义" aria-label="搜索 DLC"></label>'
  +'<p class="dlc-hint" id="dlcHint">输入名称后自动在线搜索（仅 DLC）</p>'
  +'<div id="dlcResults" class="dlc-results"></div>'
  +'<div class="actions"><button type="button" class="action-chip" id="dlcCustom">自定义添加</button></div>';
 document.body.append(dlg);
 const input=dlg.querySelector('#dlcQuery'),box=dlg.querySelector('#dlcResults'),hint=dlg.querySelector('#dlcHint'),custom=dlg.querySelector('#dlcCustom');
 const plat=platformOf(parent);
 const isNs=/^NS/i.test(String(plat||''));
 const appid=isNs?'':String(parent&&parent.custom&&parent.custom.appid||'').replace(/\D/g,'');
 let timer=0,seq=0;
 function setHint(text){hint.textContent=text;hint.hidden=!text}
 function renderResults(list){
  box.replaceChildren();
  if(!list.length)return;
  for(const r of list){
   const b=document.createElement('button');b.type='button';b.className='dlc-result';
   const t=document.createElement('b');t.textContent=r.name;
   const bits=[isNs?'Nintendo DLC':'Steam DLC'];
   if(r.match===true)bits.push('✓ 本体 DLC');else if(r.owner)bits.push('属于 '+r.owner);
   if(r.english)bits.push(r.english);
   const meta=document.createElement('small');meta.textContent=bits.join(' · ');
   if(r.match===false)b.classList.add('dlc-mismatch');
   if(r.cover){const im=document.createElement('img');im.src=imgProxy(r.cover);im.alt='';im.loading='lazy';b.append(im)}
   const text=document.createElement('span');text.className='dlc-result-text';text.append(t,meta);b.append(text);
   b.onclick=()=>{dlg.close();dlg.remove();addDlcFor(parent,r.name,{platform:isNs?plat:'Steam',cover:r.cover,appid:isNs?'':r.id,nsuid:isNs?r.id:''})};
   box.append(b);
  }
 }
 async function search(){
  const q=input.value.trim();
  if(!q&&!appid){renderResults([]);setHint('输入名称后自动在线搜索（仅 DLC）');return}
  const mine=++seq;
  setHint('正在搜索…');
  try{
   const get=async(u)=>{const r=await fetch(u,{credentials:'same-origin'});if(!r.ok)throw new Error('HTTP '+r.status);const d=await r.json();return Array.isArray(d&&d.results)?d.results:[]};
   let list=[];
   if(isNs){
    list=await get('/api/dlc-search?ns=1&p='+encodeURIComponent(parent.title||'')+'&q='+encodeURIComponent(q));
   }else if(appid){
    list=await get('/api/dlc-search?q='+encodeURIComponent(q)+'&p='+encodeURIComponent(parent.title||'')+'&appid='+appid);
   }else{
    /* Steam 本体没有 appid：先小黑盒简中库（有封面+英文名），没有再走 Steam 商店 */
    list=await get('/api/dlc-search?hhy=1&platform=steam&p='+encodeURIComponent(parent.title||'')+'&q='+encodeURIComponent(q));
    if(!list.length)list=await get('/api/dlc-search?q='+encodeURIComponent(q)+'&p='+encodeURIComponent(parent.title||''));
   }
   if(mine!==seq)return;
   list.sort((a,b)=>(b.match===true)-(a.match===true));
   renderResults(list);
   setHint(list.length?'':'没有找到匹配的 DLC，可在下方自定义添加。');
  }catch(e){
   if(mine!==seq)return;
   renderResults([]);setHint('在线搜索失败，可在下方自定义添加。');
  }
 }
 input.addEventListener('input',()=>{clearTimeout(timer);timer=setTimeout(search,420)});
 custom.onclick=()=>{const name=input.value.trim();dlg.close();dlg.remove();addDlcFor(parent,name)};
 dlg.querySelector('[data-close]').onclick=()=>{dlg.close();dlg.remove()};
 dlg.addEventListener('close',()=>{clearTimeout(timer);dlg.remove()});
 dlg.showModal();setTimeout(()=>input.focus(),50);
 if(appid)search();
}
/** 本体从心愿单移入藏室后：多选决定哪些 DLC 一起移入（默认全不选） */
function offerDlcMigrate(parentId){
 const kids=records.filter(r=>r.parentId===parentId&&r.wish);
 if(!kids.length)return;
 const dlg=document.createElement('dialog');dlg.className='sheet dlc-migrate';
 const kindName={dlc:'DLC',pass:'通行证',ost:'原声',upgrade:'升级'};
 dlg.innerHTML='<div class="section"><h2>附加内容一起移入藏室？</h2><button type="button" class="icon" data-close aria-label="关闭">×</button></div>'
  +'<p class="dlc-hint">勾选的 DLC 会和本体一起进入藏室；不勾选的继续留在心愿单。</p><div id="dlcMigrateList" class="dlc-migrate-list"></div>'
  +'<div class="actions"><button type="button" class="action-chip" data-no>取消</button><button type="button" class="action-chip" data-yes>移入所选</button></div>';
 const list=dlg.querySelector('#dlcMigrateList');
 for(const rec of kids){
  const card=cards.find(x=>x.id===rec.id);if(!card)continue;
  const label=document.createElement('label');label.className='dlc-migrate-row';
  const cb=document.createElement('input');cb.type='checkbox';cb.value=rec.id;
  const name=document.createElement('span');name.textContent=card.title;
  const meta=document.createElement('small');
  const bits=[kindName[rec.dlcKind]||'DLC'];if(rec.paid)bits.push(rec.paid);meta.textContent=bits.join(' · ');
  const text=document.createElement('span');text.className='dlc-migrate-text';text.append(name,meta);
  label.append(cb,text);list.append(label);
 }
 const done=(move)=>{dlg.close();dlg.remove()};
 dlg.querySelector('[data-close]').onclick=()=>done(false);
 dlg.querySelector('[data-no]').onclick=()=>done(false);
 dlg.querySelector('[data-yes]').onclick=()=>{
  const ids=new Set([...list.querySelectorAll('input:checked')].map(i=>i.value));
  if(ids.size)persist(records.map(r=>ids.has(r.id)?{...r,wish:false,collected:true}:r));
  done(true);
 };
 dlg.addEventListener('close',()=>dlg.remove());
 document.body.append(dlg);dlg.showModal();
}
function editRecord(c,wish,dlcCtx=null){
 const existing=records.find(r=>r.id===c.id),converting=existing?.wish&&!wish;
 const isDlc=!!dlcCtx||!!existing?.dlcKind;
 const selectedRelease=catalog.get(c.release);
 editingAppid=String((existing&&existing.appid)||((selectedRelease.custom&&selectedRelease.custom.appid)||''));
 editingSteam=(c.platform||selectedRelease.platform)==='Steam';if(el('marketLabelText'))el('marketLabelText').textContent=t(editingSteam?'账号地区':'卡带地区');editingPlatform=c.platform||selectedRelease.platform||'NS';coverAspectDraft=existing?.coverAspect||null;
 const editions=selectedRelease.custom?[selectedRelease]:(games.get(selectedRelease.game)?.editions||[selectedRelease]);
 const dlg=el('saveForm'),field='paid';
 const [currency,amount]=(existing?.[field]||((existing?.currency||defaultCurrency)+' ')).split(' ');
 el('saveTitle').textContent=isDlc?(existing?'编辑附加内容':'添加附加内容'):(existing?(converting?'移到藏室':'编辑'):(wish?'加入心愿单':'记录到藏室'));
 el('saveGame').textContent=c.title;el('amountLabel').textContent=t('入手价');el('pricePair').hidden=wish;
  el('amount').value=amount||'';el('currency').value=currency;updateCurrency();
 /* DLC 专用字段：名称 / 类型 / 平台；本体表单里这些隐藏 */
 el('dlcNameBlock').hidden=!isDlc;el('dlcMetaPair').hidden=!isDlc;
 if(isDlc){
  el('dlcName').value=existing?.custom?.name||selectedRelease?.custom?.name||'';
  el('dlcKindSel').value=existing?.dlcKind||dlcCtx?.dlcKind||'dlc';
  el('dlcPlatform').value=existing?.platform||dlcCtx?.platform||platformOf(c);
  if(el('marketLabelText'))el('marketLabelText').textContent=t('地区');
  el('editionLabel').hidden=true;
  el('printedBlock').hidden=true;
  if(el('physicalEdition')&&el('physicalEdition').parentElement)el('physicalEdition').parentElement.hidden=true;
  if(el('pickPhysical'))el('pickPhysical').hidden=true;
 }else{
  if(el('physicalEdition')&&el('physicalEdition').parentElement)el('physicalEdition').parentElement.hidden=false;
 }
 if(el('dlcName'))el('dlcName').oninput=()=>{el('saveGame').textContent=el('dlcName').value||'新附加内容'};
  const [msrpCurrency,msrpAmount]=(existing?.msrp||((existing?.currency||currency||defaultCurrency)+' ')).split(' ');
  el('msrp').value=msrpAmount||'';el('msrpCurrency').value=msrpCurrency;updateMsrpCurrency();
 el('purchase').hidden=wish;el('saveError').textContent='';el('boxImage').value=existing?.cartImage||existing?.boxImage||(existing?.custom?.cover?'data:image/jpeg;base64,'+existing.custom.cover:'')||(selectedRelease?.custom?.cover?'data:image/jpeg;base64,'+selectedRelease.custom.cover:'');cropDrafts.boxImage=existing?.cartCrop||existing?.boxCrop||null;syncArtPreviews();
 if(dlcCtx&&dlcCtx.cover&&!existing){el('boxImage').value=dlcCtx.cover;syncArtPreviews()}
 el('physicalEdition').value=existing?.physicalEdition||(editingSteam?'数字版':'');
 el('fanImage').value=existing?.fanImage||'';syncFanPreview();
 const rd0=existing?.releaseDate||selectedRelease?.releaseDate||(c.date&&c.date!=='—'?c.date:'');el('releaseDate').value=String(rd0).slice(0,10);
 for(const key of ['acquired','source','note'])el(key).value=existing?.[key]||'';
 linkDrafts=(existing?.links||[]).map(l=>({label:l.label||'',url:l.url||''}));
 tagDrafts=[...(existing?.tags||[])];
 drawLinks();drawTags();
 el('edition').replaceChildren(...editions.map(r=>new Option('NS'+r.gen,r.id)));el('edition').value=c.release;
 function pickRegion(){
  const edition=catalog.get(el('edition').value);
  const codes=[...new Set((edition.variants[dataMarket(el('market').value)]||[]).map(v=>v.code).filter(Boolean))];
  syncEdition();syncMarket();el('pickCode').hidden=!codes.length;
  el('codes').replaceChildren(...codes.map(code=>new Option(code,code)));
  el('printed').value=new Set(codes).size===1?codes[0]:'';
  const region=el('market').value,packaging=edition.regional[dataMarket(region)]?.package;
  el('regionalPackage').textContent=packaging?t(packaging):'';
  el('regionalPackage').hidden=!packaging;
  el('previewFan').hidden=!faceArt(edition,region).fan;
  el('previewFan').onclick=()=>{
   const sample=makeCard(edition.id,region),spec=faceSpec(sample);
   spec.fanImage=(el('fanImage')&&el('fanImage').value.trim())||'';
   spec.code=el('printed').value.trim()||spec.code;
   for(const [id,fan] of [['originalFace',false],['fanFace',true]])el(id).replaceChildren(faceElement({...spec,fan}));
   el('fanPreview').showModal();
  };
 }
 function pickEdition(region){
  const rmap=editingSteam?accountRegions:regions;
  el('market').replaceChildren(new Option(t(editingSteam?'未设置':'地区未记录'),''),...Object.keys(rmap).map(m=>new Option(t(rmap[m]),m)));
  el('market').value=region;pickRegion();
  const presets=catalog.get(el('edition').value).physicalEditions||[];
  el('pickPhysical').hidden=!presets.length;
  el('pickPhysical').onclick=()=>showChoices(t('实体版本'),presets.map(p=>({value:p.name,label:p.name})),
   el('physicalEdition').value,name=>{el('physicalEdition').value=name},el('pickPhysical'));
 }
 el('edition').onchange=()=>{el('physicalEdition').value='';pickEdition(el('market').value);autoFetchMsrp()};el('market').onchange=pickRegion;
 pickEdition(c.region);
 if(editingSteam&&!c.region){el('market').value='CHN'}
 msrpAutoValue='';
 if(!existing)autoFetchMsrp();
 const isSteam=(c.platform||selectedRelease.platform)==='Steam';
 const formats=new Set(Object.values(selectedRelease.variants||{}).flat().map(v=>v.format));
 const digitalOnly=!isSteam&&formats.size>0&&[...formats].every(f=>f==='gameKey');
 el('editionLabel').hidden=isSteam;
 el('printedBlock').hidden=isSteam;
 el('printedBlock').classList.toggle('muted',digitalOnly);
 el('printed').disabled=digitalOnly;
 if(isSteam||digitalOnly)el('printed').value='';
 if(existing?.printedCode&&!isSteam&&!digitalOnly)el('printed').value=existing.printedCode;
 if(digitalOnly)el('printed').placeholder='数字版无需卡带编号';
 if(isSteam)el('printed').placeholder='Steam 无卡带编号';
 dlg.showModal();dlg.scrollTop=0;
 dlg.querySelector('form').onsubmit=async e=>{
  e.preventDefault();
  try{
  const release=el('edition').value,region=el('market').value;
  let physicalEdition=el('physicalEdition').value.trim();if(!physicalEdition&&editingSteam)physicalEdition='数字版';
  if(!existing){
   const normName=v=>String(v||'').normalize('NFKC').toLowerCase().replace(/\s+/g,'');
   const platformOfRelease=catalog.get(release)?.platform||'';
   const dup=records.find(r=>{
    const sameGame=r.release===release||(r.custom&&selectedRelease.custom&&normName(r.custom.name)===normName(selectedRelease.custom.name));
    if(!sameGame)return false;
    const rp=r.platform||catalog.get(r.release)?.platform||'';
    return rp===platformOfRelease&&(r.region||'')===region&&physicalEditionKey(r.physicalEdition)===physicalEditionKey(physicalEdition);
   });
   if(dup){el('saveError').textContent=(dup.wish?t('已在心愿单中：'):t('已在藏室中：'))+(dup.custom?.name||catalog.get(dup.release)?.name||'');return}
  }
  let resolvedAppid=editingAppid;
  if(String(selectedRelease.platform||c.platform||'').toLowerCase()==='steam'&&!resolvedAppid){
   const qName=String(selectedRelease.english||selectedRelease.name||(c.custom&&c.custom.name)||'').trim();
   if(qName){try{const ar=await fetch('/api/steam-appid?name='+encodeURIComponent(qName),{credentials:'same-origin'});const aj=await ar.json();if(aj&&aj.appid)resolvedAppid=String(aj.appid)}catch{}}
  }
  const entry={...existing,id:existing?.id||crypto.randomUUID().toUpperCase(),release,region,wish,
   currency:el('currency').value,printedCode:el('printed').value.trim().toUpperCase()};

 const rd=el('releaseDate').value.trim();if(rd)entry.releaseDate=rd.slice(0,10);else delete entry.releaseDate;
  if(selectedRelease.custom){entry.custom=selectedRelease.custom;if(selectedRelease.platform)entry.platform=selectedRelease.platform}
  /* 防止中英文/同名重复卡片：同 appid、同 release、同标准化标题都算重复 */
  if(!existing){
   const nt=normTitle((entry.custom&&entry.custom.name)||selectedRelease.name||'');
   const dup=records.find(r=>{
    if(r.id===entry.id)return false;
    const ra=String((r.custom&&r.custom.appid)||r.appid||'');
    if(resolvedAppid&&ra&&ra===String(resolvedAppid))return true;
    if(r.release===entry.release)return true;
    return !!(nt&&normTitle(recordTitle(r)||'')===nt);
   });
   if(dup){el('saveError').textContent='已存在相同游戏卡片：'+(recordTitle(dup)||dup.release);return}
  }
  if(isDlc){
   const name=String(el('dlcName').value||'').trim();
   if(!name){el('saveError').textContent='请填写附加内容名称';return}
   entry.custom=Object.assign({},entry.custom,{name,platform:el('dlcPlatform').value});
   if(dlcCtx&&dlcCtx.appid)entry.custom.appid=String(dlcCtx.appid);
   if(dlcCtx&&dlcCtx.nsuid)entry.custom.nsuid=String(dlcCtx.nsuid);
   entry.platform=el('dlcPlatform').value;
   entry.dlcKind=el('dlcKindSel').value;
   if(dlcCtx&&dlcCtx.parentId)entry.parentId=dlcCtx.parentId;
   if(!entry.parentId&&existing?.parentId)entry.parentId=existing.parentId;
   entry.collected=existing?existing.collected!==false:(dlcCtx&&dlcCtx.collected===false?false:true);
   entry.wish=existing?!!existing.wish:!!(dlcCtx&&dlcCtx.wish);
   delete entry.printedCode;
   delete entry.physicalEdition;
  }
  const coverImage=el('boxImage').value.trim();
  if(coverImage){entry.boxImage=coverImage;entry.cartImage=coverImage}else{delete entry.boxImage;delete entry.cartImage}
  if(coverImage&&cropDrafts.boxImage){entry.boxCrop=cropDrafts.boxImage;entry.cartCrop=cropDrafts.boxImage}else{delete entry.boxCrop;delete entry.cartCrop}
  const fanImage=el('fanImage').value.trim();if(fanImage)entry.fanImage=fanImage;else delete entry.fanImage;
  const aspect=cropDrafts.boxImage?.aspect||coverAspectDraft;if(coverImage&&aspect)entry.coverAspect=aspect;else delete entry.coverAspect
  if(physicalEdition)entry.physicalEdition=physicalEdition;else delete entry.physicalEdition;
  const pattern=catalog.get(release).gen===1?/^L[A-D]-[A-Z0-9]-[A-Z0-9]{5}-[A-Z0-9]{3,4}$/:/^L[BNP]-[A-Z0-9]{5}-[A-Z0-9]{3,4}-[A-Z0-9]$/;
  if(entry.printedCode&&!pattern.test(entry.printedCode)&&!Array.from(el('codes').options).some(o=>o.value===entry.printedCode)){
   el('saveError').textContent=t('请按卡面格式填写完整编号。');return;
  }
   delete entry.target;
   if(!wish){
    try{entry[field]=money(el('amount').value,entry.currency)}catch(error){el('saveError').textContent=t(error.message);return}
   }else{
    delete entry.paid;
   }
   try{const msrpValue=money(el('msrp').value,el('msrpCurrency').value);if(msrpValue)entry.msrp=msrpValue;else delete entry.msrp}catch(error){el('saveError').textContent=t(error.message);return}
   if(resolvedAppid){
    if(entry.custom)entry.custom.appid=resolvedAppid; else entry.appid=resolvedAppid;
   }
   if(!wish){
    for(const key of ['acquired','source','note'])entry[key]=el(key).value.trim();
    if(!entry.addedAt)entry.addedAt=Date.now();
   }
   const links=linkDrafts.map(l=>({label:l.label.trim(),url:l.url.trim()})).filter(l=>l.url);
   for(const l of links){
    if(!/^[a-z][a-z0-9+.-]*:\/\//i.test(l.url))l.url='https://'+l.url;
    try{new URL(l.url)}catch{el('saveError').textContent=t('链接格式不正确：')+l.url;return}
   }
   if(links.length)entry.links=links;else delete entry.links;

   const tags=[...new Set(tagDrafts.map(s=>s.trim()).filter(Boolean))];
   if(tags.length)entry.tags=tags;else delete entry.tags;
   entry.updatedAt=Date.now();
  let expenseNotice='';
  if(!wish&&entry.acquired&&(entry.paid||entry.msrp)){
   const moneyText=String(entry.paid||entry.msrp||'');
   const parts=moneyText.split(' ');
   const value=Number(parts[1]);
   const canWrite=true; // 有日期+金额就写消费；entry.expenseId 存在时走更新，不会重复
   if(canWrite&&Number.isFinite(value)&&value>0){
    const rel=catalog.get(release)||{};
    const platformName=entry.platform||rel.platform||(rel.gen?'NS'+rel.gen:'');
    const payload={date:entry.acquired,kind:'购买',platform:platformName,
     title:(rel.name||c.title||'').trim(),amount:value,currency:parts[0]||entry.currency,
     note:['藏室自动导入',entry.paid?'':'按官方价',entry.region,entry.physicalEdition].filter(Boolean).join(' · ')};
    try{
     const saved=await VaultExpenses.save(payload,entry.expenseId);
     if(saved&&saved.expense&&saved.expense.id)entry.expenseId=saved.expense.id;
    }catch(err){expenseNotice='收藏已保存，但消费记录导入失败：'+(err&&err.message||err)}
   }
  }
  let mergedRecords=await mergeLatestForSave(existing||null,entry);
  let finalRecords=mergedRecords||(existing?records.map(r=>r.id===existing.id?entry:r):[...records,entry]);
  let attachNotice='';
  if(!wish&&(!existing||existing.wish)){
   const att=attachOrphanDlcs(entry,finalRecords);
   if(att.moved.length){entry.dlc=att.dlc;finalRecords=att.records;attachNotice='已自动挂载附加内容：'+att.moved.join('、')}
  }
  if(!persist(finalRecords))return;
  if(converting)offerDlcMigrate(entry.id);
  resetShelfFaces();
  dlg.close();el('directory').close();
  if(expenseNotice)notice(expenseNotice);
  else if(attachNotice)notice(attachNotice);
  state.selected=entry.id;state.gen=0;
  if(state.detail){openDetail(cardBy(entry.id),false);return}
  state.tab=wish?'wish':'shelf';render();el('pages').scrollTop=0;
  }catch(err){el('saveError').textContent=String(err&&err.message||err);console.error('save',err)}
 };
}
for(const [btn,file,input] of [['uploadBox','boxFile','boxImage']]){
 el(btn).onclick=()=>el(file).click();
 el(file).onchange=async()=>{const f=el(file).files[0];if(!f)return;
  /* 离线壳没有服务器 /api/upload：本机图片直接转 JPEG dataURL 保存 */
  if(!VaultLibrary.online()){
   el('saveError').textContent='正在处理图片…';
   try{
    const data=await fileToDataURL(f);
    el(input).value=data;cropDrafts[input]=null;syncArtPreviews();el('saveError').textContent='已使用本机图片';
    openCropEditor(input,editingSteam?'auto':'3 / 4',editingSteam);
   }catch(e){el('saveError').textContent='图片读取失败：'+String(e&&e.message||e)}
   finally{el(file).value=''}
   return;
  }
  const fd=new FormData();fd.append('file',f);
  try{const r=await fetch('/api/upload',{method:'POST',body:fd,credentials:'same-origin'});const d=await r.json();if(!r.ok)throw Error(d.error||'上传失败');el(input).value=d.urls[0];cropDrafts[input]=null;syncArtPreviews();el('saveError').textContent='已上传';openCropEditor(input,editingSteam?'auto':'3 / 4',editingSteam)}catch(e){el('saveError').textContent=String(e.message||e)}finally{el(file).value=''}};
}
/* 本机图片文件 → 压缩 JPEG dataURL（离线保存封面用）；createImageBitmap 失败时走 <img> 兜底 */
async function fileToDataURL(file){
 let source=null,width=0,height=0;
 try{
  source=await createImageBitmap(file);
  width=source.width;height=source.height;
 }catch{
  const url=URL.createObjectURL(file);
  try{
   source=await new Promise((ok,no)=>{const im=new Image();im.onload=()=>ok(im);im.onerror=no;im.src=url});
   width=source.naturalWidth;height=source.naturalHeight;
  }finally{setTimeout(()=>URL.revokeObjectURL(url),2000)}
 }
 const scale=Math.min(1,1400/Math.max(width||1,height||1));
 const w=Math.max(1,Math.round((width||1)*scale)),h=Math.max(1,Math.round((height||1)*scale));
 const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
 canvas.getContext('2d').drawImage(source,0,0,w,h);
 return canvas.toDataURL('image/jpeg',.86);
}
 function artPreviewUrl(v){return offlineCover(/^https?:/i.test(v)?(imgProxy(v)):v)}
function loadArtImage(url){return new Promise((resolve,reject)=>{const im=new Image();im.onload=()=>resolve(im);im.onerror=reject;im.src=artPreviewUrl(url)})}
async function cartPreviewData(url){
 try{
  const im=await loadArtImage(url);
  const c=document.createElement('canvas');c.width=672;c.height=992;const x=c.getContext('2d');
  x.save();x.beginPath();x.roundRect(48,71,576,804,27);x.clip();x.restore();
  drawCropped(x,im,cropDrafts.cartImage,48,71,576,804);
  const rel=catalog.get(el('edition').value);
  await paintOverlay(x,rel,el('market').value,el('printed').value||'',true);
  return c.toDataURL('image/jpeg',0.85);
 }catch{return artPreviewUrl(url)}
}
async function syncArtPreviews(){
 for(const [inputId,mediaId,origId,prevId,kind] of [['boxImage','boxMedia','boxOriginal','boxPreview','box']]){
  const v=el(inputId).value.trim(),media=el(mediaId);
  if(!v){media.hidden=true;continue}
  media.hidden=false;el(origId).src=artPreviewUrl(v);try{const meta=await loadArtImage(v);coverAspectDraft=meta.naturalWidth/meta.naturalHeight}catch{}
  try{const c=await croppedCanvas(v,cropDrafts.boxImage,120,160);el(prevId).src=c.toDataURL('image/jpeg',0.85)}catch{el(prevId).src=artPreviewUrl(v)}
 }
}
async function openCropEditor(inputId,aspect,allowSize=false){
 const url=el(inputId).value.trim();if(!url)return;
 let im;try{im=await loadArtImage(url)}catch{el('saveError').textContent='图片加载失败，换一张或检查链接';return}
 const crop={zoom:1,ox:0,oy:0,...(cropDrafts[inputId]||{})};
 let ow=Math.max(64,Math.min(4000,Math.round(im.naturalWidth||720))),oh=Math.max(64,Math.min(4000,Math.round(im.naturalHeight||960)));
 if(allowSize&&crop.aspect&&crop.aspect>0){oh=Math.round(ow/crop.aspect)}
 const sizeHtml=allowSize?'<div class="crop-size"><label>宽<input type="number" min="64" max="4000" step="1" value="'+ow+'"></label><label>高<input type="number" min="64" max="4000" step="1" value="'+oh+'"></label></div>':'';
 const dlg=document.createElement('dialog');dlg.className='sheet crop-dialog';
 dlg.innerHTML='<div class="section"><h2>调整图片</h2><button type="button" class="icon" data-close>×</button></div>'+sizeHtml+'<div class="crop-stage"><img alt=""><div class="crop-grid"></div><div class="crop-banner" hidden></div></div><label class="crop-zoom">缩放<input type="range" min="25" max="300" value="100"></label><div class="actions"><button type="button" class="action-chip" data-cancel>取消</button><button type="button" class="action-chip" data-ok>确定</button></div>';
 document.body.append(dlg);dlg.showModal();
 const stage=dlg.querySelector('.crop-stage'),img=dlg.querySelector('.crop-stage img'),zoom=dlg.querySelector('.crop-zoom input');
 stage.style.aspectRatio=allowSize?ow+' / '+oh:aspect;
 const rel=catalog.get(el('edition').value),gen=rel?.gen===2?2:1;
   if(inputId==='cartImage'){const bn=dlg.querySelector('.crop-banner');bn.hidden=false;bn.style.backgroundImage='url(banner-switch'+gen+'.png?v=47)';bn.style.backgroundSize='contain';bn.style.backgroundColor='rgba(230,0,18,.45)'}
 img.src=artPreviewUrl(url);
 const layout=()=>{const sw=stage.clientWidth,sh=stage.clientHeight;const base=Math.max(sw/im.width,sh/im.height)*1.18;const dw=im.width*base*crop.zoom,dh=im.height*base*crop.zoom;const mx=Math.max(0,Math.abs(dw-sw)/2/sw),my=Math.max(0,Math.abs(dh-sh)/2/sh);crop.ox=clampN(crop.ox,-mx,mx);crop.oy=clampN(crop.oy,-my,my);img.style.width=dw+'px';img.style.height=dh+'px';img.style.left='50%';img.style.top='50%';img.style.transform=`translate(-50%,-50%) translate(${crop.ox*sw}px,${crop.oy*sh}px)`};
 const sizeInputs=dlg.querySelectorAll('.crop-size input');
 if(sizeInputs.length){
  const apply=()=>{ow=Math.max(64,Math.min(4000,Number(sizeInputs[0].value)||im.naturalWidth));oh=Math.max(64,Math.min(4000,Number(sizeInputs[1].value)||im.naturalHeight));stage.style.aspectRatio=ow+' / '+oh;layout()};
  sizeInputs.forEach(i=>i.oninput=apply);
 }
 zoom.value=String(Math.round(crop.zoom*100));
 zoom.oninput=()=>{crop.zoom=Number(zoom.value)/100;layout()};
 let drag=null,pinch=null;
 const pointers=new Map();
 stage.addEventListener('pointerdown',e=>{e.preventDefault();pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});if(pointers.size===2){const [a,b]=[...pointers.values()];drag=null;pinch={dist:Math.hypot(a.x-b.x,a.y-b.y),zoom:crop.zoom}}else if(pointers.size===1){drag={x:e.clientX,y:e.clientY,ox:crop.ox,oy:crop.oy};stage.setPointerCapture(e.pointerId)}});
 stage.addEventListener('pointermove',e=>{if(pointers.has(e.pointerId))pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});if(pinch&&pointers.size>=2){const [a,b]=[...pointers.values()];const dist=Math.hypot(a.x-b.x,a.y-b.y);if(dist>0&&pinch.dist>0){crop.zoom=clampN(pinch.zoom*dist/pinch.dist,.25,3);zoom.value=String(Math.round(crop.zoom*100));layout()}return}if(!drag)return;const sw=stage.clientWidth,sh=stage.clientHeight;crop.ox=drag.ox+(e.clientX-drag.x)/sw;crop.oy=drag.oy+(e.clientY-drag.y)/sh;layout()});
 stage.addEventListener('pointerup',e=>{pointers.delete(e.pointerId);if(pointers.size<2)pinch=null;if(pointers.size===0)drag=null});
 stage.addEventListener('pointercancel',e=>{pointers.delete(e.pointerId);if(pointers.size<2)pinch=null;if(pointers.size===0)drag=null});
 stage.addEventListener('wheel',e=>{e.preventDefault();const dir=e.deltaY<0?1:-1;crop.zoom=clampN(crop.zoom*(dir>0?1.1:0.9),.25,3);zoom.value=String(Math.round(crop.zoom*100));layout()},{passive:false});
 dlg.querySelector('[data-cancel]').onclick=()=>dlg.close();
 dlg.querySelector('[data-close]').onclick=()=>dlg.close();
 dlg.querySelector('[data-ok]').onclick=()=>{cropDrafts[inputId]={zoom:crop.zoom,ox:crop.ox,oy:crop.oy,...(allowSize?{aspect:ow/oh}:{})};dlg.close();syncArtPreviews()};
 dlg.addEventListener('close',()=>dlg.remove());
 requestAnimationFrame(layout);
}
el('boxImage').addEventListener('input',()=>{cropDrafts.boxImage=null;syncArtPreviews()});
// —— 离线「自动找封面」：客户端直连 Bing 图片搜索（与 lib/coverSearch.js 同一套过滤） ——
const COVER_ALLOW=/(nintendo\.(com|net|co\.jp)|nintendolife|gamefaqs|vgchartz|gematsu|gonintendo|nintendo-?everything|universonintendo|mobygames|giantbomb|igdb|thegamesdb|launchbox|steamgriddb|steampowered|steamstatic|steamdb|epicgames|pricecharting|wikimedia|wikipedia)/i;
const COVER_PHOTO=/(amazon\.|media-amazon|ebay|walmart|target\.|bestbuy|gamestop|play-asia|aliexpress|taobao|jd\.com|suning|pchome|books\.com\.tw|4gamers|etsy|shopee|gamingstore|weplay|japanzon|juegos|xtralife|game\.co\.uk|thegamecollection)/i;
const COVER_PHOTO_PATH=/(back[-_]?cover|wallpaper|wp_|tablet|screenshots?|catalog\/product|thickbox|\/product\/|\/products?\/|shopify|cdn\.shop|\/shop\/|\/store\/|\/buy\/)/i;
function bingUnescape(text){
 return String(text).replace(/&quot;/g,'"').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&#39;/g,"'").replace(/&nbsp;/g,' ').replace(/&amp;/g,'&');
}
function parseBingCovers(html){
 const rows=[],seen=new Set();
 const re=/\sm="([^"]*&quot;[^"]*)"/g;
 let match;
 while((match=re.exec(html))!==null&&rows.length<20){
  let meta;try{meta=JSON.parse(bingUnescape(match[1]))}catch{continue}
  const url=typeof meta.murl==='string'?meta.murl:'';
  if(!/^https?:\/\//i.test(url)||seen.has(url))continue;
  seen.add(url);
  rows.push({url,https:/^https:\/\//i.test(url)?1:0,thumb:/^https?:\/\//i.test(meta.turl||'')?meta.turl:url,title:typeof meta.t==='string'?meta.t.slice(0,120):'',pageUrl:typeof meta.purl==='string'?meta.purl.slice(0,600):''});
 }
 const blocked=/(baidu\.com|zhihu\.com|weibo\.com|pinterest\.|alicdn\.com|taobao\.com|jd\.com)/i;
 const lowq=/(thumb|avatar|icon|logo|sprite|banner-small)/i;
 const ok=rows.filter(r=>!blocked.test(r.url)&&!lowq.test(r.url)&&/\.(jpe?g|png|webp)(\?|$)/i.test(r.url));
 return (ok.length?ok:rows).sort((a,b)=>b.https-a.https);
}
async function offlineCoverSearch(query,kind,page,filter,platform){
 const q=String(query||'').trim();
 const plat=['steam','epic'].includes(platform)?platform:'ns';
 const suffixes=plat==='steam'?['steam store cover art','steam capsule cover','steam game cover']
  :plat==='epic'?['epic games store cover art','epic games cover','epic store capsule']
  :kind==='cart'?['nintendo switch cartridge label sticker scan -unboxing -case -"product photo"','nintendo switch cartridge label scan']
  :['nintendo switch box art cover flat -unboxing -case -cartridge -"in hand" -"product photo"','nintendo switch box art','nintendo switch cover art'];
 const sites=plat==='steam'?['steamgriddb.com','store.steampowered.com','steamdb.info']
  :plat==='epic'?['store.epicgames.com','epicgames.com']
  :['mobygames.com','nintendolife.com','gamefaqs.gamespot.com','igdb.com','nintendo.com','vgchartz.com','thegamesdb.net','pricecharting.com'];
 const specs=[...new Set([...suffixes.map(s=>q+' '+s),...sites.map(site=>q+' box art site:'+site)])];
 const urlOf=text=>'https://www.bing.com/images/async?q='+encodeURIComponent(text)+'&first='+page*20+'&count=20&mmasync=1&qft=+filterui:imagesize-large'+(plat==='ns'?'+filterui:aspect-tall':'');
 const pages=await Promise.all(specs.map(s=>shellFetchText(urlOf(s)).catch(()=>'')));
 const seen=new Set();const rows=[];
 for(const html of pages)for(const r of parseBingCovers(html))if(!seen.has(r.url)){seen.add(r.url);rows.push(r)}
 const noShop=rows.filter(r=>!COVER_PHOTO.test(r.url)&&!COVER_PHOTO.test(r.pageUrl));
 const clean=noShop.filter(r=>!COVER_PHOTO_PATH.test(r.url)&&!COVER_PHOTO_PATH.test(r.pageUrl));
 let results;
 if(filter==='strict')results=clean.filter(r=>COVER_ALLOW.test(r.url)||COVER_ALLOW.test(r.pageUrl));
 else if(filter==='off')results=rows;
 else results=noShop;
 if(!results.length&&filter==='strict')results=clean;
 return results.slice(0,12).map(r=>({url:r.url,thumb:r.thumb,title:r.title}));
}
/* 离线找封面：与在线版一致，优先官方封面（NS 随包目录图 / Steam 官方库 2x、横幅、胶囊图） */
async function offlineOfficialCovers(rel,platform,appid){
 const out=[];
 try{
  if(platform==='steam'&&appid){
   const base='https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/'+appid+'/';
   out.push({url:base+'library_600x900_2x.jpg',thumb:base+'library_600x900_2x.jpg',title:'官方库封面 2x'});
   out.push({url:base+'library_600x900.jpg',thumb:base+'library_600x900.jpg',title:'官方库封面'});
   try{
    const raw=await shellFetchText('https://store.steampowered.com/api/appdetails?appids='+encodeURIComponent(appid)+'&l=english&cc=us');
    const j=JSON.parse(raw);const dd=j&&j[appid]&&j[appid].data;
    if(dd&&dd.header_image)out.push({url:dd.header_image,thumb:dd.header_image,title:'官方横幅'});
    if(dd&&dd.capsule_image)out.push({url:dd.capsule_image,thumb:dd.capsule_image,title:'官方胶囊图'});
   }catch{}
  }else if(rel){
   const region=el('market')?el('market').value:'';
   const art=faceArt(rel,region);
   const path=art&&(art.original||art.fan);
   if(path){const url='library/'+path;out.push({url,thumb:url,title:'官方封面'})}
  }
 }catch{}
 return out;
}
window.__cvOfflineCoverSearch=offlineCoverSearch;
function bindCoverSearch(btnId,resultsId,inputId,kind,moreId){
 let page=0;
 const more=el(moreId);more.hidden=true;more.onclick=()=>{page++;load(false)};
 const load=async(reset)=>{
  const q=(el('saveGame').textContent||'').trim();const box=el(resultsId);
  if(!q){el('saveError').textContent='先选择游戏再搜索';return}
  const online=VaultLibrary.online();
  const bridge=!!window.HarmonyShell&&typeof window.HarmonyShell.fetchText==='function';
  if(!online&&!bridge){el('saveError').textContent='当前环境无法自动找封面，请连接服务器或手动填写图片 URL';box.hidden=true;return}
  if(reset)page=0;
  box.hidden=false;if(reset)box.textContent='正在搜索…';
  try{
   const filter='strict';
   const platform=editingPlatform==='Steam'?'steam':editingPlatform==='Epic'?'epic':'ns';
   const relSel=catalog.get(el('edition').value);const appid=(relSel&&relSel.custom&&relSel.custom.appid)||'';
   let d;
   if(online){
    const r=await fetch('/api/cover-search?q='+encodeURIComponent(q)+'&kind='+kind+'&page='+page+'&filter='+filter+'&release='+encodeURIComponent(el('edition').value||'')+'&appid='+encodeURIComponent(appid)+'&platform='+platform,{credentials:'same-origin'});
    d=await r.json();if(!r.ok)throw Error(d.error||'搜索失败');
   }else{
    const official=await offlineOfficialCovers(relSel,platform,appid);
    const found=await offlineCoverSearch(q,kind,page,filter,platform);
    const seen=new Set(official.map(x=>x.url));
    d={results:[...official,...found.filter(x=>!seen.has(x.url))]};
   }
   if(reset)box.replaceChildren();
   more.hidden=!d.results.length;
   if(!d.results.length){if(reset)box.textContent='没有搜到候选图';return}
   for(const x of d.results){
    if([...box.querySelectorAll('img')].some(i=>i.dataset.url===x.url))continue;
    const b=document.createElement('button');b.type='button';b.className='cover-result';
    const img=new Image();img.alt='';img.dataset.url=x.url;
    img.onerror=()=>{if(img.dataset.f||img.src.startsWith('data:')){b.remove()}else{img.dataset.f='1';img.src=x.url}};
    if(online){img.loading='lazy';img.src=x.thumb||x.url}
    else{
     /* 离线：图源站有防盗链，直连 <img> 多半失败；经桥拉取转 dataURL 后再显示 */
     (async()=>{
      let data='';
      try{data=await shellFetchImage(x.thumb||x.url)}catch{}
      if(!data){try{data=await shellFetchImage(x.url)}catch{}}
      if(data)img.src=data;else b.remove();
     })();
    }
    b.append(img);b.onclick=async()=>{
     if(!online){
      el('saveError').textContent='正在缓存图片…';
      let data='';
      try{data=await shellFetchImage(x.url)}catch{}
      if(!data&&x.thumb){try{data=await shellFetchImage(x.thumb)}catch{}}
      if(!data){el('saveError').textContent='这张图无法访问，换一张试试';return}
      try{window.VaultAssetCache&&window.VaultAssetCache.put(imgProxy(x.url),data)}catch{}
      el(inputId).value=x.url;cropDrafts[inputId]=null;syncArtPreviews();box.hidden=true;more.hidden=true;el('saveError').textContent='已选择图片（离线已缓存）';
      openCropEditor(inputId,editingSteam?'auto':'3 / 4',editingSteam);
      return;
     }
     const probe=(u)=>new Promise((ok)=>{const im=new Image();im.onload=()=>ok(true);im.onerror=()=>ok(false);im.src=u});
     const probeAny=async(u)=> (u && (await probe(u) || await probe(artPreviewUrl(u)))) ? u : '';
     el('saveError').textContent='正在加载图片…';
     let use=await probeAny(x.url);
     if(!use&&x.thumb)use=await probeAny(x.thumb);
     if(!use){el('saveError').textContent='这张图无法访问，换一张试试';return}
     el(inputId).value=use;cropDrafts[inputId]=null;syncArtPreviews();box.hidden=true;more.hidden=true;el('saveError').textContent='已选择图片';
     openCropEditor(inputId,editingSteam?'auto':'3 / 4',editingSteam)};
    box.append(b);
   }
  }catch(e){if(reset)box.textContent=String(e.message||e)}
 };
 el(btnId).onclick=()=>load(true);
}
bindCoverSearch('coverSearchBox','boxResults','boxImage','box','moreBox');
function syncFanPreview(){const m=el('fanMedia'),img=el('fanPreview'),input=el('fanImage');if(!m||!input)return;const v=input.value.trim();m.hidden=!v;if(v&&img)img.src=artPreviewUrl(v)}
{
 const input=el('fanImage');
 if(input){
  input.addEventListener('input',()=>syncFanPreview());
  const up=el('uploadFan'),file=el('fanFile');
  if(up)up.onclick=()=>file.click();
  if(file)file.onchange=async()=>{const f=file.files[0];if(!f)return;try{
   if(!VaultLibrary.online()){input.value=await fileToDataURL(f);el('saveError').textContent='已使用本机图片'}
   else{const fd=new FormData();fd.append('file',f);const r=await fetch('/api/upload',{method:'POST',body:fd,credentials:'same-origin'});const d=await r.json();if(!r.ok)throw Error(d.error||'上传失败');input.value=d.urls[0];el('saveError').textContent='已上传'}
  }catch(e){el('saveError').textContent=String(e.message||e)}finally{file.value='';syncFanPreview()}};
 }
}

el('cropBox').onclick=()=>{if(!el('boxImage').value.trim()){el('saveError').textContent='先上传或选择盒子图，再裁剪';el('boxFile').click();return}openCropEditor('boxImage',editingSteam?'auto':'3 / 4',editingSteam)};

window.showRelease=(release,region)=>{if(catalog.has(release))openDetail(makeCard(release,region))};
/* dataURL → Blob：CSP connect-src 不含 data:（fetch(dataURL) 会被拦），手动 base64 解码 */
function dataUrlBlob(v){
 const m=/^data:(image\/[a-z0-9.+-]+);base64,([\s\S]+)$/i.exec(String(v||''));
 if(!m)return null;
 try{
  const bin=atob(m[2]);
  const bytes=new Uint8Array(bin.length);
  for(let i=0;i<bin.length;i++)bytes[i]=bin.charCodeAt(i);
  return new Blob([bytes],{type:m[1]});
 }catch{return null}
}
async function imageCoverData(url){
 if(!url)return '';
 let blob;
 if(/^data:/.test(url)){blob=dataUrlBlob(url);if(!blob)throw Error('cover')}
 else if(/^https?:/i.test(url)&&!VaultLibrary.online()&&window.HarmonyShell&&typeof window.HarmonyShell.fetchImage==='function'){blob=await(await shellFetchImage(url)).blob()}
 else{const src=/^https?:/i.test(url)?(imgProxy(url)):url;const r=await fetch(src,{credentials:'same-origin'});if(!r.ok)throw Error('cover');blob=await r.blob()}
 const bmp=await createImageBitmap(blob);
 const c=document.createElement('canvas');c.width=576;c.height=718;const x=c.getContext('2d');
 const s=Math.max(c.width/bmp.width,c.height/bmp.height),w=bmp.width*s,h=bmp.height*s;
 x.drawImage(bmp,(c.width-w)/2,(c.height-h)/2,w,h);
 return c.toDataURL('image/jpeg',.9).split(',')[1];
}
window.addWishFromCalendar=async(payload)=>{
 const title=payload?.title||'';
 const n=String(title).normalize('NFKC').toLowerCase().trim();
 const rel=releases.find(r=>[r.english,r.name,...Object.values(r.titles||{})].filter(Boolean).some(x=>String(x).normalize('NFKC').toLowerCase().trim()===n));
 if(rel){
  const region=rel.dates?.USA?'USA':Object.keys(rel.dates||{})[0]||'JPN';
  editRecord(makeCard(rel.id,region),true);return true;
 }
 const gen=Number(payload?.gen)===2?2:1;
 let cover='';try{cover=await imageCoverData(payload?.cover||'')}catch{}
 const release=customRelease('custom-'+crypto.randomUUID(),gen,{name:title,cover:cover||undefined,platform:payload?.platform==='steam'?'Steam':('NS'+gen)});
 catalog.set(release.id,release);
 editRecord(makeCard(release.id),true);
 return true;
};
el('calendar').title=t('发售时间线');
document.querySelectorAll('[data-close]').forEach(b=>{
 b.setAttribute('aria-label',t('关闭'));b.onclick=()=>b.closest('dialog').close();
});
el('removeNo').onclick=()=>el('removeForm').close();el('cancelSave').onclick=()=>el('saveForm').close();
let pendingEntryLink=null,activeEntryLink=null;
window.receiveEntryLink=raw=>{
 let url;try{url=new URL(raw)}catch{return}
 if(url.protocol==='nsvault:' && url.host==='sync' && url.pathname==='/pair'){
  const code=url.searchParams.get('code')||'',address=url.searchParams.get('address')||'';
  if(!/^[A-Z2-7]{10}-[0-9]{6}$/.test(code) || address.length>64)return;
  if(document.querySelector('dialog[open]:not(#options)')){notice(t('请先关闭当前窗口'));return}
  if(!el('options').open)openPreferences();
  el('deviceSync').dispatchEvent(new CustomEvent('vault-pair-invitation',{detail:{code,address}}));return;
 }
 if(url.protocol!=='nsvault:'||url.host!=='collection' ||url.pathname!=='/add')return;
 const fields=url.searchParams;
 if(['game','gen','region'].some(key=>fields.getAll(key).length!==1))return;
 const release=fields.get('game')+'.'+fields.get('gen'),region=fields.get('region');
 if(!catalog.has(release)||!Object.hasOwn(regions,region))return;
 const key=release+'-'+region;
 if(el('saveForm').open){
  if(key!==activeEntryLink)pendingEntryLink=raw;
  return;
 }
 activeEntryLink=key;editRecord(makeCard(release,region),false);
};
el('saveForm').addEventListener('close',()=>{
 activeEntryLink=null;
 const next=pendingEntryLink;pendingEntryLink=null;
 if(next)window.receiveEntryLink(next);
});
function showSort(){
 const rows=Object.entries(sortKeys).map(([key,label])=>{
  const row=document.createElement('div');
  const defSign=(key==='added'||key==='purchased')?-1:1;
  for(const [text,sign] of [[t(label),defSign],['↑',1],['↓',-1]]){
   const b=textButton(text,()=>{
    sort=key;dir=sign;localStorage.setItem('sort-key',key);localStorage.setItem('sort-dir',String(sign));localStorage.setItem('sort-dir-explicit','1');
    syncLibrary();el('ordering').close();render();
   });
   b.classList.toggle('on',key===sort&&(text===t(label)||dir===sign));
   b.setAttribute('aria-label',t(label)+' '+t(sign===1?'升序':'降序'));row.append(b);
  }
  return row;
 });
 el('sortChoices').replaceChildren(...rows);el('ordering').showModal();
}
el('sortBtn').innerHTML=t('排序')+icon('sort');el('sortBtn').onclick=showSort;
const viewBtn=document.createElement('button');
viewBtn.type='button';viewBtn.id='viewBtn';viewBtn.className='icon';viewBtn.setAttribute('aria-label',t('列表视图'));
viewBtn.innerHTML=icon('view');
function showViewSheet(){
  const box=el('viewChoices');box.replaceChildren();
  for(const size of viewSizes){
    const o=document.createElement('button');o.type='button';
    o.className='view-option'+(size===viewSize?' on':'');
    o.innerHTML='<span class="demo demo-'+size+'">'+'<i></i>'.repeat(size==='small'?4:2)+'</span>';
    const label=document.createElement('span');label.textContent=t(viewLabels[size]);o.append(label);
    o.setAttribute('aria-pressed',String(size===viewSize));
    o.onclick=()=>{viewSize=size;localStorage.setItem('vault-view-size',size);el('viewSheet').close();render()};
    box.append(o);
  }
  el('viewSheet').querySelector('[data-close]').onclick=()=>el('viewSheet').close();
  el('viewSheet').showModal();
}
viewBtn.onclick=showViewSheet;
const languages = {'zh-Hans':'简体中文','zh-Hant':'繁體中文',en:'English',ja:'日本語',ko:'한국어'};
el('currentLanguage').textContent=languages[language];
function showPreferences(languagePage=false) {
 el('prefsHome').hidden=languagePage;
 el('languagePage').hidden=!languagePage;
 el('prefsBack').hidden=!languagePage;
 el('prefsTitle').textContent=t(languagePage?'语言':'设置');
}
function openPreferences(){
 showPreferences();
 el('options').showModal();
 el('prefsTitle').focus();
}
function backToPreferences(){
 showPreferences();
 el('chooseLanguage').focus();
}
if(el('coverModeBtn'))el('coverModeBtn').onclick=()=>el('hdrCoverMode').click();

/* ---------------- 3D 预览背景自定义 ---------------- */
const STAGE_BG_KEY='vault-stage-bg';
function setStageBg(v){
 const targets=[document.getElementById('model'),...document.querySelectorAll('.stage')].filter(Boolean);
 for(const t of targets){
  t.style.backgroundImage='';
  t.style.backgroundSize='';
  t.style.backgroundPosition='';
  let img=t.querySelector(':scope > .stage-bg-img');
  if(!img){
   img=document.createElement('img');
   img.className='stage-bg-img';
   img.alt='';
   img.setAttribute('aria-hidden','true');
   t.insertBefore(img,t.firstChild);
  }
  if(v){
   img.style.display='';
   img.onerror=()=>{img.style.display='none'};
   img.src=v;
  }else{
   img.onerror=null;
   img.removeAttribute('src');
   img.style.display='none';
  }
 }
}
function applyStageBg(){
 const v=localStorage.getItem(STAGE_BG_KEY)||'';
 const st=el('stageBgState');
 if(!v){setStageBg('');if(st)st.textContent='默认';return}
 const probe=new Image();
 probe.onload=()=>{
  setStageBg(v);
  if(st)st.textContent=v.startsWith('data:')?'自定义图片':'自定义链接';
 };
 probe.onerror=()=>{
  setStageBg('');
  if(st)st.textContent='自定义背景加载失败，已用默认';
 };
 probe.src=v;
}
function openStageBgDialog(){
 const dlg=document.createElement('dialog');dlg.className='sheet stage-bg-dialog';
 dlg.innerHTML='<div class="section"><h2>3D 预览背景</h2><button type="button" class="icon" data-close aria-label="关闭">×</button></div>'
  +'<label>图片链接<input id="stageBgUrl" placeholder="https://… 或 /uploads/…"></label>'
  +'<div class="actions"><button type="button" class="action-chip" id="stageBgPick">上传图片</button><span></span><button type="button" class="action-chip" id="stageBgReset">恢复默认</button><button type="button" class="action-chip" id="stageBgSave">保存</button></div>'
  +'<p id="stageBgError" hidden></p><input type="file" id="stageBgFile" accept="image/*" hidden>';
 const file=dlg.querySelector('#stageBgFile'),url=dlg.querySelector('#stageBgUrl');
 url.value=localStorage.getItem(STAGE_BG_KEY)||'';
 dlg.querySelector('#stageBgPick').onclick=()=>file.click();
 file.onchange=async()=>{const f=file.files[0];if(!f)return;try{const data=await fileToDataURL(f);url.value=data;el('saveError')?.textContent}catch(e){url.value=''}};
 dlg.querySelector('#stageBgReset').onclick=()=>{localStorage.removeItem(STAGE_BG_KEY);applyStageBg();dlg.close();dlg.remove()};
 dlg.querySelector('#stageBgSave').onclick=()=>{
  const v=url.value.trim();
  if(!v){localStorage.removeItem(STAGE_BG_KEY);applyStageBg();dlg.close();dlg.remove();return}
  const probe=new Image();
  probe.onload=()=>{localStorage.setItem(STAGE_BG_KEY,v);applyStageBg();dlg.close();dlg.remove()};
  probe.onerror=()=>{const err=dlg.querySelector('#stageBgError');if(err){err.hidden=false;err.textContent='图片加载失败，请检查链接或重新上传'}};
  probe.src=v;
 };
 dlg.querySelector('[data-close]').onclick=()=>{dlg.close();dlg.remove()};
 dlg.addEventListener('close',()=>dlg.remove());
 document.body.append(dlg);dlg.showModal();
}
if(el('stageBg'))el('stageBg').onclick=openStageBgDialog;
el('settingsBtn').onclick=openPreferences;
const gitRepoBtn=el('gitRepo');
if(gitRepoBtn)gitRepoBtn.onclick=()=>openExternalUrl('https://github.com/LiangGeQAQ/PlayArchive');
if(el('detailBanner'))el('detailBanner').onclick=()=>{const on=localStorage.getItem('vault-banner')!=='false';localStorage.setItem('vault-banner',String(!on));el('detailBanner').setAttribute('aria-pressed',String(!on));resetShelfFaces();if(state.detail){const dc=cardBy(state.detail);if(dc)openDetail(dc,false,true)}el('calendar').contentWindow?.refreshCovers?.()};
el('brandHome').onclick=()=>{
 const home=state.tab==='shelf'&&!state.search&&!state.detail;
 if(state.detail)closeDetail();
 state.tab='shelf';state.search=false;render();el('pages').scrollTop=0;
 if(home)openPreferences();
};
el('chooseLanguage').onclick=()=>{
 showPreferences(true);
 el('languageChoices').querySelector('[aria-pressed=true]').focus();
};
el('prefsBack').onclick=backToPreferences;
el('options').addEventListener('cancel',event=>{
 if(!el('languagePage').hidden){event.preventDefault();backToPreferences()}
});
for(const [code,name] of Object.entries(languages)){
 const option=textButton(name,()=>{
  if(code===language){backToPreferences();return}
  localStorage.setItem('vault-language',code);
  sessionStorage.setItem('reopen-preferences','1');
  location.reload();
 });
 option.className='prefs-row language-choice';
 option.lang=code;
 option.setAttribute('aria-pressed',String(code===language));
 if(code===language)option.insertAdjacentHTML('beforeend',icon('check'));
 el('languageChoices').append(option);
}
if(sessionStorage.getItem('reopen-preferences')){
 sessionStorage.removeItem('reopen-preferences');
 openPreferences();
}
el('sounds').checked=localStorage.getItem('vault-sounds')==='true';
function syncCoverModeButtons(){
 const label=t(crop?'封面：平铺':'封面：蒙层');
 for(const id of ['hdrCoverMode','detailCoverMode']){const b=el(id);if(!b)continue;b.setAttribute('aria-pressed',String(crop));b.title=label;b.setAttribute('aria-label',label)}
 if(el('coverMode'))el('coverMode').textContent=t(crop?'平铺':'蒙层');
}
function applyCoverMode(next){
 crop=!!next;localStorage.setItem('vault-cover-layout',crop?'crop':'overlay');
 syncCoverModeButtons();shelfFan=null;indexCards=null;render();
 if(state.detail){const dc=cardBy(state.detail);if(dc)openDetail(dc,false,true)}
 el('calendar').contentWindow?.refreshCovers?.();
}
function toggleCoverMode(){applyCoverMode(!crop)}
syncCoverModeButtons();
if(el('hdrCoverMode'))el('hdrCoverMode').onclick=toggleCoverMode;
if(el('detailCoverMode'))el('detailCoverMode').onclick=toggleCoverMode;
if(el('layoutSwap'))el('layoutSwap').onclick=()=>{layoutSwap=!layoutSwap;localStorage.setItem('cv-layout-swap',layoutSwap?'1':'0');applyLayout()};
if(el('coverLayout'))el('coverLayout').onclick=toggleCoverMode;
el('customSounds').hidden=!el('sounds').checked;
el('sounds').onchange=e=>{
 localStorage.setItem('vault-sounds',e.target.checked);el('customSounds').hidden=!e.target.checked;
 if(!e.target.checked)for(const sound of sounds.values())sound.pause();
};
for(const item of el('customSounds').querySelectorAll('[data-sound]'))item.onclick=()=>VaultLibrary.chooseSound(item.dataset.sound);
window.soundChanged=()=>{for(const sound of sounds.values())sound.pause();sounds.clear()};
el('resetSound').onclick=()=>{VaultLibrary.resetSounds();soundChanged()};
const systemDark=matchMedia('(prefers-color-scheme:dark)');
let theme=localStorage.getItem('vault-theme')||'system';
const themeChoices=document.querySelectorAll('#options [data-theme]');
function setTheme(){
 const dark=theme==='dark'||(theme==='system'&&(VaultLibrary.systemDark?.()??systemDark.matches));
 VaultLibrary.setAppearance?.(dark);document.documentElement.classList.toggle('dark',dark);el('calendar').contentDocument?.documentElement.classList.toggle('dark',dark);
 for(const button of themeChoices)button.setAttribute('aria-pressed',String(button.dataset.theme===theme));
}
for(const button of themeChoices)button.onclick=()=>{
 theme=button.dataset.theme;localStorage.setItem('vault-theme',theme);setTheme();
};
window.refreshAppearance=setTheme;
systemDark.addEventListener('change',setTheme);el('calendar').addEventListener('load',setTheme);setTheme();
function notice(text,accept){
 el('noticeText').textContent=text;
 el('noticeCancel').hidden=!accept;el('noticeCancel').onclick=()=>el('notice').close();
 el('noticeOK').textContent=t(accept?'合并导入':'关闭');
 el('noticeOK').onclick=()=>{el('notice').close();accept?.()};
 if(!el('notice').open)el('notice').showModal();
}
window.backupNotice=msg=>notice(t(msg));
el('exportBtn').onclick=()=>{try{VaultLibrary.exportFile(JSON.stringify(exportBackup(records),null,2))}catch(e){backupNotice(e.message)}};
el('importBtn').onclick=()=>VaultLibrary.importFile();
const passwordBtn=el('passwordBtn');
if(passwordBtn){
 passwordBtn.hidden=!VaultLibrary.online();
 passwordBtn.onclick=()=>{el('passwordError').textContent='';el('newPassword').value='';el('newPassword2').value='';el('passwordDialog').showModal();el('newPassword').focus()};
 el('savePassword').onclick=async()=>{
  const p=el('newPassword').value;
  if(!p){el('passwordError').textContent=t('请输入新密码');return}
  if(p!==el('newPassword2').value){el('passwordError').textContent=t('两次输入不一致');return}
  el('savePassword').disabled=true;
  try{
   const r=await fetch('/api/password',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password:p}),credentials:'same-origin'});
   const d=await r.json().catch(()=>({}));
   if(!r.ok)throw Error(d.error||t('保存失败，请稍后重试'));
   el('passwordDialog').close();notice(t('密码已更新'));
  }catch(e){el('passwordError').textContent=String(e.message||e)}
  finally{el('savePassword').disabled=false}
 };
}
window.receiveBackup=text=>{
 try{
  const merged=mergeBackup(records,importBackup(JSON.parse(text),catalog));
  if(!merged.added){backupNotice(t('新增记录')+' · 0');return}
  notice(t('合并导入')+'？ '+t('新增记录')+' · '+merged.added,()=>{if(persist(merged.records))render()});
 }catch{backupNotice('文件中有无法识别的收藏记录，请检查备份文件。')}
};
window.vaultBack=()=>{
 if(dismissAlbumLayer())return true;
 const customForm=document.querySelector('.custom-card-form[open]');if(customForm){customForm.close();return true}
 if(closeDetailMenu(true))return true;
 if(dismissChoices())return true;
 if(el('notice').open){el('notice').close();return true}
 if(el('options').open&&!el('languagePage').hidden){backToPreferences();return true}
  for(const id of ['updatePrompt','removeForm','fanPreview','saveForm','directory','ordering','options','passwordDialog'])if(el(id).open){el(id).close();return true}
 if(state.detail||state.search){history.back();return true}
 if(state.tab==='timeline'&&el('calendar').contentWindow.calendarBack?.())return true;
 if(state.tab!=='shelf'){state.tab='shelf';render();return true}return false;
};

function layout(){
 const next=innerWidth>=720 || (innerWidth>=480 && innerWidth>innerHeight);
 wide=next;
}
window.addEventListener('resize',layout);
el('items').addEventListener('scroll',onShelfScroll,{passive:true});
el('pages').addEventListener('scroll',onShelfScroll,{passive:true});
applyLayout();
try{const savedTab=sessionStorage.getItem('cv-ui-tab');if(savedTab&&['shelf','wish','expenses','timeline'].includes(savedTab))state.tab=savedTab}catch{}
render();layout();applyStageBg();
initExpenseSyncUi();
try{const dm=location.hash.match(/^#card-(.+)$/);if(dm){const dc=cards.find(x=>x.id===decodeURIComponent(dm[1]));if(dc)openDetail(dc,false)}}catch{}


/* ================= 发售详情页（Phase 3） ================= */
const REGION_PRIORITY_KEYS = { ns: 'cv-region-priority-ns', steam: 'cv-region-priority-steam' };
function regionPriority(platform) {
  const isSteam = platform === 'Steam';
  const key = isSteam ? REGION_PRIORITY_KEYS.steam : REGION_PRIORITY_KEYS.ns;
  const valid = isSteam ? accountRegions : regions;
  try {
    const arr = JSON.parse(localStorage.getItem(key) || 'null');
    if (Array.isArray(arr)) {
      const out = [...new Set(arr.filter((r) => typeof r === 'string' && valid[r]))].slice(0, 3);
      if (out.length) return out;
    }
  } catch { /* ignore */ }
  return ['CHN', 'HK'];
}
function saveRegionPriority(platform, list) {
  const key = platform === 'Steam' ? REGION_PRIORITY_KEYS.steam : REGION_PRIORITY_KEYS.ns;
  try { localStorage.setItem(key, JSON.stringify(list)); } catch { /* ignore */ }
}
function openExternalUrl(url) {
  if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) return;
  try {
    if (window.CVShell && typeof window.CVShell.openExternal === 'function') { window.CVShell.openExternal(url); return; }
  } catch { /* fall through */ }
  window.open(url, '_blank', 'noopener');
}
let releasePageEl = null, releasePageKey = '';
function closeReleasePage() {
  if (!releasePageEl) return;
  releasePageEl.remove();
  releasePageEl = null;
  releasePageKey = '';
  if (returnFocus && returnFocus.isConnected) returnFocus.focus({ preventScroll: true });
}
window.openReleaseDetail = (payload) => openReleaseDetail(payload);
async function openReleaseDetail(p) {
  if (!p || typeof p !== 'object') return;
  if (releasePageEl) closeReleasePage();
  const releaseId = String(p.release || '');
  let rel = releaseId ? catalog.get(releaseId) : null;
  if (!rel && (p.appid || p.title)) {
    /* 不在随包目录的官方条目：按事件平台注册自定义 release，避免 NS 被误当成 Steam */
    const stated = String(p.platform || '');
    const nsEvent = /^NS/i.test(stated);
    const gen = nsEvent && /2$/.test(stated) ? 2 : 1;
    const platformName = nsEvent ? 'NS' + gen : 'Steam';
    rel = customRelease('custom-' + crypto.randomUUID(), gen, {
      name: String(p.title || (nsEvent ? 'Nintendo 游戏' : 'Steam 游戏')),
      platform: platformName,
    });
    if (!nsEvent && p.appid) rel.custom.appid = String(p.appid);
    catalog.set(rel.id, rel);
  }
  if (!rel) return;
  const isSteam = String(p.platform || rel.platform || '') === 'Steam' || String(rel.platform || '') === 'Steam';
  const gen = isSteam ? 0 : Number(rel.gen) === 2 ? 2 : 1;
  const platform = isSteam ? 'Steam' : 'NS' + gen;
  const region = String(p.region || '');
  const date = String(p.date || '').slice(0, 10);
  const titleText = (rel.custom && rel.custom.name) || gameTitle(rel) || String(p.title || '');
  const englishText = !rel.custom && rel.english && rel.english !== titleText ? rel.english : '';
  const cardLike = makeCard(rel.id, region);
  const key = String(p.release || p.appid || titleText || '');
  returnFocus = document.activeElement;

  const wrap = document.createElement('div');
  wrap.className = 'release-page';
  wrap.setAttribute('role', 'dialog');
  wrap.setAttribute('aria-modal', 'true');
  wrap.setAttribute('aria-label', t('发售详情'));

  const head = document.createElement('div');
  head.className = 'release-head';
  const backBtn = btn('back', icon('back') + t('返回'), () => history.back());
  backBtn.setAttribute('aria-label', t('返回'));
  const h = document.createElement('h2');
  h.textContent = t('发售详情');
  head.append(backBtn, h);

  const body = document.createElement('div');
  body.className = 'release-body';

  const coverWrap = document.createElement('div');
  coverWrap.className = 'release-cover';
  const coverUrl = String(p.cover || '');
  if (coverUrl) {
    const img = document.createElement('img');
    img.alt = '';
    img.src = artPreviewUrl(coverUrl);
    img.onerror = () => { img.remove(); coverWrap.classList.add('empty'); };
    coverWrap.append(img);
  } else {
    coverWrap.classList.add('empty');
  }

  const info = document.createElement('div');
  info.className = 'release-info';
  const title = document.createElement('h1');
  title.textContent = titleText;
  info.append(title);
  if (englishText) {
    const en = document.createElement('p');
    en.className = 'release-english';
    en.textContent = englishText;
    info.append(en);
  }
  const facts = document.createElement('dl');
  facts.className = 'release-facts';
  for (const [k, v] of [
    [t('平台'), platform],
    [t('发售日'), date ? t(date) : t('暂无')],
    [t('地区'), (isSteam ? accountRegions : regions)[region] ? t((isSteam ? accountRegions : regions)[region]) : (region || '—')],
  ]) {
    const row = document.createElement('div');
    const dt = document.createElement('dt');
    const dd = document.createElement('dd');
    dt.textContent = k;
    dd.textContent = v;
    row.append(dt, dd);
    facts.append(row);
  }
  info.append(facts);

  const priceBox = document.createElement('div');
  priceBox.className = 'release-prices';
  priceBox.setAttribute('aria-label', t('地区价格'));
  info.append(priceBox);

  const actionsRow = document.createElement('div');
  actionsRow.className = 'release-actions';
  info.append(actionsRow);

  body.append(coverWrap, info);
  wrap.append(head, body);
  document.body.append(wrap);
  releasePageEl = wrap;
  releasePageKey = key;

  rebuildReleaseActions();

  function savedRecord() {
    return records.find((r) => r.id === cardLike.id) || records.find((r) => sameVersion(r, cardLike));
  }
  function rebuildReleaseActions() {
    actionsRow.replaceChildren();
    const saved = savedRecord();
    const favorite = !!(saved && saved.favorite);

    const favBtn = document.createElement('button');
    favBtn.type = 'button';
    favBtn.className = 'action-chip fav-toggle' + (favorite ? ' on' : '');
    favBtn.innerHTML = icon('star') + '<span>' + (favorite ? t('已收藏') : t('收藏')) + '</span>';
    favBtn.setAttribute('aria-pressed', String(favorite));
    favBtn.onclick = async () => {
      favBtn.disabled = true;
      await toggleFavorite(cardBy(cardLike.id) || cardLike);
      rebuildReleaseActions();
    };

    const wishBtn = document.createElement('button');
    wishBtn.type = 'button';
    wishBtn.className = 'action-chip';
    if (saved && !saved.wish) { wishBtn.textContent = t('已在藏室'); wishBtn.disabled = true; }
    else if (saved && saved.wish) { wishBtn.textContent = t('已在心愿单'); wishBtn.disabled = true; }
    else {
      wishBtn.textContent = t('加入心愿单');
      wishBtn.onclick = async () => {
        wishBtn.disabled = true;
        const entry = { id: cardLike.id, release: rel.id, region, wish: true, currency: defaultCurrency, updatedAt: Date.now() };
        if (rel.custom) { entry.custom = rel.custom; if (rel.platform) entry.platform = rel.platform; }
        const merged = await mergeLatestForSave(null, entry);
        if (!persist(merged || [...records, entry])) { wishBtn.disabled = false; return; }
        uiToast(t('已加入心愿单'));
        rebuildReleaseActions();
      };
    }

    const moveBtn = document.createElement('button');
    moveBtn.type = 'button';
    moveBtn.className = 'action-chip';
    const today = new Date();
    const todayKey = today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2, '0') + '-' + String(today.getDate()).padStart(2, '0');
    const released = !date || date <= todayKey;
    if (!released) { moveBtn.textContent = t('未发售'); moveBtn.disabled = true; }
    else if (saved && !saved.wish) { moveBtn.textContent = t('已在藏室'); moveBtn.disabled = true; }
    else {
      moveBtn.textContent = t('移入藏室');
      moveBtn.onclick = () => {
        closeReleasePage();
        history.replaceState({ screen: 'timeline' }, '', location.pathname);
        editRecord(saved ? (cardBy(saved.id) || cardLike) : cardLike, false);
      };
    }

    const siteBtn = document.createElement('button');
    siteBtn.type = 'button';
    siteBtn.className = 'action-chip';
    const siteUrl = String(p.url || '');
    if (/^https?:\/\//i.test(siteUrl)) {
      siteBtn.textContent = isSteam ? t('Steam 商店') : t('官网');
      siteBtn.onclick = () => openExternalUrl(siteUrl);
    } else {
      siteBtn.textContent = t('官网');
      siteBtn.disabled = true;
      siteBtn.classList.add('muted');
    }

    actionsRow.append(favBtn, wishBtn, moveBtn, siteBtn);
    fillReleasePrices();
  }
  async function fillReleasePrices() {
    const prio = regionPriority(platform);
    const labels = isSteam ? accountRegions : regions;
    const priceTitle = String(rel.custom ? rel.custom.name : (rel.english || rel.name || titleText));
    const appid = (rel.custom && rel.custom.appid) || p.appid || '';
    if (!VaultLibrary.online()) {
      priceBox.replaceChildren(...prio.map((r) => priceLine(labels[r] || r, null)));
      return;
    }
    priceBox.textContent = t('价格加载中…');
    try {
      const prices = await Promise.all(prio.map((r) => fetch('/api/price?name=' + encodeURIComponent(priceTitle) + '&platform=' + (isSteam ? 'steam' : 'ns') + (appid ? '&appid=' + encodeURIComponent(appid) : '') + '&region=' + encodeURIComponent(r), { credentials: 'same-origin' }).then((res) => res.json()).then((d) => d && d.price || null).catch(() => null)));
      if (!releasePageEl) return;
      priceBox.replaceChildren(...prio.map((r, i) => priceLine(labels[r] || r, prices[i])));
    } catch (err) {
      if (!releasePageEl) return;
      priceBox.replaceChildren(...prio.map((r) => priceLine(labels[r] || r, null)));
    }
  }
  function priceLine(label, price) {
    const line = document.createElement('div');
    line.className = 'release-price-line';
    const nameWrap = document.createElement('span');
    nameWrap.className = 'release-price-name';
    const name = document.createElement('span');
    name.textContent = t(label);
    nameWrap.append(name);
    if (price && typeof price.source === 'string' && price.source) {
      const src = document.createElement('em');
      src.className = 'release-price-src';
      src.textContent = price.source;
      nameWrap.append(src);
    }
    const value = document.createElement('b');
    if (price && Number(price.current) > 0) {
      value.textContent = price.currency + ' ' + Math.round(Number(price.current)).toLocaleString(language);
    } else {
      value.textContent = t('暂无');
      value.classList.add('muted');
    }
    line.append(nameWrap, value);
    return line;
  }

  releaseRefreshPrices = fillReleasePrices;

  /* 路由：返回键/系统返回先回到时间线 */
  history.pushState({ screen: 'release' }, '', '#release-' + encodeURIComponent(key));



}

let releaseRefreshPrices = null;
/* 地区价格优先级设置（需求 D） */
function openRegionPriorityDialog(platformName, onSaved) {
  const isSteamP = platformName === 'Steam';
  const valid = isSteamP ? accountRegions : regions;
  let list = regionPriority(platformName);
  const dlg = document.createElement('dialog');
  dlg.className = 'sheet region-priority-dialog';
  dlg.innerHTML = '<div class="section"><h2>' + t('地区价格优先级') + ' · ' + platformName + '</h2><button type="button" class="icon" data-close aria-label="' + t('关闭') + '">×</button></div>' +
    '<p class="note">' + t('最多选 3 个地区，顺序即发售详情页的价格展示顺序（至少保留 1 个）。') + '</p>' +
    '<div class="region-pick-list"></div><p class="region-pick-error" role="alert"></p>' +
    '<div class="actions"><button type="button" class="action-chip" data-cancel>' + t('取消') + '</button><button type="button" class="action-chip" data-save>' + t('保存') + '</button></div>';
  document.body.append(dlg);
  dlg.showModal();
  const listBox = dlg.querySelector('.region-pick-list');
  const errorBox = dlg.querySelector('.region-pick-error');
  let dragState = null;
  function draw() {
    listBox.replaceChildren();
    const all = Object.keys(valid);
    for (const code of all) {
      const row = document.createElement('div');
      row.className = 'region-pick-row' + (list.includes(code) ? ' on' : '');
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = list.includes(code);
      cb.setAttribute('aria-label', t(valid[code]));
      cb.onchange = () => {
        errorBox.textContent = '';
        if (cb.checked) {
          if (list.length >= 3) { cb.checked = false; errorBox.textContent = t('最多选择 3 个地区'); return; }
          list.push(code);
        } else {
          if (list.length <= 1) { cb.checked = true; errorBox.textContent = t('至少保留 1 个地区'); return; }
          list = list.filter((x) => x !== code);
        }
        draw();
      };
      const label = document.createElement('span');
      label.textContent = t(valid[code]);
      const order = document.createElement('b');
      order.className = 'region-order';
      order.textContent = list.includes(code) ? String(list.indexOf(code) + 1) : '';
      row.append(cb, label, order);
      if (list.includes(code)) {
        const up = document.createElement('button');
        up.type = 'button';
        up.className = 'region-move';
        up.textContent = '▲';
        up.setAttribute('aria-label', t('上移'));
        up.onclick = () => {
          const i = list.indexOf(code);
          if (i > 0) { [list[i - 1], list[i]] = [list[i], list[i - 1]]; draw(); }
        };
        const down = document.createElement('button');
        down.type = 'button';
        down.className = 'region-move';
        down.textContent = '▼';
        down.setAttribute('aria-label', t('下移'));
        down.onclick = () => {
          const i = list.indexOf(code);
          if (i >= 0 && i < list.length - 1) { [list[i + 1], list[i]] = [list[i], list[i + 1]]; draw(); }
        };
        row.append(up, down);
      }
      /* 拖拽排序：鼠标走 HTML5 dnd；触屏用指针事件（ArkWeb 触屏 dnd 不生效） */
      if (list.includes(code)) {
        row.draggable = true;
        row.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/plain', code); });
        row.addEventListener('dragover', (e) => e.preventDefault());
        row.addEventListener('drop', (e) => {
          e.preventDefault();
          const from = e.dataTransfer.getData('text/plain');
          if (!from || from === code) return;
          list = list.filter((x) => x !== from);
          list.splice(Math.max(0, list.indexOf(code)), 0, from);
          draw();
        });
        row.addEventListener('pointerdown', (e) => {
          if (e.pointerType === 'mouse') return;
          dragState = { code, x: e.clientX, y: e.clientY, active: false };
        });
        row.addEventListener('pointermove', (e) => {
          if (!dragState || dragState.code !== code) return;
          if (!dragState.active) {
            if (Math.hypot(e.clientX - dragState.x, e.clientY - dragState.y) < 10) return;
            dragState.active = true;
            row.classList.add('dragging');
          }
          e.preventDefault();
          const selectedRows = [...listBox.querySelectorAll('.region-pick-row.on')];
          let target = list.length - 1;
          for (let i = 0; i < selectedRows.length; i++) {
            const r = selectedRows[i].getBoundingClientRect();
            if (e.clientY < r.top + r.height / 2) { target = i; break; }
          }
          const from = list.indexOf(code);
          if (from < 0) return;
          const clamped = Math.max(0, Math.min(list.length - 1, target));
          if (clamped === from) return;
          const next = list.slice();
          next.splice(from, 1);
          next.splice(clamped, 0, code);
          list = next;
          draw();
        });
        const stopDrag = () => {
          if (!dragState) return;
          dragState = null;
          const d = listBox.querySelector('.region-pick-row.dragging');
          if (d) d.classList.remove('dragging');
        };
        row.addEventListener('pointerup', stopDrag);
        row.addEventListener('pointercancel', stopDrag);
      }
      listBox.append(row);
    }
  }
  draw();
  dlg.querySelector('[data-close]').onclick = () => dlg.close();
  dlg.querySelector('[data-cancel]').onclick = () => dlg.close();
  dlg.querySelector('[data-save]').onclick = () => {
    saveRegionPriority(platformName, list);
    dlg.close();
    if (typeof onSaved === 'function') onSaved();
    if (typeof releaseRefreshPrices === 'function') releaseRefreshPrices();
  };
  dlg.addEventListener('close', () => dlg.remove());
}
/* 设置页入口：地区价格优先级（NS / Steam） */
(function bindRegionPriorityEntry() {
  const host = el('prefsHome');
  if (!host || el('regionPrioritySection')) return;
  const h3 = document.createElement('h3');
  h3.id = 'regionPrioritySection';
  h3.textContent = t('地区价格优先级');
  const group = document.createElement('div');
  group.className = 'prefs-group';
  for (const name of ['NS', 'Steam']) {
    const row = document.createElement('button');
    row.type = 'button';
    row.className = 'prefs-row region-priority-row';
    const ic = document.createElement('img');
    ic.className = 'platform-row-icon';
    ic.alt = '';
    ic.src = name === 'Steam' ? 'icons/platform-steam.svg' : 'icons/platform-ns1-red.png';
    const label = document.createElement('span');
    label.textContent = name;
    const val = document.createElement('small');
    const sync = () => {
      const map = name === 'Steam' ? accountRegions : regions;
      val.textContent = regionPriority(name).map((r) => t(map[r] || r)).join(' → ');
    };
    sync();
    row.append(ic, label, val);
    row.setAttribute('aria-label', t('地区价格优先级') + ' ' + name);
    row.onclick = () => openRegionPriorityDialog(name, sync);
    group.append(row);
  }
  const anchor = el('deviceSync');
  if (anchor && anchor.parentElement === host) {
    host.insertBefore(h3, anchor);
    host.insertBefore(group, anchor);
  } else {
    host.append(h3, group);
  }
})();

import('./update.js');

import {deviceSync} from './device-sync.js';
deviceSync({host:el('deviceSync'),t,read:()=>exportBackup(records),titleFor:id=>{const r=catalog.get(id+'.1')||catalog.get(id+'.2');return r?gameTitle(r):id},
 blocked:()=>el('saveForm').open || el('removeForm').open || !!document.querySelector('.album-preview[open]'),
 apply:doc=>{
  const next=importBackup(doc,catalog);
  if(!persist(next))throw Error('storage');
  render();
  if(state.detail){const card=cardBy(state.detail);if(card)openDetail(card,false);else history.back()}
 }});

VaultLibrary.entryReady?.();
