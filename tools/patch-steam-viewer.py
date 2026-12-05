import sys
p=sys.argv[1]
s=open(p).read()
a='gb(e.generation)'; b='gb(e.platform==="Steam"?"steam":e.generation)'
if a in s: s=s.replace(a,b)
a='mb.loadAsync("./library/models/ns"+s+".glb")'; b='mb.loadAsync(s==="steam"?"./library/models/steam.glb?v=15":"./library/models/ns"+s+".glb")'
if a in s: s=s.replace(a,b)
a='let st=i.getObjectByName("Sticker"),a=st.material.clone();'
b='let sts=[];i.traverse(o=>{if(o.isMesh&&(o.name==="Sticker"||o.name.startsWith("Inner")||(o.material&&o.material.name==="Sticker")))sts.push(o)});if(!sts.length){i.traverse(o=>{if(!sts.length&&o.isMesh)sts.push(o)})}let st=sts[0];for(const mesh of sts){let a=Array.isArray(mesh.material)?mesh.material[0].clone():mesh.material.clone();a.map=this.texture;a.needsUpdate=!0;mesh.material=a}'
if a in s: s=s.replace(a,b)
a='let i=await gb(e.platform==="Steam"?"steam":e.generation);'
b='let i=await gb(e.platform==="Steam"?"steam":e.generation);if(e.platform==="Steam")i.scale.setScalar(1.15);'
if a in s: s=s.replace(a,b)

a='this.yaw.add(i);if(this.reflection)'
b='if(e.platform==="Steam"){i.traverse(o=>{if(!o.isMesh)return;if(o.name&&o.name.startswith("Inner"))o.position.y+=0.22;let ms=[].concat(o.material);for(const m of ms){m.side=2;m.transparent=false;m.opacity=1;m.depthWrite=true;m.alphaTest=0;if(o.name!=="Sticker"&&m.emissive){m.emissive.setHex(0x1b2838);m.emissiveIntensity=.85}m.needsUpdate=!0;if(m.name==="Back"&&e.__steamBack){let tx=new Bs(e.__steamBack);tx.colorSpace=ut;tx.generateMipmaps=!0;tx.minFilter=1008;tx.magFilter=1006;m.map=tx;m.emissiveMap=tx;m.emissive&&m.emissive.setHex(0xffffff);m.emissiveIntensity=1;m.color&&m.color.setHex(0xffffff);m.needsUpdate=!0}}})}this.yaw.add(i);if(this.reflection)'
if a in s: s=s.replace(a,b)


a='rf.scale.y=-1;rf.position.y=2*mn-(mx-mn)*.08;this.yaw.add(rf);'
b='rf.scale.y=-1;rf.position.y=2*mn-(mx-mn)*.08;this.yaw.add(rf);if(e.platform==="Steam")rf.visible=!1;'
if a in s: s=s.replace(a,b)


a='let i=t.getObjectByName("Sticker"),r=i.geometry'
b='let i=t.getObjectByName("Sticker");if(!i)t.traverse(o=>{if(!i&&o.isMesh&&o.material&&o.material.name==="Sticker")i=o});let r=i.geometry'
if a in s: s=s.replace(a,b)

open(p,'w').write(s)
# fallback: GLTFLoader 可能不保留 Sticker 名称
