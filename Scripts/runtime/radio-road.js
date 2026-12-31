;'use strict';
// Spatial tests use only the selected race. Compare to the main carriageway
// and reject other decks, nearby parallel lanes, and the shared end points.
function makeRadioRoad(key,alternatives,main){
  const paths=alternatives[key]||[],cells=new Map();
  const len=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
  function index(p,path){
    const k=cell(p);
    if(!cells.has(k))cells.set(k,[]);
    cells.get(k).push({p,path});
  }
  const cell=p=>Math.floor(p[0]/40)*65536+Math.floor(p[2]/40);
  {
    for(const path of paths)for(const p of path.points)index(p,path);
    for(const row of main){
      const bands=row[10]||[],height=bands.length===1?(bands[0][3]+bands[0][4])/2:0;
      index([row[2],row[3]+height,row[4],row[0],100*row[5],100*row[7],Math.max(5,Math.min(18,row[9]||6))],null);
    }
  }
  function locate(pos,forward){
    if(!paths.length||!pos||!forward)return null;
    const k=cell(pos);
    let best=null,road=Infinity;
    for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){
      const rows=cells.get(k+i*65536+j);if(!rows)continue;
      for(const row of rows){
        const {p,path}=row,x=pos[0]-p[0],z=pos[2]-p[2],y=pos[1]-p[1];
        if(Math.abs(y)>4.2||Math.abs(x)>26||Math.abs(z)>26)continue;
        const fx=p[4]/100,fz=p[5]/100,dot=fx*forward[0]+fz*forward[1];
        const along=fx*x+fz*z,lat=Math.abs(x*fz-z*fx);
        const d=Math.hypot(lat,Math.max(0,Math.abs(along)-(path?4:7)),y);
        if(!path){road=Math.min(road,d-p[6]);continue}
        if(dot<.58||lat>p[6]+1||Math.abs(along)>7||p[3]<8||p[3]>path.length-8)continue;
        const cost=d+Math.abs(along)*.12+(1-dot)*3;
        if(!best||best.cost>cost)best={path,cost,arc:p[3]+along};
      }
    }
    return best&&road>1.5&&best.cost<road+7?best:null;
  }
  let probe=null,last=null,active=null,quiet=0;
  function sample(t,pos,forward,cars){
    if(!paths.length)return;
    if(last&&(!(t>last.t)||t-last.t>.55||len(pos,last.pos)>Math.max(26,(t-last.t)*125+7))){
      active=null;probe=null;quiet=t+1.5;
    }
    last={pos,t};
    if(t<quiet)return;
    const here=locate(pos,forward);
    if(!active){
      if(!here||here.arc>Math.min(155,here.path.length*.69)){probe=null;return}
      if(probe?.path!==here.path){probe={...here,t};return}
      if(t-probe.t<.16||here.arc-probe.arc<5)return;
      active={path:here.path,start:t,peak:here.arc,time:t,followers:new Set(),entered:false};
      probe=null;
    }
    const a=active;
    for(const id of a.followers)if(!cars.some(u=>u.id===id&&!u.returning))a.followers.delete(id);
    for(const u of cars){
      if(u.gap>155||u.returning)continue;
      const c=locate(u.pos,u.axis);
      if(c&&c.path===a.path&&c.arc>=10)a.followers.add(u.id);
    }
    if(here?.path===a.path){
      a.peak=Math.max(a.peak,here.arc);a.time=t;
    }
    const atEnd=len(pos,a.path.end);
    if(a.peak>a.path.length*.57&&atEnd<34)a.merging=true;
    if(a.merging&&!here&&atEnd<55&&t-a.time<1.6&&
       (atEnd<13||(pos[0]-a.path.end[0])*forward[0]+(pos[2]-a.path.end[2])*forward[1]>0)){
      active=null;quiet=t+4;
      return {type:'exit',a};
    }
    if(t-a.time>2||t-a.start>65){active=null;quiet=t+2;return}
    if(!a.entered&&t-a.start>.42&&here&&here.path===a.path){
      a.entered=true;return {type:'entry',a};
    }
    return a.entered?{type:'inside',a}:null;
  }
  function aboveJump(pos){
    if(!['1527338055','1816023978','2999650402'].includes(String(key)))return false;
    return paths.some(a=>['B32','B35','B37'].includes(a.id)&&a.points.some(p=>
      Math.hypot(p[0]-pos[0],p[2]-pos[2])<5&&pos[1]-p[1]>2.5&&pos[1]-p[1]<15));
  }
  function height(pos,dir){
    // Test the highest matching road deck, including the branch beneath us.
    const k=cell(pos);
    let deck=-Infinity,aligned=false;
    for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){
      for(const row of cells.get(k+i*65536+j)||[]){
        const p=row.p,x=pos[0]-p[0],z=pos[2]-p[2],fx=p[4]/100,fz=p[5]/100;
        if(Math.abs(x*fz-z*fx)>Math.min(10,p[6]+1)||Math.abs(x*fx+z*fz)>7)continue;
        if(p[1]>deck)deck=p[1];
        if(dir[0]*fx+dir[1]*fz>.8)aligned=true;
      }
    }
    const h=pos[1]-deck;
    return aligned&&h<14?h:0;
  }
  return {locate,sample,aboveJump,height};
}
if(typeof module!=='undefined')module.exports={makeRadioRoad};

