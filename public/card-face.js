// Geometry in the Mac card template's 672 × 992 coordinate space.
const images=new Map();
function load(url){
 let ready=images.get(url);
 if(ready)images.delete(url);
 else{
  const image=new Image();image.decoding='async';image.src=url;
  ready=image.decode().then(()=>image).catch(error=>{
   if(images.get(url)===ready)images.delete(url);
   throw error;
  });
 }
 images.set(url,ready);
 if(images.size>28)images.delete(images.keys().next().value);
 return ready;
}
// Apply a small edge correction only to low-resolution print artwork, before the text layer.
function coverDetailFilter() {
 const id='vault-cover-detail';
 if(!document.getElementById(id)){
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('width','0');svg.setAttribute('height','0');
  svg.style.position='absolute';svg.style.pointerEvents='none';svg.setAttribute('aria-hidden','true');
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
export async function paintFace({release,region,code,fan,crop,language,base=''},small=false,width=672){
 const art=faceArt(release,region);
 const parody=fan&&!!art.fan;
 const path=parody?art.fan:(crop&&art.cropped)||art.original;
 const thumbnail=small&&width<=192&&!(crop&&!parody&&art.bounds);
 const [shell,image]=await Promise.all([
  art.whole&&path?null:load(base+'shell'+release.gen+'.webp'),
  release.custom?.cover?load('data:image/jpeg;base64,'+release.custom.cover):path?load(base+(thumbnail?'thumbs/':'')+path):null
 ]);
 const canvas=document.createElement('canvas');
 // Preserve the native sticker resolution through subsequent 3D transforms.
 if(image&&!small)width=Math.min(1344,Math.max(width,Math.ceil(image.naturalWidth*(art.whole?1:672/576))));
 canvas.width=width;canvas.height=Math.round(width*992/672);
 const ctx=canvas.getContext('2d');
 ctx.imageSmoothingQuality='high';
 ctx.scale(canvas.width/672,canvas.height/992);
 const bh=(release.gen===1&&!release.custom)?804*.23:0;
 if(shell)ctx.drawImage(shell,0,0,672,992);
 if(!small && image && image.naturalWidth<=720)ctx.filter=coverDetailFilter();
 if(image && art.whole){
  if(bh){ctx.save();ctx.beginPath();ctx.roundRect(48,71,576,804,27);ctx.clip();ctx.beginPath();ctx.rect(48,71+bh,576,718-bh);ctx.clip();const dy=71+bh,dh=718-bh,sc=Math.max(576/image.width,dh/image.height),dw=image.width*sc,dh2=image.height*sc;ctx.drawImage(image,336-dw/2,dy+(dh-dh2)/2,dw,dh2);ctx.restore()}
  else ctx.drawImage(image,0,0,672,992);
 }
 if(image && !art.whole){
  ctx.save();ctx.beginPath();ctx.roundRect(48,71,576,804,27);ctx.clip();
  ctx.beginPath();ctx.rect(48,71,576,718);ctx.clip();
  if(bh){const dy=71+bh,dh=718-bh,sc=Math.max(576/image.width,dh/image.height),dw=image.width*sc,dh2=image.height*sc;ctx.beginPath();ctx.rect(48,dy,576,dh);ctx.clip();ctx.drawImage(image,336-dw/2,dy+(dh-dh2)/2,dw,dh2)}
  else if(crop&&!parody&&art.bounds){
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
 if(release.gen===1&&!release.custom){
  const top=71;
  ctx.save();ctx.beginPath();ctx.roundRect(48,top,576,bh,[27,27,0,0]);ctx.clip();
  const n=release.gen===2?2:1;
  ctx.fillStyle=n===2?'#fc2020':'#e60012';ctx.fillRect(48,top,576,bh);
  let banner=null;try{banner=await load('/banner-switch'+n+'.png?v=45')}catch(e){}
  if(banner){const maxH=bh*.72,maxW=560,s=Math.min(1,maxH/banner.naturalHeight,maxW/banner.naturalWidth),iw=banner.naturalWidth*s,ih=banner.naturalHeight*s;ctx.drawImage(banner,336-iw/2,top+(bh-ih)/2,iw,ih)}
  else{ctx.fillStyle='#fff';ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='800 40px system-ui,sans-serif';ctx.fillText('NINTENDO SWITCH',336,top+bh*.58)}
  ctx.restore();
 }
 ctx.font='500 35px monospace';ctx.textBaseline='middle';ctx.textAlign='center';ctx.fillStyle='#f0f0f0';
 ctx.fillText(code||cardLabel(release,region),336,832,552);
 return canvas;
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
