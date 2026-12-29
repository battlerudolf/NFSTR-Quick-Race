'use strict';
// An equal pair of distances denotes a static station, never a waypoint.
// The build has already verified the approaches, both neighbouring
// sections, the entire row, the board and the two outside escape lanes.
function stationarySite(rows,path,i){
  const end=rows[i],prev=rows[i-1],next=rows[i+1];
  if(!end?.[8]||!prev?.[8]||!next?.[8])return null;
  const bands=intersectRoad(intersectRoad(roadBands(end),roadBands(prev)),roadBands(next));
  if(!bands.length||bands.length>2)return null;
  return {path,end,from:end,brake:end,front:prev,rear:next,meters:0,bands,
    width:Math.max(...bands.map(([a,b])=>b-a)),turn:false,merge:false,roll:.5};
}
function staggeredPairs(cfg,s,gap,v,paths){
  if(s.from!==s.end||gap< -1||gap>3)return null;
  const bands=s.bands.slice().sort((a,b)=>a[0]-b[0]),row=s.end;
  const lo=bands[0][0],hi=bands.at(-1)[1],span=hi-lo;
  const positions=[],actors=[],boards=[],halves=[];
  const style=v-130;
  if(!cfg.formations[style])return null;
  if(bands.length===1){
    if(span<15.4||span>24||bands[0][2]<4&&span<18.5)return null;
    if(!Number.isInteger(gap))return null;
    // Keep at least 3.6 m of clear roadway at the missing end, with
    // 5.85 m between centres in the same row even on a 15.4 m road.
    const pitch=gap<0?(span-5.8)/3:(span-9.55)/2;
    const offset=lo+2.9+(gap===0?3.75:0);
    for(let i=0;i<4;i++)positions.push(offset+(i-(gap===0?1:0))*pitch);
    if(gap===1||gap===2){
      // Slide the inner neighbour towards its staggered partner. Keep
      // at least 3.35 m clear between the largest projected bumpers.
      const separation=Math.max(8.8,(span-5.8)*2/3);
      positions[0]=lo+2.9;positions[3]=hi-2.9;
      if(gap===1)positions[2]=positions[0]+separation;
      else positions[1]=positions[3]-separation;
    }
  }else{
    for(const [a,b,n] of bands){
      if(b-a<9.5||b-a>13.5||n<2)return null;
      positions.push(a+2.9,b-2.9);
    }
  }
  for(let i=0;i<4;i++){
    const band=bands.length===1?bands[0]:bands[i>>1];
    if(i===gap)continue;
    let x=positions[i],z=(i%2?1:-1)*2.65,angle=(i%2?1:-1)*Math.PI/2;
    if(style===1){angle+=Math.PI;z=-z}
    if(style>=2){
      const degrees=style===2?68:style===3?(i<2?66:114):[73,105,72,110][i];
      angle=degrees*Math.PI/180+(i%2?Math.PI:0);
      x=Math.max(band[0]+3.05,Math.min(band[1]-3.05,x));
    }
    actors.push({j:cfg.staticSlots[i],row:policePose(row,band,x,z,angle),speed:0,parked:true,x,z,angle});
  }
  for(const band of bands)halves.push({band,boards:[],actors:actors.filter(c=>c.x>=band[0]&&c.x<=band[1])});
  if(gap>=0){
    const half=halves.length===1?halves[0]:halves[gap>>1];
    const x=woodOpening(cfg,{actors,gap},half);
    if(x===null)return null;
    const board=woodOnRoad(paths[s.path],row[0],x,8.5);
    if(!board||!hybridWoodClear(board,actors))return null;
    boards.push(board);half.boards.push(board);
  }
  return {actors,boards,kind:'double',gap,variant:v,n:4,halves,first:row[0],last:row[0],
    arc:row[0],approach:0,band:[lo,hi],style:cfg.formations[style]};
}
// Variants 120..124 are pre-approved pairs of three parked cars.
// The two waypoint controllers are idle for a static call.
function avenueLayout(cfg,s,gap,v,paths){
  const bands=s.bands.slice().sort((a,b)=>a[0]-b[0]);
  if(bands.length!==2||gap< -1||gap>5||!Number.isInteger(gap)||
     bands.some(([l,h,m])=>m<3||h-l<14.8||policeRowCount(cfg,h-l)!==3))return null;
  const slots=cfg.staticSlots.concat(cfg.movingSlots),halves=[];
  const anchor=s.end[8]?s.end:s.brake;
  for(let i=0;i<2;i++){
    const sub={...cfg,staticSlots:slots.slice(i*3,i*3+3)};
    const hole=gap>=0&&Math.floor(gap/3)===i?gap%3:-1;
    const half=policeLayout(sub,{...s,bands},i,'static',hole,v-120);
    if(!half||half.n!==3||half.arc!==anchor[0])return null;
    half.boards=[];halves.push(half);
  }
  const actors=halves.flatMap(h=>h.actors);
  const q={actors,halves,boards:[],kind:'double',gap,variant:v,n:6,arc:anchor[0],
    first:Math.min(...halves.map(h=>h.first)),last:Math.max(...halves.map(h=>h.last)),
    approach:0,band:[bands[0][0],bands[1][1]],style:cfg.formations[v-120]};
  alignParked(cfg,q,paths,s.path);
  if(gap>=0){
    const h=halves[Math.floor(gap/3)],x=woodOpening({...cfg,staticSlots:slots},q,h);
    if(x===null)return null;
    const row=woodOnRoad(paths[s.path],q.arc,x,8.5);
    if(!row||!hybridWoodClear(row,actors))return null;
    q.boards.push(row);h.boards.push(row);
  }
  return q;
}

// Keep the exact waypoint, brake hand and pose of a catalogued one-car
// hybrid. Only its unused controllers can form the opposite parked row.
function avenueHybrid(cfg,s,gap,v,paths){
  if(s.bands.length!==2||gap<0||gap>=6||s.from===s.end)return null;
  const bands=s.bands.slice().sort((a,b)=>a[0]-b[0]),side=Math.floor(gap/3);
  const h=gapPoliceFinal(cfg,s,s.bands.indexOf(bands[side]),'hybrid',gap%3,v-140,paths);
  if(!h||h.n!==3||h.actors.filter(c=>!c.parked).length!==1)return null;
  const slots=cfg.staticSlots.concat(cfg.movingSlots).filter(j=>!h.actors.some(c=>c.j===j));
  const anchor=paths[s.path].find(a=>a[0]===h.arc);
  if(!anchor?.[8]||slots.length!==3)return null;
  const opposite=policeLayout({...cfg,staticSlots:slots},{...s,bands,end:anchor,brake:anchor},1-side,'static',-1,0);
  if(!opposite||opposite.n!==3)return null;
  opposite.boards=[];
  alignParked(cfg,opposite,paths,s.path);
  const halves=side?[opposite,h]:[h,opposite],actors=halves.flatMap(a=>a.actors);
  if(h.boards.some(b=>!hybridWoodClear(b,actors)))return null;
  return {...h,kind:'combined',gap,variant:v,n:6,halves,actors,band:[bands[0][0],bands[1][1]]};
}

// Draw between available wide categories only, once per call. The number
// of compatible poses and the number of gaps must not weight the draw.
function avenueChoice(ctx){
  const {offers,window,speed,here,r,plan,config,actors,spawn,pos,call,hasApproach}=ctx;
  const pool=offers.filter(e=>e.slack<=window||
    ((plan.level==='Moderate'&&e.layout.n===6||e.slack<=window+speed*(e.layout.n===6?14:5))&&hasApproach(e,here)));
  if(!pool.length)return false;
  const weights=config.weights[plan.level];
  const hybrid=blockRoll(plan.code^0x215fe31,call)<weights.hybrid/(weights.static+weights.hybrid);
  const rank=e=>e.s.rank/([148,-148].includes(e.s.end[1])&&
    [1823539630,1195933949].includes(+plan.key)?4:1);
  const preferred=pool.some(e=>e.layout.n===6)?pool.filter(e=>e.layout.n===6):pool;
  const hasBoth=preferred.some(e=>e.kind==='hybrid')&&preferred.some(e=>e.kind==='static');
  const wants=hasBoth?hybrid:preferred[0].kind==='hybrid';
  const score=e=>Number(e.layout.n!==6)*4+Number((e.kind==='hybrid')!==wants)*2;
  pool.sort((a,b)=>score(a)-score(b)||rank(a)-rank(b)||a.order-b.order);
  if(pool[0].slack>window)return true;
  const world=actors(r);
  if(!world)return true;
  for(const {s,layout:l,slack,kind} of pool){
    if(slack>window||!postSpace(r,s,pos,world,l.actors,l.boards))continue;
    if(spawn(r,s,l)){
      send(['avenue-choice',plan.key,r.t,call,kind,s.end[0],l.n,hasBoth,wants]);
      return true;
    }
  }
  return false;
}

send(['roads26','shore2','sites5']);

