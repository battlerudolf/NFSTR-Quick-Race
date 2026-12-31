'use strict';
// Positions are in the local road basis (X points to the driver's left).
// The template describes physical dimensions, never the number of racers.
function policeType(config,level,seed,call){
  if(level==='Low')return null;
  const w=config.weights[level],roll=100*blockRoll(seed^0x741df239,call);
  return roll<w.moving?'moving':roll<w.moving+w.static?'static':'hybrid';
}
function policeRowCount(config,width){
  if(width<2*config.vehicle.width+2.2)return 0;
  return Math.min(config.rowMax,Math.max(2,Math.floor(width/(config.vehicle.length*.87))));
}
function policePose(row,band,x,z=0,angle=0){
  const [lo,hi]=band,b=roadBands(row).find(([l,r])=>l<=x&&x<=r);
  if(!b||x<lo||x>hi)throw Error('outside police carriageway');
  const p=row.slice(),f=relayPose(row),sn=Math.sin(angle),cs=Math.cos(angle);
  const bank=b[3]+(b[4]-b[3])*(x-b[0])/(b[1]-b[0]);
  for(let i=0;i<3;i++){
    p[2+i]+=f[i]*x+f[6+i]*z;
    p[5+i]=f[i]*sn+f[6+i]*cs;
  }
  p[3]+=bank;p[0]+=z;
  return p;
}
function policeShape(style,seed,i,n,tilt,tight){
  const alternate=i%2?-1:1,center=i-(n-1)/2;
  const offset=tight?-alternate*3.15:0;
  const slope=Math.min(tilt,Math.PI*.34);
  const face=n===3&&i===2?-1:alternate;
  if(style==='noses')return [face*tilt,offset];
  if(style==='tails')return [face*tilt+Math.PI,-offset];
  if(style==='diagonal'){
    const turn=seed<.5?1:-1;
    return [turn*slope+(i%2?Math.PI:0),turn*(tight?offset:center*2.7)];
  }
  if(style==='chevron'){
    const angle=Math.min(tilt,Math.PI*(.30+.055*Math.abs(center)));
    const inward=center<=0?1:-1;
    return [inward*angle+(seed<.5?0:Math.PI),offset+(tight?0:(Math.abs(center)-.5)*2.8)];
  }
  const flip=blockRoll(Math.floor(seed*0x7fffffff),i+1);
  return [alternate*Math.min(tilt,.9+.6*flip)+(flip<.5?Math.PI:0),offset+(tight?0:2*(flip-.5))];
}
function policeSeparated(a,b,L,W){
  const axes=[a.angle,b.angle].flatMap(t=>[[Math.sin(t),Math.cos(t)],[Math.cos(t),-Math.sin(t)]]);
  return axes.some(([x,z])=>{
    const half=t=>.5*(L*Math.abs(x*Math.sin(t)+z*Math.cos(t))+W*Math.abs(x*Math.cos(t)-z*Math.sin(t)));
    return Math.abs(x*(a.x-b.x)+z*(a.z-b.z))>=half(a.angle)+half(b.angle)+.14;
  });
}
function policeLayout(config,s,bandIndex,kind,gap=-1,variant=0){
  const band=s.bands[bandIndex];
  if(!band)return null;
  const [lo,hi]=band,width=hi-lo,center=(lo+hi)/2;
  const hybrid=kind==='hybrid',parked=kind!=='moving',moving=kind!=='static';
  const n=parked?policeRowCount(config,width):0;
  if(parked&&(!n||gap>=n||gap< -1||hybrid&&gap<0))return null;
  const motion=variant%6,style=config.formations[parked?(moving?Math.floor(variant/6):variant):0];
  const backward=!!(motion&1),dual=motion>=4;
  if(!style||moving&&((dual&&width<11.5)||variant<0))return null;
  const far=s.end[8]?s.end:s.brake;
  const row=hybrid&&backward?s.from:far;
  const actors=[],props=[],pitch=width/n;
  const {length:L,width:W}=config.vehicle;
  let aimArc=row[0];
  if(parked){
    const tight=pitch<L+.3;
    // Alternate nose directions, staggering the two rows in depth where
    // full crosswise footprints overlap. Keep the end corners off walls.
    const tilt=tight?Math.min(1.22,Math.max(.5,Math.asin(Math.min(.96,(pitch-.25)/L)))):Math.PI/2;
    const shape=Array.from({length:n},(_,i)=>policeShape(style,s.roll,i,n,tilt,tight));
    const half=Math.max(...shape.map(([a])=>(Math.abs(Math.sin(a))*L+Math.abs(Math.cos(a))*W)/2));
    const margin=Math.max(half+.22,pitch/2);
    if(width<2*margin+(tight?.9:W+.1))return null;
    const footprint=[];
    for(let i=0;i<n;i++){
      const x=lo+margin+i*(width-2*margin)/(n-1);
      const [angle,z]=shape[i];
      if(footprint.some(c=>!policeSeparated(c,{x,z,angle},L,W)))return null;
      footprint.push({x,z,angle});
      if(i!==gap){
        actors.push({j:config.staticSlots[i],row:policePose(row,band,x,z,angle),speed:0,parked:true,x,z,angle});
      }
      if(hybrid&&i!==gap)props.push(policePose(row,band,x,Math.min(z-4.8,-(tight?8+i%2*2:5)),Math.PI));
    }
    // A pure static block has a single transverse line. Only the road and
    // the full row size determine it, including when a cruiser is omitted.
    // Distribute the extra wide-road barrier instead of doubling the centre.
    if(!hybrid){
      const count=Math.min(config.propSlots,n+Number(width>=16&&!tight));
      const depth=tight?8.5:6+1.25*(n-2);
      const step=(width-pitch)/(count-1);
      for(let j=0;j<count;j++){
        const x=center+(j-(count-1)/2)*step;
        props.push(policePose(row,band,x,-depth,Math.PI));
      }
    }
  }
  if(moving){
    const start=backward?far:s.from,dest=backward?s.front:hybrid?s.rear:s.brake;
    if(!start[8]||!dest[8]||Math.abs(dest[0]-start[0])<48)return null;
    const direction=backward?Math.PI:0;
    const cnt=dual?config.movingMax:1;
    for(let p=0;p<cnt;p++){
      const side=dual?(p?1:-1):(motion&2?1:-1);
      const hand=side*(backward?-1:1);
      const j=config.movingSlots[hand>0?1:0];
      const want=hybrid&&!dual?lo+pitch*(gap+.5):center+side*Math.min(4,width/4);
      const x=Math.max(lo+1.6,Math.min(hi-1.6,want-side*(dual?.72:1.75)));
      const a=policePose(start,band,x,0,direction),d=policePose(dest,band,x,0,direction);
      if(actors.some(c=>relayDistance(relayXYZ(c.row),relayXYZ(a))<3.3))return null;
      actors.push({j,row:a,destination:d,speed:62*.44703,parked:false,x,angle:direction});
      aimArc=dest[0]+(backward?-15:15);
    }
  }
  const rollers=actors.filter(c=>!c.parked);
  // Extend the exclusion line beyond the waypoint to include the drift.
  const boards=props.filter(p=>rollers.every(c=>{
    const z=(p[0]-c.destination[0])*(backward?-1:1);
    if(z>36||z< -Math.abs(c.row[0]-c.destination[0])-6)return true;
    const x=(p[2]-c.destination[2])*c.destination[7]-(p[4]-c.destination[4])*c.destination[5];
    return Math.abs(x)>5;
  }));
  const first=Math.min(aimArc,row[0]),last=Math.max(aimArc,row[0]);
  return {kind,gap,n,variant,style:parked?style:null,bandIndex,band,actors,boards,first,last,
    arc:parked?row[0]:aimArc,approach:moving?Math.abs(rollers[0].row[0]-rollers[0].destination[0]):0};
}
function policeDraw(config,plan,call,n){
  const kind=policeType(config,plan.level,plan.code,call);
  if(!kind)return null;
  const missing=kind==='hybrid'||kind==='static'&&blockRoll(plan.code^0x297adde,call)<config.gapChance;
  return {kind,gap:missing?Math.floor(blockRoll(plan.code^0x47c826a1,call)*n):-1};
}
function policeSequence(config,plan){
  let call=0,due=config.cooldown,active=false;
  return {
    get call(){return call},get due(){return due},
    ready(t,pct){
      if(plan.level==='Low')return false;
      if(plan.level==='Moderate')return !active&&!call&&pct>=config.minimumProgress;
      if(t<due)return false;
      if(active){due=t+config.cooldown;return false}
      return true;
    },
    commit(t){if(active)throw Error('two police sites');active=true;call++;due=t+config.cooldown},
    clear(){active=false}
  };
}
if(typeof module!=='undefined')module.exports={policeType,policeLayout,policeRowCount,policeDraw,policeSequence,policeShape,policeSeparated};

'use strict';
// Two adjacent carriageways, or two halves of one broad uninterrupted
// roadway. Both sides use one road station and one lifecycle.
function wideBands(config,s){
  if(s.bands.length===2){
    const bands=s.bands.slice().sort((a,b)=>a[0]-b[0]);
    if(bands[0][1]>bands[1][0]||bands.some(([l,h,m])=>m<2||policeRowCount(config,h-l)!==2))return null;
    return bands;
  }
  if(s.bands.length!==1)return null;
  const [l,h,m]=s.bands[0],x=(l+h)/2;
  if(m<4||h-l<18.5||policeRowCount(config,x-l)!==2)return null;
  return [[l,x,Math.floor(m/2)],[x,h,Math.ceil(m/2)]];
}
function wideDraw(config,seed,call,kind){
  if(kind!=='double'&&kind!=='combined')throw Error('wide kind');
  if(kind==='double'&&blockRoll(seed^0x297adde,call)>=config.gapChance)return -1;
  return Math.floor(blockRoll(seed^0x47c826a1,call)*4);
}
function wideLayout(config,s,unused,kind,gap,variant){
  const bands=wideBands(config,s),hybrid=kind==='combined';
  if(!bands||!['double','combined'].includes(kind)||gap< -1||gap>3||hybrid&&gap<0)return null;
  const motion=variant%6,style=Math.floor(variant/6);
  const anchor=hybrid&&motion%2?s.from:s.end[8]?s.end:s.brake;
  const actors=[],boards=[],halves=[];
  let first=anchor[0],last=anchor[0],approach=0;
  for(let side=0;side<2;side++){
    const hole=gap>=0&&Math.floor(gap/2)===side?gap%2:-1;
    const rolling=hybrid&&hole>=0;
    const slots=config.staticSlots.slice(side*2,side*2+2);
    const site=rolling?{...s,bands}:{...s,bands,end:anchor,brake:anchor};
    const q=policeLayout({...config,staticSlots:slots},site,side,rolling?'hybrid':'static',
      hole,rolling?style*6+motion:style);
    if(!q||q.n!==2||q.arc!==anchor[0])return null;
    halves.push(q);
    actors.push(...q.actors);boards.push(...q.boards);
    first=Math.min(first,q.first);last=Math.max(last,q.last);approach=Math.max(approach,q.approach);
  }
  if(!hybrid){
    // Both halves form one board line even if only one bank is tight.
    const depth=Math.max(...boards.map(row=>anchor[0]-row[0]));
    boards.length=0;
    for(const half of halves){
      for(const row of half.boards){
        const dz=anchor[0]-depth-row[0];
        for(let i=0;i<3;i++)row[i+2]+=dz*anchor[i+5];
        row[0]=anchor[0]-depth;
        boards.push(row);
      }
    }
  }
  if(actors.some((a,i)=>actors.slice(0,i).some(b=>a.j===b.j||relayDistance(relayXYZ(a.row),relayXYZ(b.row))<3.25)))return null;
  if(boards.length>config.propSlots||boards.some((a,i)=>boards.slice(0,i).some(b=>relayDistance(relayXYZ(a),relayXYZ(b))<3.15)))return null;
  if(actors.some(c=>boards.some(b=>relayDistance(relayXYZ(c.row),relayXYZ(b))<3.35)))return null;
  return {actors,boards,kind,gap,variant,n:4,halves,first,last,approach,arc:anchor[0],
    band:[bands[0][0],bands[1][1]],style:config.formations[style]};
}
if(typeof module!=='undefined')module.exports={wideBands,wideLayout,wideDraw};

'use strict';
// In the local race direction a negative station is on the approach.
// The two Rural Highway drivers start between the row and the player.
// Independence Pass also uses an approaching unit on each side of the row.
function advanceLayout(cfg,s,b,gap,variant,paths){
  if(!paths||!s.bands[b]||gap<0)return null;
  const rows=paths[s.path],band=s.bands[b],[lo,hi]=band,width=hi-lo;
  const motion=variant%10,style=Math.floor((variant-30)/10);
  const split=motion===7,dual=motion===5||split;
  if(![1,3,5,7].includes(motion)||width<6.7||dual&&!split&&width<11.5)return null;
  const segment=rows.filter(x=>x[0]>=s.from[0]&&x[0]<=s.end[0]&&x[8]);
  function station(arc){
    const r=segment.reduce((a,v)=>!a||Math.abs(v[0]-arc)<Math.abs(a[0]-arc)?v:a,null);
    return r&&Math.abs(r[0]-arc)<8?r:null;
  }
  const anchor=split?station(s.from[0]+58):s.end[8]?s.end:s.brake;
  if(!anchor||!anchor[8])return null;
  const line=policeLayout(cfg,{...s,end:anchor,brake:anchor},b,'static',gap,style);
  if(!line)return null;
  const at=anchor[0],center=(lo+hi)/2,pitch=width/line.n;
  const movers=[],ends=[at],clamp=x=>Math.max(lo+1.6,Math.min(hi-1.6,x));
  function pose(row,x,angle=Math.PI,z=0){
    const basis=relayPose(row),p=row.slice(),cs=Math.cos(angle),sn=Math.sin(angle);
    const [l,h,,a,b]=roadBands(row).find(t=>t[0]<=x&&x<=t[1]);
    for(let i=0;i<3;i++){
      p[2+i]+=x*basis[i]+z*basis[6+i];
      p[5+i]=basis[i]*sn+basis[6+i]*cs;
    }
    p[3]+=a+(b-a)*(x-l)/(h-l);p[0]+=z;
    return p;
  }
  if(line.n===2&&width<8){
    // On a seven-metre road the original angle leaves less than two
    // metres beside the lone cruiser. Retain its facing but turn it in.
    const c=line.actors[0];
    const tilt=Math.min(.59,.39+.15*(width-6.7));
    c.angle=Math.atan2(Math.sign(Math.sin(c.angle))*Math.sin(tilt),Math.sign(Math.cos(c.angle))*Math.cos(tilt));
    const span=(cfg.vehicle.length*Math.sin(tilt)+cfg.vehicle.width*Math.cos(tilt))*.5;
    c.x=gap===0?hi-span-.25:lo+span+.25;
    c.row=pose(anchor,c.x,c.angle,c.z);
  }
  for(let i=0;i<(dual?2:1);i++){
    const beyond=split&&i===1;
    const start=station(at+(beyond?85:-14));
    const brake=station(at+(beyond?28:split?-43:-70));
    if(!start||!brake||start[0]-brake[0]<23)return null;
    const side=dual?(i?1:-1):(motion===1?-1:1);
    const limit=Math.max(.85,width/2-2.35);
    const want=dual?center+side*Math.min(4,width/4):lo+(gap+.5)*pitch;
    const x=dual&&!split?center+side*Math.max(1.7,Math.min(3,width/4-1.6)):
      clamp(center+Math.max(-limit,Math.min(limit,want-center))-side*(side<0?2.68:1.83));
    const j=cfg.movingSlots[side<0?1:0];
    movers.push({j,row:pose(start,x,Math.PI,beyond?0:-4),destination:pose(brake,x),x,side,
      speed:62*.44703,parked:false,angle:Math.PI,beyond});
    ends.push(brake[0]-16);
  }
  const actors=line.actors.concat(movers);
  if(actors.some((a,i)=>actors.slice(0,i).some(c=>relayDistance(relayXYZ(a.row),relayXYZ(c.row))<3.25)))return null;
  // Keep the remaining horses behind the departing unit with room for
  // the rear bumper. Leave both the opening and the opposite slide free.
  const boards=line.boards.filter(p=>{
    const x=(p[2]-anchor[2])*anchor[7]-(p[4]-anchor[4])*anchor[5];
    if(Math.abs(x-lo-(gap+.5)*pitch)<pitch*.5)return false;
    return actors.every(a=>relayDistance(relayXYZ(p),relayXYZ(a.row))>4.5)&&
      movers.every(c=>!c.beyond||c.destination[0]-p[0]>=32||Math.abs(c.x-x)>5);
  });
  return {...line,kind:'hybrid',variant,actors,boards,advance:split?'split':dual?'pair':'single',
    first:Math.min(...ends),last:Math.max(...ends),arc:at,
    approach:Math.max(...movers.map(c=>c.row[0]-c.destination[0]))};
}
if(typeof module!=='undefined')module.exports={advanceLayout};

'use strict';
// Variants 6..9: same two moving controllers as a parallel pair, but one
// starts and brakes two road samples ahead. Low bit reverses the approach.
function staggerLayout(cfg,s,b,variant){
  if(variant<6||variant>9||cfg.movingMax!==2||!s.bands[b])return null;
  const band=s.bands[b],[lo,hi,lanes]=band,width=hi-lo,center=(lo+hi)/2;
  if(lanes<2||width<6.7||width>=13||s.meters<105||![s.from,s.front,s.brake,s.rear].every(a=>a[8]))return null;
  const sign=variant%2?-1:1,actors=[],ends=[];
  function lane(row,x){
    const [left,right,,a,b]=roadBands(row).find(([l,h])=>x>=l&&x<=h);
    const v=row.slice(),basis=relayPose(row);
    for(let i=0;i<3;i++){v[2+i]+=x*basis[i];v[5+i]*=sign}
    v[3]+=a+(b-a)*(x-left)/(right-left);
    return v;
  }
  for(const [i,j] of cfg.movingSlots.entries()){
    const ahead=Number(variant>=8)===i;
    const start=sign>0?(ahead?s.front:s.from):(ahead?s.rear:s.brake);
    const goal=sign>0?(ahead?s.brake:s.rear):(ahead?s.from:s.front);
    const side=sign*(i?1:-1);
    // Median sideways travel measured on these Ford controllers.
    const lateral=Math.min(width/2-2.15,width*.26);
    const x=Math.max(lo+1.6,Math.min(hi-1.6,center+side*(lateral-(i?2.68:1.83))));
    const row=lane(start,x),destination=lane(goal,x);
    actors.push({j,row,destination,x,side,speed:62*.44703,parked:false,angle:sign>0?0:Math.PI});
    ends.push(goal[0]+sign*16);
  }
  const first=Math.min(...ends),last=Math.max(...ends);
  if(last-first<21||last-first>36)return null;
  return {kind:'moving',gap:-1,n:0,variant,style:'stagger',bandIndex:b,band,actors,boards:[],
    first,last,arc:first,approach:Math.max(...actors.map(c=>Math.abs(c.row[0]-c.destination[0])))};
}
function policeVariant(cfg,s,b,kind,gap,v,paths){
  if(kind==='hybrid'&&v>=30)return advanceLayout(cfg,s,b,gap,v,paths);
  if(kind==='combined'||kind==='double')return wideLayout(cfg,s,b,kind,gap,v);
  if(kind==='moving'&&v>=6)return staggerLayout(cfg,s,b,v);
  return policeLayout(cfg,s,b,kind,gap,v);
}
if(typeof module!=='undefined')module.exports={staggerLayout,policeVariant};

'use strict';
// Aim a lone slider at the actual opening between the projected bumpers.
// The common block layout and the Mob geometry remain untouched.
function aimAtGap(cfg,q){
  const split=q.advance==='split';
  if(q.kind!=='hybrid'||q.advance&&!split)return;
  const movers=q.actors.filter(a=>!a.parked);
  if(movers.length!==(split?2:1))return;
  const [lo,hi]=q.band,width=hi-lo,center=(lo+hi)/2;
  const {length:L,width:W}=cfg.vehicle;
  const firstSlot=Math.min(...q.actors.filter(c=>c.parked).map(c=>c.j))-(q.gap===0?1:0);
  function shift(a,x,oldX,cos,sin){
    const band=roadBands(a).find(([l,h])=>oldX>=l&&oldX<=h&&x>=l&&x<=h);
    if(!band)throw Error('slider bank');
    const [l,h,,low,high]=band,n=Math.hypot(cos,sin);
    a[2]+=(x-oldX)*cos/n;a[4]-=(x-oldX)*sin/n;
    a[3]+=(high-low)*(x-oldX)/(h-l);
  }
  let left=lo,right=hi;
  for(const c of q.actors.filter(a=>a.parked)){
    if(!split&&q.n===2&&width<8){
      const {row:a,angle:t}=c;
      const cs=Math.cos(t),fy=a[6]/cs,n=Math.sqrt(1-fy*fy),sn=Math.sin(t)/n;
      const det=cs*cs+sn*sn,fx=(cs*a[5]-sn*a[7])/det,fz=(cs*a[7]+sn*a[5])/det;
      const tilt=Math.min(.59,.39+.15*(width-6.7));
      const angle=Math.atan2(Math.sign(Math.sin(t))*Math.sin(tilt),Math.sign(Math.cos(t))*Math.cos(tilt));
      const half=(L*Math.sin(tilt)+W*Math.cos(tilt))/2;
      const x=q.gap===0?hi-half-.25:lo+half+.25;
      shift(a,x,c.x,fz,fx);
      a[5]=fx*Math.cos(angle)+fz/n*Math.sin(angle);
      a[6]=fy*Math.cos(angle);
      a[7]=fz*Math.cos(angle)-fx/n*Math.sin(angle);
      c.x=x;c.angle=angle;
    }
    const half=(L*Math.abs(Math.sin(c.angle))+W*Math.abs(Math.cos(c.angle)))/2;
    if(c.j-firstSlot<q.gap)left=Math.max(left,c.x+half);
    else right=Math.min(right,c.x-half);
  }
  const sign=q.variant%2?-1:1;
  const aim=Math.max(lo+2.25,Math.min(hi-2.25,(left+right)/2));
  for(const c of movers){
    const toward=Math.abs(aim-center)<.25?(c.j===12?1:-1):Math.sign(aim-center)*sign;
    const slot=cfg.movingSlots[toward>0?1:0];
    // Two different stations, one hole. They need separate actor slots
    // but may need the same handbrake direction to both fill it.
    if(split)c.slideAs=slot;
    else c.j=slot;
    const x=Math.max(lo+1.6,Math.min(hi-1.6,aim-sign*(toward>0?2.68:-1.83)));
    for(const a of [c.row,c.destination])shift(a,x,c.x,sign*a[7],sign*a[5]);
    c.x=x;
  }
}
if(typeof module!=='undefined')module.exports={aimAtGap};

'use strict';
// Start with the intact row of sawhorses even when a parked car is
// omitted. Reserve actual driver paths rather than the omitted lane.
function hybridWoodClear(p,actors){
  const point=relayXYZ(p);
  return actors.every(c=>{
    const start=relayXYZ(c.row);
    if(relayDistance(point,start)<4.4)return false;
    if(c.parked)return true;
    const goal=relayXYZ(c.destination);
    const x=goal[0]-start[0],z=goal[2]-start[2],d=Math.hypot(x,z);
    if(d<1)return false;
    const dx=point[0]-start[0],dz=point[2]-start[2];
    const along=(x*dx+z*dz)/d,side=Math.abs(z*dx-x*dz)/d;
    // Include the bumper behind the spawn and the drift past the goal.
    // Trial review also checks each actual swept path after spawning.
    return along< -5||along>d+26||side>5;
  });
}
function policePlaced(cfg,s,b,kind,gap,v,paths,oldAim=false){
  const q=policeVariant(cfg,s,b,kind,gap,v,paths);
  if(!q||kind!=='hybrid'&&kind!=='combined')return q;
  const anchor=paths[s.path].find(a=>a[0]===q.arc);
  if(!anchor)return null;
  const bands=q.halves?q.halves.map(h=>h.band):s.bands;
  const halves=q.halves||[q],boards=[];
  for(const [i,h] of halves.entries()){
    if(!oldAim)aimAtGap(cfg,h);
    const line=policeLayout(cfg,{...s,end:anchor,brake:anchor,bands},q.halves?i:b,'static',h.gap,cfg.formations.indexOf(h.style));
    if(!line)return null;
    const safe=line.boards.filter(p=>hybridWoodClear(p,q.actors));
    if(q.halves)h.boards=safe;
    boards.push(...safe);
  }
  if(boards.length>cfg.propSlots||boards.some((a,i)=>boards.slice(0,i).some(b=>relayDistance(relayXYZ(a),relayXYZ(b))<3.1)))return null;
  q.boards=boards;
  return q;
}
if(typeof module!=='undefined')module.exports={policePlaced,hybridWoodClear};

'use strict';
// Preserve the longitudinal stagger and which end of each car faces the
// opening. Use the actual road basis, including grade and crossfall.
function alignParked(cfg,q,paths,path){
  if(!q||q.kind==='moving')return q;
  const axis=paths[path].find(row=>row[0]===q.arc);
  if(!axis)throw Error('missing static station');
  const f=relayPose(axis),{length:L,width:W}=cfg.vehicle;
  for(const h of q.halves||[q]){
    const [lo,hi]=h.band,w=hi-lo;
    for(const c of h.actors){
      if(!c.parked)continue;
      const old=c.angle,angle=Math.asin(Math.min(1,Math.abs(Math.sin(old))));
      const narrow=h.n===2&&h.gap>=0&&w<8.35;
      const floor=narrow?Math.min(90,72+11*(8.35-w)):
        ({chevron:64,diagonal:66,mixed:68,noses:73,tails:73}[h.style]||65);
      const tilt=Math.max(floor*Math.PI/180,angle);
      const sn=Math.sign(Math.sin(old))*Math.sin(tilt),cs=Math.sign(Math.cos(old))*Math.cos(tilt);
      const extent=(L*Math.abs(sn)+W*Math.abs(cs))/2;
      let x=c.x;
      if(h.n===2&&h.gap>=0){
        // Keep the centre on the chosen bank. Any bumper overhang is
        // subsequently checked against both RoadAI sections and live data.
        const dist=Math.max(Math.abs(x-(lo+hi)/2),extent+2.55-w/2);
        x=(lo+hi)/2+(h.gap===0?1:-1)*Math.min(dist,w/2-1.25,w/2+1.15-extent);
      }else if(h.n===2&&w<8.35){
        x=Math.max(lo+extent+.08,Math.min(hi-extent-.08,x));
      }
      if(Math.abs(x-c.x)<.001&&Math.abs(tilt-angle)<.001)continue;
      const [l,r,,a,b]=roadBands(axis).find(([a,b])=>x>=a&&x<=b);
      const row=axis.slice();
      for(let i=0;i<3;i++){
        row[2+i]+=f[i]*x+f[6+i]*c.z;
        row[5+i]=f[i]*sn+f[6+i]*cs;
      }
      row[0]+=c.z;row[3]+=a+(b-a)*(x-l)/(r-l);
      c.row=row;c.x=x;c.angle=Math.atan2(sn,cs);
    }
  }
  return q;
}
function policeFinal(cfg,s,b,kind,gap,v,paths){
  return alignParked(cfg,policePlaced(cfg,s,b,kind,gap,v,paths),paths,s.path);
}
if(typeof module!=='undefined')module.exports={alignParked,policeFinal};

