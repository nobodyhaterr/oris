# Lit les personnages Rocketbox (FBX) et les range en .npz : triangles, poids par os, morceaux séparés.
# python -I tools/soldat_fbx.py av/<nom>/<nom>.fbx …   (module bpy de Blender, scipy)
import bpy, sys, numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
for path in sys.argv[1:]:
    n=path.split('/')[-1][:-4]
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.fbx(filepath=path)
    A=[o for o in bpy.data.objects if o.type=='ARMATURE'][0]; ms=[o for o in bpy.data.objects if o.type=='MESH']; o=max(ms,key=lambda o:len(o.data.vertices)); m=o.data; m.calc_loop_triangles()
    M=np.array(o.matrix_world); V=np.array([v.co for v in m.vertices]); V=(np.c_[V,np.ones(len(V))]@M.T)[:,:3]
    T=np.array([t.loops for t in m.loop_triangles]); TV=np.array([t.vertices for t in m.loop_triangles]); mat=np.array([t.material_index for t in m.loop_triangles])
    lv=np.array([l.vertex_index for l in m.loops]); uv=np.array([l.uv for l in m.uv_layers[0].data]); nr=np.array([l.normal for l in m.loops])@np.linalg.inv(M[:3,:3]); nr/=np.linalg.norm(nr,axis=1)[:,None]+1e-9
    bones=[b.name for b in A.data.bones]; heads=np.array([A.matrix_world@b.head_local for b in A.data.bones]); mats=np.array([np.array(A.matrix_world@b.matrix_local) for b in A.data.bones]); par=[bones.index(b.parent.name) if b.parent else -1 for b in A.data.bones]
    gi={g.index:bones.index(g.name) if g.name in bones else -1 for g in o.vertex_groups}; W=np.zeros((len(V),len(bones)))
    for v in m.vertices:
        for g in v.groups:
            if gi.get(g.group,-1)>=0: W[v.index,gi[g.group]]+=g.weight
    W/=W.sum(1)[:,None]+1e-9
    # composantes : sommets confondus soudés
    _,key=np.unique(np.round(V*2e4).astype(int),axis=0,return_inverse=True); key=key.ravel(); K=key[TV]; e=np.r_[K[:,[0,1]],K[:,[1,2]]]; _,lab=connected_components(coo_matrix((np.ones(len(e)),(e[:,0],e[:,1])),(key.max()+1,)*2),False); comp=lab[K[:,0]]
    # repère du jeu : x droite, y haut, -z avant. Blender : -y avant, z haut, le soldat a sa gauche en +x -> jeu : x=-x, y=z, z=y
    C=lambda p: np.c_[-p[:,0],p[:,2],p[:,1]]
    np.savez(f'{n}.npz',v=C(V),n=C(nr),uv=uv,lv=lv,T=T,mat=mat,comp=comp,W=W,bones=np.array(bones),heads=C(heads),par=np.array(par),mats=np.array([s.name for s in m.materials]))
    u,c=np.unique(comp,return_counts=True); P=C(V); print(n,len(u),'morceaux')
    if '-q' in sys.argv: continue
    for k in u[np.argsort(-c)]:
        f=comp==k; q=P[TV[f]].reshape(-1,3); a,b=q.min(0),q.max(0); w=W[TV[f]].reshape(-1,len(bones)).sum(0); print(k,c[u==k][0],m.materials[mat[f][0]].name[6:],'x %.2f..%.2f y %.2f..%.2f z %.2f..%.2f'%(a[0],b[0],a[1],b[1],a[2],b[2]),bones[w.argmax()][6:])
