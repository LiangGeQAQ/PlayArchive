import struct,json
W,H,D=1.8,2.5125,0.34;x=W/2;y=H/2;z=D/2
bin=bytearray();acc=[];bvs=[]
def view(data,target=None):
    while len(bin)%4: bin.append(0)
    off=len(bin); bin.extend(data)
    bv={'buffer':0,'byteOffset':off,'byteLength':len(data)}
    if target: bv['target']=target
    bvs.append(bv); return len(bvs)-1
def ac(v,c,n,t,mn=None,mx=None):
    a={'bufferView':v,'componentType':c,'count':n,'type':t}
    if mn is not None: a['min']=mn; a['max']=mx
    acc.append(a); return len(acc)-1
def quad(verts,norm,uv,mat):
    pos=[];nrm=[];tex=[];idx=[0,1,2,0,2,3]
    for p,u in zip(verts,uv):
        pos+=list(p); nrm+=list(norm); tex+=list(u)
    pv=view(struct.pack('<%df'%len(pos),*pos),34962)
    nv=view(struct.pack('<%df'%len(nrm),*nrm),34962)
    tv=view(struct.pack('<%df'%len(tex),*tex),34962)
    iv=view(struct.pack('<6H',*idx),34963)
    return {'attributes':{'POSITION':ac(pv,5126,4,'VEC3',[min(pos[i::3]) for i in range(3)],[max(pos[i::3]) for i in range(3)]),'NORMAL':ac(nv,5126,4,'VEC3',[-1,-1,-1],[1,1,1]),'TEXCOORD_0':ac(tv,5126,4,'VEC2',[0,0],[1,1])},'indices':ac(iv,5123,6,'SCALAR',[0],[3]),'material':mat}
uv=[(0,0),(1,0),(1,1),(0,1)]
front=quad([(-x,-y,z),(x,-y,z),(x,y,z),(-x,y,z)],(0,0,1),uv,0)
back=quad([(x,-y,-z),(-x,-y,-z),(-x,y,-z),(x,y,-z)],(0,0,-1),uv,1)
left=quad([(-x,-y,-z),(-x,-y,z),(-x,y,z),(-x,y,-z)],(-1,0,0),uv,2)
right=quad([(x,-y,z),(x,-y,-z),(x,y,-z),(x,y,z)],(1,0,0),uv,2)
bottom=quad([(-x,-y,-z),(x,-y,-z),(x,-y,z),(-x,-y,z)],(0,-1,0),uv,2)
colors=[(0.08,0.16,0.23),(0.12,0.25,0.36),(0.86,0.20,0.16),(0.12,0.55,0.32),(0.55,0.32,0.75),(0.90,0.60,0.16),(0.70,0.18,0.40)]
mats=[{'name':'Inner'+str(i),'pbrMetallicRoughness':{'baseColorFactor':[c[0],c[1],c[2],1],'metallicFactor':.1,'roughnessFactor':.55},'doubleSided':True} for i,c in enumerate(colors)]
inners=[]
for i in range(7):
    zz=-0.13+i*0.042; sc=.93; w=W*sc; h=H*sc; xx=w/2; yy=h/2; y0=-0.06
    inners.append(quad([(-xx,-yy+y0,zz),(xx,-yy+y0,zz),(xx,yy+y0,zz),(-xx,yy+y0,zz)],(0,0,1),uv,0 if i==6 else 3+i))
while len(bin)%4: bin.append(0)
materials=[{'name':'Sticker','pbrMetallicRoughness':{'baseColorFactor':[1,1,1,1],'metallicFactor':0,'roughnessFactor':.42},'doubleSided':False},{'name':'Back','pbrMetallicRoughness':{'baseColorFactor':[.08,.13,.18,1],'metallicFactor':.1,'roughnessFactor':.5},'doubleSided':True},{'name':'Side','pbrMetallicRoughness':{'baseColorFactor':[.06,.12,.17,1],'metallicFactor':.1,'roughnessFactor':.55},'doubleSided':True}]+mats
gltf={'asset':{'version':'2.0','generator':'playarchive'},'scenes':[{'nodes':[0,1,2]}],'scene':0,'nodes':[{'mesh':0,'name':'Sticker'},{'mesh':1,'name':'Body'},{'mesh':2,'name':'Inner'}],'meshes':[{'name':'Sticker','primitives':[front]},{'name':'Body','primitives':[back,left,right,bottom]},{'name':'Inner','primitives':inners}],'materials':materials,'buffers':[{'byteLength':len(bin)}],'bufferViews':bvs,'accessors':acc}
js=json.dumps(gltf,separators=(',',':')).encode()
while len(js)%4: js+=b' '
out=bytearray();out+=struct.pack('<III',0x46546C67,2,12+8+len(js)+8+len(bin));out+=struct.pack('<II',len(js),0x4E4F534A)+js;out+=struct.pack('<II',len(bin),0x004E4942)+bin
open('public/library/models/steam.glb','wb').write(out)
open('tools/steam.glb','wb').write(out)
print(len(out))
