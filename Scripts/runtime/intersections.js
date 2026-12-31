const qrPoliceCatalog=qrTable("police-sites");
const qrSideSites=qrTable("branches");
'use strict';
// Existing path indices and tested poses are immutable. New branches have
// physical metre coordinates anchored at the merge, even if the shortcut
// cuts hundreds of metres off the race progress meter.
function shortcutPaths(original,data){
  if(!data)return original;
  const paths=original.concat(data.add);
  const meta=new Map(data.branches.map(b=>[b.path,b]));
  paths.shortcut=meta;
  return paths;
}
function shortcutProject(paths,here,pos,heading,expected){
  if(!paths.shortcut||!pos||!heading||!Number.isFinite(expected))return here;
  let best=here;
  for(const [path,b] of paths.shortcut){
    if(!b.added||expected<b.from-120||expected>b.to+120)continue;
    for(const row of paths[path]){
      const local=row[0]-b.start;
      if(local<18||row[0]>=b.to-10)continue;
      if(heading.length&&row[5]*heading[0]+row[7]*heading[1]<.65)continue;
      const d=relayDistance(pos,relayXYZ(row));
      if(d>18||Math.abs(pos[1]-row[3])>5||best&&d+(best.path===path?0:3)>=best.d)continue;
      best={path,arc:row[0],row,d};
    }
  }
  return best;
}
function shortcutDistance(paths,here,station){
  const b=paths.shortcut?.get(here.path);
  if(!b)return station-here.arc;
  if(station<=b.to)return (station-here.arc)*b.scale;
  return (b.to-here.arc)*b.scale+station-b.to;
}
// For branch-only additions, wait until the car is actually driving along
// the correct fork. Common exits can be used from either connected approach.
function shortcutLayout(cfg,site,band,kind,gap,v,paths){
  if(kind!=='mob')return policeFinal(cfg,site,band,kind,gap,v,paths);
  const bank=site.bands[band],side=site.roll<.5?5:6;
  const cars=blockCars({...site,approved:[band],side},(bank[0]+bank[1])/2);
  if(!cars.length)return null;
  return {kind,gap,variant:v,band,bandIndex:band,actors:cars.map(c=>({...c,parked:false,x:c.offset})),
    boards:[],first:site.brake[0],last:site.end[0],arc:site.end[0],approach:site.meters,style:cars[0].layout};
}
if(typeof module!=='undefined')module.exports={shortcutPaths,shortcutProject,shortcutDistance,shortcutLayout};

'use strict';
// Extend only the roadblock subsystem. Do not feed realigned branch
// distances into the race progress meter, pursuit or reinforcement logic.
function sideRoads(key,base){
  const d=qrSideSites[key];
  if(!d)return base;
  const paths=shortcutPaths(base,d);
  paths.primary=base;
  paths.sideFinish=d.finish;
  return paths;
}
function sideConnected(paths,here,s){
  if(s.path)return s.path===here.path;
  const exit=paths.shortcut.get(here.path)?.to??paths[here.path].at(-1)[0];
  if(here.path&&s.from[0]<=exit)return false;
  return !paths.slice(1).some((rows,i)=>{
    const b=paths.shortcut.get(i+1);
    const start=b?.from??rows[0][0],end=b?.to??rows.at(-1)[0];
    return start>(here.path?exit:here.arc)&&start<s.end[0]&&end>s.from[0];
  });
}
function sideDelta(paths,here,path,arc){
  const b=paths.shortcut.get(path);
  if(!b||path===here.path)return shortcutDistance(paths,here,arc);
  // Convert the untraveled part of the alternate to metres at the merge.
  return (arc-b.to)*b.scale+shortcutDistance(paths,here,b.to);
}
function sideAttempt(plan,paths,entries){
  const sites=plan.level==='Low'?[]:approvedSites(blockSites(paths,plan.code),entries);
  let due=30,used=false,chosen=null,active=null;
  function demand(t,pct){
    if(plan.level==='Low'||plan.level==='Moderate'&&(used||!(pct>=30)))return false;
    if(plan.level==='Intense'){
      if(t<due)return false;
      if(active){due=t+30;return false}
    }
    return !active;
  }
  function pick(t,pct,here,speed,finish,clear){
    if(!demand(t,pct)||!(speed>=8&&speed<=145))return null;
    const eligible=[];
    for(const s of sites){
      if(!sideConnected(paths,here,s)||s.end[0]>paths.sideFinish)continue;
      const start=shortcutDistance(paths,here,s.from[0]),end=shortcutDistance(paths,here,s.end[0]);
      if(start<155)continue;
      const lead=Math.max((s.meters/36+2.25)*speed,end-start+170);
      if(end<lead-12)continue;
      eligible.push({s,slack:end-lead});
    }
    eligible.sort((a,b)=>a.s.rank-b.s.rank);
    if(!eligible.length){chosen=null;return null}
    if(plan.level==='Moderate'){
      const opt=eligible.find(e=>e.s===chosen)||eligible[0];
      chosen=opt.s;
      if(opt.slack>Math.max(34,speed*.45))return null;
      if(clear(chosen))return chosen;
      chosen=null;
    }else{
      for(const opt of eligible)if(opt.slack<=Math.max(48,speed*.95)&&clear(opt.s))return opt.s;
    }
    return null;
  }
  return {sites,demand,pick,commit(t,s){
    if(active)throw Error('overlapping Mob blocks');
    active=s;used=true;due=t+30;
  },get active(){return active},get due(){return due},removed(){active=null}};
}

for(const [key,d] of Object.entries(qrSideSites)){
  qrBlockCatalog[key].push(...d.cayenne);
  qrPoliceCatalog[key].push(...d.ford);
}

