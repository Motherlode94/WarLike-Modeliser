// Select nearest actual triangle edge, not the two nearest vertices.
const distance=(a,b)=>a.reduce((s,v,i)=>s+(v-b[i])**2,0);
export function segmentDistanceSquared(p,a,b){
 const d=b.map((v,i)=>v-a[i]),len=d.reduce((s,v)=>s+v*v,0);
 const t=len?Math.max(0,Math.min(1,d.reduce((s,v,i)=>s+v*(p[i]-a[i]),0)/len)):0;
 return distance(p,a.map((v,i)=>v+t*d[i]));
}
export function pickTriangleElement(ids,positions,point,mode){
 if(ids.length!==3||positions.length!==3||!['vertex','edge','face'].includes(mode))throw Error('Sélection invalide.');
 if(mode==='face')return ids.slice();
 if(mode==='vertex')return [ids[positions.map(v=>distance(v,point)).reduce((best,v,i,all)=>v<all[best]?i:best,0)]];
 const edges=[[0,1],[1,2],[2,0]],scores=edges.map(([a,b])=>segmentDistanceSquared(point,positions[a],positions[b]));
 const best=scores.reduce((j,v,i)=>v<scores[j]?i:j,0);
 return edges[best].map(i=>ids[i]);
}
