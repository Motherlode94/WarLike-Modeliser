// Merge duplicate influences, keep four strongest and normalize explicitly.
export function normalizeSkinWeights(data,count,bones){
 if(!Number.isInteger(count)||count<1||count>100000||!Number.isInteger(bones)||bones<2||!data||data.indices.length!==count*4||data.weights.length!==count*4)throw Error('Dimensions de skin invalides.');
 const indices=[],weights=[];
 for(let i=0;i<count;i++){
  const combined=new Map();
  for(let j=0;j<4;j++){const k=i*4+j,b=data.indices[k],w=data.weights[k];if(!Number.isInteger(b)||b<0||b>=bones||!Number.isFinite(w)||w<0)throw Error('Influence invalide.');if(w>0)combined.set(b,(combined.get(b)||0)+w);}
  const entries=[...combined].sort((a,b)=>b[1]-a[1]||a[0]-b[0]),sum=entries.reduce((s,e)=>s+e[1],0);
  if(!Number.isFinite(sum)||sum<=0)throw Error('Sommet sans influence : '+i);
  for(let j=0;j<4;j++){indices.push(entries[j]?.[0]??0);weights.push((entries[j]?.[1]??0)/sum);}
 }
 return {indices,weights};
}
