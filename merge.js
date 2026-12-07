// Three-way merge by immutable ornament ID; deletion versus edit is a conflict.
export function merge(before,ours,theirs){
  const maps=[before,ours,theirs].map(xs=>new Map(xs.map(x=>[x.id,x]))),items=[],conflicts=[];
  const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  for(const id of new Set([...maps[0].keys(),...maps[1].keys(),...maps[2].keys()])){
    const [b,o,t]=maps.map(m=>m.get(id));let v;
    if(eq(o,t))v=o;else if(eq(o,b))v=t;else if(eq(t,b))v=o;else{conflicts.push(id);continue;}if(v)items.push(v);
  }return {items,conflicts};
}
