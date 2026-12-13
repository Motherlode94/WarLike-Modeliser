// Shared limits for topology-changing operations. Reject attributes that these
// operations cannot preserve rather than silently dropping authored data.
export function validateTopologyInput(g){
 const p=g.attributes.position,u=g.attributes.uv;
 if(!p||p.itemSize!==3||p.count<3||p.count>100000||!Array.from(p.array).every(Number.isFinite))throw Error('Positions invalides.');
 if(u&&(u.itemSize!==2||u.count!==p.count||!Array.from(u.array).every(Number.isFinite)))throw Error('UV invalides.');
 if(Object.keys(g.attributes).some(k=>!['position','normal','uv'].includes(k))||Object.values(g.morphAttributes||{}).some(a=>a.length))throw Error('Attributs de maillage non pris en charge par cette opération.');
 // Three.js primitives (box, cylinder, cone) carry one face group per part, all drawn with the same single material. The
 // workspace marks its geometries `materialSlots=1`; any other geometry whose groups use another slot is truly multi-material.
 if(g.userData?.materialSlots!==1&&g.groups?.some(x=>x.materialIndex!==0))throw Error('Maillage multi-matériau non pris en charge.');
 const indices=g.index?Array.from(g.index.array):Array.from({length:p.count},(_,i)=>i);
 if(indices.length%3||indices.length>600000||indices.some(i=>!Number.isInteger(i)||i<0||i>=p.count))throw Error('Indices invalides.');
 return indices;
}
export function validateTopologyOutput(positions,uv,indices){
 const count=positions.length/3;
 if(!Number.isInteger(count)||count>100000||indices.length>600000||indices.length%3||!positions.every(Number.isFinite)||indices.some(i=>!Number.isInteger(i)||i<0||i>=count)||uv&&(uv.length!==count*2||!uv.every(Number.isFinite)))throw Error('Résultat topologique invalide ou budget dépassé.');
}
