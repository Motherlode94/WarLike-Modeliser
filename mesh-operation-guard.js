// Shared limits for topology-changing operations. Reject attributes that these
// operations cannot preserve rather than silently dropping authored data.
export function validateTopologyInput(g){
 const p=g.attributes.position,u=g.attributes.uv;
 if(!p||p.itemSize!==3||p.count<3||p.count>100000||!Array.from(p.array).every(Number.isFinite))throw Error('Positions invalides.');
 if(u&&(u.itemSize!==2||u.count!==p.count||!Array.from(u.array).every(Number.isFinite)))throw Error('UV invalides.');
 if(Object.keys(g.attributes).some(k=>!['position','normal','uv'].includes(k))||Object.values(g.morphAttributes||{}).some(a=>a.length))throw Error('Attributs de maillage non pris en charge par cette opération.');
 if(g.groups?.some(x=>x.materialIndex!==0))throw Error('Maillage multi-matériau non pris en charge.');
 const indices=g.index?Array.from(g.index.array):Array.from({length:p.count},(_,i)=>i);
 if(indices.length%3||indices.length>600000||indices.some(i=>!Number.isInteger(i)||i<0||i>=p.count))throw Error('Indices invalides.');
 return indices;
}
export function validateTopologyOutput(positions,uv,indices){
 const count=positions.length/3;
 if(!Number.isInteger(count)||count>100000||indices.length>600000||indices.length%3||!positions.every(Number.isFinite)||indices.some(i=>!Number.isInteger(i)||i<0||i>=count)||uv&&(uv.length!==count*2||!uv.every(Number.isFinite)))throw Error('Résultat topologique invalide ou budget dépassé.');
}
// Face groups only mean something when the mesh draws them with several materials. Three.js primitives (box,
// cylinder, cone) always carry groups, even for a single material: on such a mesh they are dropped so that the
// topology operations accept it. A mesh that really uses an array of materials keeps its groups, and
// validateTopologyInput keeps refusing it. Returns true when groups were removed.
export function dropUnusedMaterialGroups(geometry,material){
 if(!geometry||Array.isArray(material)||!geometry.groups?.length)return false;
 geometry.clearGroups();return true;
}
