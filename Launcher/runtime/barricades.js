const qrBlockCatalog=qrTable("barricades");
'use strict';
// All arcs increase in the race direction, even on reversed segments.
// Keep roadblock randomness local to this stage and independent of attacks.
function blockRoll(seed,site){
  let x=(seed^Math.imul(site,0x9e3779b1)^0x94d049bb)>>>0;
  x=Math.imul(x^(x>>>16),0x7feb352d);
  x=Math.imul(x^(x>>>15),0x846ca68b);
  return ((x^(x>>>16))>>>0)/4294967296;
}
function roadBands(row){
  return row[10]??[[-row[9]/2,row[9]/2,row[9]>=6.8?2:1,0,0]];
}
function intersectRoad(a,b){
  const common=[];
  for(const [l,r,n] of a)for(const [x,y,m] of b){
    const lo=Math.max(l,x),hi=Math.min(r,y);
    if(hi-lo>=5.2)common.push([lo,hi,Math.min(n,m)]);
  }
  return common;
}
function blockBand(s,lateral){
  const miss=([l,r])=>Math.max(0,l-lateral,lateral-r);
  return s.bands.reduce((a,b)=>miss(b)<miss(a)?b:a);
}
function blockLayout(s,lateral){
  const [l,r,n]=blockBand(s,lateral),w=r-l;
  if(n<2||w<6.7)return 'single';
  if(s.street&&w<13)return s.meters>=105&&s.front[8]&&s.rear[8]?'stagger':'single';
  return w>=11?'parallel':s.meters>=126?'stagger':'single';
}
function blockSites(paths,seed,street=false){
  const exits=paths.slice(1).map(rows=>rows.at(-1)[0]),sites=[];
  const dot=(a,b)=>a[5]*b[5]+a[6]*b[6]+a[7]*b[7];
  const dist=(a,b)=>Math.hypot(a[2]-b[2],a[3]-b[3],a[4]-b[4]);
  for(const [path,rows] of paths.entries()){
    for(let i=5;i<rows.length-1;i++){
      // Start the handbrake one sample before the intended obstruction.
      // On the straight the first Cayenne travelled ~16 m during its slide.
      const end=rows[i],rest=rows[i+1];
      if(!end[8]||end[9]<5.2||dot(end,rest)<.987)continue;
      const roll=blockRoll(seed,i+path*65536);
      let start=i,meters=0,bands=intersectRoad(roadBands(end),roadBands(rest));
      for(let j=i-1;j>=0;j--){
        const row=rows[j],step=dist(row,rows[j+1]);
        if(step>19||!street&&!row[8]||dot(row,end)<.93||dot(row,rows[j+1])<.986)break;
        if(meters+step>175)break;
        const common=intersectRoad(bands,roadBands(row));
        if(!common.length)break;
        // Check the whole chord driven by B_Waypoint against the curve.
        const dx=end[2]-row[2],dz=end[4]-row[4],len=Math.hypot(dx,dz);
        let err=0;
        for(let k=j+1;k<i;k++)err=Math.max(err,Math.abs((rows[k][2]-row[2])*dz-(rows[k][4]-row[4])*dx)/len);
        if(err>1.3)break;
        meters+=step;start=j;bands=common;
      }
      if(street){
        while(start<i&&!rows[start][8]){meters-=dist(rows[start],rows[start+1]);start++}
      }
      if(meters<70)continue;
      const from=rows[start];
      const width=Math.max(...bands.map(([l,r])=>r-l));
      if(dist(from,end)<.97*meters)continue;
      const turn=rows.slice(Math.max(0,start-7),start).some(r=>dot(r,end)<.952);
      const merge=!path&&exits.some(a=>end[0]>=a&&end[0]-a<290);
      const site={path,from,end:rest,brake:end,meters,width,bands,turn,merge,roll,street,
        front:rows[start+2],rear:rows[i-2]};
      site.count=blockLayout(site,0)==='single'?1:2;
      const weight=(1+(turn?2:0)+(merge?4:0))*(site.count===2?2:1);
      sites.push({...site,rank:-Math.log(1-roll)/weight});
    }
  }
  if(!street){
    const keys=new Set(sites.map(s=>[s.path,s.from[0],s.end[0]].join('/')));
    for(const s of blockSites(paths,seed,true)){
      if(!keys.has([s.path,s.from[0],s.end[0]].join('/')))sites.push(s);
    }
  }
  return sites.sort((a,b)=>a.end[0]-b.end[0]);
}
function approvedSites(sites,entries){
  if(!entries)return sites;
  const index=new Map(sites.map(s=>[[s.path,s.from[0],s.end[0]].join('/'),s]));
  return entries.map(([path,from,end,bands,side])=>{
    const s=index.get([path,from,end].join('/'));
    if(!s||![5,6].includes(side)||!bands.length||bands.some(i=>!s.bands[i]))throw Error('Stale block selection');
    return {...s,approved:bands,side};
  });
}
function blockAttempt(plan,paths,entries){
  const level=plan.level,sites=level==='Low'?[]:approvedSites(blockSites(paths,plan.code),entries);
  let due=30,used=false,chosen=null,active=null;
  function connected(site,here){
    if(site.path===here.path){
      // Do not anticipate which side of a fork will be taken.
      return !!here.path||!paths.slice(1).some(rows=>rows[0][0]>here.arc&&
        rows[0][0]<site.end[0]&&rows.at(-1)[0]>site.from[0]);
    }
    return !site.path&&here.path&&site.from[0]>paths[here.path].at(-1)[0];
  }
  function demand(t,pct){
    if(level==='Low'||level==='Moderate'&&(used||!(pct>=30)))return false;
    if(level==='Intense'){
      if(t<due)return false;
      if(active){due=t+30;return false}
    }
    return !active;
  }
  function pick(t,pct,here,speed,finish,clear){
    if(!demand(t,pct)||!(speed>=8&&speed<=145))return null;
    const options=[];
    for(const s of sites){
      const delta=s.end[0]-here.arc;
      if(delta<=0||s.end[0]>finish||s.from[0]-here.arc<155||!connected(s,here))continue;
      // Include spawning delay and the slide, with a little time to dodge.
      const travel=s.meters/36+2.25,lead=Math.max(travel*speed,s.end[0]-s.from[0]+170);
      if(delta<lead-12)continue;
      options.push({s,slack:delta-lead});
    }
    if(!options.length){chosen=null;return null}
    if(level==='Moderate'){
      // Once drawn, hold the location until the player reaches its cue.
      if(!options.some(x=>x.s===chosen))
        chosen=options.reduce((a,b)=>a.s.rank<b.s.rank?a:b).s;
      const cue=options.find(x=>x.s===chosen);
      if(cue.slack>Math.max(34,speed*.45))return null;
      if(clear(chosen))return chosen;
      chosen=null;
    }else{
      // Nearest cluster first. Randomize comparable sites within one
      // second, favouring the exits of bends and alternate routes.
      const near=options.filter(x=>x.slack<=Math.max(48,speed*.95));
      near.sort((a,b)=>a.s.rank-b.s.rank);
      for(const {s} of near)if(clear(s))return s;
    }
    return null;
  }
  function commit(t,site){
    if(active||!site||level==='Low'||level==='Moderate'&&used)throw Error('block overlap');
    active=site;used=true;due=t+30;
  }
  return {sites,demand,pick,commit,get active(){return active},get due(){return due},removed(){active=null}};
}
function blockCars(site,lateral){
  function shift(row,offset){
    const a=row.slice(),n=Math.hypot(row[5],row[7]);
    const [l,r,,y,z]=roadBands(row).find(([l,r])=>offset>=l&&offset<=r);
    a[3]+=y+(z-y)*(offset-l)/(r-l);
    a[2]+=offset*row[7]/n;a[4]-=offset*row[5]/n;
    return a;
  }
  const [l,r]=blockBand(site,lateral),layout=blockLayout(site,lateral);
  const two=layout!=='single',stagger=layout==='stagger';
  const center=(r+l)/2,room=Math.max(0,(r-l-12)/2);
  const line=site.approved?center:center+Math.min(room,Math.max(-room,lateral-center));
  const side=site.side??(site.roll<.5?5:6);
  if(site.approved&&!site.approved.includes(site.bands.indexOf(blockBand(site,lateral))))return [];
  return (two?[5,6]:[side]).map(j=>{
    // On two lanes allow ~28 m between the two swept bodies. Approach
    // from slightly inside the opposite lane to absorb outward drift.
    const inward=Math.min((r-l)/2-1.45,j===5?1.15:1.85);
    const offset=line+(j===5?-1:1)*(two&&!stagger?1.85:-inward);
    const start=stagger&&j===side?site.front:site.from;
    const target=stagger&&j!==side?site.rear:site.brake;
    return {j,row:shift(start,offset),destination:shift(target,offset),speed:62*.44703,layout,offset,band:[l,r]};
  });
}
function blockPassed(site,arc,pos,positions){
  // A fast player may still be >500 m away when the block is dispatched.
  return arc>site.end[0]&&positions.every(p=>!p||Math.hypot(...p.map((x,i)=>x-pos[i]))>=500)&&
    (arc-site.end[0]>=500||Math.hypot(...pos.map((x,i)=>x-site.end[i+2]))>=500);
}
if(typeof module!=='undefined')module.exports={blockRoll,blockAttempt,blockSites,blockCars,blockPassed,blockBand,blockLayout,roadBands,approvedSites};

// The two post vehicles can be staggered. Compare the player's position to
// each vehicle along the road, independently of its handbrake-slide angle.
function fireOnApproach(r,site,u,dt,out,ports,burst,silence){
  if(u.passed)return;
  const q=r.relative[u.j],point=r.previous[u.j],p=r.last;
  if(!r.live||r.failure||!r.armed||!p||!point||!q||!u.present||u.dead||
     !u.id||u.id===r.humanId||u.j<5||u.j>6||u.slide==null){
    if(u.gun)silence(u);
    return;
  }
  const road=site.end;
  const ahead=(point[0]-p[0])*road[5]+(point[2]-p[2])*road[7];
  const travel=r.speed*Math.max(1/30,dt);
  if(ahead<=travel&&(u.approached||q.d<=80)){
    u.passed=true;
    const active=!!u.gun;
    silence(u);
    send(['post-cease',u.j,u.id,r.t,ahead,q.z,active]);
    return;
  }
  // Arrive starts the slide. Let the vehicle's own side sector determine
  // when its weapon can bear on the approaching player, including slopes.
  if(!(ahead>travel&&q.z>travel)){
    if(u.gun)silence(u);
    return;
  }
  u.approached=true;
  if(!u.gun&&!(q.d<=110))return;
  const a=u.gun??={action:1,car:u.j,firing:true,pulse:-Infinity,block:true};
  if(r.t>=a.pulse){
    a.pulse=r.t+.18;
    out(u.j,ports.fire);
    send(['post-shoot',u.j,r.t,u.id,q.d,ahead,q.z]);
  }
  burst?.move(u.j,q);
}

'use strict';
// An approved Mob location fixes both the shape and the hand of its
// slide. Draw the shape first and then choose a complete tested group.
function mobBlockDraw(plan,paths,schedule){
  let call=0,chosen=null,shape=null;
  function pick(t,pct,here,speed,finish,lateral,clear){
    if(!schedule.demand(t,pct)||!(speed>=8&&speed<=145))return null;
    const single=plan.level==='Moderate',window=plan.experiment?Math.max(85,speed*1.7):single?Math.max(34,speed*.45):Math.max(48,speed*.95);
    const options=[];
    for(const s of schedule.sites){
      if(paths.shortcut){
        if(!sideConnected(paths,here,s)||s.end[0]>paths.sideFinish)continue;
      }else{
        if(s.end[0]>finish)continue;
        if(s.path!==here.path&&!(here.path&&!s.path&&s.from[0]>paths[here.path].at(-1)[0]))continue;
        if(!here.path&&paths.slice(1).some(p=>p[0][0]>here.arc&&p[0][0]<s.end[0]&&p.at(-1)[0]>s.from[0]))continue;
      }
      const band=s.bands.indexOf(blockBand(s,lateral));
      if(!s.approved.includes(band))continue;
      const distance=m=>paths.shortcut?shortcutDistance(paths,here,m):m-here.arc;
      const start=distance(s.from[0]),end=distance(s.end[0]);
      if(start<155)continue;
      const slack=end-Math.max((s.meters/36+2.25)*speed,end-start+170);
      if(slack< -12||!single&&slack>window+speed*6)continue;
      options.push({s,slack,kind:blockLayout(s,lateral)});
    }
    if(!options.length){chosen=shape=null;return null}
    const types=[...new Set(options.map(x=>x.kind))].sort();
    if(!types.includes(shape))shape=types[Math.floor(blockRoll(plan.code^0x4abc9123,call)*types.length)];
    const hand=blockRoll(plan.code^0x6a7281b,call)<.5?5:6;
    const priority=(a,b)=>Number(b.kind===shape)-Number(a.kind===shape)||
      (a.kind===b.kind&&a.kind!=='parallel'?Number(b.s.side===hand)-Number(a.s.side===hand):0)||a.s.rank-b.s.rank;
    options.sort(priority);
    if(single){
      const cue=options.find(x=>x.s===chosen&&x.kind===shape)||options[0];
      chosen=cue.s;
      if(cue.slack>window)return null;
      if(clear(chosen))return chosen;
      chosen=null;
    }else{
      if(!plan.experiment&&options[0].slack>window&&!options.some(x=>x.kind===shape&&x.slack<=window))return null;
      for(const x of options)if(x.slack<=window&&clear(x.s))return x.s;
    }
    return null;
  }
  return {pick,commit(){call++;chosen=shape=null}};
}
function makeBlocks(plan,paths,api){
  const {available,deploy,actors,seek,cancel,retire,out,ports,burst,probe}=api;
  const entries=typeof qrBlockCatalog==='undefined'?undefined:qrBlockCatalog[plan.key]||[];
  const schedule=paths.shortcut?sideAttempt(plan,paths,entries):blockAttempt(plan,paths,entries);
  const draw=entries&&!probe?mobBlockDraw(plan,paths,schedule):null;
  let team=[],removing=false,probed=false;
  send(['block-plan',plan.code,plan.level,schedule.sites.length,probe]);
  function silence(u){
    if(!u.gun)return;
    out(u.j,ports.cease);burst?.stop(u.j);u.gun=null;
  }
  function guns(){
    return team.map(u=>u.gun).filter(g=>g?.firing);
  }
  function update(r,pos,here,speed,player){
    const t=r.t,site=schedule.active;
    if(site){
      // Check the cooldown while the old team still owns the two slots,
      // including while native removal is awaiting confirmation.
      const before=schedule.due;
      if(!plan.experiment)schedule.demand(t,player.pct);
      if(schedule.due!==before)send(['block-reload',t,schedule.due]);
      if(removing){
        if(!actors(r)||team.some(u=>u.present||r.actorIds.includes(u.id)))return;
        for(const u of team)r.units[u.j]={j:u.j,safeUntil:Infinity};
        team=[];removing=false;schedule.removed();
        send(['block-cleared',t,site.end[0]]);
        return;
      }
      const traffic=t-team[0].started<10?actors(r):null;
      for(const u of team){
        const q=r.relative[u.j],point=r.previous[u.j];
        if(u.dead||!u.present||!q||!point){silence(u);continue}
        if(!u.slide&&!u.seeking&&t>=(u.again||0)&&t-u.started<3){
          u.again=t+.4;seek(u,u.destination);
        }
        const axis=u.heading;
        const dot=axis[0]*site.end[5]+axis[1]*site.end[7];
        if((probe||t-u.started<10)&&t>=(u.logAt||0)){
          u.logAt=t+.5;
          let closest=null;
          if(traffic)for(let k=0;k<traffic.length;k++){
            if(r.actorIds[k]===u.id)continue;
            const d=relayDistance(traffic[k],point);
            if(d<14&&(!closest||d<closest[1]))closest=[r.actorIds[k],+d.toFixed(2)];
          }
          send(['block-motion',u.j,t,point,dot,relayDistance(point,relayXYZ(u.destination)),closest,!!u.slide]);
        }
      }
      const simulated=probe&&t>team[0].started+14;
      const passedArc=paths.shortcut?site.end[0]-sideDelta(paths,here,site.path,site.end[0]):here.arc;
      if(!simulated&&!trafficRelease(r,site,passedArc-site.end[0])&&!blockPassed(site,passedArc,pos,team.map(u=>r.previous[u.j])))return;
      if(team.some(u=>!available(r,u.j)||u.request&&!u.present))return;
      removing=true;r.traffic=null;
      for(const u of team){
        silence(u);cancel(u);retire(r,u.j);
      }
      send(['block-remove',t,here.arc,site.end[0],simulated]);
      return;
    }
    if(probe?probed||t<.3:!schedule.demand(t,player.pct))return;
    if(plan.experiment&&postBlocked(r)){postWait(r,'camera');return}
    if(!plan.experiment&&relayBlocked(r)||!Number.isFinite(speed)||speed>145)return;
    const world=actors(r);
    if(!world){if(plan.experiment)postWait(r,'snapshot');return}
    const a=here.row;
    const lateral=(pos[0]-a[2])*a[7]-(pos[2]-a[4])*a[5];
    function clear(s){
      const cars=blockCars(s,lateral);
      if(plan.experiment&&!probe){
        if(!cars.length||cars.some(({j})=>!available(r,j)||r.units[j].present||r.units[j].request)){
          postWait(r,'controller',s);return false;
        }
        return postSpace(r,s,pos,world,cars);
      }
      return cars.length>0&&cars.every(({j,row,destination})=>
        available(r,j)&&!r.units[j].present&&!r.units[j].request&&
        relayClear(row,world)&&relayClear(destination,world)&&
        relayDistance(pos,relayXYZ(row))>=(probe?100:150));
    }
    // Estimate remaining road from live progress. Do not reserve a
    // no-block zone before the finish or reuse the wave's 70% deadline.
    const finish=player.pct>0?here.arc+player.m*(100-player.pct)/player.pct:Infinity;
    const s=probe?schedule.sites.find(s=>!s.path&&s.count===2&&s.from[0]>here.arc+140&&s.end[0]<510&&clear(s)):
      draw?draw.pick(t,player.pct,here,speed,finish,lateral,clear):schedule.pick(t,player.pct,here,speed,finish,clear);
    if(!s){if(plan.experiment&&t>=(r.postAnyAt||0))postWait(r,'approach',null,Math.round(here.arc));return}
    schedule.commit(t,s);draw?.commit();probed=true;
    const cars=blockCars(s,lateral),{band,layout}=cars[0];
    send(['block-spawn',t,player.pct,here.path,here.arc,s.path,s.from[0],s.end[0],band[1]-band[0],cars.length,s.turn,s.merge,schedule.due,layout,band,lateral]);
    for(const {j,row,destination,speed:v} of cars){
      const u=r.units[j];
      u.destination=destination;u.started=t;
      if(deploy(r,u,row,v,'block'))team.push(u);
    }
    if(!team.length)schedule.removed();
    return true;
  }
  function fire(r,dt){
    if(removing||!schedule.active)return;
    for(const u of team)fireOnApproach(r,schedule.active,u,dt,out,ports,burst,silence);
  }
  return {update,guns,fire,get removing(){return removing},get active(){return schedule.active},stop(){team.forEach(silence)}};
}
if(typeof module!=='undefined')module.exports={makeBlocks,mobBlockDraw};

