'use strict';
// The old column extended 49 m beyond the last grid slot, behind the
// navigable road on some maps. Keep every unit in the first two rows.
function rollingStart(mat,key){
  const m=mat[0],right=m.slice(0,3),forward=m.slice(6,9);
  const rows=qrRelayRoads[key][0],first=rows[0];
  const bands=first[10]?.length?first[10]:rows[1]?.[0]<16?rows[1][10]||[]:[];
  // Use the grid's own axes behind station zero. Never centre a pair
  // across a divider. Keep the original height, pitch and bank.
  const lateral=right.reduce((v,k,i)=>v+k*(m[9+i]-first[2+i]),1.35);
  const gap=([l,h])=>Math.max(0,l-lateral,lateral-h);
  const band=bands.reduce((a,b)=>!a||gap(b)<gap(a)?b:a,null);
  const narrow=!band||band[1]-band[0]<5.3;
  // On the bridge, the rear pair sits behind traversable navigation even
  // at -18.5 m. Fit all four across the same undivided road instead.
  const bridge=(key===2471855321||key===902155031)&&band&&band[1]-band[0]>=15;
  const padding=narrow?1.05:bridge?5.95:2.65;
  const center=band?Math.min(band[1]-padding,Math.max(band[0]+padding,lateral))-lateral:
    Math.max(-2,Math.min(2,-lateral));
  const layout=bridge?[[-1.4,-9.25],[1.4,-10.65],[-4.2,-10.65],[4.2,-9.25]]:
    narrow?[[0,-10],[0,-16],[0,-22],[0,-28]]:
    [[-1.6,-11.5],[1.6,-12.5],[-1.6,-18.5],[1.6,-19.5]];
  return layout.map(([x,z])=>{
    const row=m.slice();
    for(let i=0;i<3;i++)row[9+i]+=right[i]*(center+x+1.35)+forward[i]*(z+16);
    return row;
  });
}
// A stationary starter may be behind the first sample of every trail.
// Establish a conservative station-zero anchor only for the original
// actor close to its verified spawn. A real road sample supersedes it.
function launchAnchor(r,u,p){
  if(r.t>1||u.j>=r.plan.count||u.dead||u.anchor||u.request||u.waiting||u.transfer||
     !u.id||u.id===r.humanId||!r.mat[u.j])return;
  const origin=r.mat[u.j].slice(9),road=qrRelayRoads[r.route][0][0];
  if(relayDistance(p,origin)>15||relayDistance(p,relayXYZ(road))>125)return;
  const z=(p[0]-road[2])*road[5]+(p[2]-road[4])*road[7];
  if(z< -20)u.anchor={id:u.id,pos:p.slice(),arc:0,start:true};
}

// One instance per live race. The camera handle belongs to a single push;
// nested modes and a switch to the next crash shot can overlap.
function makeCinema(r,heal,log){
  const views=new Map();
  let release=null,protectedNow=false,blocked=0;
  function clear(){
    r.slow=0;
    r.hitsDue.length=0;
    r.receivers.clear();
    r.police?.resetCapture();
    heal(r);
  }
  function push(label,id,stack){
    if(!r.live||r.failure||!id||/lookback|busted/i.test(label)||
       !/takeout|takedown|\/crashes\/|deathstate|rewind/i.test(label))return;
    views.set(id,stack);release=null;
    protectedNow=true;
    log(['cinema-in',r.t,id,label,views.size,r.slow||0,!!r.police?.capturing()]);
    clear();
  }
  function pop(id){
    if(!views.delete(id))return;
    log(['cinema-pop',r.t,id,views.size]);
    // Cover a queued DeathState delay (100 ms) and one simulation tick.
    if(!views.size)release=r.t+.15;
  }
  function tick(){
    if(!protectedNow)return;
    // A replacement may truncate the camera stack without an explicit pop.
    for(const [id,contains] of views)if(contains&&!contains(id))pop(id);
    clear();
    if(release!=null&&r.t>=release){
      protectedNow=false;
      log(['cinema-out',r.t,blocked]);
      blocked=0;
    }
  }
  return {push,pop,tick,get active(){return protectedNow},block(){blocked++}};
}

