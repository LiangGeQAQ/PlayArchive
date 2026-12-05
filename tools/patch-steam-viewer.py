import sys
p=sys.argv[1]
s=open(p).read()
a='gb(e.generation)'; b='gb(e.platform==="Steam"?"steam":e.generation)'
if a in s: s=s.replace(a,b)
a='mb.loadAsync("./library/models/ns"+s+".glb")'; b='mb.loadAsync(s==="steam"?"./library/models/steam.glb?v=2":"./library/models/ns"+s+".glb")'
if a in s: s=s.replace(a,b)
open(p,'w').write(s)
# fallback: GLTFLoader 可能不保留 Sticker 名称
