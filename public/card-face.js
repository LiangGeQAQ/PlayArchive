// Geometry in the Mac card template's 672 × 992 coordinate space.
const images=new Map();
function load(url){
 let ready=images.get(url);
 if(ready)images.delete(url);
 else{
  const image=new Image();image.decoding='async';image.src=url;
  /* 网络图片可能永久挂起（跨域 CDN 被墙/超时），超过 9 秒按失败处理，避免卡在「正在载入」 */
  const decode=image.decode();
  const timeout=new Promise((_,reject)=>setTimeout(()=>reject(new Error('image timeout')),9000));
  ready=Promise.race([decode,timeout]).then(()=>image).catch(error=>{
   if(images.get(url)===ready)images.delete(url);
   throw error;
  });
 }
 images.set(url,ready);
 if(images.size>28)images.delete(images.keys().next().value);
 return ready;
}
// 离线壳：封面/卡面图走本地缓存（LRU）；缓存没有且在线壳配了服务器地址时，
// 现拉一次原图存入缓存，下次直接用——「用到才存」，不再断开时批量预取。
const offlineResolve=url=>{try{return window.VaultOfflineCover?window.VaultOfflineCover.resolve(url):url}catch{return url}};
const fillFailed=new Set();
function fillFromServer(key){
 if(fillFailed.has(key))return Promise.reject(Error('skip'));
 const cv=window.CVShell;
 const fetchImage=window.__cvFetchImage;
 if(!cv||!cv.isHarmony||typeof fetchImage!=='function'||typeof cv.serverOrigin!=='function')return Promise.reject(Error('no-bridge'));
 let origin='';
 try{origin=String(cv.serverOrigin()||'')}catch{return Promise.reject(Error('no-origin'))}
 if(!/^https?:\/\//i.test(origin))return Promise.reject(Error('no-origin'));
 const abs=origin.replace(/\/+$/,'')+'/'+String(key).replace(/^\/+/,'');
 return fetchImage(abs).then(data=>{
  if(!data)throw Error('empty');
  try{window.VaultAssetCache&&window.VaultAssetCache.put(key,data)}catch{}
  return load(data);
 }).catch(err=>{fillFailed.add(key);throw err});
}
function loadArt(url,fallback){
 const hit=offlineResolve(url);
 if(hit!==url)return load(hit);
 return load(url).catch(error=>{
  if(fallback){
   const alt=offlineResolve(fallback);
   if(alt!==fallback)return load(alt).catch(()=>fillFromServer(url));
  }
  return fillFromServer(url);
 });
}
// Apply a small edge correction only to low-resolution print artwork, before the text layer.
function coverDetailFilter() {
 const id='vault-cover-detail';
 if(!document.getElementById(id)){
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('width','0');svg.setAttribute('height','0');
  svg.style.position='absolute';svg.style.pointerEvents='none';svg.style.width='0';svg.style.height='0';svg.style.overflow='hidden';
  svg.setAttribute('aria-hidden','true');
  svg.innerHTML='<defs><filter id="vault-cover-detail" color-interpolation-filters="sRGB"><feConvolveMatrix order="3" kernelMatrix="0 -0.10 0 -0.10 1.40 -0.10 0 -0.10 0" preserveAlpha="true"/></filter></defs>';
  document.body.append(svg);
 }
 return 'url(#'+id+')';
}
export function cardLabel(release,region){
 const market=['HK','TW'].includes(region)?'CHT':region;
 const variants=release.variants[market]||[];
 const codes=[...new Set(variants.map(v=>v.code).filter(Boolean))];
 if(codes.length===1)return codes[0];
 const kinds=[...new Set((variants.length?variants:Object.values(release.variants).flat()).map(v=>v.format))];
 const kind=release.custom?(release.gen===1?'original':'switch2'):kinds.length===1?kinds[0]:'varies';
 return kind==='original'?'LA-H-XXXXX-'+(market||'XXX'):({switch2:'LB',enhanced:'LN',gameKey:'LP',varies:'LX'}[kind]+'-XXXXX-'+(market||'XXX')+'-X');
}
function writeCaption(ctx,text,size,bottom,weight){
 ctx.fillStyle='#fff7e6';ctx.textBaseline='bottom';
 const font=()=>(ctx.font=weight+' '+size+'px system-ui, sans-serif');
 font();
 const width=ctx.measureText(text).width;
 if(width>524)size=Math.max(size*.67,size*524/width);
 font();
 const lines=[''];
 for(const token of text.match(/[^\s\u3000-\u9fff\uac00-\ud7af]+\s*|./gu)||[]){
  const last=lines.length-1;
  if(lines.length===1 && lines[last] && ctx.measureText(lines[last]+token).width>524)lines.push(token.trimStart());
  else lines[last]+=token;
 }
 for(const line of lines.reverse()){ctx.fillText(line.trim(),74,bottom,524);bottom-=size*1.12}
 return bottom;
}
export function faceArt(release,region){
 const key=['TW','HK'].includes(region)?'CHT':region;
 const regional=release.regional[key];
 return regional?.original||regional?.fan ? regional : release;
}
export async function paintFace({release,region,code,fan,crop,language,base='',banner=true,fanImage='',cover='',dlc=false},small=false,width=672){
 const art=faceArt(release,region);
 const customFan=fan&&typeof fanImage==='string'&&fanImage?fanImage:'';
 const parody=fan&&!customFan&&!!art.fan;
 const path=customFan||(parody?art.fan:(crop&&art.cropped)||art.original);
 const thumbnail=!customFan&&small&&width<=192&&!(crop&&!parody&&art.bounds);
  const [shell,image]=await Promise.all([
   // 离线壳 / 断网时封面可能 404，加载失败降级为「无图卡面」而不是整卡空白
   !customFan&&art.whole&&path?null:load(base+'shell'+release.gen+'.webp').catch(()=>null),
    customFan?(offlineResolve(customFan)!==customFan?load(offlineResolve(customFan)):load(customFan)).catch(()=>null)
    :cover?load(offlineResolve(cover)!==cover?offlineResolve(cover):cover).catch(()=>null)
    :release.custom?.cover?load('data:image/jpeg;base64,'+release.custom.cover).catch(()=>null)
     :path?(thumbnail
       // 离线壳缩略图缺失时依次回退：缓存缩略图 → 缓存原图 → 线上原图
       ?loadArt(base+'thumbs/'+path,base+path).catch(()=>loadArt(base+path)).catch(()=>null)
       // 大图优先原图（命中缓存直接用），缺图时退回缓存里可能存在的缩略图
       :loadArt(base+path,base+'thumbs/'+path).catch(()=>null))
     :null
  ]);
 const canvas=document.createElement('canvas');
 // Preserve the native sticker resolution through subsequent 3D transforms.
 if(image&&!small)width=Math.min(1344,Math.max(width,Math.ceil(image.naturalWidth*(art.whole?1:672/576))));
 canvas.width=width;canvas.height=Math.round(width*992/672);
 const ctx=canvas.getContext('2d');
 ctx.imageSmoothingQuality='high';
 ctx.scale(canvas.width/672,canvas.height/992);
 if(shell)ctx.drawImage(shell,0,0,672,992);
 if(!small && image && image.naturalWidth<=720)ctx.filter=coverDetailFilter();
 if(image && art.whole&&!customFan)ctx.drawImage(image,0,0,672,992);
 if(image && (!art.whole||customFan)){
  ctx.save();ctx.beginPath();ctx.roundRect(48,71,576,804,27);ctx.clip();
  ctx.beginPath();ctx.rect(48,71,576,718);ctx.clip();
  if(crop&&!parody&&art.bounds){
   const [a,b]=art.bounds;
   const h=image.height*(b-a),scale=Math.max(576/image.width,718/h);
   ctx.drawImage(image,0,image.height*a,image.width,h,336-image.width*scale/2,430-h*scale/2,image.width*scale,h*scale);
  }else ctx.drawImage(image,48,71,576,718);
  ctx.restore();
 }
 ctx.filter='none';
 if(release.custom&&!image)writeCaption(ctx,release.custom.name,52,530,600);
 if(parody){
  const name=lang=>((lang==='ja'||lang==='ko')&&release.titles[lang])||release.fanTitles?.[lang]||release.titles[lang]||release.english;
  const y=writeCaption(ctx,name(language),64,769,600);
  writeCaption(ctx,language==='en'?name('ja'):release.english.toUpperCase(),23,y-8,500);
 }
 await paintOverlay(ctx,release,region,code,banner);
 if(dlc){
  /* DLC 角标：画在卡面纹理上，3D 旋转时一起动；有横幅时落在横幅下沿左侧 */
  const bw=88,bh=46,x=48+14,y=(banner?Math.round(804*.25):0)+71+14;
  ctx.save();
  ctx.fillStyle='#8b5cf6';
  ctx.beginPath();ctx.roundRect(x,y,bw,bh,11);ctx.fill();
  ctx.fillStyle='#fff';
  ctx.font='700 26px -apple-system,BlinkMacSystemFont,"Segoe UI","Microsoft YaHei",sans-serif';
  ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.fillText('DLC',x+bw/2,y+bh/2+1);
  ctx.restore();
 }
 return canvas;
}
export async function paintOverlay(ctx,release,region,code,banner=true){
 const bh=banner?804*.25:0;
 if(bh){
  const top=71;
  ctx.save();ctx.beginPath();ctx.roundRect(48,top,576,bh,[27,27,0,0]);ctx.clip();
  const n=release.gen===2?2:1;
  ctx.fillStyle='#e60012';ctx.fillRect(48,top,576,bh);
   let img=null;try{img=await load('banner-switch'+n+'.png?v=47')}catch(e){}
   if(img){const maxH=bh*0.62,maxW=430,s=Math.min(1,maxH/img.naturalHeight,maxW/img.naturalWidth),iw=img.naturalWidth*s,ih=img.naturalHeight*s;ctx.drawImage(img,336-iw/2,top+(bh-ih)/2,iw,ih)}
  else{ctx.fillStyle='#fff';ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='800 40px system-ui,sans-serif';ctx.fillText('NINTENDO SWITCH',336,top+bh*.58)}
  ctx.restore();
 }
 ctx.fillStyle='#111214';ctx.beginPath();ctx.roundRect(48,789,576,86,[0,0,27,27]);ctx.fill();
 ctx.font='500 35px monospace';ctx.textBaseline='middle';ctx.textAlign='center';ctx.fillStyle='#f0f0f0';
 ctx.fillText(code||cardLabel(release,region),336,832,552);
}

const visible=new IntersectionObserver(entries=>{
 for(const {target,isIntersecting} of entries){
  target.visible=isIntersecting;
  if(isIntersecting)target.draw();
  else{target.token++;target.pixelWidth=0;target.replaceChildren()}
 }
},{rootMargin:'100px'});
const sizes=new ResizeObserver(entries=>{
 for(const {target} of entries)if(target.visible)target.draw();
});
class VaultFace extends HTMLElement{
 token=0;
 connectedCallback(){visible.observe(this);sizes.observe(this)}
 disconnectedCallback(){visible.unobserve(this);sizes.unobserve(this);this.visible=false;this.pixelWidth=0;this.token++;this.replaceChildren()}
 setFace(spec,small=false){this.spec=spec;this.small=small;this.pixelWidth=0;if(this.visible)this.draw()}
 async draw(){
  if(!this.spec||!this.clientWidth)return;
  // Keep a full label for tilted faces. Tiny list thumbnails only need display resolution.
  const pixels = Math.ceil(this.clientWidth * devicePixelRatio);
  const width = this.small ? Math.min(1344, pixels) : Math.min(1344, Math.max(672, Math.ceil(pixels * 1.25)));
  if(width===this.pixelWidth)return;
  this.pixelWidth=width;
  const token=++this.token,canvas=await paintFace(this.spec,this.small,width);
  if(token===this.token)this.replaceChildren(canvas);
 }
}
customElements.define('vault-face',VaultFace);
export function faceElement(spec,small=false){
 const element=document.createElement('vault-face');element.setAttribute('aria-hidden','true');element.setFace(spec,small);return element;
}
