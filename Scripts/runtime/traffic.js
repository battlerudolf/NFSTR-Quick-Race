'use strict';
// An entity can be unlinked between reading a list node and its pose.
// Reject the whole sample in that case. No caller may interpret a failed
// read as a clear road or reuse it for an actor command.
function qrActorSnapshot(P,U,limit){
  try{
    const mgr=ptr(0x272c9a4).readPointer();
    if(mgr.isNull())return null;
    const head=mgr.add(8),first=P(head,0),all=[],seen=new Set();
    let node=first;
    while(!node.equals(head)){
      if(node.isNull()||all.length>=limit)return null;
      const next=P(node,0),p=P(node,8);
      if(p.isNull())return null;
      const id=U(p,8),pos=[44,48,52].map(i=>p.add(i).readFloat());
      if(!pos.every(Number.isFinite)||seen.has(id)||!P(node,8).equals(p)||
         !P(node,0).equals(next)||U(p,8)!==id)return null;
      seen.add(id);all.push({id,p,pos});node=next;
    }
    return P(head,0).equals(first)&&ptr(0x272c9a4).readPointer().equals(mgr)?all:null;
  }catch(e){
    if(!/access violation accessing/i.test(String(e)))throw e;
    return null;
  }
}
function radioMotion(r,pos,forward){
  const t=r.t,s=r.speed,n=Math.hypot(...forward);
  if(!r.radioLocal||!r.humanId||!(s>=8&&s<155&&n>.8&&n<1.2)||!pos.every(Number.isFinite)){
    r.motion=[];r.reaction=null;return;
  }
  const q={t,s,id:r.humanId,x:pos[0],z:pos[2],fx:forward[0]/n,fz:forward[1]/n};
  const samples=r.motion??=[],last=samples.at(-1);
  if(last){
    const dt=t-last.t,step=Math.hypot(q.x-last.x,q.z-last.z);
    if(q.id!==last.id||dt<=0||dt>.2||step>Math.max(q.s,last.s)*dt+2||
        q.fx*last.fx+q.fz*last.fz<.65){
      samples.length=0;r.reaction=null;
    }
  }
  samples.push(q);
  while(samples.length>42||t-samples[0].t>1.16)samples.shift();
  if(samples.length<6||t<(r.motionLock||0))return;
  const start=samples[0],mid=samples.find(p=>p.t>=t-.24);
  const dx=q.x-mid.x,dz=q.z-mid.z,travel=Math.hypot(dx,dz);
  const angle=start.fx*q.fx+start.fz*q.fz;
  // Require rotation relative to both the former heading and the actual
  // direction of motion. A clean hairpin or a single teleport isn't a spin.
  if(start.s>=24&&q.s>=11&&angle<-.22&&travel>2&&
      (dx*q.fx+dz*q.fz)/travel<.35&&t-start.t>=.36){
    r.reaction={tag:'spin',id:q.id,at:t,from:start.s,to:q.s,dot:angle};
    r.motionLock=t+3;
    return;
  }
  // Measure sustained, straight deceleration, not button presses. Reject a
  // step change in velocity (typical collision) and reversing.
  if(t-start.t<1||start.s<28||s>start.s*.675||s<12||angle<.93||travel<1||
      (dx*q.fx+dz*q.fz)/travel<.94||q.s>=mid.s-1)return;
  let falling=0;
  for(let i=1;i<samples.length;i++){
    const a=samples[i-1],b=samples[i],drop=a.s-b.s,dt=b.t-a.t;
    if(drop>dt*26+.55||drop< -dt*3-.2||a.fx*q.fx+a.fz*q.fz<.91)return;
    if(drop>dt*3)falling+=dt;
  }
  if(falling>=.75){
    r.reaction={tag:'slowing',id:q.id,at:t,from:start.s,to:s,dot:angle};
    r.motionLock=t+2;
  }
}
function radioReceipt(r,j,code){
  const w=r.radioReply;
  if(!w||w.j!==j||w.event!==code||r.units[j]?.id!==w.id||w.done!=null||
    r.t-w.at<.15||r.t>w.until)return;
  w.done=r.t;
}
function radioExchange(r,team,say,vo,random){
  const t=r.t,choose=list=>list[Math.floor(random()*list.length)];
  const ready=u=>u?.present&&u.id&&u.id!==r.humanId&&!u.dead&&!u.request&&!u.waiting&&!u.transfer&&!u.cinematic;
  const active=team.filter(u=>ready(u)&&!u.hold&&r.gaps[u.j]<90);
  const live=j=>active.find(x=>x.j===j);
  const close=active.filter(u=>r.gaps[u.j]<65);
  const backup=u=>ready(u)&&u.j>=3&&u.j<5&&u.coverId===u.id&&r.gaps[u.j]<760;
  const ask=(caller,tag,reply,answer,timeout)=>{
    if(!say(caller.j,tag,[caller.id,reply.id]))return false;
    r.radioReply={j:caller.j,id:caller.id,at:t,until:t+timeout,event:vo[tag]+40,
      reply:reply.j,other:reply.id,answer};
    return true;
  };
  if(r.failure||r.lostVisual||r.warn||!r.radioLocal){
    r.radioReply=null;return;
  }
  const w=r.radioReply;
  if(w){
    const u=r.units[w.reply],cover=w.answer==='respond';
    if(t>w.until||!live(w.j)||r.units[w.j].id!==w.id||!u||u.id!==w.other||
       !(cover?backup(u):live(w.reply))||t<(r.roadBusy||0)){
      r.radioReply=null;r.nextChat=Math.max(r.nextChat??19,t+4);return;
    }else{
      if(w.done!=null&&t>=w.done+.38&&t>=w.at+1.4){
        r.radioReply=null;
        if(say(u.j,w.answer,[w.id,u.id]))r.radioGuard=t+2;
      }
      return;
    }
  }
  if(r.down||!r.called||!close.length||t<r.sayAt||t<(r.roadBusy||0)||voxOccupied(r)||r.vox?.ch?.answering)return;
  // Only after actual delivery of a new reserve car (not a recall or a
  // respawn). A surviving team member calls, that particular reserve answers.
  if(!r.supportCalled&&r.sent&&!(r.t<r.eliteUntil)){
    const reserves=r.units.slice(3,5).filter(u=>backup(u)&&u.hold&&r.gaps[u.j]>95&&t>=u.coverAt&&t-u.coverAt<7);
    const callers=close.filter(u=>r.vox?.ch?.admits('backup',u.j));
    const pairs=callers.flatMap(u=>reserves.filter(v=>r.vox?.ch?.admits('backup',u.j)&&
      r.vox.ch.admits('respond',v.j)&&r.vox.ch.voice(u.j)!==r.vox.ch.voice(v.j)).map(v=>[u,v]));
    const pair=choose(pairs);
    if(pair&&ask(pair[0],'backup',pair[1],'respond',5.5)){
      r.supportCalled=true;return;
    }
  }
  if(t<(r.nextChat??19)||r.speed<22||close.length<2||t>=r.nextLong&&t<r.nextLong+3||r.reaction&&t-r.reaction.at<.8||
     r.voice&&t-r.voice.at<1.6||close.some(u=>u.damageReport&&t-u.damageReport.at<3.5))return;
  const candidates=[];
  function option(j,tag,earliest,answers){
    const voices=r.vox?.ch;
    if(!voices)return;
    const u=close.find(v=>voices.admits(tag,v.j));
    if(!u)return;
    j=u.j;
    if(t<earliest||r.gaps[j]>=65||r.chatUsed?.[tag])return;
    const valid=answers.flatMap(([,answer])=>close.filter(v=>voices.admits(answer,v.j)&&
      voices.voice(v.j)!==voices.voice(j)).map(v=>[v.j,answer])).filter(([k])=>live(k)&&r.gaps[k]<65&&live(k).id!==u.id);
    candidates.push({u,tag,valid});
  }
  // Slots D A E B C. Never use the same car for both sides. A cinematic
  // car becomes eligible only once it really follows the local driver.
  option(0,'patience',36,[[1,'onIt'],[1,'following'],[3,'copy']]);
  option(1,'rally',19,[[3,'copy']]);
  option(1,'enough',44,[[3,'copy']]);
  option(3,'pressure',19,[[1,'onIt'],[1,'following']]);
  option(4,'stay',19,[[1,'following'],[3,'copy']]);
  option(4,'push',19,[[1,'onIt'],[3,'copy']]);
  const ch=r.vox?.ch;
  if(!ch||ch.urgent||r.voxClosing||r.voxEvaded||r.progress?.pct>90||(r.voxTalk||0)>=2)return;
  const speakers=close.filter(u=>ch.eligible(u,['increase']));
  if(speakers.length&&!ch.busy&&r.voxEmit&&(!candidates.length||ch.draw()<.5)){
    const speaker=ch.officer(speakers,['increase'],'pressure');
    if(speaker){
      ch.offer('increase',speaker,['increase'],4,.4,{cooldown:42});
      if(ch.play(r.voxEmit)){
        r.voxTalk=(r.voxTalk||0)+1;r.nextChat=t+26+ch.draw()*11;return;
      }
      ch.cancel('increase');
    }
  }
  if(!candidates.length){r.nextChat=t+4;return}
  const choices=ch.deck.best(candidates,q=>[ch.deck.key(q.tag,q.u.j)]);
  const {u,tag,valid}=ch.vary('exchange',choices,q=>q.tag);
  if(r.voxStreak>=2&&ch.voice(u.j)===r.voxLast&&!valid.length){r.nextChat=t+5;return}
  const fresh=valid.filter(x=>x[1]!==r.lastAnswer);
  const [k,answer]=ch.pick(fresh.length?fresh:valid)||[];
  if(answer?ask(u,tag,live(k),answer,5):say(u.j,tag)){
    r.voxTalk=(r.voxTalk||0)+1;
    (r.chatUsed??={})[tag]=true;r.lastAnswer=answer;
    r.nextChat=t+26+ch.draw()*11;
  }
}
function radioCustody(r,vo,emit){
  if(!r.fleet||r.failure!=='arrest'||!r.radioLocal||r.end)return;
  const t=r.t,live=r.police?.live;
  const present=u=>u?.present&&u.id&&u.id!==r.humanId&&!u.dead&&!u.waiting&&!u.hold&&!u.cinematic&&!u.transfer&&!u.request;
  if(r.stamp===undefined){
    r.radioReply=null;
    // A's stock Arrest pool also contains pull-over orders in RU. Limit
    // reports to officers with unambiguous after-arrest lines.
    const options=r.units.filter(u=>present(u)&&r.gaps[u.j]<30&&(!r.vox?.ch||r.vox.ch.voice(u.j)!=='A')&&(
      (u.j<5&&u.j!==1&&t>=u.safeUntil&&(!u.target||u.target===r.humanId))||
      (u.j>=8&&u.j<=11&&!live?.removing&&live?.team.includes(u)&&(u.parked||u.slide))));
    const a=options.sort((a,b)=>r.gaps[a.j]-r.gaps[b.j])[0];
    if(!a||!emit(a.j,'custody',a.id))return;
    const b=r.units[3];
    if(a.j!==3&&a.j!==8&&present(b)&&b.id!==a.id&&r.gaps[3]<70&&(!r.vox?.ch||r.vox.ch.voice(3)==='B'&&r.vox.ch.voice(a.j)!=='B'))
      r.radioReply={j:a.j,id:a.id,at:t,event:vo.custody+40,until:t+3.6,other:b.id,answer:'standDown'};
    return;
  }
  const w=r.radioReply,b=r.units[3];
  if(w?.answer!=='standDown'||w.done==null||t<w.done+.3)return;
  r.radioReply=null;
  if(t<=w.until&&present(b)&&b.id===w.other&&r.gaps[3]<85&&r.units[w.j]?.id===w.id)
    {
      const a=r.units[1],ch=r.vox?.ch;
      if(ch&&r.voxEmit&&ch.voice(w.j)!=='A'&&ch.voice(1)==='A'&&ch.local(a)&&r.gaps[1]<75&&ch.draw()<.56){
        const i=radio27Parts.afterArrest.find(i=>voiceClips[i].slot===1);
        if(r.voxEmit({i,j:1})){
          r.vox.arrestReply={j:1,i};
          send(['radio27-call',t,1,i,true,voiceClips[i].en,'stand-down',a.id]);return;
        }
      }
      emit(3,'standDown',b.id);
    }
}
function trafficStart(route,plan,count,mat){
  if(route!==583799871||plan.police||plan.level!=='Intense'||plan.count!==3||![10,11].includes(count))return mat;
  const first=mat[0],third=first.slice();
  for(let i=0;i<3;i++)third[9+i]+=first[i]*3.6-first[6+i]*2;
  const next=mat.slice();
  next[2]=third;
  return next;
}
function trafficGap(row,bands,car,obstacles,others,keep){
  const n=Math.hypot(row[5],row[7]);
  if(!(n>.96))return null;
  const fx=row[5]/n,fz=row[7]/n;
  const local=p=>({x:(p[0]-row[2])*fz-(p[2]-row[4])*fx,
    z:(p[0]-row[2])*fx+(p[2]-row[4])*fz,y:p[1]-row[3]});
  const a=local(car);
  if(Math.abs(a.y-a.z*row[6]/n)>3||a.z< -116||a.z>2)return null;
  const band=bands.find(([l,h])=>l<=a.x&&a.x<=h);
  if(!band)return null;
  const [lo,hi]=band;
  const blocks=obstacles.map(p=>local(p)).filter(b=>Math.abs(b.y)<3&&b.z>a.z-2&&
    b.x>=lo-2&&b.x<=hi+2&&Math.abs(b.z)<30);
  if(!blocks.length)return null;
  const z=Math.min(...blocks.map(b=>b.z)),d=z-a.z;
  if(!(d>=4&&d<=110))return null;
  // 2.6 m half length across the lane, plus clearance for the racer.
  const closed=blocks.map(b=>[b.x-3.85,b.x+3.85]);
  for(const p of others){
    const b=local(p);
    if(Math.abs(b.y)<3&&Math.abs(b.z-z)<7)closed.push([b.x-2.45,b.x+2.45]);
  }
  let spans=[[lo+1.24,hi-1.24]];
  for(const [l,h] of closed)spans=spans.flatMap(([x,y])=>[[x,Math.min(y,l)],[Math.max(x,h),y]])
    .filter(([x,y])=>y-x>.15);
  if(!spans.length)return null;
  const clamp=(x,l,h)=>Math.min(h,Math.max(l,x));
  const cost=([x,y])=>Math.abs(a.x-clamp(a.x,x,y));
  const [x,y]=spans.sort((b,c)=>cost(b)-cost(c))[0];
  const goal=spans.some(([l,h])=>l<=keep&&keep<=h)?keep:
    clamp(a.x,x+Math.min(.55,(y-x)/2),y-Math.min(.55,(y-x)/2));
  return {fx,fz,goal,d,lo,hi,row,spans};
}
function trafficAim(g,p,target){
  const {fx,fz,goal,d,lo,hi,row}=g;
  const lateral=v=>(v[0]-row[2])*fz-(v[2]-row[4])*fx;
  const x=lateral(p),y=lateral(target);
  const ahead=(target[0]-p[0])*fx+(target[2]-p[2])*fz;
  if(!(ahead>=2&&ahead<=105&&Math.abs(target[1]-p[1])<8&&
      x>=lo&&x<=hi&&y>=lo-1&&y<=hi+1&&Math.abs(y-x)<.42*ahead))return null;
  const crossing=x+(y-x)*d/ahead;
  if(g.spans.some(([l,h])=>crossing>=l&&crossing<=h))return null;
  const wanted=x+(goal-x)*Math.min(1,ahead/Math.max(9,d*.68));
  const bound=Math.min(5,ahead*.18);
  const shift=Math.max(-bound,Math.min(bound,wanted-y));
  if(!(Math.abs(shift)>.06&&y+shift>=lo+1&&y+shift<=hi-1))return null;
  return [target[0]+shift*fz,target[1],target[2]-shift*fx];
}
function trafficSample(r,world,site,posts){
  const before=r.traffic;
  const state=r.traffic={site,t:r.t,cars:new Map()};
  if(!world?.some(a=>a.id===r.humanId)||posts.some(p=>!world.some(a=>a.id===p.id)))return;
  const rows=r.blockPaths[site.path].filter(row=>row[0]>=site.from[0]-20&&row[0]<=site.end[0]+20);
  const points=posts.map(u=>r.previous[u.j]);
  for(const a of world){
    const slot=r.trafficDrivers.get(a.p.toString());
    if(!slot||!a.id||a.id===r.humanId||r.units.some(u=>u.id===a.id))continue;
    const distances=points.map(p=>relayDistance(p,a.pos)),near=Math.min(...distances);
    if(!(near<115))continue;
    const k=distances.indexOf(near),b=points[k];
    if(Math.abs(a.pos[1]-b[1])>9)continue;
    const prev=before?.site===site&&r.t>=before.t&&r.t-before.t<.35?before.cars.get(a.id):null;
    const last=prev?.slot===slot&&prev.p.equals(a.p)?prev:null;
    const bot={slot,p:a.p,pos:a.pos,logged:last?.logged,cross:last?.cross};
    state.cars.set(a.id,bot);
    if(bot.cross){
      const {fx,fz,point}=bot.cross;
      const z=(a.pos[0]-point[0])*fx+(a.pos[2]-point[2])*fz;
      if(z>=12&&z<40&&Math.abs(a.pos[1]-point[1])<6){
        send(['traffic-past',r.t,slot,a.id,z]);
        bot.cross=null;
      }
    }
    if(near<17&&Math.abs(a.pos[1]-b[1])<3){
      bot.hold=last?.hold&&relayDistance(last.hold.pos,a.pos)<5?last.hold:{at:r.t,pos:a.pos};
      if(r.t-bot.hold.at>=1.6){
        state.jam=slot;
        if(!last?.jam)send(['traffic-jam',r.t,slot,a.id,posts[k].j,near]);
        bot.jam=true;
      }
    }
    let best=Infinity,row;
    for(const v of rows){
      const gap=relayDistance(b,relayXYZ(v));
      if(gap<best){best=gap;row=v}
    }
    if(!row||best>21)continue;
    const others=world.filter(o=>o.id!==a.id&&!posts.some(u=>u.id===o.id)).map(o=>o.pos);
    const gap=trafficGap(row,site.bands,a.pos,points,others,last?.gap?.goal);
    if(gap){
      // Do not straighten an approach turn outside the tested chord.
      const x=a.pos[0]-site.from[2],z=a.pos[2]-site.from[4];
      if(x*gap.fx+z*gap.fz>=-5)bot.gap={...gap,point:b};
    }
    if(!bot.gap&&!bot.logged){
      send(['traffic-watch',r.t,slot,a.id,near,site.end[0]]);
      bot.logged='watch';
    }
  }
}
function trafficRelease(r,site,passed){
  const s=r.traffic;
  if(!s?.jam||s.site!==site||r.t-s.t>.25||r.t<s.t||relayBlocked(r)||!(passed>125))return false;
  if(r.units.some(u=>u.j>=5&&(u.request||u.present&&
     !(Number.isFinite(r.gaps[u.j])&&r.gaps[u.j]>125))))return false;
  send(['traffic-release',r.t,s.jam,site.end[0],passed]);
  return true;
}
function trafficUpdate(r,P,U){
  const live=r.police?.live,site=live?.site||r.blocks?.active;
  if(!site||!r.trafficDrivers?.size||live?.removing||r.blocks?.removing||r.failure||!r.live){r.traffic=null;return}
  if(r.traffic?.site===site&&r.t-r.traffic.t<.1)return;
  const posts=(live?.team||r.units.slice(5,7)).filter(u=>u.present&&(u.parked||u.slide)&&r.previous[u.j]);
  if(!posts.length){r.traffic=null;return}
  trafficSample(r,qrActorSnapshot(P,U,384),site,posts);
}
function trafficCommand(r,ctx,U){
  const s=r?.traffic;
  if(!s||!r.live||r.failure||r.t-s.t>.25||r.t<s.t||!s.cars.size||r.police?.live?.removing)return;
  const {eax:q,esi:v,edi,esp}=ctx;
  if(!q.equals(esp.add(0x7c))||U(edi,20)!==2)return;
  const id=U(v,8),a=s.cars.get(id);
  if(!a?.gap||!a.p.equals(v)||id===r.humanId||(v.add(0x3c94).readU16()&0x30)!==0x20||
     r.trafficDrivers.get(v.toString())!==a.slot)return;
  const xyz=(p,i)=>[0,4,8].map(k=>p.add(i+k).readFloat());
  const pos=xyz(v,44),front=xyz(v,80),g=a.gap;
  if(!(front[0]*g.fx+front[2]*g.fz>.82&&relayDistance(pos,a.pos)<18))return;
  const target=xyz(q,0),aim=trafficAim(g,pos,target);
  if(!aim||!aim.every(Number.isFinite))return;
  q.writeFloat(aim[0]);q.add(8).writeFloat(aim[2]);
  if(a.logged!=='guide'){
    send(['traffic-guide',r.t,a.slot,id,g.d,g.goal,target,aim]);
    a.cross={fx:g.fx,fz:g.fz,point:g.point};
    a.logged='guide';
  }
}
