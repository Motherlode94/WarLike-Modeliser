// Connected UV components using shared vertex indices. Seams with split
// indices remain distinct; coincident but unrelated islands are never welded.
export function uvIslands(indices,count){
 if(!Number.isInteger(count)||count<0||count>100000||indices.length%3||indices.length>600000)throw Error('Topologie UV invalide.');
 const parents=Array.from({length:count},(_,i)=>i),used=new Set();
 const root=i=>{while(parents[i]!==i){parents[i]=parents[parents[i]];i=parents[i]}return i};
 const join=(a,b)=>{a=root(a);b=root(b);if(a!==b)parents[Math.max(a,b)]=Math.min(a,b)};
 for(let i=0;i<indices.length;i+=3){const [a,b,c]=indices.slice(i,i+3);for(const v of [a,b,c]){if(!Number.isInteger(v)||v<0||v>=count)throw Error('Indice UV invalide.');used.add(v)}join(a,b);join(a,c);}
 const groups=new Map();for(const v of used){const r=root(v);if(!groups.has(r))groups.set(r,[]);groups.get(r).push(v);}
 return [...groups.values()].map(v=>v.sort((a,b)=>a-b)).sort((a,b)=>a[0]-b[0]);
}
export function transformUVIsland(uv,ids,{du=0,dv=0,scale=1,degrees=0}={}){
 if(!ids.length||![du,dv,scale,degrees].every(Number.isFinite)||scale<=0||scale>100||Math.abs(du)>100||Math.abs(dv)>100)throw Error('Transformation UV invalide.');
 if(new Set(ids).size!==ids.length||ids.some(i=>!Number.isInteger(i)||i<0||i*2+1>=uv.length||!Number.isFinite(uv[i*2])||!Number.isFinite(uv[i*2+1])))throw Error('Îlot UV invalide.');
 const center=ids.reduce((a,i)=>[a[0]+uv[i*2]/ids.length,a[1]+uv[i*2+1]/ids.length],[0,0]),r=degrees*Math.PI/180,c=Math.cos(r),s=Math.sin(r),out=Array.from(uv);
 for(const i of ids){const x=(uv[i*2]-center[0])*scale,y=(uv[i*2+1]-center[1])*scale;out[i*2]=x*c-y*s+center[0]+du;out[i*2+1]=x*s+y*c+center[1]+dv;}
 if(!out.every(Number.isFinite))throw Error('UV non finis.');return out;
}
