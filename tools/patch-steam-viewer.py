import sys
p=sys.argv[1]
s=open(p).read()
a='gb(e.generation)'; b='gb(e.platform==="Steam"?"steam":e.generation)'
if a in s: s=s.replace(a,b)
a='mb.loadAsync("./library/models/ns"+s+".glb")'; b='mb.loadAsync(s==="steam"?"./library/models/steam.glb?v=4":"./library/models/ns"+s+".glb")'
if a in s: s=s.replace(a,b)
a='let st=i.getObjectByName("Sticker"),a=st.material.clone();'
b='let st=i.getObjectByName("Sticker");if(!st){i.traverse(o=>{if(!st&&o.isMesh)st=o})}let a=Array.isArray(st.material)?st.material[0].clone():st.material.clone();'
if a in s: s=s.replace(a,b)
a='let i=await gb(e.platform==="Steam"?"steam":e.generation);'
b='let i=await gb(e.platform==="Steam"?"steam":e.generation);if(e.platform==="Steam")i.scale.setScalar(1.15);'
if a in s: s=s.replace(a,b)
open(p,'w').write(s)
# fallback: GLTFLoader 可能不保留 Sticker 名称
