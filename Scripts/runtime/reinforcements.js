const qrPatrolSites=qrTable("patrol-sites");
const qrRelayRoads=JSON.parse(qrString("paths"));
'use strict';
// Road placement and entry speed are independent of faction and tactics.
const relayTemplates={
  recall:{trigger:200,near:72,far:142,aim:92,clear:65,speed:v=>1.30*v},
  advance:{near:330,far:550,aim:360,clear:300,speed:()=>130/3.6},
  probe:{near:130,far:205,aim:166,clear:110}
};
const relayDistance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
const relayXYZ=row=>row.slice(2,5);
function relayProject(paths,pos,heading,expected,range=Infinity){
  if(!pos||!heading||!Number.isFinite(expected))return null;
  let best=null,score=Infinity,other=Infinity;
  for(const [path,rows] of paths.entries())for(const row of rows){
    const diff=Math.abs(row[0]-expected);
    if(diff>range)continue;
    const d=relayDistance(pos,relayXYZ(row));
    if(d>22||Math.abs(row[3]-pos[1])>5)continue;
    const dot=heading.length?row[5]*heading[0]+row[7]*heading[1]:1;
    if(dot<.6)continue;
    const cost=d+5*(1-dot)+.012*diff;
    if(cost<score){
      if(best&&Math.abs(best.arc-row[0])>80)other=Math.min(other,score);
      best={path,arc:row[0],row,d};score=cost;
    }else if(best&&Math.abs(best.arc-row[0])>80)other=Math.min(other,cost);
  }
  return other-score<3?null:best;
}
function relayPose(row){
  const f=row.slice(5,8),n=Math.hypot(f[0],f[2]),right=[f[2]/n,0,-f[0]/n];
  return [...right,-f[0]*f[1]/n,n,-f[2]*f[1]/n,...f,...relayXYZ(row)];
}
function relayClear(row,world,extra=[]){
  if(!row[8]||!world?.length)return false;
  const p=relayXYZ(row);
  return world.every(v=>relayDistance(v,p)>32)&&extra.every(v=>relayDistance(v,p)>21);
}
function relayLane(row,lateral,stagger=0){
  if(!row[10])return row;
  const bands=row[10].filter(([l,r])=>r-l>=3.3);
  if(!bands.length)return null;
  const dist=([l,r])=>Math.max(0,l-lateral,lateral-r);
  const [l,r,,a,b]=bands.reduce((best,c)=>dist(c)<dist(best)?c:best);
  const n=Math.hypot(row[5],row[7]),offset=Math.max(l+1.6,Math.min(r-1.6,(l+r)/2+stagger));
  const v=row.slice();
  v[2]+=offset*row[7]/n;v[4]-=offset*row[5]/n;
  v[3]+=a+(b-a)*(offset-l)/(r-l);
  return v;
}
function relayPick(paths,here,pos,world,pattern,pair,lab=false,maxArc=Infinity,recall=relayTemplates.recall){
  const rule=pair?(lab?relayTemplates.probe:relayTemplates.advance):recall;
  const distance=rule.aim+(pair?(lab?0:pattern%91):pattern%23);
  const choices=[];
  const lateral=here.row?(pos[0]-here.row[2])*here.row[7]-(pos[2]-here.row[4])*here.row[5]:0;
  for(const [path,rows] of paths.entries()){
    const lo=rows[0][0],hi=rows.at(-1)[0];
    for(let i=0;i<rows.length;i++){
      const delta=(rows[i][0]-here.arc)*(pair?1:-1);
      if(!rows[i][8]||delta<rule.near||delta>rule.far)continue;
      const side=pattern&2?1:-1;
      const a=qrLines.anchor(relayLane(rows[i],lateral,pair?side*1.35:0),pair);
      if(!a)continue;
      if(!pair&&path!==here.path&&(path||a[0]>=paths[here.path][0][0]))continue;
      if(pair&&path!==here.path){
        if(here.path&&a[0]<paths[here.path].at(-1)[0])continue;
        if(path&&here.arc>=lo)continue;
      }
      if(path&&(a[0]-lo<75||hi-a[0]<130))continue;
      const d=relayDistance(pos,relayXYZ(a));
      if(d<rule.clear||!relayClear(a,world))continue;
      const points=[a];
      if(pair){
        const b=[0,1,2].map(k=>rows[i+2+((lab?0:pattern>>>10)+k)%3])
          .map(row=>row&&qrLines.anchor(relayLane(row,lateral,side*(pattern&4?-1:1)*1.35),true)).find(b=>
          b&&b[0]<=maxArc&&hi-b[0]>=60&&relayDistance(pos,relayXYZ(b))>=(lab?110:300)&&
          relayClear(b,world,[relayXYZ(a)])&&b[5]*a[5]+b[7]*a[7]>=.88);
        if(!b)continue;
        points.push(b);
      }
      const penalty=path===here.path?0:12;
      // Favour a bend over an exposed straight. This is a geometric
      // preference, not an occlusion query against the rendered world.
      const bend=pair&&!lab?Math.min(90,Math.max(0,delta-d)*4):0;
      choices.push({points,path,cost:Math.abs(delta-distance)+penalty-bend-(path&&(pattern&1)?50:0)});
    }
  }
  return choices.sort((a,b)=>a.cost-b.cost)[0]||null;
}
function relayWindow(plan,length){
  // Leave enough distance for both cars on the shortest tracks.
  return Math.min(plan.at,Math.max(20,70-80000/Math.max(1,length)));
}
// Moderate Police always starts with player chasers 0 and 2.
// Slot 1 never counts for backup, even after its target changes.
function relayAllowed(plan,pct,units,length){
  if(!(pct>=20&&pct<=70&&pct>=relayWindow(plan,length)))return false;
  if(plan.level==='Intense')return true;
  if(plan.level!=='Moderate')return false;
  const starters=plan.police?[units[0],units[2]]:units.slice(0,plan.count);
  return starters.every(u=>u?.dead&&u.byPlayer);
}

function relayCredit(units,totals){
  for(const u of units)if(u.dead&&!u.byPlayer){
    const i=totals.findIndex(t=>Math.abs(t-u.deathAt)<1);
    if(i>=0){totals.splice(i,1);u.byPlayer=true}
  }
}
function relayBlocked(r){
  return r.look||r.lookModes.size>0||r.t<r.guard||r.failure||!r.live;
}
function relayLead(speed){
  return Math.min(110,Math.max(20,speed*1.3));
}
function relayGuide(paths,path,arc,lateral){
  const rows=paths[path],tail=rows.at(-1)[0];
  const at=rows.findIndex(a=>a[0]>=arc-.1);
  if(at<0)return null;
  const origin=rows[at],ahead=rows.slice(at+1,at+10);
  if(path&&ahead.length<9)ahead.push(...paths[0].filter(a=>a[0]>tail+5).slice(0,9-ahead.length));
  // The waypoint behaviour aims at the supplied position. Walk the
  // curve only as far as a short chord still lies inside the lane.
  let goal=null,speed=relayTemplates.advance.speed(),bent=false;
  for(const [i,row] of ahead.entries()){
    const dot=row[5]*origin[5]+row[7]*origin[7];
    const x=row[2]-origin[2],z=row[4]-origin[4];
    const distance=Math.hypot(x,z);
    if(distance<5)continue;
    if(dot<.86)speed=Math.min(speed,Math.max(11,Math.sqrt(6*distance/Math.acos(Math.max(-1,dot)))));
    bent||=dot<.96;
    if(distance>92||bent&&goal&&goal[0]-arc>=26)continue;
    if(goal&&ahead.slice(0,i).some(p=>Math.abs((p[2]-origin[2])*z-(p[4]-origin[4])*x)>1.3*distance))continue;
    goal=row;
  }
  if(!goal)return null;
  if(lateral!==undefined){
    let lane=relayLane(goal,lateral);
    if(!lane){
      // Some linked road rows have a centreline but no traffic bands.
      // On a single narrow lane use its actual centre and height.
      const bands=goal[10]||[];
      if(bands.length){
        const dist=b=>Math.max(0,b[0]-lateral,lateral-b[1]);
        const [l,h,,y0,y1]=bands.reduce((a,b)=>dist(a)<=dist(b)?a:b);
        const scale=(l+h)*.5/Math.hypot(goal[5],goal[7]);
        lane=goal.slice();
        lane[2]+=scale*goal[7];lane[4]-=scale*goal[5];lane[3]+=(y0+y1)*.5;
      }else lane=goal;
    }
    // At Lower Wacker a spawn is forbidden on the lateral transition.
    // A moving car still needs a destination along the open corridor.
    const anchor=qrLines.anchor(lane,true);
    if(anchor)lane=anchor;
    else {lane=lane.slice();lane[2]=makeRouteLines().corridor(lane[4]);}
    if(lane)goal=lane;
  }
  return {goal,speed};
}
function relayEngage(remaining,range,relative,speed){
  if(!Number.isFinite(range)||!relative||!Number.isFinite(speed)||speed>145)return false;
  const lead=relayLead(speed);
  if(remaining>lead)return false;
  if(remaining<=0&&relative.z<0)return range<=Math.max(lead,35);
  return speed>=8&&range<=lead&&relative.dot>.5;
}
function relayLost(u,t,behind,gap){
  return !u.dead&&!u.hold&&!u.waiting&&t>=u.safeUntil&&Number.isFinite(behind)&&
    behind>=relayTemplates.recall.trigger&&Number.isFinite(gap)&&gap>relayTemplates.recall.clear;
}
// A car wedged outside the projection tolerance can no longer be located
// on the trail. Keep the last confirmed sample for that exact actor only.
function relayBehind(u,here,pos,old,gap){
  if(old){
    u.anchor={arc:old.arc,pos,id:u.id};
    return here.arc-old.arc;
  }
  const a=u.anchor;
  if(!a||a.id!==u.id||gap<200)return null;
  const drift=relayDistance(pos,a.pos);
  if(drift>75||Math.abs(pos[1]-a.pos[1])>9)return null;
  return here.arc-a.arc-drift;
}
if(typeof module!=='undefined')module.exports={relayDistance,relayXYZ,relayTemplates,relayGuide,relayProject,relayPick,relayClear,relayPose,relayAllowed,relayWindow,relayCredit,relayBlocked,relayLost,relayBehind,relayEngage,relayLead};

