'use strict';
// Draw once per call, using the stage seed. A retry or another tick in
// the same approach window must not move the opening or reverse a slider.
function policeOptions(config,plan,call,kind,choices){
  const hole=kind==='static'&&blockRoll(plan.code^0x297adde,call)<config.gapChance;
  const valid=choices.filter(([gap])=>kind!=='static'||(gap>=0)===hole);
  if(!valid.length)return [];
  const gaps=[...new Set(valid.map(c=>c[0]))].sort((a,b)=>a-b);
  const wanted=gaps[Math.floor(blockRoll(plan.code^0x47c826a1,call)*gaps.length)];
  const reverse=Number(blockRoll(plan.code^0x1f576ed4,call)<.5);
  const side=Number(blockRoll(plan.code^0x18b5c3a,call)<.5);
  return valid.map(([gap,variant,patrolSpeed])=>{
    const dir=kind==='static'?0:Number((variant&1)!==reverse);
    const hand=kind==='moving'&&variant<4?Number((variant>>1)!==side):0;
    const tie=blockRoll(plan.code^Math.imul(variant+1,17431)^Math.imul(gap+2,8329),call);
    let shape='',rollers=0;
    if(kind==='moving')shape=variant<4?'single':variant<6?'parallel':'stagger';
    if(kind==='hybrid'){
      // 0..29: five row styles x six approach patterns. In the
      // advanced range the last digit describes the approach.
      const pattern=variant>=140?variant-140:variant;
      const motion=pattern<30?pattern%6:pattern%10;
      shape=pattern<30?'normal':motion===7?'pass':'rural';
      rollers=motion>=4?2:1;
    }
    return {gap,variant,dir,shape,rollers,patrolSpeed,order:dir*8+hand*4+Number(gap!==wanted)*2+tie};
  }).sort((a,b)=>a.order-b.order);
}
function policeShapeDraw(plan,call,pool,held){
  const wide=pool.some(x=>x.wide),choices=wide?pool.filter(x=>x.wide):pool;
  const shapes=[...new Set(choices.map(x=>x.shape))].sort();
  const keep=held?.call===call&&held.wide===wide&&shapes.includes(held.shape);
  const shape=keep?held.shape:shapes[Math.floor(blockRoll(plan.code^0x4abc9123,call)*shapes.length)];
  const counts=[...new Set(choices.filter(x=>x.shape===shape).map(x=>x.rollers))].sort();
  if(keep&&counts.includes(held.rollers))return held;
  return {call,shape,wide,rollers:counts[Math.floor(blockRoll(plan.code^0x230afa29,call)*counts.length)]};
}
function woodOpening(cfg,q,h){
  let [lo,hi]=h.band;
  for(const c of q.actors){
    if(!c.parked)continue;
    const slot=cfg.staticSlots.indexOf(c.j);
    if(slot<0||slot===q.gap)return null;
    const half=(cfg.vehicle.length*Math.abs(Math.sin(c.angle))+
      cfg.vehicle.width*Math.abs(Math.cos(c.angle)))/2;
    if(slot<q.gap)lo=Math.max(lo,c.x+half);
    else hi=Math.min(hi,c.x-half);
  }
  return hi>lo?(lo+hi)/2:null;
}
function woodOnRoad(rows,arc,x,depth){
  const i=rows.findIndex(a=>a[0]===arc),a=rows[i-1],b=rows[i];
  if(!a||!b||!(b[0]-a[0]>=depth&&b[0]-a[0]<=20))return null;
  const t=depth/(b[0]-a[0]);
  function section(r){
    const band=roadBands(r).find(([l,h])=>l<=x&&x<=h);
    if(!band)return null;
    const [l,h,,low,high]=band,bank=(high-low)/(h-l),n=Math.hypot(r[5],r[7]);
    // Board faces back towards the arriving driver.
    const side=[-r[7]/n,-bank,r[5]/n];
    return {side,p:[r[2]-x*side[0],r[3]+low+bank*(x-l),r[4]-x*side[2]]};
  }
  const start=section(a),end=section(b);
  if(!start||!end)return null;
  const mix=(u,v)=>u.map((e,j)=>e*t+v[j]*(1-t));
  const unit=v=>{const n=Math.hypot(...v);return v.map(e=>e/n)};
  const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a];
  const axis=mix(start.side,end.side),p=mix(start.p,end.p);
  // Blending two headings on a bend shortens the horizontal vector.
  // Keep the interpolated rise per horizontal metre unchanged.
  axis[1]*=Math.hypot(axis[0],axis[2]);
  const side=unit(axis);
  const back=start.p.map((v,j)=>v-end.p[j]);
  const up=unit(cross(back,side)),face=cross(side,up);
  if(!(up[1]>.8)||!p.every(Number.isFinite))return null;
  const row=b.slice();
  row[0]=arc-depth;
  for(let k=0;k<3;k++){row[k+2]=p[k];row[k+5]=face[k]}
  // relayPose alone would discard the transverse tilt. Both the model
  // and its body must see the same right-handed orthonormal transform.
  row.woodPose=[...side,...up,...face,...p];
  return row;
}
function gapPoliceFinal(cfg,s,b,kind,gap,v,paths){
  if(kind==='combined'&&v>=140)return avenueHybrid(cfg,s,gap,v,paths);
  if(kind==='double'&&v>=130)return staggeredPairs(cfg,s,gap,v,paths);
  if(kind==='double'&&v>=120)return avenueLayout(cfg,s,gap,v,paths);
  const q=policeFinal(cfg,s,b,kind,gap,v,paths);
  if(!q)return q;
  q.boards=[];
  if(q.halves)for(const half of q.halves)half.boards=[];
  if(q.gap<0||kind==='moving')return q;
  const h=q.halves?q.halves[Math.floor(q.gap/2)]:q;
  if(!h||h.gap<0)return q;
  const x=woodOpening(cfg,q,h);
  if(x===null)return q;
  const pitch=(h.band[1]-h.band[0])/h.n;
  // Smoky Mountains: the previous cross section is rotated 20 degrees.
  // Stay at the local opening centre and move closer to the parked row.
  const bend=kind==='hybrid'&&v===7&&gap===0&&q.arc===5305.04&&s.from[1]===-399&&s.end[0]===5462.29;
  const depth=bend?6.75:pitch<cfg.vehicle.length+.3?8.5:6+1.25*(h.n-2);
  const row=woodOnRoad(paths[s.path],q.arc,x,depth);
  // Test all members, including the opposite half and both sliders.
  // Never move the horse to a neighbouring, occupied slot on rejection.
  if(!row||!hybridWoodClear(row,q.actors))return q;
  q.boards.push(row);
  if(h!==q)h.boards.push(row);
  return q;
}
function makePolice(plan,paths,config,api){
  const {available,deploy,actors,seek,cancel,retire,out,ports,police,fail,U,fixture}=api;
  const entries=plan.experiment?qrCommonSites[plan.key]:api.fleet&&api.fleet.block!=='fed'?
    (typeof qrPatrolSites==='undefined'?[]:qrPatrolSites[api.fleet.block]?.[plan.key]||[]):
    typeof qrPoliceCatalog==='undefined'?[]:qrPoliceCatalog[plan.key]||[];
  const candidates=blockSites(paths,0),siteMap=new Map(candidates.map(s=>[[s.path,s.from[0],s.end[0]].join('/'),s]));
  const sites=entries.map(([p,start,end,bands])=>{
    const site=start===end?stationarySite(paths[p],p,paths[p].findIndex(x=>x[0]===end)):siteMap.get([p,start,end].join('/'));
    if(!site)throw Error('Missing police route '+plan.key);
    return {...site,allowed:bands,rank:-Math.log(1-blockRoll(plan.code,Math.round(end*100)))/(1+Number(site.turn)*2+Number(site.merge)*4)};
  }).sort((a,b)=>a.end[0]-b.end[0]);
  const clock=policeSequence(config,plan);
  const distance=(here,path,arc)=>paths.shortcut?sideDelta(paths,here,path,arc):arc-here.arc;
  let live=null,chosen=null,light='',capturing=false,shapeDraw=null;
  const emit=(j,event,t)=>{if(!ports[event]||!out(j,ports[event]))return false;api.voxRecord?.(event,j);send(['police-radio',j,event,t]);return true};
  function overlay(color){
    if(color===light)return;
    if(plan.experiment){
      if(light)out(0,17030720+light);
      if(color)out(0,17030700+color);
      light=color;return;
    }
    if(light)out(0,ports.copClear);
    if(color)out(0,ports[color]);
    light=color;
  }
  function stop(r){
    if(capturing)out(0,ports.copStop);
    capturing=false;overlay('');police.hide(r);
  }
  function spawn(r,s,l){
    const t=r.t;
    if(live||!l||l.actors.some(c=>!available(r,c.j)||r.units[c.j].present))return false;
    // Both halves of a wide roadblock belong to one deployment. There is
    // one call number, cooldown, result, XP decision and cleanup barrier.
    live={site:s,l,team:[],t,number:clock.call+1};
    for(const c of l.actors){
      const u=r.units[c.j]={j:c.j,safeUntil:Infinity,destination:c.destination,parked:c.parked,origin:c.row,slideAs:c.slideAs};
      if(!c.parked&&l.patrolSpeed){u.patrolSpeed=l.patrolSpeed;u.trialId=l.trialId}
      if(!deploy(r,u,c.row,c.speed,'police')){send(['police-spawn-failed',c.j]);continue}
      live.team.push(u);
    }
    if(!live.team.length){live=null;return false}
    live.boards=police.place(r,l.boards);
    if(l.boards[0]?.woodPose)send(['wood-gap',t,l.arc,l.gap,l.boards[0][0],l.boards[0].woodPose,live.boards]);
    send(['police-spawn',plan.key,t,s.path,s.from[0],s.end[0],l.kind,l.gap,l.variant,l.band,
      live.team.map(u=>u.j),l.boards.length,live.boards]);
    r.voxNoSite=null;r.voxMissed=null;clock.commit(t);airBegin(r,live);chosen=null;return true;
  }
  function remove(r){
    if(!live||live.removing)return;
    if(api.fleet)police.hide(r);else stop(r);
    airEnd(r,live);live.removing=true;live.removeAt=r.t;live.retries=0;
    live.retiring=live.team.map(u=>u.id);
    for(const u of live.team)if(available(r,u.j)){
      cancel(u);retire(r,u.j);
    }
    send(['police-remove',r.t,live.team.map(u=>u.id)]);
  }
  function clear(r,firstClean=true){
    if(!live?.removing)return false;
    const dt=r.t-live.removeAt;
    if(!firstClean&&dt<.6)return false;
    const world=actors(r);
    const busy=live.team.some((u,k)=>u.present||r.actorIds?.includes(live.retiring[k]));
    if(!world||busy){
      if(dt>=[.6,1.8,3.6][live.retries]){
        const n=++live.retries;
        const members=live.team.map((u,k)=>[u.j,live.retiring[k],u.id,u.present,available(r,u.j)]);
        send(['police-pending',r.route,r.t,n,!!world,r.humanId,r.actorIds?.slice(0,20),members]);
        if(world&&n<=2)for(const [j,id,now,present,bound] of members){
          if(!bound||!present||!id||id===r.humanId||now!==id||!r.actorIds.includes(id))continue;
          retire(r,j);
          send(['police-reissued',r.route,r.t,j,id]);
        }
      }
      return false;
    }
    if(!firstClean||fixture==='sweep'&&world.length!==1){
      if(!live.resample)send(['police-resample',r.route,r.t,firstClean,r.actorIds]);
      live.resample=true;return false;
    }
    for(const u of live.team){
      if(live.armed?.has(u.j)&&available(r,u.j)&&r.client[u.j].p.toUInt32){
        r.spentRoad??=new Map();
        r.spentRoad.set(u.j,{controller:r.client[u.j].p.toUInt32(),id:u.id});
      }
      r.units[u.j]={j:u.j,safeUntil:Infinity};
    }
    clock.clear();live=null;send(['police-cleared',r.t]);return true;
  }
  function detect(r,here,pos,speed){
    if(live.boards)police.sample?.(r);
    const {l,team}=live,t=r.t;
    const cars=team.filter(u=>u.present&&!u.dead&&available(r,u.j));
    const leader=cars[0];
    const nearest=Math.min(...cars.filter(u=>u.parked).map(u=>r.gaps[u.j]));
    const delta=here?distance(here,live.site.path,l.first):Infinity;
    const remaining=here?distance(here,live.site.path,l.last):Infinity;live.voxLine=remaining;
    live.airLine=delta;live.airAt=t;
    // A destroyed last vehicle cannot emit the result. Use the same
    // crossing threshold as the physical detector, without inventing XP.
    if((!live.entered||!leader)&&remaining< -22){live.airPassed=true;airEnd(r,live);}
    (function roadSpeech(r,live,cars,delta,speed,emit){
  if(!cars.length||live.outcome||delta<0||!Number.isFinite(delta)||r.down||r.t<r.radioGuard||r.radioReply||r.vox?.ch?.answering||voxOccupied(r))return;
  const t=r.t,mover=cars.find(u=>!u.parked),stationary=cars.find(u=>u.parked);
  const moving=live.l.kind==='moving';
  if(live.voice==null){
    if(r.vox&&!r.vox.failed&&delta>speed*2&&
       (t<live.t+.5||t<live.voxUntil))return;
    if(delta<Math.max(28,speed*1.35))return;
    const firstTag=moving?'rolling':r.roadRequested?'requestAgain':'request';
    const eligible=cars.filter(u=>moving?!u.parked:u.parked&&(!r.vox?.ch||r.units.slice(0,5).some(v=>
      r.vox.ch.local(v)&&r.vox.ch.voice(u.j)===r.vox.ch.voice(v.j)&&r.gaps[v.j]<125)));
    const speaker=voxPick(r,r.vox?.ch?.deck?.voices(eligible,[firstTag])||eligible);
    if(!speaker)return;
    const ch=r.vox?.ch;
    const caller=ch&&r.units.slice(0,5).find(u=>ch.local(u)&&ch.voice(u.j)===ch.voice(speaker.j)&&r.gaps[u.j]<90);
    const approach=!moving&&caller&&r.roadRequested&&speed>24&&ch.draw()<.35;
    const line=airRoadTag(approach?'approach':firstTag,r,speaker,caller,delta,speed);
    if(!line||emit(speaker.j,line,t)===false)return;
    live.voxApproach=line==='approach';
    r.radioReply=null;r.roadBusy=t+3;
    if(!moving)r.roadRequested=true;
    r.vox?.ch?.mark();live.voice=t;
    live.caller=speaker.j;
    r.sayAt=Math.max(r.sayAt||0,t+4);
    return;
  }
  if(live.detail||t-live.voice<2||delta<Math.max(24,speed*1.1))return;
  const other=voxPick(r,cars.filter(u=>u.j!==live.caller&&
      (r.vox?.ch?r.vox.ch.voice(u.j)!==r.vox.ch.voice(live.caller):(u.j-7)%5!==(live.caller-7)%5)));
  const reply=other||cars[0];
  if(moving||!other||live.voxApproach){
    if(delta>105||speed<22)return;
    if(!airRoadTag('veryClose',r,reply,null,delta,speed)||emit(reply.j,'veryClose',t)===false)return;
  }
  else if(mover){
    const who=voxPick(r,cars.filter(u=>!u.parked&&u.j!==live.caller&&(!r.vox?.ch||r.vox.ch.voice(u.j)!==r.vox.ch.voice(live.caller))));
    if(!who||!airRoadTag('rolling',r,who,null,delta,speed)||emit(who.j,'rolling',t)===false)return;
  }
  else {
    const tag=airRoadTag(speed>22&&delta<145&&r.vox?.ch?.draw()<.44?'veryClose':'requestAck',r,reply,null,delta,speed);
    if(!tag||emit(reply.j,tag,t)===false)return;
  }
  r.vox?.ch?.mark();live.detail=true;
  r.roadBusy=t+2.6;
  r.sayAt=Math.max(r.sayAt||0,t+3.5);
})(r,live,cars,delta,speed,emit);
    // Each Ford has its own AIRoadBlock. Only an entered controller reports
    // a collision (01266ece), including the car on the far side of the gap.
    // A mobile member becomes eligible once its waypoint starts the slide.
    if(!live.outcome&&leader&&delta<=125&&remaining>=-22){
      live.armed??=new Set();
      for(const {j} of cars){
        if(live.armed.has(j)||(U(r.client[j].p,56)&9)!==9)continue;
        if(police.announce(r,j,'enter')&&(U(r.client[j].p,56)&0x80)){
          live.armed.add(j);live.entered??=j;
          send(['police-enter',t,j,delta]);
        }
      }
    }
    if(live.entered&&!live.feedbackDone)api.feedback?.(live,t);
    if(live.entered&&!live.outcome){
      const hit=cars.find(u=>live.armed.has(u.j)&&(U(r.client[u.j].p,56)&0x100));
      if(hit){
        if(live.hit===undefined&&hit.id&&r.gaps[hit.j]<10&&r.radioLocal)
          live.contact={at:t,j:hit.j,id:hit.id,gap:r.gaps[hit.j]};
        live.hit=hit.j;
      }
      if(here&&remaining< -22&&leader){
        const j=live.hit??cars.find(u=>live.armed.has(u.j))?.j??live.entered;
        const result=live.hit!==undefined?'broken':'dodged';
        police.announce(r,j,live.hit===undefined?'avoid':'break');
        (function roadResult(r,live,cars,result,speed,emit){
  const t=r.t;
  if(r.down||t<r.radioGuard||speed<12||r.failure||t<(r.roadBusy||0)-.5||r.radioReply||r.vox?.ch?.answering||voxOccupied(r))return;
  if(live.voxJump||t<live.voxAirUntil||t<live.voxHornUntil)return;
  r.voxPastPost={t,result,stationary:live.l?.kind==='static'};
  const hit=live.contact;
  // The game's roadblock-contact flag alone never proves who caused
  // damage. A surviving member reports only the observed escape.
  const caller=hit&&cars.find(u=>u.j===hit.j&&u.id===hit.id);
  const outgoing=result==='broken'&&!r.throughCalled&&caller&&(!r.vox?.ch||r.vox.ch.draw()<.42)&&(r.vox?.ch?r.vox.ch.voice(caller.j)==='A':[7,12].includes(caller.j))&&
    t-hit.at<=2.4&&r.gaps[caller.j]>=hit.gap+12&&r.relative[caller.j]?.z< -15&&speed>=32;
  if(result==='dodged'&&r.vox?.ch&&!r.vox.ch.busy&&r.voxEmit){
    const c=cars.find(u=>r.vox.ch.voice(u.j)==='C');
    if(c&&r.gaps[c.j]<175&&(cars.length===1||r.vox.ch.draw()<.42)){
      const ch=r.vox.ch;
      ch.offer('bypass-c',c,['bypass'],10,.4,{range:175,answer:true});
      if(ch.play(r.voxEmit)){r.roadBusy=t+3;return}
      ch.cancel('bypass-c');
    }
  }
  const allowed=cars.filter(u=>result==='dodged'?(r.vox?.ch?r.vox.ch.voice(u.j)!=='C':u.j!==9):
      speed>=30||!('BD'.includes(r.vox?.ch?.voice(u.j)||'ABCDEA'[u.j-7])));
  const speaker=outgoing?caller:voxPick(r,r.vox?.ch?.deck?.voices(allowed,[result])||allowed);
  if(!speaker||emit(speaker.j,outgoing?'through':result,t)===false)return;
  r.vox?.ch?.mark();if(outgoing)r.throughCalled=true;
  r.radioReply=null;r.roadBusy=t+3;r.sayAt=Math.max(r.sayAt||0,t+4);
})(r,live,cars,result,speed,emit);
        send(['police-result',t,result,j,U(r.client[j].p,56)]);
        live.outcome=true;live.response={at:t,result};airEnd(r,live);
      }
    }
    if(!api.fleet)capture(r,nearest,speed,live);
    if(t>=(live.next||0)&&t-live.t<12){
      live.next=t+.5;
      send(['police-motion',t,cars.map(u=>[u.j,r.previous[u.j],u.heading,!!u.slide])]);
    }
  }
  const shared={};
  function resetCapture(){
    const owner=api.fleet?shared:live;
    if(owner)owner.slow=null;
    if(capturing)out(0,ports.copStop);
    capturing=false;overlay('');
  }
  function capture(r,nearest,speed,owner){
    if(r.cinema.active){resetCapture();return}
    const t=r.t;
    if(nearest<50&&!capturing){
      capturing=true;out(0,plan.experiment?17030690+plan.difficulty-2:ports.copStart);send(['police-capture-on',t,nearest]);
    }else if(capturing&&nearest>=55){
      capturing=false;out(0,ports.copStop);send(['police-capture-off',t]);
    }
    if(!plan.experiment)overlay(capturing?(Math.floor(t/.17)%2?'copRed':'copBlue'):'');
    if(nearest<30&&speed<(plan.experiment?experimentBustSpeed(plan):20*.44703)){
      owner.slow??=t;
      if(t-owner.slow>=[0,6,4.5,3.5,3][plan.difficulty])fail('arrest');
    }else owner.slow=null;
    if(plan.experiment)overlay(experimentVignette(nearest,owner.slow==null?0:t-owner.slow));
  }
  // A mountain hairpin can put a car 300 road metres away within 100 m
  // of the player. Don't reserve the only Moderate call for such a cue.
  function hasApproach(e,here){
    const {layout:l,s,slack}=e;
    const at=here.arc+slack/(paths.shortcut?.get(here.path)?.scale||1),rows=paths[s.path];
    if(s.path!==here.path||paths[here.path][0][0]>at)return true;
    let lo=0,hi=rows.length;
    while(lo<hi){
      const m=(lo+hi)>>1;
      if(rows[m][0]<Math.max(here.arc,at-45))lo=m+1;else hi=m;
    }
    for(let i=lo;i<rows.length&&rows[i][0]<=at+15;i++){
      const p=relayXYZ(rows[i]);
      if(l.actors.every(c=>relayDistance(p,relayXYZ(c.row))>=150))return true;
    }
    return false;
  }
  // Only immutable geometry and seed-dependent ordering. This cache belongs
  // to a single makePolice instance and is discarded on the next call.
  const jobs=[];
  if(plan.level!=='Low')for(const s of sites){
    for(let b=0;b<s.bands.length;b++)for(const kind of ['static','hybrid','moving']){
      if(s.allowed[b]?.[kind]?.length||kind!=='moving'&&s.allowed.wide?.[kind]?.length)
        jobs.push([s,b,kind]);
    }
  }
  let generation=-1,cursor=0;
  const prepared=new Map();
  function refreshLayouts(){
    if(generation===clock.call)return;
    generation=clock.call;cursor=0;prepared.clear();
  }
  function prepareLayouts(s,band,kind){
    refreshLayouts();
    let cache=prepared.get(s);
    if(!cache){cache=new Map();prepared.set(s,cache)}
    const key=kind+':'+band;
    if(cache.has(key))return cache.get(key);
    const result=[];
    for(const wide of [true,false]){
      if(wide&&kind==='moving')continue;
      const c=(wide?s.allowed.wide:s.allowed[band])?.[kind];
      if(!c?.length)continue;
      for(const pick of policeOptions(config,plan,clock.call,kind,c)){
        const form=wide?(kind==='static'?'double':'combined'):kind;
        const layout=gapPoliceFinal(config,s,band,form,pick.gap,pick.variant,paths);
        if(!layout)continue;
        if(pick.patrolSpeed&&api.fleet?.block==='gtr')layout.patrolSpeed=pick.patrolSpeed;
        const front=Math.min(...layout.actors.map(c=>c.row[0]),layout.first);
        const scale=paths.shortcut?.get(s.path)?.scale||1;
        result.push({front,scale,entry:{s,layout,slack:0,wide,kind,...pick}});
      }
    }
    cache.set(key,result);
    return result;
  }
  function warmLayouts(){
    if(plan.level==='Low'||plan.level==='Moderate'&&clock.call)return;
    refreshLayouts();
    if(cursor<jobs.length)prepareLayouts(...jobs[cursor++]);
  }
  function layoutsAt(s,band,kind,here,speed,exp){
    const options=[];
    for(const {front,scale,entry} of prepareLayouts(s,band,kind)){
      const layout=entry.layout;
      const lead=Math.max((layout.first-front)*scale+185,kind==='static'?speed*3.2:speed*(layout.approach*scale/36+2.25));
      const slack=distance(here,s.path,layout.first)-lead;
      if(slack<(exp?-30:-15)||distance(here,s.path,front)<155)continue;
      entry.slack=slack;
      options.push(entry);
    }
    return options;
  }

  function choose(r,here,pos,speed){
    if(!clock.ready(r.t,r.progress.pct))return;
    const exp=plan.experiment;
    if(r.voxMissed&&r.voxMissed.call===clock.call&&r.voxMissed.path===here.path&&here.arc>r.voxMissed.end){
      r.voxNoSite=r.t;r.voxMissed=null;
    }
    if(!(speed>=8&&speed<145)){if(exp)postWait(r,'speed',null,speed);return}
    if(exp?postBlocked(r):relayBlocked(r)){if(exp)postWait(r,'camera');return}
    const kind=policeType(config,plan.level,plan.code,clock.call);
    const a=here.row,x=(pos[0]-a[2])*a[7]-(pos[2]-a[4])*a[5];
    const window=exp?Math.max(85,speed*1.7):Math.max(45,speed*.9);
    const eligible=[],backup=[],avenues=[];
    const alternatives=exp?['moving','static','hybrid'].filter(k=>k!==kind):[];
    if(exp&&blockRoll(plan.code^0x1944b,clock.call)<.5)alternatives.reverse();
    for(const s of sites){
      if(paths.shortcut){
        if(!sideConnected(paths,here,s))continue;
      }else{
        if(s.path!==here.path&&!(here.path&&!s.path&&s.from[0]>paths[here.path].at(-1)[0]))continue;
        if(!here.path&&paths.slice(1).some(p=>p[0][0]>here.arc&&p[0][0]<s.end[0]&&p.at(-1)[0]>s.from[0]))continue;
      }
      const band=s.bands.indexOf(blockBand(s,x));
      if(exp&&s.bands.length>1&&!s.allowed.wide){
        const [lo,hi]=s.bands[band];
        if(x<lo-1||x>hi+1)continue;
      }
      const preferred=layouts(s,band,kind);
      eligible.push(...preferred);
      if(exp&&s.allowed.wide){
        for(const type of ['static','hybrid'])if(s.allowed.wide[type]){
          for(const e of type===kind?preferred:layouts(s,band,type))if(e.wide)avenues.push(e);
        }
      }
      // Do not steal the selected type's approach window. If that type is
      // unavailable, late or blocked, try another complete layout here.
      if(exp&&distance(here,s.path,s.end[0])>145&&distance(here,s.path,s.from[0])<1000&&
         !preferred.some(e=>e.slack>window)){
        for(const other of alternatives)for(const e of layouts(s,band,other))
          if(e.slack<=window)backup.push(e);
      }
    }
    function layouts(s,band,kind){return layoutsAt(s,band,kind,here,speed,exp)}
    if(exp&&avenues.length&&avenueChoice({offers:avenues,window,speed,here,r,plan,config,actors,spawn,pos,call:clock.call,hasApproach}))return;
    if(exp&&plan.level==='Intense'){
      const near=eligible.filter(e=>e.slack<=window);
      if(!near.length&&!backup.length){postWait(r,'approach',null,[kind,Math.round(here.arc)]);return}
      const w=actors(r);
      if(!w){postWait(r,'snapshot');return}
      for(const type of [kind,...alternatives]){
        const group=type===kind?near:backup.filter(e=>e.kind===type);
        if(!group.length)continue;
        const draw=policeShapeDraw(plan,clock.call,group,type===kind?shapeDraw:null);
        if(type===kind)shapeDraw=draw;
        const score=e=>Number(!e.wide)*16+Number(e.shape!==draw.shape)*8+Number(e.rollers!==draw.rollers)*4+e.dir;
        group.sort((a,b)=>score(a)-score(b)||a.s.rank-b.s.rank||a.order-b.order);
        for(const {s,layout:l} of group){
          if(!postSpace(r,s,pos,w,l.actors,l.boards)){
            r.voxMissed??={call:clock.call,path:s.path,end:s.end[0]};continue;
          }
          if(spawn(r,s,l)){
            send(['post-choice',plan.key,r.t,kind,type,s.end[0]]);
            return;
          }
          postWait(r,'controller',s);
        }
      }
      return;
    }
    if(!eligible.length&&exp&&backup.length)eligible.push(...backup);
    if(!eligible.length){chosen=null;return}
    if(plan.level==='Intense'&&!eligible.some(e=>e.slack<=window))return;
    const pool=plan.level==='Moderate'?eligible:eligible.filter(x=>x.slack<=window+speed*6);
    shapeDraw=policeShapeDraw(plan,clock.call,pool,shapeDraw);
    const preference=x=>Number(!x.wide)*16+Number(x.shape!==shapeDraw.shape)*8+
      Number(x.rollers!==shapeDraw.rollers)*4+x.dir;
    const priority=(a,b)=>preference(a)-preference(b)||a.s.rank-b.s.rank||a.order-b.order;
    if(plan.level==='Moderate'){
      if(!eligible.some(e=>e.s===chosen?.s&&e.variant===chosen.variant&&e.gap===chosen.gap&&e.wide===chosen.wide)){
        const sorted=eligible.slice().sort(priority);
        chosen=sorted.find(e=>hasApproach(e,here))||sorted[0];
      }
      const selected=eligible.filter(e=>e.s===chosen.s);
      eligible.splice(0,eligible.length,...selected);
    }
    const near=eligible.filter(e=>e.slack<=window).sort(priority);
    if(!near.length)return;
    if(plan.level==='Moderate'&&eligible.some(e=>e.slack>window&&e.wide===chosen.wide&&e.variant===chosen.variant&&e.gap===chosen.gap))return;
    // Intense can wait briefly for a two-bank layout, or the drawn
    // direction. Do not skip the last usable site for an untested pose.
    if(plan.level==='Intense'&&pool.some(e=>e.slack>window&&
       preference(e)<preference(near[0])&&hasApproach(e,here)))return;
    const w=actors(r);if(!w)return;
    for(const {s,layout,slack} of near){
      if(slack>window)continue;
      if(exp?!postSpace(r,s,pos,w,layout.actors,layout.boards):layout.actors.some(c=>!relayClear(c.row,w)||c.destination&&!relayClear(c.destination,w)||
          relayDistance(pos,relayXYZ(c.row))<145))continue;
      if(spawn(r,s,layout))return;
    }
    if(near.length)r.voxMissed??={call:clock.call,path:near[0].s.path,end:near[0].s.end[0]};
    chosen=null;
  }
  function update(r,pos,heading,speed){
    if(r.t<(r.policeAt||0))return;
    r.policeAt=r.t+.1;
    warmLayouts();
    if(api.fleet&&(plan.experiment||r.t>=10)){
      const blocked=live&&!live.removing?live.team.filter(u=>u.present&&!u.dead&&(u.parked||u.slide)).map(u=>r.gaps[u.j]):[];
      capture(r,Math.min(r.patrolNear??Infinity,...blocked),speed,shared);
    }
    if(plan.level==='Low')return;
    if(!live&&sites.length)airPrepare(r,clock,config,plan);
    let here=r.progress&&relayProject(paths.primary||paths,pos,heading,r.progress.m,Math.max(400,r.progress.m*.25));
    if(r.progress&&paths.shortcut)here=shortcutProject(paths,here,pos,heading,r.progress.m);
    if(live){
      const before=clock.due;
      if(!plan.experiment)clock.ready(r.t,r.progress?.pct);
      if(clock.due!==before)send(['police-reload',r.t,clock.due]);
      if(live.removing){clear(r);return}
      detect(r,here,pos,speed);
      if(here&&live.outcome&&live.feedbackDone&&trafficRelease(r,live.site,-distance(here,live.site.path,live.l.last)))remove(r);
      else if(here&&distance(here,live.site.path,live.l.last)<-config.removeDistance&&live.team.every(u=>!u.present||r.gaps[u.j]>=config.removeDistance))remove(r);
    }else if(here)choose(r,here,pos,speed);
    else if(plan.experiment&&r.t>=clock.due)postWait(r,'projection',null,r.progress?.m);
  }
  send(['police-plan',plan.level,plan.code,sites.length,fixture]);
  return {update,stop,resetCapture,capturing:()=>capturing&&(api.fleet?shared:live)?.slow!=null,spawn,remove,clear,detect,sites,candidates,
    get live(){return live},get calls(){return clock.call},get due(){return clock.due}};
}

