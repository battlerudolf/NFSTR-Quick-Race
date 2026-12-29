'use strict';
// Stages belong to a live pursuit unit, never to its position in the formation.
// 1 Shoot, 2 SideRam, 3 BrakeCheck. A replacement gets a new unit object.
function personalRotation(police){
  const sequence=police?[3,2]:[1,3,2];
  const active=Array(5).fill(null);
  function reset(u,why,t){
    u.rotation={id:u.id,step:0,waiting:t,misses:0};
    send(['rotation-reset',u.j,u.id,sequence[0],why,t]);
  }
  function life(u,t){
    if(!u.rotation||u.rotation.id!==u.id)reset(u,'entry',t);
    return u.rotation;
  }
  function owns(r,a){
    const u=r.units[a.car];
    return u&&u.rotation===a.life&&u.id===a.id&&a.human===r.humanId&&
      !u.dead&&!u.cinematic&&!u.waiting&&!u.request&&!u.transfer&&!u.hold;
  }
  function start(t,j,action,r){
    const a=active[j];
    if(!a||a.action!==action||a.started!==null||!r.live||r.failure||!owns(r,a))return false;
    if(action!==1&&(!a.ready||!a.enabled||t-a.sample>.15))return false;
    a.started=t;
    return true;
  }
  function fire(t,j,guns){
    const a=active[j];
    if(a?.action!==1||!guns.has(j)||t<a.pulse)return false;
    a.aim??=t;a.pulse=t+.18;
    return true;
  }
  // Only the matching live shooter can earn this stage. A Shoot behaviour,
  // a position request or a different actor's burst cannot advance it.
  function fired(r,a){
    if(!police&&a?.action===1&&active[a.car]===a&&a.firing&&a.pulses>0&&
       r.live&&!r.failure&&owns(r,a)&&a.shot==null){
      a.shot=r.t;
      send(['rotation-fire',a.turn,a.car,a.id,r.t]);
    }
  }
  function rest(j,why,r){
    const a=active[j];
    if(!a)return null;
    active[j]=null;
    if(!owns(r,a)||!r.live||r.failure||why==='finish'||why==='loss'||why==='wreck')return a;
    const l=a.life;
    // Police must execute the manoeuvre. Mob must fire, but can move past
    // an unsuccessful contact attempt. Simply waiting for a slot never counts.
    const success=a.action===1?a.shot!=null:
      a.started!==null&&why==='release'&&(a.action!==3||a.braked!=null);
    const advance=success||(!police&&a.action!==1&&(why==='timeout'||why==='distance'||why==='release'));
    if(advance)l.step=(l.step+1)%sequence.length;
    l.misses=advance?0:l.misses+1;
    l.waiting=r.t;
    send(['rotation',a.turn,j,a.id,a.action,sequence[l.step],
      success?'executed':advance?'attempt':'repeat',why,r.t]);
    return a;
  }
  return {active,reset,life,owns,start,fire,fired,rest,next:l=>sequence[l.step]};
}

