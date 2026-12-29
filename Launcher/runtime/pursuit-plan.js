'use strict';
// In the chase view, +X of the start transform projects to screen left.
// Report positive lateral distance to the listener's right.
function mobRelative(pos,forward,car,heading){
  if(!pos||!forward||!car||!heading)return null;
  const [fx,fz]=forward,[cx,cz]=heading;
  const len=Math.hypot(fx,fz),other=Math.hypot(cx,cz);
  if(!(len>.01&&other>.01))return null;
  const dx=car[0]-pos[0],dz=car[2]-pos[2],dy=car[1]-pos[1];
  const x=(dz*fx-dx*fz)/len,z=(dx*fx+dz*fz)/len;
  const dot=(fx*cx+fz*cz)/len/other,d=Math.hypot(dx,dy,dz);
  const ok=Number.isFinite(d)&&d<=14&&Math.abs(dy)<2.5&&Math.abs(x)>=1.7&&
    Math.abs(x)<=12&&z>=-8&&z<=10&&dot>=.82;
  return {x,z,d,dot,ok};
}
// In listener coordinates. The two central slots have first priority.
// The diagonal front pair uses the authored Chicago offsets. Behind, keep
// enough lateral separation to let the normal muzzle sectors acquire.
const mobSlots=[[5,1],[8,8],[7,-5]].flatMap(([x,z])=>[[-x,z],[x,z]]);
function mobCell(p){
  if(!p?.ok)return -1;
  return (p.x>0?1:0)+(p.z>4.5?2:p.z< -2?4:0);
}
function mobAssignments(active,gaps,poses){
  const jobs=active.filter(a=>a?.action===1);
  const used=new Set(jobs.filter(a=>a.slot>=0).map(a=>a.slot));
  // Keep each previous assignment, even if a different car drops out.
  // Match open pairs from the closest available side, not by spawn order.
  for(let base=0;base<mobSlots.length;base+=2){
    const candidates=[];
    for(const a of jobs){
      if(a.slot>=0)continue;
      const p=poses[a.car];
      for(let j=base;j<base+2;j++){
        if(used.has(j))continue;
        const [x,z]=mobSlots[j];
        const cost=p?Math.hypot(p.x-x,p.z-z):gaps[a.car];
        candidates.push({a,j,cost:cost-(p?.ok&&Math.sign(p.x)===Math.sign(x)?50:0)});
      }
    }
    candidates.sort((a,b)=>a.cost-b.cost||a.a.turn-b.a.turn||a.j-b.j);
    for(const {a,j} of candidates)if(a.slot<0&&!used.has(j)){
      a.slot=j;used.add(j);
    }
  }
}
// Distinguish the requested formation from positions actually reached.
// Permit an oblique shot on the way in, but only one gun per occupied cell.
function mobGunners(active,poses){
  const cells=new Set(),guns=new Set();
  for(const a of active.filter(a=>a?.action===1&&a.slot>=0)
    .sort((a,b)=>Number(!!b.firing)-Number(!!a.firing)||a.turn-b.turn)){
    const p=poses[a.car],cell=mobCell(p);
    if(cell<0||cells.has(cell))continue;
    if((a.slot%2)!==(cell%2)&&active.some(b=>b?.action===1&&b.slot>=0&&b.slot%2===cell%2&&
      (b.slot===cell||!poses[b.car]?.ok||Math.abs(poses[b.car].z-p.z)<5.5)))continue;
    cells.add(cell);guns.add(a.car);
  }
  return guns;
}
// Independent RNG. A retry gets a new clock, but the same seed and choices.
function makeMobPlan(config,seed){
  const stages=new Map();
  function stage(index,key){
    const type=config.pursuit?.type,level=config.pursuit?.level;
    if(type!=='Mob'||!['Low','Moderate','Intense'].includes(level))return null;
    if(!stages.has(index)){
      const count=level==='Intense'?3:2;
      const code=(seed^key^Math.imul(index+1,0x9e3779b1))>>>0;
      const pattern=(Math.imul(code^0xa3ce1251,0x85ebca6b)>>>0);
      stages.set(index,{key,count,level,code,pattern,at:20+(pattern%3501)/100,difficulty:config.difficulty});
    }
    return stages.get(index).key===key?stages.get(index):null;
  }
  function clock(plan){
    let rng=plan.code,turn=0;
    const active=Array(plan.level==='Low'?plan.count:5).fill(null);
    const draw=()=>((rng=(Math.imul(rng,1664525)+1013904223)>>>0)/4294967296);
    return {
      active,
      take(t,gaps,poses,opening){
        const free=active.map((a,i)=>i).filter(i=>(t>=10||i>=3&&opening?.has(i))&&!active[i]&&gaps[i]<=50)
          .sort((a,b)=>gaps[a]-gaps[b]||a-b);
        const next=[];
        for(const car of free){
          if(active.filter(a=>a?.action===1).length>=mobSlots.length)break;
          const n=Math.floor(draw()*110);
          const action=opening?.has(car)||n<90?1:n<100?2:3;
          draw(); // preserve v3's second draw per manoeuvre
          const a={car,action,turn:turn++,at:t,started:null,aim:null,pulse:t,slot:-1};
          active[car]=a;next.push(a);
        }
        mobAssignments(active,gaps,poses);
        return next;
      },
      start(t,car,action){
        const a=active[car];
        if(!a||a.action!==action||a.started!==null)return false;
        a.started=t;return true;
      },
      fire(t,car,guns){
        const a=active[car];
        if(a?.action!==1||t<a.pulse||!guns.has(car))return false;
        if(a.aim===null)a.aim=t;
        a.pulse=t+.18;
        return true;
      },
      rest(car){
        const old=active[car];
        active[car]=null;
        return old;
      },
      reason(t,gaps,car){
        const a=active[car];
        if(!a)return null;
        const {action,at,started,aim}=a;
        if(!(gaps[car]<=60))return 'distance';
        if(action===1){
          // The timer bounds a manoeuvre. It never keeps a gun open.
          if(aim!==null)return t-aim>=5.6?'burst':null;
          return t-at>=3?'approach':null;
        }
        if(a.ended)return 'done';
        return t>=(started===null?at+3:started+4)?'timeout':null;
      }
    };
  }
  return {stage,clock};
}
if(typeof module!=='undefined')module.exports={makeMobPlan,mobRelative,mobSlots,mobCell,mobGunners,mobAssignments};

