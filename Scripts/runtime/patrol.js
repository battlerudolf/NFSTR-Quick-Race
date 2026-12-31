const qrCommonSites=qrTable("sites");
'use strict';
// PC 406667. The same level can have several races, in either direction.
const patrolDistricts={
  fed:['0100','0250','0300','0800','2800','3000','3050','3100','4000','4050','4100'],
  charger:['0200','0500','0600','2300','2400','2500','2600'],
  cayenne:['0400','1100','1300','1700','3500']
};
function patrolDistrict(level){
  const id=level.startsWith('level_')?level.slice(6,10):level;
  const matches=Object.keys(patrolDistricts).filter(k=>patrolDistricts[k].includes(id));
  if(matches.length!==1)throw Error('Unmapped patrol district '+level);
  return matches[0];
}
function patrolRoll(seed){
  let x=seed^0x3650d399;
  x=Math.imul(x^(x>>>16),0x7feb352d);
  x=Math.imul(x^(x>>>15),0x846ca68b);
  return ((x^(x>>>16))>>>0)/4294967296;
}
function patrolFleet(tier,level,escalation,roll,experiment=false){
  const count={Low:2,Moderate:3,Intense:4}[escalation];
  if(!count||!Number.isInteger(tier)||tier<1||tier>6||!(roll>=0&&roll<1))throw Error('Patrol selection');
  const special=tier===4&&roll<(experiment?.5:.30),elite=special||tier>=5;
  const block=tier<=2?'cop':tier===3?'fed':tier===6?'gtr':patrolDistrict(level);
  const start=Array(count).fill(elite?'gtr':block);
  if(tier===6)start[0]='gallardo';
  return {tier,special,block,start,reserve:Array(count===2?0:5-count).fill(elite?'gallardo':block),count,cinema:1};
}
// Keep one target until overtaken. Incomplete order samples cannot prove a lead.
function patrolTarget(old,rank,rows,total,random){
  if(old===0||total===0)return 0;
  if(!Number.isInteger(rank)||rank<1||rank>total+1||rows.length!==total||
     new Set([rank,...rows.map(x=>x.rank)]).size!==total+1||
     rows.some(x=>!Number.isInteger(x.rank)||x.rank<1||x.rank>total+1))return old;
  if(rank===1)return 0;
  const front=rows.filter(x=>x.rank<rank);
  if(front.some(x=>x.slot===old))return old;
  return front[Math.floor(random()*front.length)].slot;
}
function patrolPassSpeed(request,speed,pose,job){
  if(job?.slot!==2||job.started!==null||!pose||pose.dot<.92||pose.z< -40||pose.z>=19||
     !(speed>=18&&speed<=125)||request<speed*.80||request<18)return request;
  // Match and pass on an aligned approach. Leave braking and close
  // following to the native tactic as soon as the front slot is reached.
  const surplus=Math.max(2,Math.min(11,(23-pose.z)*.58));
  return Math.max(request,Math.min(speed+surplus,request*1.30,140));
}
// A position belongs to one active manoeuvre. Occupied positions never enter the draw.
function patrolClock(plan){
  let rng=plan.code^0x35911a87,turn=0;
  const active=Array(5).fill(null),last=[-1,-1,-1,-1,-1];
  const draw=()=>((rng=(Math.imul(rng,1664525)+1013904223)>>>0)/4294967296);
  return {
    active,
    take(t,gaps,poses){
      if(!plan.experiment&&t<10)return [];
      const free=active.map((a,i)=>i).filter(i=>!active[i]&&gaps[i]<=50&&poses[i])
        .sort((a,b)=>last[a]-last[b]||gaps[a]-gaps[b]||a-b);
      const next=[],used=new Set(active.filter(Boolean).map(a=>a.slot));
      const occupants=[new Set(),new Set(),new Set()];
      // The old attacker can still be alongside after OnTacticEnded.
      // Keep that strip closed to other drivers until its body has cleared.
      for(let j=0;j<5;j++){
        const q=poses[j];
        if(!q||!Number.isFinite(gaps[j])||q.dot<.65)continue;
        if(Math.abs(q.x)<2.35&&q.z>3&&q.z<28)occupants[2].add(j);
        else if(Math.abs(q.x)>=1.6&&Math.abs(q.x)<6&&q.z> -5&&q.z<7)
          occupants[Number(q.x>0)].add(j);
      }
      for(const car of free){
        if(used.size===3)break;
        const side=poses[car].x>0?1:0;
        const open=j=>!used.has(j)&&(!occupants[j].size||occupants[j].size===1&&occupants[j].has(car));
        const flank=open(side)?side:open(1-side)?1-side:null;
        const slot=open(2)&&(flank===null||draw()<.60)?2:flank;
        if(slot===null)continue;
        const a={car,action:slot===2?3:2,slot,turn:turn++,at:t,started:null};
        active[car]=a;used.add(slot);last[car]=a.turn;next.push(a);
      }
      return next;
    },
    start(t,j,action){
      const a=active[j];
      if(!a||a.action!==action||a.started!==null)return false;
      a.started=t;return true;
    },
    rest(j){const a=active[j];active[j]=null;return a},
    reason(t,gaps,j){
      const a=active[j];
      if(!a)return null;
      if(gaps[j]>60)return 'distance';
      if(a.ended)return 'done';
      return t>=(a.started===null?a.at+(a.slot===2?6.5:3.5):a.started+4)?'timeout':null;
    }
  };
}
if(typeof module!=='undefined')module.exports={patrolDistrict,patrolFleet,patrolRoll,patrolTarget,patrolClock,patrolPassSpeed};

