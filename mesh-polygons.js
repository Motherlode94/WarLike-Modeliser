// MD.FIX.03b — polygonal topology, free of three.js so that it can be tested alone.
//
// A model is {pos:number[] (xyz), uv:number[]|null (uv per vertex), loops:number[][]}. A face is a *loop* of vertex ids
// (3 = triangle, 4 = quad, more = n-gon); the triangles that the GPU draws are derived from the loops and are never the
// face. A mesh that carries no loops (an old project, an imported triangulated file) is read as one loop per triangle:
// nothing is guessed or re-assembled. Operations speak in loops, keep the ids (so UV and normals) of every vertex they do
// not have to move, and give back a new model plus the selection that follows the result.
const KEY=1e6,EPS=1e-12,MAX_VERTICES=100000,MAX_TRIANGLES=200000;
export const keyOf=(pos,i)=>Math.round(pos[3*i]*KEY)+':'+Math.round(pos[3*i+1]*KEY)+':'+Math.round(pos[3*i+2]*KEY);
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],add=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]],mul=(a,s)=>[a[0]*s,a[1]*s,a[2]*s];
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const len=a=>Math.hypot(a[0],a[1],a[2]),lerp=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
export const vertexAt=(pos,i)=>[pos[3*i],pos[3*i+1],pos[3*i+2]];
const edgeKey=(pos,a,b)=>{const x=keyOf(pos,a),y=keyOf(pos,b);return x<y?x+'|'+y:y+'|'+x};

// Newell normal: the normal of a polygon that need not be planar. Its length is twice the area.
export function loopNormal(pos,loop){let x=0,y=0,z=0;for(let i=0;i<loop.length;i++){const a=3*loop[i],b=3*loop[(i+1)%loop.length];x+=(pos[a+1]-pos[b+1])*(pos[a+2]+pos[b+2]);y+=(pos[a+2]-pos[b+2])*(pos[a]+pos[b]);z+=(pos[a]-pos[b])*(pos[a+1]+pos[b+1])}return [x,y,z]}

// Ear clipping in the plane of the loop. The triangles keep the winding of the loop. A concave n-gon is cut along its
// inside; if no ear exists (a loop that folds on itself) the function refuses rather than draws something else.
export function triangulateLoop(pos,loop){
 const n=loop.length;if(n<3||new Set(loop).size!==n)throw Error('Face invalide.');
 if(n===3)return [[loop[0],loop[1],loop[2]]];
 const nm=loopNormal(pos,loop),ax=[0,1,2].reduce((b,i)=>Math.abs(nm[i])>Math.abs(nm[b])?i:b,0);
 if(Math.abs(nm[ax])<1e-14)throw Error('Face dégénérée.');
 const [iu,iv]=[[1,2],[2,0],[0,1]][ax],sign=nm[ax]>0?1:-1,P=loop.map(v=>[pos[3*v+iu],pos[3*v+iv]]);
 const area=(a,b,c)=>((b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]))*sign;
 const rest=loop.map((_,i)=>i),out=[];
 while(rest.length>3){
  let ear=-1;
  for(let k=0;k<rest.length&&ear<0;k++){
   const a=rest[(k+rest.length-1)%rest.length],b=rest[k],c=rest[(k+1)%rest.length];
   if(area(P[a],P[b],P[c])<=1e-14)continue;
   let free=true;for(const o of rest){if(o===a||o===b||o===c)continue;const p=P[o];if(area(P[a],P[b],p)>=-1e-14&&area(P[b],P[c],p)>=-1e-14&&area(P[c],P[a],p)>=-1e-14){free=false;break}}
   if(free)ear=k;
  }
  if(ear<0)throw Error('Face non triangulable (contour qui se recoupe).');
  const a=rest[(ear+rest.length-1)%rest.length],b=rest[ear],c=rest[(ear+1)%rest.length];out.push([loop[a],loop[b],loop[c]]);rest.splice(ear,1);
 }
 out.push([loop[rest[0]],loop[rest[1]],loop[rest[2]]]);return out;
}

// loops → index buffer (loop order, n−2 triangles per loop) and, for every triangle, the loop it belongs to.
export function triangulate(model){const index=[],owner=[];model.loops.forEach((loop,f)=>{for(const t of triangulateLoop(model.pos,loop)){index.push(...t);owner.push(f)}});return {index,owner}}
// An index buffer read as it is: every triangle is a face.
export const loopsFromIndex=index=>{const loops=[];for(let i=0;i+2<index.length;i+=3)loops.push([index[i],index[i+1],index[i+2]]);return loops};
// For a loop-ordered index buffer, the loop of every triangle (n−2 triangles per loop).
export const ownerFromLoops=loops=>{const owner=[];loops.forEach((l,f)=>{for(let i=0;i<l.length-2;i++)owner.push(f)});return owner};
export const checkLoops=(loops,vertexCount)=>Array.isArray(loops)&&loops.length>0&&loops.length<=MAX_TRIANGLES&&loops.every(l=>Array.isArray(l)&&l.length>=3&&l.length<=1024&&new Set(l).size===l.length&&l.every(i=>Number.isInteger(i)&&i>=0&&i<vertexCount));
export const triangleCount=loops=>loops.reduce((s,l)=>s+l.length-2,0);

// The edges of the loops, by position: {a,b} ids, f the face, i the corner. Two faces that meet along an edge share it even
// when each has its own copy of the vertices (a cube, a UV seam).
export function edgeMap(model){const map=new Map();model.loops.forEach((l,f)=>l.forEach((a,i)=>{const b=l[(i+1)%l.length],k=edgeKey(model.pos,a,b);if(!map.has(k))map.set(k,[]);map.get(k).push({f,i,a,b})}));return map}
export const faceVertices=(model,faces)=>[...new Set(faces.flatMap(f=>model.loops[f]))];
export const faceCenter=(model,f)=>{const l=model.loops[f],s=[0,0,0];for(const i of l){s[0]+=model.pos[3*i];s[1]+=model.pos[3*i+1];s[2]+=model.pos[3*i+2]}return mul(s,1/l.length)};
// Face normal (unit) and area.
export function faceNormal(model,f){const n=loopNormal(model.pos,model.loops[f]),l=len(n);return {normal:l>1e-12?mul(n,1/l):[0,0,0],area:l/2}}

class Work{
 constructor(m){this.pos=Array.from(m.pos);this.uv=m.uv?Array.from(m.uv):null;this.loops=m.loops.map(l=>l.slice());this.touched=new Set();this.alive=m.loops.map(()=>true)}
 point(i){return vertexAt(this.pos,i)}
 st(i){return this.uv?[this.uv[2*i],this.uv[2*i+1]]:null}
 vertex(p,st){const i=this.pos.length/3;this.pos.push(p[0],p[1],p[2]);if(this.uv)this.uv.push(st?st[0]:0,st?st[1]:0);return i}
 // A vertex between the vertices i and j of one face, at t from i: it takes the UV of that face.
 between(i,j,t){return this.vertex(lerp(this.point(i),this.point(j),t),this.uv?lerp(this.st(i),this.st(j),t):null)}
 face(loop){this.loops.push(loop);this.alive.push(true);return this.loops.length-1}
 // Closes the work: drops dead faces and unused vertices, renumbers, validates. map[old]=new (or −1).
 finish(select={}){
  const faceMap=new Map(),loops=[];this.loops.forEach((l,f)=>{if(this.alive[f]){faceMap.set(f,loops.length);loops.push(l)}});
  const used=new Set(loops.flat()),vmap=new Int32Array(this.pos.length/3).fill(-1),pos=[],uv=this.uv?[]:null;let n=0;
  for(let i=0;i<vmap.length;i++)if(used.has(i)){vmap[i]=n++;pos.push(this.pos[3*i],this.pos[3*i+1],this.pos[3*i+2]);if(uv)uv.push(this.uv[2*i],this.uv[2*i+1])}
  const out=loops.map(l=>l.map(i=>vmap[i]));
  if(n>MAX_VERTICES||triangleCount(out)>MAX_TRIANGLES||!pos.every(Number.isFinite)||!checkLoops(out,n))throw Error('Résultat topologique invalide ou budget dépassé.');
  for(const l of out)if(l.length>3)triangulateLoop(pos,l);
  const f=select.faces?select.faces.map(x=>faceMap.get(x)).filter(x=>x!==undefined):[],v=select.vertices?select.vertices.map(x=>vmap[x]).filter(x=>x>=0):[];
  const touched=[...this.touched].map(x=>vmap[x]).filter(x=>x>=0);
  return {model:{pos,uv,loops:out},selection:{faces:f,vertices:v},vertexMap:vmap,touched};
 }
}
const checkFaces=(model,faces)=>{if(!Array.isArray(faces)||!faces.length||new Set(faces).size!==faces.length||faces.some(f=>!Number.isInteger(f)||f<0||f>=model.loops.length))throw Error('Faces invalides.')};

// Faces that touch along an edge (by position) form one group; a group is extruded as one piece along its mean normal.
function groupFaces(model,faces){
 const set=new Set(faces),parent=new Map(faces.map(f=>[f,f])),root=f=>{while(parent.get(f)!==f){parent.set(f,parent.get(parent.get(f)));f=parent.get(f)}return f};
 for(const uses of edgeMap(model).values()){const mine=uses.filter(u=>set.has(u.f));for(let i=1;i<mine.length;i++)parent.set(root(mine[i].f),root(mine[0].f))}
 const groups=new Map();for(const f of faces){const r=root(f);if(!groups.has(r))groups.set(r,[]);groups.get(r).push(f)}return [...groups.values()];
}
const selectedEdgeUses=(model,faces)=>{const set=new Set(faces),map=new Map();for(const [k,uses] of edgeMap(model)){const mine=uses.filter(u=>set.has(u.f));if(mine.length)map.set(k,mine)}return map};

// Extrusion of faces along their normal. Each connected group moves as one piece: its walls are only on its outline, and an
// edge shared by two selected faces gets no wall. Walls are quads that reuse the original vertices (so the surface stays
// connected) and the cap's new ones; the cap copies the UV of the face, the sides need an unwrap.
export function extrudeFaces(model,faces,distance){
 checkFaces(model,faces);if(!Number.isFinite(distance)||Math.abs(distance)<1e-6||Math.abs(distance)>100)throw Error('Paramètres de face invalides.');
 const w=new Work(model),capOf=new Map(),shared=selectedEdgeUses(model,faces);
 for(const group of groupFaces(model,faces)){
  let n=[0,0,0];for(const f of group)n=add(n,loopNormal(model.pos,model.loops[f]));const l=len(n);if(l<1e-10)throw Error('Face dégénérée.');
  const offset=mul(n,distance/l);
  for(const f of group){const loop=model.loops[f],cap=loop.map(i=>w.vertex(add(w.point(i),offset),w.st(i)));capOf.set(f,cap);loop.forEach(i=>w.touched.add(i))}
 }
 for(const f of faces){
  const loop=model.loops[f],cap=capOf.get(f);
  loop.forEach((a,i)=>{const j=(i+1)%loop.length,uses=shared.get(edgeKey(model.pos,a,loop[j]));if(uses.length>1)return;w.face([a,loop[j],cap[j],cap[i]])});
  w.loops[f]=cap;
 }
 return w.finish({faces});
}

// Inset of faces towards their centre; every face gets its own ring of quads that reuse the outer vertices, so UV and
// normals around the face are left alone. The inner vertices interpolate the UV between the corners and the centre.
export function insetFaces(model,faces,amount){
 checkFaces(model,faces);if(!Number.isFinite(amount)||amount<=0||amount>=1)throw Error('Paramètres de face invalides.');
 const w=new Work(model);
 for(const f of faces){
  const loop=model.loops[f],c=faceCenter(model,f),cs=model.uv?loop.reduce((s,i)=>[s[0]+model.uv[2*i]/loop.length,s[1]+model.uv[2*i+1]/loop.length],[0,0]):null;
  const inner=loop.map(i=>w.vertex(lerp(w.point(i),c,amount),w.uv?lerp(w.st(i),cs,amount):null));
  const before=loopNormal(model.pos,loop),after=loopNormal(w.pos,inner);if(dot(before,after)<=0||(()=>{try{triangulateLoop(w.pos,inner);return false}catch{return true}})())throw Error('Inset impossible : face non convexe.');
  loop.forEach((a,i)=>{const j=(i+1)%loop.length;w.face([a,loop[j],inner[j],inner[i]])});w.loops[f]=inner;
 }
 return w.finish({faces});
}

// Chamfer of one interior edge between two faces, whatever their size: the two faces give up a strip of the given fraction
// of their adjacent edges, a quad fills it. At the ends the third face (a valence-3 vertex: a cube corner) loses its
// corner, a vertex with more faces keeps it and receives a small triangle. Each face cuts with its own UV.
export function bevelPolygonEdge(model,ids,fraction){
 if(!Array.isArray(ids)||ids.length!==2||ids[0]===ids[1]||!Number.isFinite(fraction)||fraction<=0||fraction>=.49)throw Error('Arête et largeur entre 0 et 0.49 requises.');
 const edges=edgeMap(model),uses=edges.get(edgeKey(model.pos,ids[0],ids[1]));
 if(!uses||uses.length!==2||uses[0].f===uses[1].f)throw Error('Arête intérieure entre deux faces requise (cette arête est au bord du maillage).');
 const P=uses[0],Q=uses[1];if(keyOf(model.pos,P.a)!==keyOf(model.pos,Q.b)||keyOf(model.pos,P.b)!==keyOf(model.pos,Q.a))throw Error('Orientation incohérente des faces.');
 const w=new Work(model),pl=model.loops[P.f],ql=model.loops[Q.f],at=(l,i)=>l[(i+l.length)%l.length];
 // P runs prev→A→B→next, Q runs prevQ→B→A→nextQ.
 const a1=w.between(P.a,at(pl,P.i-1),fraction),b1=w.between(P.b,at(pl,P.i+2),fraction);
 const b2=w.between(Q.a,at(ql,Q.i-1),fraction),a2=w.between(Q.b,at(ql,Q.i+2),fraction);
 // The corner pair (i, i+1) is replaced in place, also when it wraps around the end of the loop.
 const rebuild=(l,i,x,y)=>{const out=[];for(let k=0;k<l.length;k++){if(k===i)out.push(x);else if(k===(i+1)%l.length)out.push(y);else out.push(l[k])}return out};
 w.loops[P.f]=rebuild(pl,P.i,a1,b1);w.loops[Q.f]=rebuild(ql,Q.i,b2,a2);
 w.touched.add(P.a).add(P.b).add(Q.a).add(Q.b);
 w.face([b1,a1,a2,b2]);
 // The two ends. end = {pc: cut of P, qc: cut of Q, key: key of the vertex}
 const ends=[{key:keyOf(model.pos,P.a),pc:a1,qc:a2,pn:keyOf(model.pos,at(pl,P.i-1)),qn:keyOf(model.pos,at(ql,Q.i+2))},{key:keyOf(model.pos,P.b),pc:b1,qc:b2,pn:keyOf(model.pos,at(pl,P.i+2)),qn:keyOf(model.pos,at(ql,Q.i-1))}];
 for(const end of ends){
  const others=[];model.loops.forEach((l,f)=>{if(f===P.f||f===Q.f)return;const c=l.findIndex(i=>keyOf(model.pos,i)===end.key);if(c>=0)others.push({f,c,l})});
  if(!others.length)continue;
  const cutsOn=(o,k)=>{ // which neighbours of the corner lie on the edge towards key k
   const L=o.l,u=at(L,o.c-1),v=at(L,o.c+1);return {left:keyOf(model.pos,u)===k,right:keyOf(model.pos,v)===k,u,v,corner:L[o.c]}};
  const sides=[];
  for(const o of others){
   const eP=cutsOn(o,end.pn),eQ=cutsOn(o,end.qn);
   const newLoop=[];const L=o.l;
   // insert, around the corner, the cut that belongs to the edge to the P-neighbour (cp) and to the Q-neighbour (cq)
   const cp=eP.left||eP.right?w.between(L[o.c],eP.left?eP.u:eP.v,fraction):-1,cq=eQ.left||eQ.right?w.between(L[o.c],eQ.left?eQ.u:eQ.v,fraction):-1;
   const left=eP.left?cp:eQ.left?cq:-1,right=eP.right?cp:eQ.right?cq:-1;
   const dropCorner=others.length===1&&left>=0&&right>=0;
   for(let k=0;k<L.length;k++){
    if(k!==o.c){newLoop.push(L[k]);continue}
    if(left>=0)newLoop.push(left);
    if(!dropCorner)newLoop.push(L[k]);
    if(right>=0)newLoop.push(right);
   }
   w.loops[o.f]=newLoop;w.touched.add(L[o.c]);
   if(eP.left||eP.right)sides.push({kind:'p',cut:cp,right:eP.right,corner:L[o.c]});
   if(eQ.left||eQ.right)sides.push({kind:'q',cut:cq,right:eQ.right,corner:L[o.c]});
  }
  if(others.length>1||(others.length===1&&!(sides.filter(s=>s.kind==='p').length&&sides.filter(s=>s.kind==='q').length))){
   const sp=sides.find(s=>s.kind==='p'),sq=sides.find(s=>s.kind==='q');
   if(!sp||!sq)throw Error('Sommet de bord ou non manifold : chanfrein impossible ici.');
   // The little triangle closes the hole: it runs opposite to the neighbour edge that ends at the corner.
   w.face(sp.right?[sp.cut,sp.corner,sq.cut]:[sq.cut,sp.corner,sp.cut]);
  }
 }
 return w.finish({vertices:[a1,b1,a2,b2]});
}

// Vertices brought to one point. All the copies that sit at the same place move together; each face keeps its vertices
// (and so its UV). A face that ends up with fewer than three distinct corners is removed.
export function mergeVertices(model,ids,mode='center'){
 const uniq=[...new Map(ids.map(i=>[keyOf(model.pos,i),i])).values()];
 if(!Array.isArray(ids)||uniq.length<2||ids.some(i=>!Number.isInteger(i)||i<0||i>=model.pos.length/3))throw Error('Sélectionne au moins deux sommets à fusionner.');
 if(!['center','first','last'].includes(mode))throw Error('Mode de fusion inconnu.');
 const target=mode==='first'?vertexAt(model.pos,uniq[0]):mode==='last'?vertexAt(model.pos,uniq.at(-1)):mul(uniq.reduce((s,i)=>add(s,vertexAt(model.pos,i)),[0,0,0]),1/uniq.length);
 const keys=new Set(uniq.map(i=>keyOf(model.pos,i))),w=new Work(model),moved=[];
 for(let i=0;i<w.pos.length/3;i++)if(keys.has(keyOf(model.pos,i))){w.pos[3*i]=target[0];w.pos[3*i+1]=target[1];w.pos[3*i+2]=target[2];moved.push(i);w.touched.add(i)}
 model.loops.forEach((loop,f)=>{
  const hit=loop.filter(i=>keys.has(keyOf(model.pos,i)));if(hit.length<2)return;
  if(loop.length-hit.length+1<3){w.alive[f]=false;return}
  if(!isContiguous(loop.map(i=>keys.has(keyOf(model.pos,i)))))throw Error('La fusion rendrait une face invalide (sommets non consécutifs).');
  let kept=false;w.loops[f]=loop.filter(i=>{if(!keys.has(keyOf(model.pos,i)))return true;if(kept)return false;kept=true;return true});
 });
 return w.finish({vertices:[moved[0]]});
}
function isContiguous(flags){const n=flags.length;let changes=0;for(let i=0;i<n;i++)if(flags[i]!==flags[(i+1)%n])changes++;return changes<=2}

// Dissolve edges: the two faces on each edge become one polygon. A seam in the UV (the two sides do not agree on the UV of
// the edge) is refused: the merged face would have to give up one side's mapping.
export function dissolveEdges(model,edges){
 if(!Array.isArray(edges)||!edges.length||edges.some(e=>!Array.isArray(e)||e.length!==2||e[0]===e[1]))throw Error('Arêtes invalides.');
 const w=new Work(model),wanted=[...new Map(edges.map(e=>[edgeKey(model.pos,e[0],e[1]),e])).values()],changed=new Set();let made=0;
 for(const e of wanted){
  const k=edgeKey(w.pos,e[0],e[1]),uses=[];w.loops.forEach((l,f)=>{if(!w.alive[f])return;l.forEach((a,i)=>{const b=l[(i+1)%l.length];if(edgeKey(w.pos,a,b)===k)uses.push({f,i,a,b})})});
  if(uses.length===2&&uses[0].f===uses[1].f)continue; // a spike left by an earlier dissolve is removed below
  if(uses.length!==2)throw Error('Chaque arête dissoute doit séparer exactement deux faces.');
  let [P,Q]=uses;if(keyOf(w.pos,P.a)!==keyOf(w.pos,Q.b))[P,Q]=[Q,P];
  if(keyOf(w.pos,P.a)!==keyOf(w.pos,Q.b)||keyOf(w.pos,P.b)!==keyOf(w.pos,Q.a))throw Error('Orientation incohérente des faces.');
  if(w.uv&&(!sameUV(w,P.a,Q.b)||!sameUV(w,P.b,Q.a)))throw Error('Couture UV sur cette arête : la dissolution changerait les UV.');
  const pl=w.loops[P.f],ql=w.loops[Q.f],rot=(l,i)=>l.slice(i).concat(l.slice(0,i));
  const pr=rot(pl,(P.i+1)%pl.length);               // starts at B, ends at A
  const qr=rot(ql,(Q.i+2)%ql.length);               // starts after A, ends at B
  const merged=pr.concat(qr.slice(0,qr.length-2));  // …A then Q's own vertices up to the one before B
  if(new Set(merged).size!==merged.length)throw Error('Dissolution impossible : la face se toucherait elle-même.');
  w.loops[P.f]=merged;w.alive[Q.f]=false;[...pl,...ql].forEach(i=>w.touched.add(i));changed.add(P.f);made++;
 }
 // spikes: a vertex whose two neighbours in the loop are at the same place (what remains when every edge around a vertex has gone)
 w.loops.forEach((l,f)=>{if(!w.alive[f])return;let again=true;while(again&&l.length>3){again=false;for(let i=0;i<l.length;i++){const a=l[(i+l.length-1)%l.length],b=l[(i+1)%l.length];if(keyOf(w.pos,a)===keyOf(w.pos,b)){const rm=new Set([l[i],b]);w.loops[f]=l=l.filter(x=>!rm.has(x));again=true;changed.add(f);made++;break}}}});
 if(!made)throw Error('Rien à dissoudre.');
 const faces=[...changed].filter(f=>w.alive[f]);
 return w.finish({faces});
}
const sameUV=(w,a,b)=>Math.abs(w.uv[2*a]-w.uv[2*b])<1e-6&&Math.abs(w.uv[2*a+1]-w.uv[2*b+1])<1e-6;

// Dissolve vertices: a vertex between two faces is removed from both; a vertex with more faces disappears with all its edges.
export function dissolveVertices(model,ids){
 if(!Array.isArray(ids)||!ids.length)throw Error('Sommets invalides.');
 let current=model,select={faces:[]};
 for(const key of new Set(ids.map(i=>keyOf(model.pos,i)))){
  const at=[];current.loops.forEach((l,f)=>{const c=l.findIndex(i=>keyOf(current.pos,i)===key);if(c>=0)at.push({f,c})});
  if(!at.length)continue;
  if(at.length<=2){
   const w=new Work(current);
   for(const {f,c} of at){if(current.loops[f].length<4)throw Error('Une face à trois sommets ne peut pas perdre un sommet : dissous-la.');w.loops[f]=current.loops[f].filter((_,k)=>k!==c);w.touched.add(current.loops[f][c])}
   const r=w.finish({faces:at.map(x=>x.f)});current=r.model;select=r.selection;continue;
  }
  // The fan of faces around the vertex becomes one polygon: each face contributes its boundary without the vertex, and the
  // faces are chained where one ends at the place the next one starts.
  const w=new Work(current),path=at.map(({f,c})=>{const l=current.loops[f],n=l.length;return {f,prev:l[(c+n-1)%n],next:l[(c+1)%n],seq:Array.from({length:n-1},(_,k)=>l[(c+1+k)%n])}});
  const startOf=new Map(path.map(p=>[keyOf(current.pos,p.next),p]));if(startOf.size!==path.length)throw Error('Sommet de bord ou non manifold : dissolution impossible.');
  const ring=[];let p=path[0];const seen=new Set();
  while(!seen.has(p)){seen.add(p);const out=p.seq.slice();if(ring.length){const joinA=ring.at(-1),joinB=out[0];if(current.uv&&!sameUV(w,joinA,joinB))throw Error('Couture UV sur ce sommet : la dissolution changerait les UV.');out.shift()}ring.push(...out);
   const nx=startOf.get(keyOf(current.pos,p.prev));if(!nx)throw Error('Sommet de bord ou non manifold : dissolution impossible.');p=nx}
  if(seen.size!==path.length||p!==path[0])throw Error('Sommet de bord ou non manifold : dissolution impossible.');
  if(keyOf(current.pos,ring.at(-1))!==keyOf(current.pos,ring[0]))throw Error('Sommet de bord ou non manifold : dissolution impossible.');
  if(current.uv&&!sameUV(w,ring.at(-1),ring[0]))throw Error('Couture UV sur ce sommet : la dissolution changerait les UV.');
  ring.pop();if(new Set(ring).size!==ring.length)throw Error('Dissolution impossible : la face se toucherait elle-même.');
  path.forEach(x=>{w.alive[x.f]=false;current.loops[x.f].forEach(i=>w.touched.add(i))});const first=w.face(ring);
  const r=w.finish({faces:[first]});current=r.model;select=r.selection;
 }
 return {model:current,selection:select};
}

// Dissolve faces: the selected faces that touch along an edge become one polygon.
export function dissolveFaces(model,faces){
 checkFaces(model,faces);const set=new Set(faces),edges=[];
 for(const uses of edgeMap(model).values()){const mine=uses.filter(u=>set.has(u.f));if(mine.length===2&&uses.length===2)edges.push([mine[0].a,mine[0].b])}
 if(!edges.length)throw Error('Sélectionne au moins deux faces adjacentes.');
 return dissolveEdges(model,edges);
}

// Triangulate: the faces become independent triangles; the vertices stay as they are.
export function triangulateFaces(model,faces){
 checkFaces(model,faces);const w=new Work(model);const out=[];
 for(const f of faces){if(model.loops[f].length===3){out.push(f);continue}const tris=triangulateLoop(model.pos,model.loops[f]);w.loops[f]=tris[0];out.push(f);for(const t of tris.slice(1))out.push(w.face(t));model.loops[f].forEach(i=>w.touched.add(i))}
 return w.finish({faces:out});
}

// Edges of a face selection, as pairs of ids, for the outline.
export const faceEdges=(model,f)=>model.loops[f].map((a,i)=>[a,model.loops[f][(i+1)%model.loops[f].length]]);
// Boundary edge of a face nearest to a point (for picking in edge mode). Diagonals of the triangulation are never offered.
export function nearestFaceEdge(model,f,point){
 let best=null,score=Infinity;for(const [a,b] of faceEdges(model,f)){const A=vertexAt(model.pos,a),B=vertexAt(model.pos,b),d=sub(B,A),l2=dot(d,d),t=l2?Math.max(0,Math.min(1,dot(sub(point,A),d)/l2)):0,q=add(A,mul(d,t)),s=dot(sub(point,q),sub(point,q));if(s<score){score=s;best=[a,b]}}return best;
}
export function nearestFaceVertex(model,f,point){let best=-1,score=Infinity;for(const i of model.loops[f]){const p=vertexAt(model.pos,i),d=sub(p,point),s=dot(d,d);if(s<score){score=s;best=i}}return best}
export const polygonStats=loops=>({triangles:loops.filter(l=>l.length===3).length,quads:loops.filter(l=>l.length===4).length,ngons:loops.filter(l=>l.length>4).length});
