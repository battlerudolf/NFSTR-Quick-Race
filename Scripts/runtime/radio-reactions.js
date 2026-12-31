;'use strict';
// Motion evidence is short-lived. A relocation or a new ID starts over.
function makeRadioReactions(r,ch,road){
  let prior=null,headingAt=null,jump=null,lastCaution=0;
  const contacts=new Map();
  const active=(u,d)=>ch.local(u)&&!u.returnEntry&&r.gaps[u.j]<d;
  function sample(pos,dir,traffic){
    const t=r.t,v=r.speed,dt=t-prior?.t;
    const team=r.units.slice(0,5),d=team[0],b=team[3],c=team[4],e=team[2];
    const distance=(p,q)=>Math.hypot(p[0]-q[0],p[1]-q[1],p[2]-q[2]);
    if(!prior||prior.id!==r.humanId||!(dt>0&&dt<.32)||distance(pos,prior.p)>Math.max(v,prior.v)*dt+5){
      prior={id:r.humanId,t,p:pos,v};jump=null;headingAt=null;contacts.clear();return;
    }
    // A close fly-by cannot establish who hit whom. Require a second
    // indication (loss of integrity) before a neutral reaction to bodywork.
    const expanded=!!radio27Parts.checkIn;
    for(const u of expanded?team:[b,e]){
      if(!active(u,20)||!r.previous[u.j])continue;
      const rel=r.relative[u.j],hp=u.radioHP,last=contacts.get(u.id);
      if(!rel||!(hp>0))continue;
      const touching=Math.abs(rel.x)<2.35&&Math.abs(rel.z)<4.35&&Math.abs(pos[1]-r.previous[u.j][1])<1.6;
      const recent=last&&t-last.t<.32;
      const hit=recent&&(touching||t-last.close<.44)&&(last.hp-hp>=1||touching&&prior.v-v>2.4)&&t-last.hit>2.5;
      const record={t,hp,close:touching?t:last?.close??-99,hit:last?.hit??-99,count:last?.count||0};
      if(hit&&prior.v>12&&r.gaps[u.j]<9){
        if(last.hp-hp>=1)u.voxHurt=t;
        r.voxContact=u.voxContact=t;
        record.hit=t;record.count++;
        const again=(expanded||u===b)&&record.count>1&&t-last.hit<28;
        const keys=['hit'];
        if(again)keys.push('repeatHit');
        if(prior.v-v>3&&team.filter(x=>active(x,65)).length>=2)keys.push('pressureHit','pressOrder');
        if(v<14)keys.push('nearlyStopped');
        if(ch.voice(u.j)==='C'&&last.hp>hp)keys.push('pushBack');
        if(ch.voice(u.j)==='A')keys.push('aggressive');
          ch.offer('contact',u,keys,8,2.8,{cooldown:expanded?12:5,range:65,beforeSpeed:prior.v,
            test:()=>!u.returnEntry&&r.speed>6&&r.gaps[u.j]<65});
      }
      contacts.set(u.id,record);
    }
    if(traffic)r.voxTraffic=traffic.some(o=>distance(o.pos,pos)<65)?t:-1;
    const observers=expanded?team.filter(u=>active(u,62)):[c].filter(u=>active(u,50));
    if(observers.length&&v>23&&traffic){
      const approaching=traffic.some(o=>{
        const x=o.pos[0]-pos[0],z=o.pos[2]-pos[2],ahead=x*dir[0]+z*dir[1];
        return ahead>6&&ahead<75&&Math.abs(o.pos[1]-pos[1])<1.8&&Math.abs(x*dir[1]-z*dir[0])<1.7&&
          o.speed>8&&o.vx*dir[0]+o.vz*dir[1]<-.96*o.speed;
      });
      if(approaching){
        if(headingAt!=null&&t-headingAt<.65){
          const observer=ch.officer(observers,['wrongWay'],'oncoming');
          if(observer)ch.offer('oncoming',observer,['wrongWay'],8,1.1,{cooldown:35,range:68});
        }
        headingAt=t;
      }else headingAt=null;
    }else if(!observers.length||v<23)headingAt=null;
    if(prior.v>26&&v>12&&t>lastCaution&&prior.dir){
      const dot=dir[0]*prior.dir[0]+dir[1]*prior.dir[1];
      if(dot<.85&&prior.v-v>2||r.reaction?.tag==='spin'&&t-r.reaction.at<.5){
        r.voxUnstable=t;
        const u=ch.officer(team.filter(x=>active(x,65)),['slide','unstable','aggressive'],'slide');
        if(u){
          const ids=ch.voice(u.j)==='D'?[team.filter(x=>active(x,55)).length>1?71:69]:[];
          ids.push(...radio27Parts.unstable,...radio27Parts.aggressive);
          ch.offer('slide',u,['slide'],6,.9,{cooldown:28,ids});
          lastCaution=t+10;
        }
      }
    }
    // Both the marked jump and a fast climb clear of the upper road deck.
    const vy=(pos[1]-prior.p[1])/dt;
    if([1527338055,1816023978,2999650402].includes(r.route)||radio27Parts.flying&&road.height){
      if(!jump&&vy>6&&v>28)jump={t,y:pos[1],dir};
      if(jump&&t-jump.t>3)jump=null;
      if(jump&&pos[1]>jump.y+3&&t-jump.t>.28&&!jump.called&&v>28&&!r.police?.live&&
         (road.aboveJump(pos)||radio27Parts.flying&&road.height?.(pos,dir)>2.8)){
        const u=ch.officer(team.filter(x=>active(x,90)),['air','flying'],'air')||ch.pick([d,c].filter(x=>active(x,90)));
        if(u){
          jump.called=true;
          ch.offer('air',u,['air','flying'],9,1.15,{cooldown:40,
            test:()=>!r.police?.live,sent:()=>{jump&&(jump.announced=u.id)}});
        }
      }
      if(jump?.announced&&jump.called&&prior.vy< -3&&Math.abs(vy)<1.8&&v>40){
        const observer=ch.officer(team.filter(x=>active(x,65)),['landing'],'landing');
        ch.offer('landing',observer,['landing'],7,4.2,{cooldown:40,test:()=>r.speed>38});
        jump=null;
      }
    }
    prior={id:r.humanId,t,p:pos,v,dir,vy};
  }
  return {sample};
}
if(typeof module!=='undefined')module.exports={makeRadioReactions};

