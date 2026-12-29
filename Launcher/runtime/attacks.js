'use strict';
// Player coordinates: +x is right. Road and formation offsets use the opposite sign.
function passSurvey(r,forward,P,U){
  if(!r.live||r.failure||!r.last||!r.humanId)return;
  if(r.t<(r.surveyAt||0))return;
  r.surveyAt=r.t+.09;
  r.lanes=null;
  const paths=qrRelayRoads[r.route];
  if(!paths||!r.progress)return;
  const m=r.progress.m,here=relayProject(paths,r.last,forward,m,Math.max(400,m*.25));
  if(!here)return;
  const row=here.row,n=Math.hypot(row[5],row[7]);
  if(!(n>.9)||!row[10]?.length)return;
  const fx=row[5]/n,fz=row[7]/n,lat=p=>(p[0]-row[2])*fz-(p[2]-row[4])*fx;
  const x=lat(r.last),band=row[10].find(([lo,hi])=>lo<=x&&x<=hi);
  if(!band||forward[0]*fx+forward[1]*fz<.84)return;
  const world=qrActorSnapshot(P,U,384);
  if(!world?.some(o=>o.id===r.humanId))return;
  const nearby=[];
  for(const {pos,id} of world){
    if(id===r.humanId)continue;
    const z=(pos[0]-r.last[0])*fx+(pos[2]-r.last[2])*fz;
    if(z< -66||z>32||Math.abs(pos[1]-r.last[1]-z*row[6]/n)>3.5)continue;
    nearby.push({id,z,x:x-lat(pos)});
  }
  r.lanes={t:r.t,fx,fz,row,lo:band[0],hi:band[1],x,nearby};
}

function passLane(lanes,q,id,side){
  const sign=side===0?-1:1;
  if(!lanes)return {side,offset:sign*3.4,clear:false,score:sign*q.x};
  const room=(side===0?lanes.hi-lanes.x:lanes.x-lanes.lo)-1.12;
  const width=Math.max(2.25,Math.min(3.9,room)),offset=sign*width;
  let score=Math.min(room,5)+Math.max(-2,Math.min(2,sign*q.x)),clear=room>=2.25;
  for(const p of lanes.nearby){
    if(p.id===id||p.z<q.z-3||p.z>20)continue;
    if(Math.abs(p.x-offset)<2.25){clear=false;score-=10}
  }
  if(room<2.25)score-=20;
  return {side,offset,clear,score};
}

// Bias only the temporary route target of the assigned pursuer on a straight.
// Leave its vertical target, speed controller, collision handling and physics intact.
function passAim(r,ctx,U){
  const lanes=r?.lanes;
  if(!lanes||!r.live||r.failure||r.t-lanes.t>.22||r.t<lanes.t)return;
  const {eax:point,esi:v,edi,esp}=ctx;
  if(!point.equals(esp.add(0x7c))||U(edi,20)!==2)return;
  const u=r.units.find(c=>c.j<5&&c.present&&!c.dead&&!c.cinematic&&!c.hold&&!c.transfer&&
    !c.request&&!c.waiting&&c.actor?.equals(v));
  if(!u||!u.id||u.id===r.humanId||U(v,8)!==u.id||U(v,0x3e10)!==r.humanId)return;
  const a=r.clock.active[u.j],q=r.relative[u.j];
  if(!a||a.id!==u.id||!q||q.dot<.78||q.z< -62||q.z>22)return;
  let txGoal=a.x;
  if(a.action===1){
    if(r.plan.police||!currentFormation(a,r.t)||!r.clock.owns(r,a)||q.z> -5)return;
    txGoal=firingLane(r,u,q,a);
    if(txGoal==null||q.z>=-12&&txGoal*q.x<0)return;
  }else if(a.warning){
    if(q.z<5.5||lanes.nearby.some(p=>p.id!==u.id&&p.z>3&&Math.abs(p.z-q.z)<5&&Math.abs(p.x)<2))return;
  }else if(a.started!==null||!a.guide||r.t-a.sample>.12)return;
  const {fx,fz,row,lo,hi,x}=lanes;
  const px=v.add(44).readFloat(),pz=v.add(52).readFloat();
  const tx=point.readFloat(),tz=point.add(8).readFloat();
  const ahead=(tx-px)*fx+(tz-pz)*fz;
  const lateral=(tx-row[2])*fz-(tz-row[4])*fx;
  const from=(px-row[2])*fz-(pz-row[4])*fx;
  if(!(ahead>=3&&ahead<=75&&from>=lo-1&&from<=hi+1&&lateral>=lo-1&&lateral<=hi+1&&
       Math.abs(lateral-from)<ahead*.36&&Math.abs(point.add(4).readFloat()-v.add(48).readFloat())<7))return;
  const goal=Math.max(lo+1.12,Math.min(hi-1.12,x-txGoal));
  const bound=a.action===1?Math.min(2.1,ahead*.12):a.action===3?Math.min(5.2,ahead*.27):Math.min(2.5,ahead*.15);
  const shift=Math.max(-bound,Math.min(bound,goal-lateral));
  if(!(Math.abs(shift)>.08&&lateral+shift>=lo+1&&lateral+shift<=hi-1))return;
  point.writeFloat(tx+shift*fz);
  point.add(8).writeFloat(tz-shift*fx);
  a.guided=true;
}

// The six positions are alternatives within one Shoot job. Keep only the
// two original EBX flank reservations. Never send a diagonal as port 2..5.
function firingLane(r,u,q,a){
  if(!r.lanes||r.t<r.lanes.t||r.t-r.lanes.t>.16||q.dot<.91||
     q.z< -48||q.z>5||Math.abs(q.x)>9)return;
  const flank=q.z>=-16&&Math.abs(q.x)>1.35?Number(q.x>0):a.slot;
  const lane=passLane(r.lanes,q,u.id,flank);
  if(!lane.clear)return;
  const span=q.z< -9?3.7:3.05;
  return (flank===1?1:-1)*Math.min(span,Math.abs(lane.offset));
}
function broadside(q){
  return q.ok&&q.z>=-Math.min(1.6,.65*Math.abs(q.x))&&q.z<=5&&Math.abs(q.x)<=7;
}
function firingCell(q,slot){
  if(!q||Number(q.x>0)!==slot)return slot;
  return slot+(q.z>4.5?2:q.z< -2?4:0);
}
function firingPose(a){
  return [a.slot===0?3.55:-3.55,7,8];
}
function rampageGunners(active,poses){
  const result=new Set(),used=new Set();
  for(const a of active.filter(a=>a?.action===1).sort((a,b)=>Number(!!b.firing)-Number(!!a.firing)||a.turn-b.turn)){
    if(a.slot>1)continue;
    const p=poses[a.car];
    if(!p?.ok||used.has(Number(p.x>0)))continue;
    const cell=mobCell(p);
    if(cell<0||!broadside(p))continue;
    // Take the first actual sector, without waiting to centre on a marker.
    if(!a.firing)a.cell=cell;
    used.add(Number(p.x>0));result.add(a.car);
  }
  return result;
}

// One live assignment per car. No timer or cooldown shared between cars.
function rampageClock(police){
  const clock=personalRotation(police),active=clock.active;
  let turn=0;
  const side=q=>Number(q.x>0);
  // Keep the passing lane until the cut-in actually succeeds: a car that
  // falls back on the merge can retry without displacing a new rammer.
  const open=(slot,car)=>!active.some(a=>a&&a.car!==car&&(a.slot===slot||
    a.action===3&&a.started===null&&a.lane===slot));
  function choose(r,q,id,car,keep){
    const options=[0,1].map(s=>passLane(r.lanes,q,id,s));
    for(const o of options){
      if(!open(o.side,car)){o.clear=false;o.score-=30}
      if(o.side===keep)o.score+=2;
    }
    // Once next to the player, never cut across the player's car.
    if(q.z> -7&&q.z<6&&Math.abs(q.x)>1.4&&open(side(q),car))return options[side(q)];
    return options.filter(o=>open(o.side,car)).sort((a,b)=>Number(b.clear)-Number(a.clear)||b.score-a.score)[0]||
      options[keep??side(q)];
  }
  function phase(a,name,t){
    if(a.phase===name)return;
    a.phase=name;a.progress=t;a.best=Infinity;
    send(['attack-phase',a.turn,a.car,name,t,a.lane]);
  }
  clock.update=(r,gaps)=>{
    const t=r.sample;
    if(!police)for(const a of active){
      if(a?.action!==1||a.firing||a.shot!=null||!clock.owns(r,a))continue;
      const q=r.relative[a.car];
      if(!q||!Number.isFinite(gaps[a.car]))continue;
      const flank=side(q);
      if(flank!==a.slot&&q.ok){
        const mate=active.find(b=>b?.action===1&&b.slot===flank);
        const other=mate&&r.relative[mate.car];
        // A distant reservation must not displace a shooter already in a
        // usable arc. Swap the two reservations, preserving jobs and timers.
        if(mate&&!mate.firing&&mate.shot==null&&clock.owns(r,mate)&&other&&
           (!other.ok||side(other)===a.slot)&&Number.isFinite(gaps[mate.car])){
          mate.slot=a.slot;mate.cell=firingCell(other,mate.slot);mate.aimChanged=true;
          mate.formed=undefined;mate.track=null;
          send(['gun-exchange',a.turn,a.car,mate.turn,mate.car,t,flank,q.d,other.d]);
        }
        if(open(flank,a.car)){a.slot=flank;a.aimChanged=true;a.formed=undefined;a.track=null}
      }
      if(q.ok&&flank===a.slot)a.cell=mobCell(q);
    }
    // Change the side of an existing approach in place. Never surrender
    // the job just to redraw it on the very same side.
    for(const a of active){
      if(!a||a.action!==2||a.started!==null||a.enabled||t-a.changed<.4)continue;
      const q=r.relative[a.car];
      if(!q||!Number.isFinite(gaps[a.car])||Math.abs(q.x)<1.6||side(q)===a.slot||q.z< -22)continue;
      const other=active.find(b=>b?.slot===side(q));
      if(!open(side(q),a.car)){
        if(!other||other.action!==2||other.started!==null||other.enabled||t-other.changed<.4)continue;
        const mate=r.relative[other.car];
        if(!mate||Math.abs(mate.x)<1.6||side(mate)!==a.slot||!Number.isFinite(gaps[other.car]))continue;
        other.slot=a.slot;other.changed=t;other.dwell=0;other.lastAligned=null;
      }
      a.slot=side(q);a.changed=t;a.dwell=0;a.lastAligned=null;
      send(['rotation-side',a.turn,a.car,a.slot,other?.turn??-1,t]);
    }
    for(const a of active){
      if(!a||a.action===1||a.started!==null)continue;
      const j=a.car,u=r.units[j],q=r.relative[j];
      if(!q||!Number.isFinite(gaps[j])||!r.last||!r.previous?.[j]||u.id!==a.id||
         r.humanId!==a.human||r.t-t>.12||Math.abs(r.previous[j][1]-r.last[1])>4.5){
        a.ready=false;a.guide=false;a.dwell=0;a.lastAligned=null;continue;
      }
      if(t===a.sample)continue;
      const dt=t-a.sample;
      a.sample=t;a.ready=false;a.guide=false;
      if(a.action===2){
        const aligned=side(q)===a.slot&&q.dot>=.75&&Math.abs(q.z)<=5&&
          Math.abs(q.x)>=1.2&&Math.abs(q.x)<=7&&Math.abs(r.previous[j][1]-r.last[1])<2.8;
        if(a.lastAligned==null||t-a.lastAligned>.2||side(q)!==a.slot)a.dwell=0;
        if(aligned){
          if(dt>0&&dt<=.12&&a.lastAligned!=null&&t-a.lastAligned<=dt+.001)a.dwell+=dt;
          a.lastAligned=t;
          a.ready=a.dwell>=.35&&Math.abs(q.z)<=3.9;
        }
        a.x=a.slot===0?-3.2:3.2;
        a.guide=!!r.lanes&&passLane(r.lanes,q,u.id,a.slot).clear&&
          (q.z< -7||side(q)===a.slot)&&!a.ready;
      }else{
        const room=!r.lanes?.nearby.some(p=>p.id!==u.id&&p.z>3&&Math.abs(p.z-q.z)<5&&Math.abs(p.x)<2);
        if(q.z>=5.8&&room&&a.phase==='pass')phase(a,'merge',t);
        if(q.z<3.5&&a.phase==='merge')phase(a,'pass',t);
        if(a.phase==='pass'){
          const lane=choose(r,q,u.id,j,a.lane);
          if(open(lane.side,j)&&(lane.side===a.lane||!open(a.lane,j)||
              q.z< -7&&t-a.changed>.45||q.z>=-7&&Math.abs(q.x)>1.4)){
            if(a.lane!==lane.side)a.changed=t;
            a.lane=lane.side;a.x=lane.offset;
          }
          a.guide=!!r.lanes&&open(a.lane,j)&&(q.z< -7||side(q)===a.lane||Math.abs(q.x)<1.4);
          a.lead=q.z< -12?26:19;
        }else{
          a.x=0;a.lead=11;
          a.guide=!!r.lanes&&room;
          a.ready=room&&q.z>=5.5&&q.z<=18.5&&Math.abs(q.x)<=2.1&&q.dot>=.8&&
            Math.abs(r.previous[j][1]-r.last[1])<2.8;
        }
      }
      const error=Math.hypot(q.x-a.x,q.z-(a.action===2?0:11));
      if(error+.65<a.best){a.best=error;a.progress=t}
      if(a.ready&&!a.logged){
        send(['attack-ready',a.turn,j,a.action,t,q.x,q.z,a.action===2?a.dwell:!!a.guided]);
        a.logged=true;
      }
    }
  };
  clock.take=(t,gaps,poses,r)=>{
    const jobs=[];
    r.staging=null;
    const cars=[];
    for(let car=0;car<active.length;car++){
      const u=r.units[car],q=poses[car];
      if(active[car]||!q||!Number.isFinite(gaps[car])||!u?.present||!u.id||u.id===r.humanId||
         u.cinematic||u.dead||u.transfer||u.waiting||u.request||u.hold||t<u.safeUntil)continue;
      const life=clock.life(u,t),action=clock.next(life);
      if(gaps[car]>(action===2?78:105))continue;
      const wait=Math.min(75,(t-life.waiting)*7);
      const cost=gaps[car]-wait+(life.misses&&t-life.waiting<1?75:0)+(q.dot<.6?30:0)-
        (action===1&&q.ok?90:0);
      cars.push({car,life,action,cost});
    }
    // Order access to the lane, never change the action to fit the lane.
    cars.sort((a,b)=>Number(b.action===3)-Number(a.action===3)||a.cost-b.cost||a.car-b.car);
    for(const {car,life,action} of cars){
      const q=poses[car],here=side(q);
      let slot=2,lane;
      if(action===3){
        if(!open(2,car))continue;
        lane=choose(r,q,life.id,car);
        if(!open(lane.side,car))continue;
      }else{
        slot=open(here,car)?here:open(1-here,car)?1-here:null;
        if(slot===null)continue;
        if(slot!==here&&(action===1&&q.ok||q.z> -7&&q.z<6&&Math.abs(q.x)>1.5))continue;
      }
      const a={car,action,slot,turn:turn++,at:t,started:null,aim:null,pulse:t,
        life,id:life.id,human:r.humanId,ready:false,progress:t,best:Infinity,changed:t};
      if(action===1)a.cell=firingCell(q,slot);
      if(action===3){
        a.phase=q.z>=6?'merge':'pass';
        a.lane=lane.side;a.x=a.phase==='pass'?lane.offset:0;
        a.lead=a.phase==='pass'?26:11;
      }
      active[car]=a;
      jobs.push(a);
    }
    // Bring a waiting BrakeCheck car close on the unused flank. It has no
    // attack mask and cannot contest the front until the current car leaves.
    for(const {car,life,action} of cars){
      if(action!==3||active[car]||gaps[car]>65||poses[car].z> -4)continue;
      const lane=choose(r,poses[car],life.id,car);
      if(!open(lane.side,car)||!lane.clear)continue;
      r.staging={car,id:life.id,x:lane.offset};
      break;
    }
    return jobs;
  };
  clock.reason=(t,gaps,j,poses,r)=>{
    const a=active[j];
    if(!a)return null;
    if(!clock.owns(r,a))return 'changed';
    if(a.action===1){
      if(gaps[j]>140)return 'distance';
      return a.aim===null?(t-a.at>=5?'approach':null):(t-a.aim>=5.6?'burst':null);
    }
    if(gaps[j]>(a.action===3?140:105))return 'distance';
    // Let this car execute one swing without retriggering it every frame.
    // The VO flag is not an end-of-manoeuvre event.
    if(a.started!==null)return t-a.started>=(a.action===2?1.05:2.1)?'release':null;
    if(a.ready&&t-a.progress<1.5)return null;
    return t-a.at>=(a.action===3?7:5)&&t-a.progress>=(a.action===3?3.5:2.5)?'timeout':null;
  };
  return clock;
}

function rampagePose(a,j,stage){
  if(!a&&stage?.car===j)return [-stage.x,-7,0];
  if(!a)return [[-3.5,-17,0],[3.5,-20,0],[0,-25,0],[-3.5,-31,0],[3.5,-36,0]][j];
  if(a.action===1)return firingPose(a);
  const front=a.slot===2;
  // Only suppress another start for this actor during the current strike.
  return [front?-a.x:a.slot===0?3.2:-3.2,front?a.lead:0,a.started!==null||!a.ready||!a.enabled?0:front?2:1];
}

function rampageSpeed(request,speed,actual,q,a,j,t,stage){
  if(!currentFormation(a,t)||!q||!Number.isFinite(actual)||!Number.isFinite(q.z)||!(q.dot>.1)||
     !(speed>5&&speed<145&&request>0)||(a.action===1&&!closingShooter(a)))return request;
  const front=a?.action===3,ram=a?.action===2;
  // Once launched, B_BrakeCheck owns its warning and full-brake phases.
  if(a?.started!=null&&a.action!==1)return request;
  if((ram||a?.action===1)&&q.z>=-18&&q.z<14){
    const match=((ram?0:firingPose(a)[1])-q.z)*1.28+(speed-actual)*.45;
    return Math.max(3,Math.min(145,speed+Math.max(-15,Math.min(22,match))));
  }
  if(front&&a.phase==='merge'){
    const match=(11-q.z)*1.4+(speed-actual)*.45;
    return Math.max(3,Math.min(145,speed+Math.max(-18,Math.min(10,match))));
  }
  if(front){
    // Traffic affects lane preference, never vetoes the closing request.
    const gain=Math.max(12,Math.min(52,19-q.z*.98+(speed-actual)*.5));
    const pass=Math.min(145,speed+gain);
    return q.z< -20?Math.max(request,pass):pass;
  }
  const remaining=-q.z;
  if(remaining<=0)return request;
  // Even a small reduction in the original speed request used to cancel
  // the entire approach. Keep the closing boost until the actual slot.
  const surplus=Math.min(remaining*1.25+(ram?2:0),speed*.55+8,36);
  return Math.max(request,Math.min(145,speed+surplus));
}

function changeGroup(r,ctx,P,U,available,target){
  if(!r?.live||!r.fleet||r.failure||!r.plan.count)return;
  const j=r.fleet.cinema,u=r.units[j],wanted=u?.rebind;
  if(!wanted||!u.present||u.dead||u.waiting||u.hold||u.request||u.id===r.humanId||
     wanted!==u.target||ctx.eax.toUInt32()!==4||!r.client[j]?.p.equals(ctx.esi)||!available(r,j))return;
  const c=ctx.esi,g=P(c,0x44);
  if(g.isNull()||U(c,0x3c)!==wanted||(U(c,0x38)&7)!==7)return;
  const before=U(g,8);
  if(before===wanted){delete u.rebind;return}
  const members=P(c,0x48);
  if(members.isNull()||U(c,0x4c)-members.toUInt32()!==4)return;
  const m=P(members,0);
  if(m.isNull()||(U(m,0)&11)!==3||!P(m,0x24).equals(u.actor)||U(u.actor,8)!==u.id)return;
  const v=target(c);
  if(v.isNull()||U(v,8)!==wanted)return;
  ctx.eax=ptr(0);
  delete u.rebind;
  send(['patrol-rebind',r.t,u.id,before,wanted]);
}
function followSample(r,u,P,U,target){
  if(!u.present||u.dead||u.waiting||u.request||!u.target||r.t<(u.followAt||0))return;
  const c=r.client[u.j].p,g=P(c,0x44),v=target(c),p=u.actor;
  if(g.isNull()||v.isNull()||U(p,8)!==u.id)return;
  const resolved=U(v,8),group=U(g,8),applied=U(p,0x3e10);
  const match=resolved===u.target&&group===resolved&&applied===resolved;
  const speed=a=>Math.round(3.6*Math.hypot(...[56,60,64].map(k=>a.add(k).readFloat())));
  const d=Math.hypot(...[44,48,52].map(k=>v.add(k).readFloat()-p.add(k).readFloat()));
  send(['patrol-follow',r.t,u.id,u.slot,u.target,resolved,group,applied,speed(p),speed(v),Math.round(d)]);
  u.followAt=r.t+(match?4:.5);
}
function pressureRenew(prev,next){
  return prev?.started===null&&!prev.ended&&next.action!==1&&
    prev.action===next.action&&prev.slot===next.slot;
}
function pressureCommand(r,v,desired,U){
  const car=r.units.find(u=>u.j<5&&u.present&&!u.dead&&!u.cinematic&&!u.waiting&&
    !u.request&&!u.hold&&!u.transfer&&r.t>=u.safeUntil&&u.actor?.equals(v));
  if(!car||!car.id||car.id===r.humanId||U(v,8)!==car.id||U(v,0x3e10)!==r.humanId)return desired;
  const q=r.relative[car.j],a=r.clock.active[car.j];
  if(!a||!r.clock.owns(r,a))return desired;
  const actual=Math.hypot(v.add(56).readFloat(),v.add(60).readFloat(),v.add(64).readFloat());
  const next=rampageSpeed(desired,r.speed,actual,q,a,car.j,r.t,r.staging?.id===car.id?r.staging:null);
  if(next>desired){
    const pass=a?.slot===2&&q.z>=-40,key=pass?'passAt':'boostAt';
    if(r.t>=(car[key]||0)){
      car[key]=r.t+(pass?2:3);
      send([(r.fleet?'patrol-':'mob-')+(pass?'pass':'boost'),r.t,car.j,desired,next,
        q.z,a?.action??0,actual,r.speed]);
    }
  }
  return next;
}
