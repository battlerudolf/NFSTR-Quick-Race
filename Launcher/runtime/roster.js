'use strict';
function makeRoster(cars,random,slots={Easy:0,Normal:1,Hard:2,Extreme:3}){
  const limits=['Easy','Normal','Hard','Extreme'].map(k=>slots[k]);
  if(limits.some(n=>!Number.isInteger(n)||n<0||n>11))throw Error('Invalid CheaterSlots');
  const tierOf=new Map(),tiers=Array.from({length:7},()=>[]);
  for(const car of cars){
    if(!Number.isInteger(car.tier)||car.tier<1||car.tier>6||!car.kits.length)throw Error('Garage tier');
    tiers[car.tier].push(car);
    for(const kit of car.kits){
      if(!kit.colors.length)throw Error('Missing paints');
      for(const k of kit.colors){
        if((k>>>0)!==k||!k||tierOf.has(k))throw Error('Duplicate or invalid paint');
        tierOf.set(k,car.tier);
      }
    }
  }
  if(tierOf.size!==1651||tiers.map(a=>a.length).join()!=='0,14,12,13,58,48,22')throw Error('Incomplete garage');
  for(const k of [1165774027,2795743982,2581711499,1687470538,2987408137,1043811406])tierOf.set(k,4);
  const pick=a=>a[Math.floor(random()*a.length)];
  let active=null,stages=new Map();
  return {
    submit(text){
      let tod=0;
      if(text.startsWith('QR_Racers_v3:')){
        if(!/^QR_Racers_v3:[1-4]:[01]:(?:[1-9]|10|11):(?:[0-9]|[1-5][0-9]|6[0-3]):[012]:[0-3]:[01]$/.test(text))return null;
        tod=+text.slice(-1);
        text=text.slice(0,-2).replace('QR_Racers_v3:','QR_Racers_v2:');
      }
      const m=/^QR_Racers_v([12]):([1-4]):([01]):([1-9]|10|11):([0-9]|[1-5][0-9]|6[0-3])(?::([012]):([0-3]))?$/.exec(text);
      if(!m||(m[1]==='2')!==(m[6]!==undefined)||(m[6]==='0')!==(m[7]==='0'))return null;
      const [,version,difficulty,grid,count,session,type='0',level='0']=m;
      stages.clear();
      active={tod,difficulty:+difficulty,spread:grid==='1',count:+count,session:+session,keys:null,
        rivals:Math.min(limits[+difficulty-1],+count)};
      // Menu intent only. No encounter generation or extra random draws.
      if(version==='2')active.pursuit={type:['Off','Police','Mob'][type],level:[null,'Low','Moderate','Intense'][level]};
      return active;
    },
    get(session){return active&&active.session===session?active:null},
    stage(s,road,intros){
      const a=this.get(s.session);
      if(!a)return null;
      if(!stages.has(s.index)){
        const intro=pick(intros);
        const poses=a.spread?planSpread(road,a.count,random,a.rivals):[];
        const stage={intro,poses:qrLaunch.plan(road,poses)};
        if(a.spread&&typeof makeSpreadLimit==='function')stage.limits=makeSpreadLimit(stage.poses);
        stages.set(s.index,stage);
      }
      return stages.get(s.index);
    },
    select(session,key){
      const a=this.get(session);
      if(!a)return null;
      if(a.keys)return a.player===key?a:null;
      const tier=tierOf.get(key);
      if(!tier)return null;
      a.player=key;a.tier=tier;
      a.keys=Array.from({length:a.count},()=>pick(pick(pick(tiers[tier]).kits).colors));
      return a;
    }
  };
}
function planSpread(road,count,random=Math.random,rivals=0){
  // The rear slots keep the authored grid. When every opponent is a
  // rival they start with the player, with nobody getting a free lead.
  const n=count-rivals;
  if(n<=0)return [];
  const candidates=[];
  for(const a of road.anchors){
    if(candidates.every(b=>a.dist-b.dist>=18&&
       Math.hypot(...a.m.slice(9).map((x,i)=>x-b.m[9+i]))>=17))candidates.push(a);
  }
  const limit=Math.min(1500,road.dist*.15);
  const target=limit*(.46+.54*random());
  const nearest=(d,lo,hi)=>{
    let best=lo;
    for(let i=lo+1;i<=hi;i++)if(Math.abs(candidates[i].dist-d)<Math.abs(candidates[best].dist-d))best=i;
    return best;
  };
  // Sparse routes retain surplus racers on their stock start slots.
  const selected=[],size=Math.min(n,candidates.length);
  let cursor=nearest(target,size-1,candidates.length-1);
  for(let left=size;left>0;){
    const batch=Math.min(left,random()<.52?1:random()<.6?2:3);
    for(let j=0;j<batch;j++) {
      selected.push(candidates[cursor--]);
      left--;
    }
    if(left){
      const high=selected.at(-1).dist;
      cursor=nearest(high*(1-(.35+random()*1.25)/(1+left*.54)),left-1,cursor);
    }
  }
  return selected;
}
function isCheater(a,slot){
  return slot>a.count-a.rivals&&slot<=a.count;
}
function raceSkill(a,slot,gap,tuning){
  const rival=isCheater(a,slot);
  const base=(rival?[0,.72,.92,1.08,1.22]:[0,.52,.73,.89,1.02])[a.difficulty];
  const max=(rival?[0,1.04,1.24,1.5,1.78]:[0,.84,1,1.18,1.36])[a.difficulty];
  // Gap is positive when the bot is behind. No waiting for the player.
  const error=Math.max(0,Math.min(1,(gap+tuning.TargetGap)/240));
  const strength=Math.min(1,tuning.DifficultyPercent/100);
  const bonus=Math.max(0,tuning.DifficultyPercent-100)*.0015;
  return Math.min(1.95,base*strength+bonus+(max-base)*error*tuning.CatchUpPercent/100);
}
if(typeof module!=='undefined')module.exports={makeRoster,planSpread,raceSkill,isCheater};

