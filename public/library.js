import {isCustomID,validCustom} from './custom-card.js';
const uuid = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;
export const currencies = ['CNY','HKD','USD','JPY','KRW'];
const markets = ['','JPN','USA','EUR','TW','HK','KOR','ASI','AUS','CHN','CHT'];
const cocoaEpoch = Date.UTC(2001,0,1);
export const physicalEditionKey = value => (value || '').normalize('NFKC').trim().replace(/\s+/gu,' ').toLowerCase();
const wishKey = item => JSON.stringify([item.release,item.region||'',physicalEditionKey(item.physicalEdition)]);
function check(ok) {
  if (!ok) throw new Error('文件中有无法识别的收藏记录，请检查备份文件。');
}
// Keep the original instant (including seconds and DST offset) when only other fields change.
const addedLocalDate = (ms) => {
  const d = new Date(ms);
  return new Date(d.getTime() - d.getTimezoneOffset()*60000).toISOString().slice(0,10);
};
export function editAddedTime(input, initial){
  const date = new Date(initial ?? NaN);
  const local = Number.isFinite(date.getTime()) ? addedLocalDate(date.getTime()) : '';
  input.value = local;
  delete input.dataset.autoTs;
  input.oninput = () => { delete input.dataset.autoTs };
  return () => {
    if (input.dataset.autoTs) {
      const ts = Number(input.dataset.autoTs);
      if (input.value === addedLocalDate(ts)) return ts;
      delete input.dataset.autoTs;
    }
    if (input.value === local) return initial ?? null;
    return input.value ? new Date(input.value + 'T00:00').getTime() : null;
  };
}
export function setAddedNow(input){
  try {
    const ts = Date.now();
    input.value = addedLocalDate(ts);
    input.dataset.autoTs = String(ts);
    return true;
  } catch { return false; }
}
export function displayAddedTime(value,language){
  if (value == null) return '';
  const d = new Date(value);
  const midnight = d.getHours() === 0 && d.getMinutes() === 0;
  return d.toLocaleString(language, midnight ? {dateStyle:'medium'} : {dateStyle:'medium',timeStyle:'short'});
}
export function money(value, currency) {
  if (!currencies.includes(currency)) throw new Error('请选择币种');
  if (value === '') return null;
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(value) || (['JPY','KRW'].includes(currency) && !Number.isInteger(Number(value)))) throw new Error('请输入有效金额');
  return currency+' '+Number(value);
}
function amount(value,fallback) {
  if (!value) return {cents:0,currency:fallback};
  const [currency,n] = value.split(' ');
  money(n,currency);
  return {currency,cents:Math.round(Number(n)*100)};
}
export function exportBackup(records) {
  const rows=[], wishes=[];
  for (const entry of records) {
    const sep=entry.release.lastIndexOf('.');
    const base={id:entry.id,game:entry.release.slice(0,sep),gen:Number(entry.release.slice(sep+1))};
    if(entry.custom)base.custom=entry.custom;
    if(entry.region==='CHT')base.catalogMarket='CHT';
    else if(entry.region)base.region=entry.region;
    if(entry.printedCode)base.printedCode=entry.printedCode;
    if(entry.physicalEdition?.trim())base.physicalEdition=entry.physicalEdition.trim();
    if(entry.links?.length)base.links=entry.links;
    if(entry.tags?.length)base.tags=entry.tags;
    if(entry.parentId)base.parentId=entry.parentId;
    if(entry.dlcKind)base.dlcKind=entry.dlcKind;
    if(entry.msrp)base.msrpPrice=amount(entry.msrp);
    if(entry.wish){
      /* 目标价已下线：心愿单只保留币种，导出不再带 targetCents */
      wishes.push({...base,currency:entry.currency||'CNY'});
    }else{
      rows.push({...base,...amount(entry.paid,entry.currency||'CNY'),paidUnrecorded:!entry.paid,
        printedCode:entry.printedCode||null,collected:entry.collected===false?false:undefined,
        addedAt:entry.addedAt==null?null:(entry.addedAt-cocoaEpoch)/1000,
        note:entry.note||'',source:entry.source||'',acquired:entry.acquired||''});
    }
  }
  const hasEdition=rows.some(r=>r.physicalEdition)||wishes.some(r=>r.physicalEdition);
  return {version:records.some(r=>r.parentId||r.dlcKind)?7:(records.some(r=>r.custom)?6:hasEdition?5:3),rows,wishes};
}
export function importBackup(doc,catalog){
  check(doc&&[1,2,3,4,5,6,7].includes(doc.version)&&Array.isArray(doc.rows)&&(doc.version<3||Array.isArray(doc.wishes)));
  const ids=new Set(),wishVersions=new Set();
  const aliases=new Map();
  for(const release of catalog.values()) for(const old of release.legacyIDs||[]) aliases.set(old,release.game);
  function readMoney(cents,currency){
    check(Number.isSafeInteger(cents)&&cents>=0&&cents<=999999999&&currencies.includes(currency));
    return money(String(cents/100),currency);
  }
  function convert(value,wish){
    check(value && uuid.test(value.id) && typeof value.game==='string' && [1,2].includes(value.gen));
    let game=aliases.get(value.game)||value.game;
    if(!wish&&game==='g-a000c07708943d1c'&&value.gen===1&&/^LA-H-A724A-JPN[0-9]?$/i.test(value.printedCode||''))game='g-4a15a008974b83ca';
    const id=value.id.toUpperCase(),release=game+'.'+value.gen,region=value.region??(value.catalogMarket==='CHT'?'CHT':'');
    check(!ids.has(id)&&markets.includes(region));
    check(isCustomID(game)?validCustom(value.custom):catalog.has(release)&&value.custom==null);ids.add(id);
    const currency=value.currency??'CNY';check(currencies.includes(currency));
    const record={id,release,region,wish,currency};
    if(value.custom)record.custom=value.custom;
    if(value.parentId!=null){check(typeof value.parentId==='string'&&value.parentId.length<=64);record.parentId=value.parentId}
    if(value.dlcKind!=null){check(['dlc','pass','ost','upgrade'].includes(value.dlcKind));record.dlcKind=value.dlcKind}
    if(value.collected===false)record.collected=false;
    check(value.physicalEdition==null||typeof value.physicalEdition==='string');
    if(value.physicalEdition?.trim())record.physicalEdition=value.physicalEdition.trim();
    if(value.links!=null){
      check(Array.isArray(value.links)&&value.links.length<=50);
      const links=value.links.map(l=>{
        check(l&&typeof l==='object'&&!Array.isArray(l)&&typeof l.url==='string'
          &&/^https?:\/\//i.test(l.url)&&l.url.length<=1000
          &&typeof l.label==='string'&&l.label.length<=100);
        return {label:l.label.trim(),url:l.url};
      });
      if(links.length)record.links=links;
    }
    if(value.tags!=null){
      check(Array.isArray(value.tags)&&value.tags.length<=50);
      const tags=[...new Set(value.tags.map(s=>{
        check(typeof s==='string'&&s.trim().length<=50);
        return s.trim();
      }).filter(Boolean))];
      if(tags.length)record.tags=tags;
    }
    if(value.msrpPrice!=null){
      check(value.msrpPrice&&typeof value.msrpPrice==='object');
      record.msrp=readMoney(value.msrpPrice.cents,value.msrpPrice.currency);
    }
    if(wish){
      if(value.printedCode){check(typeof value.printedCode==='string');record.printedCode=value.printedCode}
      check(!wishVersions.has(wishKey(record)));wishVersions.add(wishKey(record));
    }else{
      record.paid=readMoney(value.cents,currency);
      if(value.paidUnrecorded===true&&value.cents===0) record.paid=null;
      for(const key of ['acquired','source','note','printedCode']){
        check(value[key]==null||typeof value[key]==='string');record[key]=value[key]||'';
      }
      if(value.addedAt!=null){check(Number.isFinite(value.addedAt));record.addedAt=cocoaEpoch+1000*value.addedAt}
    }
    return record;
  }
  return [...doc.rows.map(r=>convert(r,false)),...(doc.version<3?[]:doc.wishes.map(r=>convert(r,true)))];
}
export function mergeBackup(current,incoming){
  const owned=new Set(current.filter(r=>!r.wish).map(r=>r.id));
  const copies=incoming.filter(r=>!r.wish&&!owned.has(r.id));
  copies.forEach(r=>owned.add(r.id));
  const retained=current.filter(r=>!r.wish||!owned.has(r.id));
  const ids=new Set(retained.map(r=>r.id)), versions=new Set(retained.filter(r=>r.wish).map(wishKey));
  const wishes=incoming.filter(r=>r.wish&&!owned.has(r.id)&&!ids.has(r.id)&&!versions.has(wishKey(r)));
  return {records:[...retained,...copies,...wishes],added:copies.length+wishes.length};
}
