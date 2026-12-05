#!/usr/bin/env bash
# 下载 NSVault 官方 Android 安装包并解出网页端所需的库资源（约 570MB）。
# 这些资源不入库；换机器 / 重装后跑一次即可。
set -euo pipefail
APP_DIR="$(cd "$(dirname "$0")/.." && pwd)"
VERSION="${NSVAULT_VERSION:-0.4.0}"
APK="NSVault-Android-${VERSION}.apk"
URL="https://github.com/GuLu-Mi/NSVault/releases/download/v${VERSION}/${APK}"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

if [ ! -f "$TMP/$APK" ]; then
  echo "下载 $APK …"
  if ! curl -fL --retry 2 -o "$TMP/$APK" "$URL"; then
    echo "直连失败，改用 ghfast.top 镜像"
    curl -fL --retry 2 -o "$TMP/$APK" "https://ghfast.top/$URL"
  fi
fi

echo "解包 assets …"
unzip -q "$TMP/$APK" 'assets/*' -d "$TMP/apk"
mkdir -p "$APP_DIR/public/library"
for item in releases.json shell1.webp shell2.webp viewer.js art thumbs fan-art templates models sounds; do
  rm -rf "$APP_DIR/public/library/$item"
  cp -a "$TMP/apk/assets/$item" "$APP_DIR/public/library/$item"
done
echo "完成：$APP_DIR/public/library（$(du -sh "$APP_DIR/public/library" | cut -f1)）"

# 网页端修补 6：金手指（material7）改成金色。
python3 - "$APP_DIR/public/library/viewer.js" <<'PYEOF'
import sys
p=sys.argv[1]
s=open(p).read()
a='l.color.convertSRGBToLinear())});let i=t.getObjectByName("Sticker")'
b='l.color.convertSRGBToLinear())});t.traverse(o=>{if(o.isMesh&&o.material&&o.material.name==="material7"){let m=o.material;m.color.setHex(0xd9b45a);m.metalness=.25;m.roughness=.35;m.emissive&&(m.emissive.setHex(0x332400),m.emissiveIntensity=.45)}});let i=t.getObjectByName("Sticker")'
if a in s: open(p,'w').write(s.replace(a,b))
PYEOF


# 网页端修补 5：reflection 选项，仅陈列架开启倒影，详情页保持无倒影。
python3 - "$APP_DIR/public/library/viewer.js" <<'PYEOF'
import sys
p=sys.argv[1]
s=open(p).read()
s=s.replace('constructor(e,{animateReset:t=!1}={}){this.animateReset=t,','constructor(e,{animateReset:t=!1,reflection:r=!1}={}){this.animateReset=t,this.reflection=r,',1)
a='this.yaw.add(i);let mn=Infinity;i.traverse(o=>{if(o.isMesh){let p=o.geometry.attributes.position;for(let k=0;k<p.count;k++){let y=p.getY(k);if(y<mn)mn=y}}});let rf=i.clone(!0);rf.traverse(o=>{if(o.isMesh){o.material=o.material.clone();o.material.transparent=!0;o.material.opacity=.16;o.material.depthWrite=!1}});rf.scale.y=-1;rf.position.y=2*mn;this.yaw.add(rf);this.render()'
b='this.yaw.add(i);if(this.reflection){let mn=Infinity,mx=-Infinity;i.traverse(o=>{if(o.isMesh){let p=o.geometry.attributes.position;for(let k=0;k<p.count;k++){let y=p.getY(k);if(y<mn)mn=y;if(y>mx)mx=y}}});let rf=i.clone(!0);rf.traverse(o=>{if(o.isMesh){let m=o.material.clone();m.map=null;m.transparent=!1;m.opacity=1;m.depthWrite=!0;m.color&&m.color.setHex(0);m.emissive&&m.emissive.setHex(0xcfd6d0);m.emissiveIntensity=1;m.roughness=1;m.metalness=0;o.material=m}});rf.scale.y=-1;rf.position.y=2*mn-(mx-mn)*.08;this.yaw.add(rf);this.yaw.scale.setScalar(.9);this.yaw.position.y=.55}this.render()'
s=s.replace(a,b)
open(p,'w').write(s)
PYEOF


# 网页端修补 4：给 3D 卡带生成几何镜像倒影（clone + scale.y=-1 + 半透明材质）。
python3 - "$APP_DIR/public/library/viewer.js" <<'PYEOF'
import sys
p=sys.argv[1]
s=open(p).read()
a='let st=i.getObjectByName("Sticker"),a=st.material.clone();st.material=a;a.map=this.texture,a.needsUpdate=!0,this.yaw.add(i),this.render()'
b='let st=i.getObjectByName("Sticker"),a=st.material.clone();st.material=a;a.map=this.texture,a.needsUpdate=!0,this.yaw.add(i);let mn=Infinity;i.traverse(o=>{if(o.isMesh){let p=o.geometry.attributes.position;for(let k=0;k<p.count;k++){let y=p.getY(k);if(y<mn)mn=y}}});let rf=i.clone(!0);rf.traverse(o=>{if(o.isMesh){o.material=o.material.clone();o.material.transparent=!0;o.material.opacity=.16;o.material.depthWrite=!1}});rf.scale.y=-1;rf.position.y=2*mn;this.yaw.add(rf);this.render()'
if a in s: open(p,'w').write(s.replace(a,b))
PYEOF


# 网页端修补 3：WebGL 渲染器开启 preserveDrawingBuffer，便于把画面复制到 2D 倒影 canvas。
python3 - "$APP_DIR/public/library/viewer.js" <<'PYEOF'
import sys
p=sys.argv[1]
s=open(p).read()
a='new Xa({alpha:!0,antialias:!0})'
b='new Xa({alpha:!0,antialias:!0,preserveDrawingBuffer:!0})'
if a in s: open(p,'w').write(s.replace(a,b))
PYEOF


# 网页端修补 2：gb() 缓存的是同一个 THREE 场景，多张卡同时渲染会互相 reparent。
# 每次 show 返回 clone，并克隆 Sticker 材质，避免共用纹理。
python3 - "$APP_DIR/public/library/viewer.js" <<'PYEOF'
import sys
p=sys.argv[1]
s=open(p).read()
a='return Ka.get(s)}var el=class'
b='return Ka.get(s).then(t=>t.clone(true))}var el=class'
s=s.replace(a,b)
a2='let a=i.getObjectByName("Sticker").material;a.map=this.texture,a.needsUpdate=!0'
b2='let st=i.getObjectByName("Sticker"),a=st.material.clone();st.material=a;a.map=this.texture,a.needsUpdate=!0'
s=s.replace(a2,b2)
open(p,'w').write(s)
PYEOF

# 网页端修补：原版鼠标悬停不旋转（要求 pointerType==="mouse"），个别浏览器 pointerType 为空；
# 去掉该限制，让鼠标靠近即可跟随旋转。
python3 - "$APP_DIR/public/library/viewer.js" <<'PYEOF'
import sys
p=sys.argv[1]
s=open(p).read()
a='if(n.pointerType!=="mouse"&&!n.buttons)return;'
b='if(n.pointerType==="mouse"&&!n.buttons)return;'
if a in s:
    open(p,'w').write(s.replace(a,b))
PYEOF


# 网页端修补 8：卡面裁切去掉右侧红线/底部灰带，纹理关 mipmap 提升清晰度。
python3 - "$APP_DIR/public/library/viewer.js" <<'PYEOF'
import sys
p=sys.argv[1]
s=open(p).read()
a='r.width=Math.round(576*t.width/672);r.height=Math.round(804*t.height/992);r.getContext("2d").drawImage(t,48*t.width/672,71*t.height/992,r.width,r.height,0,0,r.width,r.height)'
b='r.width=Math.round(570*t.width/672);r.height=Math.round(781*t.height/992);r.getContext("2d").drawImage(t,51*t.width/672,71*t.height/992,r.width,r.height,0,0,r.width,r.height)'
s=s.replace(a,b)
a2='this.texture=new Bs(r),this.texture.colorSpace=ut,this.texture.anisotropy=Math.min(8,this.renderer.capabilities.getMaxAnisotropy())'
b2='this.texture=new Bs(r),this.texture.colorSpace=ut,this.texture.generateMipmaps=!1,this.texture.minFilter=1006,this.texture.magFilter=1006,this.texture.anisotropy=Math.min(8,this.renderer.capabilities.getMaxAnisotropy())'
s=s.replace(a2,b2)
a3='this.texture=new Bs(r);this.texture.colorSpace=ut;this.texture.anisotropy=Math.min(8,this.renderer.capabilities.getMaxAnisotropy())'
b3='this.texture=new Bs(r);this.texture.colorSpace=ut;this.texture.generateMipmaps=!1;this.texture.minFilter=1006;this.texture.magFilter=1006;this.texture.anisotropy=Math.min(8,this.renderer.capabilities.getMaxAnisotropy())'
s=s.replace(a3,b3)

open(p,'w').write(s)
PYEOF

# 网页端修补 9：卡面再内缩去红线，裁掉底部外壳带并拉伸铺满；恢复 mipmap 减少小字锯齿。
python3 - "$APP_DIR/public/library/viewer.js" <<'PYEOF'
import sys
p=sys.argv[1]
s=open(p).read()
a='r.width=Math.round(570*t.width/672);r.height=Math.round(781*t.height/992);r.getContext("2d").drawImage(t,51*t.width/672,71*t.height/992,r.width,r.height,0,0,r.width,r.height)'
b='r.width=Math.round(564*t.width/672);r.height=Math.round(804*t.height/992);r.getContext("2d").drawImage(t,56*t.width/672,71*t.height/992,Math.round(564*t.width/672),Math.round(718*t.height/992),0,0,r.width,r.height)'
s=s.replace(a,b)
a2='generateMipmaps=!1,this.texture.minFilter=1006,this.texture.magFilter=1006'
b2='generateMipmaps=!0,this.texture.minFilter=1008,this.texture.magFilter=1006'
s=s.replace(a2,b2)
open(p,'w').write(s)
PYEOF

# 修补 10：贴图左右各盖 2px 深色边，去掉素材边缘红线/漏色。
python3 - "$APP_DIR/public/library/viewer.js" <<'PYEOF'
import sys
p=sys.argv[1]
s=open(p).read()
a='r.getContext("2d").drawImage(t,56*t.width/672,71*t.height/992,Math.round(564*t.width/672),Math.round(718*t.height/992),0,0,r.width,r.height)'
b='r.getContext("2d").drawImage(t,56*t.width/672,71*t.height/992,Math.round(564*t.width/672),Math.round(718*t.height/992),0,0,r.width,r.height);{const rc=r.getContext("2d");rc.fillStyle="#0f1110";rc.fillRect(r.width-2,0,2,r.height);rc.fillRect(0,0,2,r.height)}'
s=s.replace(a,b)
open(p,'w').write(s)
PYEOF

# 修补 11：再内缩 4px、底部多裁 10px，减少红线/暗带。
python3 - "$APP_DIR/public/library/viewer.js" <<'PYEOF'
import sys
p=sys.argv[1]
s=open(p).read()
a='r.width=Math.round(564*t.width/672);r.height=Math.round(804*t.height/992);r.getContext("2d").drawImage(t,56*t.width/672,71*t.height/992,Math.round(564*t.width/672),Math.round(718*t.height/992),0,0,r.width,r.height)'
b='r.width=Math.round(560*t.width/672);r.height=Math.round(804*t.height/992);r.getContext("2d").drawImage(t,58*t.width/672,71*t.height/992,Math.round(560*t.width/672),Math.round(708*t.height/992),0,0,r.width,r.height)'
s=s.replace(a,b)
open(p,'w').write(s)
PYEOF

# 修补 12：卡面按整块标签填充，去掉边缘内缩/遮罩。
python3 - "$APP_DIR/public/library/viewer.js" <<'PYEOF'
import sys
p=sys.argv[1]
s=open(p).read()
import re
s=re.sub(r'r\.width=Math\.round\(\d+\*t\.width/672\);r\.height=Math\.round\(\d+\*t\.height/992\);r\.getContext\("2d"\)\.drawImage\(t,\d+\*t\.width/672,\d+\*t\.height/992,Math\.round\(\d+\*t\.width/672\),Math\.round\(\d+\*t\.height/992\),0,0,r\.width,r\.height\)(;\{const rc=r\.getContext\("2d"\);rc\.fillStyle="#0f1110";rc\.fillRect\(r\.width-2,0,2,r\.height\);rc\.fillRect\(0,0,2,r\.height\)\})?','r.width=Math.round(576*t.width/672);r.height=Math.round(804*t.height/992);r.getContext("2d").drawImage(t,48*t.width/672,71*t.height/992,r.width,r.height,0,0,r.width,r.height)',s)
open(p,'w').write(s)
PYEOF
