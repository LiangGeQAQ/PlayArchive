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
VIEWER="$APP_DIR/public/library/viewer.js"

# 修补顺序有依赖：2 必须先于 4，4 必须先于 5；锚点未命中即报错中止，不静默跳过。

# 网页端修补 6：金手指（material7）改成金色。
python3 - "$VIEWER" <<'PYEOF'
import sys
p=sys.argv[1]
s=open(p).read()
a='l.color.convertSRGBToLinear())});let i=t.getObjectByName("Sticker")'
b='l.color.convertSRGBToLinear())});t.traverse(o=>{if(o.isMesh&&o.material&&o.material.name==="material7"){let m=o.material;m.color.setHex(0xd9b45a);m.metalness=.25;m.roughness=.35;m.emissive&&(m.emissive.setHex(0x332400),m.emissiveIntensity=.45)}});let i=t.getObjectByName("Sticker")'
if a not in s:
    sys.stderr.write('修补 6 未命中：viewer.js 与 APK 版本不符，请人工核对\n');sys.exit(1)
open(p,'w').write(s.replace(a,b))
PYEOF

# 网页端修补 1：原版鼠标悬停不旋转（要求 pointerType==="mouse"），个别浏览器 pointerType 为空；
# 去掉该限制，让鼠标靠近即可跟随旋转。
python3 - "$VIEWER" <<'PYEOF'
import sys
p=sys.argv[1]
s=open(p).read()
a='if(n.pointerType!=="mouse"&&!n.buttons)return;'
b='if(n.pointerType==="mouse"&&!n.buttons)return;'
if a not in s:
    sys.stderr.write('修补 1 未命中：viewer.js 与 APK 版本不符，请人工核对\n');sys.exit(1)
open(p,'w').write(s.replace(a,b))
PYEOF

# 网页端修补 3：WebGL 渲染器开启 preserveDrawingBuffer，便于把画面复制到 2D 倒影 canvas。
python3 - "$VIEWER" <<'PYEOF'
import sys
p=sys.argv[1]
s=open(p).read()
a='new Xa({alpha:!0,antialias:!0})'
b='new Xa({alpha:!0,antialias:!0,preserveDrawingBuffer:!0})'
if a not in s:
    sys.stderr.write('修补 3 未命中：viewer.js 与 APK 版本不符，请人工核对\n');sys.exit(1)
open(p,'w').write(s.replace(a,b))
PYEOF

# 网页端修补 2：gb() 缓存的是同一个 THREE 场景，多张卡同时渲染会互相 reparent。
# 每次 show 返回 clone，并克隆 Sticker 材质，避免共用纹理。必须在修补 4 之前应用。
python3 - "$VIEWER" <<'PYEOF'
import sys
p=sys.argv[1]
s=open(p).read()
a='return Ka.get(s)}var el=class'
b='return Ka.get(s).then(t=>t.clone(true))}var el=class'
a2='let a=i.getObjectByName("Sticker").material;a.map=this.texture,a.needsUpdate=!0'
b2='let st=i.getObjectByName("Sticker"),a=st.material.clone();st.material=a;a.map=this.texture,a.needsUpdate=!0'
if a not in s or a2 not in s:
    sys.stderr.write('修补 2 未命中：viewer.js 与 APK 版本不符，请人工核对\n');sys.exit(1)
open(p,'w').write(s.replace(a,b).replace(a2,b2))
PYEOF

# 网页端修补 4：给 3D 卡带生成几何镜像倒影（clone + scale.y=-1 + 半透明材质）。必须在修补 5 之前应用。
python3 - "$VIEWER" <<'PYEOF'
import sys
p=sys.argv[1]
s=open(p).read()
a='let st=i.getObjectByName("Sticker"),a=st.material.clone();st.material=a;a.map=this.texture,a.needsUpdate=!0,this.yaw.add(i),this.render()'
b='let st=i.getObjectByName("Sticker"),a=st.material.clone();st.material=a;a.map=this.texture,a.needsUpdate=!0,this.yaw.add(i);let mn=Infinity;i.traverse(o=>{if(o.isMesh){let p=o.geometry.attributes.position;for(let k=0;k<p.count;k++){let y=p.getY(k);if(y<mn)mn=y}}});let rf=i.clone(!0);rf.traverse(o=>{if(o.isMesh){o.material=o.material.clone();o.material.transparent=!0;o.material.opacity=.16;o.material.depthWrite=!1}});rf.scale.y=-1;rf.position.y=2*mn;this.yaw.add(rf);this.render()'
if a not in s:
    sys.stderr.write('修补 4 未命中：viewer.js 与 APK 版本不符，请人工核对\n');sys.exit(1)
open(p,'w').write(s.replace(a,b))
PYEOF

# 网页端修补 5：reflection 选项，仅陈列架开启倒影，详情页保持无倒影。
python3 - "$VIEWER" <<'PYEOF'
import sys
p=sys.argv[1]
s=open(p).read()
a='constructor(e,{animateReset:t=!1}={}){this.animateReset=t,'
b='constructor(e,{animateReset:t=!1,reflection:r=!1}={}){this.animateReset=t,this.reflection=r,'
a2='this.yaw.add(i);let mn=Infinity;i.traverse(o=>{if(o.isMesh){let p=o.geometry.attributes.position;for(let k=0;k<p.count;k++){let y=p.getY(k);if(y<mn)mn=y}}});let rf=i.clone(!0);rf.traverse(o=>{if(o.isMesh){o.material=o.material.clone();o.material.transparent=!0;o.material.opacity=.16;o.material.depthWrite=!1}});rf.scale.y=-1;rf.position.y=2*mn;this.yaw.add(rf);this.render()'
b2='this.yaw.add(i);if(this.reflection){let mn=Infinity,mx=-Infinity;i.traverse(o=>{if(o.isMesh){let p=o.geometry.attributes.position;for(let k=0;k<p.count;k++){let y=p.getY(k);if(y<mn)mn=y;if(y>mx)mx=y}}});let rf=i.clone(!0);rf.traverse(o=>{if(o.isMesh){let m=o.material.clone();m.map=null;m.transparent=!1;m.opacity=1;m.depthWrite=!0;m.color&&m.color.setHex(0);m.emissive&&m.emissive.setHex(0xcfd6d0);m.emissiveIntensity=1;m.roughness=1;m.metalness=0;o.material=m}});rf.scale.y=-1;rf.position.y=2*mn-(mx-mn)*.08;this.yaw.add(rf);this.yaw.scale.setScalar(.9);this.yaw.position.y=.55}this.render()'
if a not in s or a2 not in s:
    sys.stderr.write('修补 5 未命中：viewer.js 与 APK 版本不符，请人工核对\n');sys.exit(1)
open(p,'w').write(s.replace(a,b).replace(a2,b2))
PYEOF

# 路径修补：模型加载路径从 ./models/ns 改为 ./library/models/ns，
# 网页端从站点根目录访问时才能命中；缺了它 3D 卡带完全渲染不出来。
python3 - "$VIEWER" <<'PYEOF'
import sys
p=sys.argv[1]
s=open(p).read()
a='"./models/ns"'
b='"./library/models/ns"'
if a not in s:
    sys.stderr.write('路径修补未命中：viewer.js 与 APK 版本不符，请人工核对\n');sys.exit(1)
open(p,'w').write(s.replace(a,b))
PYEOF

# 修补校验：关键标记必须全部就位，防止 APK 版本变化后补丁静默落空。
python3 - "$VIEWER" <<'PYEOF'
import sys
p=sys.argv[1]
s=open(p).read()
miss=[]
for k in ['./library/models/ns','preserveDrawingBuffer:!0','reflection:r=!1','0xd9b45a']:
    if k not in s:miss.append(k)
if '"./models/ns"' in s:miss.append('残留 ./models/ns 路径')
if miss:
    sys.stderr.write('viewer.js 校验失败：'+','.join(miss)+'\n');sys.exit(1)
print('viewer.js 修补完成并校验通过')
PYEOF

echo "完成：$APP_DIR/public/library（$(du -sh "$APP_DIR/public/library" | cut -f1)）"

# Steam 卡包：把工具仓库里的 GLB 放进素材目录，并让 viewer 识别 platform=Steam
cp "$ROOT/tools/steam.glb" "$APP_DIR/public/library/models/steam.glb"
python3 "$ROOT/tools/patch-steam-viewer.py" "$VIEWER"
