'use strict';
// The group writes an actual formation slot every update. A Shoot behaviour
// may start well before the gun acquires its target.
function currentFormation(a,t){
  return !!a&&t>=a.formed&&t-a.formed<=.2;
}
function closingShooter(a){
  return a.action===1&&!a.firing&&a.shot==null;
}
function patrolCeiling(speed,a,t){
  const approach=currentFormation(a,t)&&(closingShooter(a)||
    a.started==null&&(a.phase==='pass'||a.action===2));
  return Math.max(20,Math.min(100,speed+(approach?14:10)));
}
function cappedScale(speed,top,requested,current,weight){
  if(!(requested>0&&requested<=5&&current>=0&&current<=5&&weight>0&&weight<=1&&
       speed>0&&speed<180))return;
  const blended=current*(1-weight)+requested*weight;
  if(speed*blended>top)return Math.min(requested,top/speed);
}
function paceUnit(r,v,U){
  if(!r?.live||!r.handoff||(!r.fleet&&(!r.plan||r.plan.police))||
     r.failure||!r.humanId||!(r.speed>=0&&r.speed<145))return;
  const u=r.units.find(x=>x.j<5&&x.present&&!x.dead&&!x.hold&&!x.request&&!x.waiting&&
    !x.transfer&&x.id&&x.id!==r.humanId&&x.actor?.equals(v));
  if(u&&!u.cinematic&&U(v,8)===u.id&&((r.fleet&&u.j!==r.fleet.cinema)||U(v,0x3e10)===r.humanId))return u;
}
function unitCeiling(r,u){
  const a=r.clock.active[u.j];
  const normal=patrolCeiling(r.speed,a&&r.clock.owns(r,a)?a:null,r.t);
  const start=u.returnEntry;
  if(!r.fleet&&a?.action===1&&currentFormation(a,r.t)&&r.clock.owns(r,a)&&!start){
    const q=r.relative[u.j];
    if(q&&q.z>=-46&&q.z<=7&&Math.abs(q.x)<14&&q.dot>.87&&r.speed>=30)
      return Math.min(normal,r.speed+Math.max(1,Math.min(12.5+Math.max(0,-q.z-36)*.15,(1-q.z)*1.55+2.7)));
  }
  if(!start||start.id!==u.id)return normal;
  // The launch velocity already contains the 30%. Allow that one impulse
  // through the limiter, but never multiply it by the AI scalar again.
  return Math.max(normal,Math.min(start.speed,relayTemplates.recall.speed(r.speed)));
}
function returnEntry(r,u,speed,why){
  if(u.j>=5||!u.id||u.id===r.humanId||!u.present||u.dead||u.hold||u.cinematic||
     !(speed>0&&speed<=relayTemplates.recall.speed(145)))return;
  u.returnEntry={id:u.id,speed,at:r.t};
  send(['return-entry',why,u.j,u.id,r.t,speed,r.speed,r.gaps[u.j]]);
}
function checkReturn(r,u){
  const start=u.returnEntry;
  if(!start)return;
  const gap=r.gaps[u.j];
  if(u.id===start.id&&u.present&&!u.dead&&!u.waiting&&!u.hold&&!u.cinematic&&
     !u.request&&!u.transfer&&Number.isFinite(gap)&&gap>relayTemplates.recall.clear&&
     r.relative[u.j]?.z<0&&r.t>=start.at)return;
  delete u.returnEntry;
  send(['return-joined',u.j,start.id,r.t,r.t-start.at,gap]);
}
function installPatrolPace(currentRun,U){
  // Read the behaviour tree result for our own front slot. BlinkLights
  // yields to locomotion flags 1/2/4 when the game commands full braking.
  Interceptor.attach(checked(0x1252b28,'80bf100200000074098b8f1402000089'),function(){
    const r=currentRun();
    if(!r?.live||r.failure||!r.armed)return;
    const {esi:v,edi:b}=this.context;
    const a=r.clock.active.find(j=>j?.action===3&&j.started!=null&&r.units[j.car]?.actor?.equals(v));
    if(!a||!r.clock.owns(r,a)||U(v,8)!==a.id||U(v,0x3e10)!==r.humanId)return;
    const mask=U(b,0x218);
    if((mask&7)===7&&b.add(0x224).readFloat()===1&&b.add(0x220).readFloat()===0&&
       b.add(0x21c).readFloat()===0&&a.braked==null){
      a.braked=r.t;
      const q=r.relative[a.car];
      send(['brake-pedal',a.turn,a.id,r.t,r.t-a.started,q?.x,q?.z]);
    }
    a.warning=a.braked==null&&!(mask&2)&&b.add(0x240).readFloat()===2;
  });
  // The actual displacement includes a simulation scale that is applied
  // after the planner. Bound the final command on this actor's stack.
  checked(0x69e1d0,'f30f10442408f20f101508d93d020f5a');
  checked(0x69e20c,'f30f118140110000c20800cccccccccc');
  Interceptor.attach(checked(0x12544c2,'d944241883ec08d95c2404d94424188b'),function(){
    const r=currentRun(),{ebx:v,esp,edi:sim}=this.context,u=paceUnit(r,v,U);
    if(!u||U(sim,0)!==0x2400150)return;
    const scale=esp.add(16),old=scale.readFloat(),blend=esp.add(24);
    // Mob follows the complete velocity vector, including steep descents.
    // Leave the shipped Police calculation unchanged.
    const speed=Math.hypot(v.add(56).readFloat(),r.fleet?0:v.add(60).readFloat(),v.add(64).readFloat());
    const top=unitCeiling(r,u),current=sim.add(0x1140).readFloat(),weight=blend.readFloat();
    const next=cappedScale(speed,top,old,current,weight);
    if(next==null)return;
    // The usual 5% interpolation keeps 95% of the previous overspeed.
    // Apply just this reduction immediately. Never increase a command.
    scale.writeFloat(next);blend.writeFloat(1);
    if(r.t>=(u.paceLog??0)){
      u.paceLog=r.t+2;
      send([r.fleet?'patrol-limit':'mob-limit',u.j,u.id,r.t,r.speed,speed,old,next,top,current,weight,
        r.clock.active[u.j]?.turn??-1]);
    }
  });
}

// Only the five chase slots. Never infer a wreck from a missing road projection.
function rescueWatch(r,u,here,p,road){
  const gap=relayDistance(p,r.last),t=r.t;
  if(!(gap>=relayTemplates.recall.trigger)||u.dead||u.transfer||u.request||u.waiting||
     !u.id||u.id===r.humanId||!u.present||r.clock.active[u.j]){
    u.stranded=null;return;
  }
  const old=u.stranded;
  if(!old||old.id!==u.id||old.t>t||t-old.t>.85){
    u.stranded={id:u.id,t,since:t,p,arc:here.arc,off:road?null:t};
    return;
  }
  old.t=t;
  if(road)old.off=null;
  else old.off??=t;
  if(relayDistance(p,old.p)>12){old.since=t;old.p=p;old.arc=here.arc}
  // Include cars which have no anchor at all, e.g. after changing targets.
  if(old.off!=null&&t-old.off>=1.2)return 'off-road';
  if(t-old.since>=3&&here.arc-old.arc>=75&&road&&road.arc<here.arc-100)return 'stalled';
  if(u.hold&&road&&here.arc-road.arc>=200)return 'missed-wave';
}

function makeRescue({P,U,available,actors,liveRelay,relayApi,cancel,command,startPursuit,out,ports,retire}){
  // Validate the private spawner independently of the pursuit group. A lost
  // client sample alone is not evidence that the game has removed its car.
  function owner(r,u){
    try{
      const head=P(r.cars[u.j].p,0xeb0);
      if(head.isNull())return;
      const node=P(head,0);
      if(node.equals(head)&&P(head,4).equals(head))return 0;
      if(node.isNull()||node.equals(head)||!P(node,0).equals(head)||!P(head,4).equals(node))return;
      const entry=P(node,8);
      if(entry.isNull())return;
      const ref=P(entry,12);
      if(ref.isNull()||U(ref,0)!==0x259835c)return;
      const car=ref.sub(0x110);
      if(U(car,0)!==0x25983c8)return;
      const link=P(car,0xa8);
      if(link.isNull())return;
      const actor=P(link,8);
      if(!actor.isNull()&&P(head,0).equals(node))return U(actor,8);
    }catch(e){if(!/access violation accessing/i.test(String(e)))throw e}
  }
  function wreck(r,u){
    // Re-resolve the exact actor in the current snapshot. Never follow
    // the pointer cached before a car went missing from the group.
    const v=r.actorRows?.find(a=>a.id===u.id)?.p;
    if(!v)return false;
    try{
      if(U(v,8)!==u.id||P(v,0x40bc).isNull())return false;
      const link=relayApi.clientVehicle(v);
      if(link.isNull()||U(link,0)!==0x254d084)return false;
      const view=link.sub(0x2e0),back=P(view,0x7c);
      if(U(view,0)!==0x254d220||back.isNull()||!P(back,8).equals(v))return false;
      const comp=P(view,0x410);
      if(comp.isNull()||U(comp,0)!==0x2551588)return false;
      const sim=P(comp,0x84);
      return !sim.isNull()&&U(sim,0)===0x2400150&&sim.add(0x1878).readFloat()===0;
    }catch(e){if(!/access violation accessing/i.test(String(e)))throw e;return false}
  }
  function missing(r,u,here,world){
    if(!world||!u.id||u.id===r.humanId||u.present||u.dead||u.request||u.waiting||
       r.plan.level!=='Intense'||!available(r,u.j)||r.clock.active[u.j])return;
    const id=u.id,old=u.missingCar,t=r.t;
    if(r.actorIds.includes(id)&&!wreck(r,u)){
      if(t>=(u.waitLog||0)){
        send(['rescue-wait',u.j,id,t,'actor still present',owner(r,u)]);
        u.waitLog=t+8;
      }
      u.missingCar=null;return;
    }
    if(!old||old.id!==id||t<old.t||t-old.t>.85){
      u.missingCar={id,t,at:t,arc:here.arc,checks:1};return;
    }
    old.t=t;old.checks++;
    if(t-old.at<2||old.checks<6||relayBlocked(r))return;
    const bound=owner(r,u);
    if(bound!==0&&bound!==id)return;
    // This is a replacement, not a credited takeout. Remove any remaining
    // controller binding before entering the normal Intense reserve path.
    if(here.arc-old.arc<500)return;
    u.dead=true;u.deathArc=old.arc;u.waiting=t;u.safeUntil=Infinity;
    u.transfer=null;u.orphan=id;
    retire(r,u.j);
    send(['rescue-missing',u.j,id,t,old.at,old.checks,here.arc-old.arc,bound]);
    return true;
  }
  function rescue(r,here,pos,speed,paths){
    if(!r.live||!r.handoff||r.failure||!liveRelay||!here||!(speed>=0&&speed<=145))return;
    let world;
    const snapshot=()=>world===undefined?(world=actors(r)):world;
    for(const u of r.units.slice(0,5)){
      const j=u.j;
      if(!u.id||u.id===r.humanId||u.waiting||u.request||u.dead||!available(r,j))continue;
      if(!u.present){
        u.stranded=null;
        if(r.plan.level==='Intense'&&missing(r,u,here,snapshot()))return true;
        continue;
      }
      u.missingCar=null;
      const p=r.previous[j];
      if(!p||u.transfer||relayDistance(p,pos)<200){u.stranded=null;continue}
      const road=relayProject(paths,p,[],here.arc);
      const why=rescueWatch(r,u,here,p,road);
      if(!why||relayBlocked(r)||!snapshot()||!r.actorIds.includes(u.id))continue;
      // Do not steal a cinematic unit still following a nearby rival.
      if(u.cinematic){
        const k=r.actorIds.indexOf(u.target);
        if(k>=0&&relayDistance(world[k],p)<160)continue;
        if(r.fleet?.cinema===j)r.pick=0;
        continue;
      }
      const to=relayPick(paths,here,pos,world,r.plan.pattern+j,false);
      if(!to||relayDistance(pos,relayXYZ(to.points[0]))+25>=relayDistance(p,pos))continue;
      if(u.hold){
        cancel(u);command(r.client[j].p,startPursuit);out(j,ports.rest);
        u.hold=false;u.safeUntil=r.t;
        continue;
      }
      if(r.t<u.safeUntil||!liveRelay.move(r,u,to.points[0],relayTemplates.recall.speed(speed)))continue;
      send(['rescue-live',why,j,u.id,r.t,Math.round(relayDistance(p,pos)),here.arc-to.points[0][0]]);
      u.stranded=null;return true;
    }
    return false;
  }
  rescue.cleared=(r,u)=>!u.orphan||available(r,u.j)&&owner(r,u)===0;
  return rescue;
}

