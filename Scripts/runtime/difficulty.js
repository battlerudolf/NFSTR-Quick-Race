'use strict';
function experimentLevel(level){
  const row={Low:2,Moderate:3,Intense:4}[level];
  if(!row)throw Error('Escalation '+level);
  return row;
}
// Leader's advantage at the same point of the road. Keep only the last
// five seconds of validated samples. The cap comes off immediately on
// closing the gap; an overtake later in the race can activate it again.
function timeAdvantage(count){
  const trail=Array.from({length:count},()=>[]);
  const slots=trail.map(()=>({cut:.30,done:true}));
  let time=-1;
  return {slots,update(t,human,positions){
    const changes=[];
    if(!Number.isFinite(t)||!Number.isFinite(human)||positions.length!==count)return changes;
    for(let i=0;i<count;i++){
      const q=trail[i],s=slots[i],m=positions[i];
      if(time>t||t-time>1||!Number.isFinite(m)||m<=0||q.length&&m<q.at(-1)[1]-30)q.length=0;
      if(Number.isFinite(m)&&m>0&&(!q.length||t>q.at(-1)[0]))q.push([t,m]);
      while(q.length>=2&&q[1][0]<=t-5)q.shift();
      const [a,b]=q;
      const at=a&&b&&a[0]<=t-5?a[1]+(b[1]-a[1])*(t-5-a[0])/(b[0]-a[0]):null;
      const cut=at!==null&&human>=0&&m>human&&at>human;
      if(s.done===cut){s.done=!cut;changes.push([i+1,cut?'on':'off',Math.round(m-human)])}
    }
    time=t;
    return changes;
  }};
}
function mobExperimentalClock(plan){
  let rng=plan.code,turn=0;
  const active=Array(plan.level==='Low'?plan.count:5).fill(null);
  const draw=()=>((rng=(Math.imul(rng,1664525)+1013904223)>>>0)/4294967296);
  return {active,
    take(t,gaps,poses){
      const free=active.map((a,i)=>i).filter(i=>!active[i]&&gaps[i]<=50&&poses[i])
        .sort((a,b)=>gaps[a]-gaps[b]||a-b);
      const jobs=[],used=new Set(active.filter(Boolean).map(a=>a.slot));
      for(const car of free){
        const side=Number(poses[car].x>0);
        const flank=!used.has(side)?side:!used.has(1-side)?1-side:null;
        const choices=[];
        if(flank!==null)choices.push([1,60,flank]);
        if(!used.has(2))choices.push([3,30,2]);
        if(flank!==null)choices.push([2,10,flank]);
        if(!choices.length)break;
        let weight=draw()*choices.reduce((s,c)=>s+c[1],0);
        const [action,,slot]=choices.find(c=>(weight-=c[1])<0)||choices.at(-1);
        const a={car,action,slot,turn:turn++,at:t,started:null,aim:null,pulse:t};
        jobs.push(a);active[car]=a;used.add(slot);
      }
      return jobs;
    },
    start(t,j,action){
      const a=active[j];if(!a||a.action!==action||a.started!==null)return false;
      a.started=t;return true;
    },
    rest(j){const a=active[j];active[j]=null;return a},
    fire(t,j,guns){
      const a=active[j];if(!a||a.action!==1||!guns.has(j)||t<a.pulse)return false;
      a.aim??=t;a.pulse=t+.18;return true;
    },
    reason(t,gaps,j){
      const a=active[j];if(!a)return null;
      if(gaps[j]>60)return 'distance';
      if(a.action===1)return a.aim===null?(t-a.at>=3?'approach':null):(t-a.aim>=5.6?'burst':null);
      if(a.ended)return 'done';
      return t>=(a.started===null?a.at+(a.action===3?6.5:3.5):a.started+4)?'timeout':null;
    }
  };
}
function experimentGunners(active,poses){
  const guns=new Set();
  for(const a of active){
    if(!a||a.action!==1||a.slot>1)continue;
    const q=poses[a.car];
    if(q?.ok&&Math.abs(q.z)<=4.5&&Number(q.x>0)===a.slot)guns.add(a.car);
  }
  return guns;
}
function experimentVignette(distance,timer){
  const keys=[[0,.60],[1.58333,.576],[11.83333,.385],[49.75,0],[50,0]];
  let power=0;
  if(distance>=0&&distance<50){
    const i=keys.findIndex(([d])=>distance<d),[a,v]=keys[i-1],[b,w]=keys[i];
    power=v+(w-v)*(distance-a)/(b-a);
    power=Math.min(1,power+Math.max(0,Math.min(1,timer/3.5)));
  }
  return Math.round(16*power);
}
function experimentBustSpeed(plan){return (plan.level==='Intense'?30:20)*.44703}
// A roadblock is ahead of the driver, unlike a pursuit recall. Only a
// camera change needs a pause; a destruction message alone does not.
function postBlocked(r){
  return r.look||r.lookModes.size>0||r.t<(r.postGuard||0)||r.failure||!r.live;
}
function postWait(r,reason,site,detail){
  if(r.t<(r.postLogAt||0)&&reason===r.postReason)return;
  if(r.t<(r.postAnyAt||0))return;
  r.postAnyAt=r.t+.5;r.postLogAt=r.t+3;r.postReason=reason;
  send(['post-wait',r.route,+r.t.toFixed(2),reason,site?.end[0],detail]);
}
// Horizontal separating axes, metres. Enclose an actor with unknown
// orientation in a square. Check road height separately on overpasses.
function postOverlap(row,p,board){
  if(!p?.every(Number.isFinite))return true;
  const y=Math.abs(row[3]-p[1]);
  if(y>3)return false;
  const x=p[0]-row[2],z=p[2]-row[4];
  if(Math.abs(x)>9||Math.abs(z)>9)return false;
  const f=Math.hypot(row[5],row[7]);
  if(!(f>.8))return true;
  const a=row[5]/f,b=row[7]/f,l=board ? .65 : 2.8,w=board?2.15:1.2;
  const g=Math.hypot(p.fx,p.fz),known=g>.8&&g<1.1;
  const c=known?p.fx/g:1,d=known?p.fz/g:0,m=known?3.2:3.5,n=known?1.35:3.5;
  const cos=Math.abs(a*c+b*d),sin=Math.abs(a*d-b*c);
  return Math.abs(a*x+b*z)<=l+m*cos+n*sin&&Math.abs(b*x-a*z)<=w+m*sin+n*cos&&
    Math.abs(c*x+d*z)<=m+l*cos+w*sin&&Math.abs(d*x-c*z)<=n+l*sin+w*cos;
}
function postSpace(r,s,pos,world,cars,boards=[]){
  if(!world?.length){postWait(r,'snapshot',s);return false}
  // The waypoint is reached several seconds later. Check only vehicles
  // and props that actually materialise now. Never relax the player margin.
  for(const c of cars){
    if(!c.row[8]||c.destination&&!c.destination[8]){postWait(r,'anchor',s,c.j);return false}
    if(relayDistance(pos,relayXYZ(c.row))<145){postWait(r,'driver',s,c.j);return false}
  }
  for(const [row,board] of [...cars.map(c=>[c.row,false]),...boards.map(b=>[b,true])]){
    for(let i=0;i<world.length;i++){
      if(postOverlap(row,world[i],board)){
        postWait(r,'overlap',s,[r.actorIds?.[i],board?'board':'car',Math.round(row[0])]);return false;
      }
    }
  }
  return true;
}
// Only touch a matched local pursuer. The simulation owns this scalar;
// vehicle resources, current health and the player's tuning stay unchanged.
function experimentHealth(r,u,api){
  if(u.j>=5||!u.id||u.dead||u.id===r.humanId||u.tuned===u.id||!api.available(r,u.j))return;
  const {P,U}=api;
  if(U(u.actor,8)!==u.id||P(u.actor,0x40bc).isNull())return;
  const iface=api.clientVehicle(u.actor);
  if(iface.isNull())return;
  const view=iface.sub(0x2e0);
  if(U(view,0)!==0x254d220||P(view,0x7c).isNull()||!P(P(view,0x7c),8).equals(u.actor))return;
  const component=P(view,0x410);
  if(component.isNull()||U(component,0)!==0x2551588)return;
  const client=P(component,0x84);
  if(client.isNull()||U(client,0)!==0x2400150)return;
  const type=r.fleet?r.cars[u.j].type:'mob';
  const expected={cop:.4,fed:.4,charger:.45,gtr:.75,gallardo:.9,cayenne:.95,mob:500}[type];
  const field=client.add(0x18),value=field.readFloat();
  if(!expected||Math.abs(value-expected)>.0001||!Number.isFinite(value))return;
  const goal=Math.min(expected,.60);
  if(expected>goal)field.writeFloat(goal);
  u.tuned=u.id;
  send(['chase-health',u.j,u.id,type,value,field.readFloat()]);
}
function experimentDeath(r,u){
  if(r.plan.level!=='Intense'||u.j>=5||u.request||u.waiting)return;
  const pos=r.previous?.[u.j],arc=r.progress?.m;
  const last=pos&&relayProject(qrRelayRoads[r.route],pos,[],arc);
  u.deathArc=last?.arc??u.anchor?.arc??arc;
  send(['chase-wreck',u.j,u.id,r.t,u.deathArc,!!u.cinematic]);
}
function experimentRespawn(r,u,here,pos,world,speed,api){
  const {j,id}=u;
  if(!respawnReady(r.plan,u,here.arc)||!api.available(r,j)||!id||id===r.humanId)return false;
  const pick=()=>relayPick(qrRelayRoads[r.route],here,pos,world,r.plan.pattern+j,false,false,Infinity,
    {near:180,far:220,aim:189,clear:145});
  if(!u.waiting){
    if(u.present&&(!u.actor||api.U(u.actor,8)!==id))return false;
    if(r.clock.active[j])api.finishAttack(j,'wreck',true);
    if(u.seeking)api.cancel(u);
    if(u.present||r.actorIds.includes(id))api.replacement.remove(r,u,here.arc-u.deathArc,here,[here.arc-200],0);
    else u.waiting=r.t;
    send(['chase-retire',j,id,r.t,here.arc-u.deathArc]);
    return true;
  }
  if(u.present||r.actorIds.includes(id)||r.t-u.waiting<.3)return false;
  const to=pick();
  if(!to)return false;
  // Allocate a new life only after the previous actor has disappeared.
  const next={j,id,waiting:u.waiting,safeUntil:Infinity,started:true,cinematic:false};
  r.units[j]=next;
  if(!api.replacement.replace(r,next,()=>to,relayTemplates.recall.speed(speed))){
    r.units[j]=u;return false;
  }
  next.reborn=id;
  if(j===r.fleet?.cinema)r.pick=0;
  send(['chase-replace',j,id,r.t,here.arc-to.points[0][0],speed,next.request.speed]);
  return true;
}
function respawnReady(plan,u,arc){
  return plan.level==='Intense'&&u.j>=0&&u.j<5&&u.dead&&!u.request&&
    Number.isFinite(u.deathArc)&&Number.isFinite(arc)&&arc-u.deathArc>=500;
}
if(typeof module!=='undefined')module.exports={experimentLevel,timeAdvantage,mobExperimentalClock,experimentGunners,experimentVignette,respawnReady};

