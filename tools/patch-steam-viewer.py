import sys
p=sys.argv[1]
s=open(p).read()
a='gb(e.generation)'; b='gb(e.platform==="Steam"?"steam":e.generation)'
if a in s: s=s.replace(a,b)
a='mb.loadAsync("./library/models/ns"+s+".glb")'; b='mb.loadAsync(s==="steam"?"./library/models/steam.glb?v=5":"./library/models/ns"+s+".glb")'
if a in s: s=s.replace(a,b)
a='let st=i.getObjectByName("Sticker"),a=st.material.clone();'
b='let sts=[];i.traverse(o=>{if(o.isMesh&&o.material&&o.material.name==="Sticker")sts.push(o)});if(!sts.length){i.traverse(o=>{if(!sts.length&&o.isMesh)sts.push(o)})}let st=sts[0];for(const mesh of sts){let a=Array.isArray(mesh.material)?mesh.material[0].clone():mesh.material.clone();a.map=this.texture;a.needsUpdate=!0;mesh.material=a}'
if a in s: s=s.replace(a,b)
a='let i=await gb(e.platform==="Steam"?"steam":e.generation);'
b='let i=await gb(e.platform==="Steam"?"steam":e.generation);if(e.platform==="Steam")i.scale.setScalar(1.15);'
if a in s: s=s.replace(a,b)
open(p,'w').write(s)
# fallback: GLTFLoader 可能不保留 Sticker 名称
