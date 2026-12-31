'use strict';
// Radio only. Each request is scoped to the current pursuit, never drives AI.
function makeVoxStories(r,ch){
  const {offer,local,draw,pick,voice}=ch;
  const active=(u,d)=>local(u)&&!u.returnEntry&&r.gaps[u.j]<d;
  const team=(voices,d=80)=>r.units.slice(0,5).filter(u=>active(u,d)&&voices.includes(voice(u.j)));
  const speaker=(voices,d)=>pick(team(voices,d));
  const once=new Set();
  let gap=null,site=null,climb=null,prior=null,heavy=-100,lastSupport=-100,otherTarget=false;
  const variety=!!radio27Parts.elite;
  const city=[902155031,2471855321,1061473582,1195933949,1823539630,
    615171447,1575438568,3800723461,583799871,2793258518,840233485,1020948183,
    335028720,1511544472,1871112108,1029048163,2626040943,2868701210,3607652224,
    85410657,3186850262].includes(r.route);
  r.voxCity=city;
  let targetId=null,nextCity=14,nextFinish=0,nextRisk=0;
  function free(){
    return !r.radioReply&&!ch.busy&&!r.down&&!r.warn&&
      r.t>=Math.max(r.sayAt||0,r.roadBusy||0,r.radioGuard||0,(r.voxEnd??-10)+.45);
  }
  function handover(){
    const a=r.units[1],id=a?.cinematic&&ch.alive(a)&&a.target!==r.humanId?a.target:null;
    if(!id){targetId=null;return}
    if(id===targetId)return;
    ch.cancel('secondary-target');
    const first=!targetId;
    targetId=id;
    const keys=['secondary','otherTarget'],owner=a.id;
    if(!ch.eligible(a,keys)||r.gaps[a.j]>=180)return;
    const planned=keys.some(k=>radio27Parts[k].some(i=>ch.matches(i,a.j)&&ch.prefers(i)));
    const distinct=r.voxStreak>=2&&voice(a.j)!==r.voxLast;
    const chance=draw();
    if(!planned&&!distinct&&chance>(first?.50:.72))return;
    offer('secondary-target',a,keys,distinct?7:6,first?7:6,{rival:id,range:200,cooldown:24,
      test:()=>a===r.units[1]&&a.id===owner&&a.cinematic&&a.target===id&&ch.alive(a)&&id!==r.humanId,
      sent:()=>{once.add('opening');ch.cancel('check-in');ch.cancel('identify')}});
  }
  function cityOrder(t){
    if(!city||once.has('city')||t<nextCity||!free()||r.progress?.pct>90)return;
    const p=r.police?.live;
    if(p&&!p.outcome&&!p.removing&&p.team.some(u=>ch.alive(u)&&r.relative[u.j]?.z>=-15&&r.gaps[u.j]<Math.max(45,r.speed*3)))return;
    if(ch.deck&&!ch.admits(302)&&!ch.admits(304))return;
    nextCity=t+8+draw()*8;
    const choices=r.units.slice(0,5).filter(u=>ch.alive(u)&&!u.returnEntry&&ch.eligible(u,['containCity','trafficOrder']));
    if(!choices.length||draw()>.38)return;
    const u=ch.vary('city-order',choices,v=>v.j);
    // This is a general broadcast, including units covering another racer.
    offer('city-panic',u,[voice(u.j)==='A'?'containCity':'trafficOrder'],4,1.35,
      {broadcast:true,range:Infinity,cooldown:52,protected:true,
        test:()=>!(r.progress?.pct>90)&&!r.voxClosing,
        sent:()=>{once.add('city');r.nextChat=Math.max(r.nextChat||0,r.t+16)}});
  }
  function closing(t,pct){
    if(!(pct>90&&pct<100)||r.voxClosing||r.voxEvaded||t<nextFinish||!free()||r.police?.live&&!r.police.live.outcome)return;
    nextFinish=t+1.6;
    const choices=[];
    for(const u of team('ABCE',210)){
      const behind=r.relative[u.j]?.z< -32||r.lostVisual;
      if(ch.eligible(u,['districtLimit']))choices.push([u,'districtLimit']);
      if(!city&&ch.eligible(u,['stateLine']))choices.push([u,'stateLine']);
      if(behind&&ch.eligible(u,['gpsStop']))choices.push([u,'gpsStop']);
      if(behind&&ch.eligible(u,['fallBack']))choices.push([u,'fallBack']);
    }
    if(!choices.length||pct>95&&r.separation)return;
    const [u,key]=ch.vary('closing-choice',choices,x=>x[1]);
    const terminal=key==='gpsStop'||key==='fallBack';
    offer('district',u,[key],7,1.1,{range:225,protected:true,
      test:()=>r.progress?.pct>90&&r.progress.pct<100&&!r.voxEvaded&&!r.voxClosing&&
        !(r.police?.live&&!r.police.live.outcome)&&(!terminal||r.relative[u.j]?.z< -32||r.lostVisual),
      sent:()=>{r.voxClosing=key;r.voxWithdrawn=terminal;r.nextChat=t+15}});
  }
  function call(tag,unit,keys,ttl=2.2,opts={}){
    if(!unit||once.has(tag))return;
    offer(tag,unit,keys,opts.priority??6,ttl,{...opts,sent:i=>{once.add(tag);opts.sent?.(i)}});
  }
  function request(post){
    const caller=ch.officer(team(post?'AC':'ABCDE',90),post?['anotherBlock','newPerimeter']:['needHelp','alphaCover'],'support-call');
    if(!caller)return;
    const canPost=()=>!r.police?.live||r.police.live===post&&post?.outcome;
    const noMore=()=>r.plan.level==='Low'||r.plan.level==='Moderate'&&r.police?.calls>=1;
    if(post&&(!noMore()&&!r.voxNoSite||!canPost()))return;
    const others=voices=>team(voices,185).filter(u=>u!==caller&&voice(u.j)!==voice(caller.j));
    const definite=noMore()||r.sent||r.progress?.pct>70;
    const voices=post||definite?'ABCDE':'ADE';
    if(post&&!others(voices).length)return;
    const valid=()=>post?canPost()&&(noMore()||r.t-r.voxNoSite<7):definite||!r.sent||r.units.slice(3,5).some(u=>ch.alive(u)&&u.coverId===u.id&&r.t-u.coverAt<7);
    const prompt=post?'request-next':'more-units';
    const named=!post&&voice(caller.j)==='A'&&r.voxPack>=2&&draw()<.55;
    call(prompt,caller,post?['anotherBlock','newPerimeter']:[named?'alphaCover':'needHelp'],post?5.8:3,{
      priority:5,range:200,test:valid,reply:()=>{
        if(named)return;
        const keys=post?['denied']:definite?['refuseBackup']:['delayed','delayedCover','eta','ackSupport'];
        if(!post&&r.sent&&r.units.slice(3,5).some(u=>ch.alive(u)&&u.coverId===u.id&&r.t-u.coverAt<7))keys.splice(0,keys.length,'ackSupport');
        const responder=ch.officer(others(voices),keys,'support-answer');
        if(!responder||!valid())return;
        offer(prompt+'-answer',responder,keys,12,1.3,{answer:true,test:valid,range:210});
      },
      sent:()=>{lastSupport=r.t;r.voxHelpAfter=r.t+38;if(!post)r.voxAsked=r.t}
    });
  }
  // A distant car closing the gap can offer cover. A local officer cannot
  // claim to be en route while already driving alongside the player.
  const gaps=new Map();
  function regroup(){
    const approaching=[];
    for(const u of team('ABCDE',225)){
      const gap=r.gaps[u.j],last=gaps.get(u.id);
      if(!last||r.t-last.t>1.5)gaps.set(u.id,{t:r.t,gap});
      if(last&&r.t-last.t>.5&&r.t-last.t<1.6&&gap>65&&last.gap>gap+9&&r.relative[u.j]?.z< -40)approaching.push(u);
    }
    if(once.has('catch-up')||r.t<12||r.police?.live||r.t-lastSupport<6||!approaching.length)return;
    const other=pick(team('BC',58));
    if(approaching.length>=2){
      const group=pick(team('ABC',60));
      if(group&&draw()<.5){
        call('catch-up',group,['extraCover'],2,{priority:4,test:()=>approaching.filter(v=>active(v,240)).length>=2});
        return;
      }
    }
    const u=pick(approaching.filter(v=>'ADE'.includes(voice(v.j))));
    if(!u||!other)return;
    const ask=draw()<.45;
    const id=other.id;
    call('catch-up',u,[ask?'update20':'coverComing'],4,{priority:4,range:225,
      test:()=>r.gaps[u.j]>52&&active(other,68)&&id===other.id,
      sent:()=>{lastSupport=r.t;r.voxHelpAfter=r.t+38},
      reply:ask?()=>offer('position-reply',other,['send20'],12,1.3,{answer:true}):null});
  }
  function postPassed(post){
    if(variety&&post?.outcome&&site===post&&!post.voxContinue){
      post.voxContinue=true;
      if(!post.voxJump&&!(r.t<r.voxAirUntil)&&r.speed>26&&draw()<.44){
        const u=speaker('DE',85);
        if(u)offer('maintain',u,['evadeOrder'],5,4.6,{cooldown:48,test:()=>r.speed>20&&!post.voxJump});
      }
    }
    if(post!==site){
      site=post;climb=null;
      if(post&&!post.outcome&&r.t-r.voxGridRequest<35){
        const reply=speaker('D',120);
        if(reply)offer('grid-answer',reply,['anotherBlock'],10,2.4,{answer:true,
          test:()=>post===r.police?.live&&!post.removing&&!post.outcome&&post.voice==null,
          sent:()=>{post.voice=r.t;post.detail=true;delete r.voxGridRequest}});
      }
    }
    if(!post||post.removing)return;
    if(post.outcome&&!post.voxFollow&&post.number===1&&r.t-post.response?.at<2&&r.speed>26&&r.progress?.pct<87){
      post.voxFollow=true;
      if(r.plan.level==='Moderate'&&draw()<.82)request(post);
      else if(r.plan.level==='Intense'&&draw()<.45)call('another-block',ch.officer(team('AC',110),['anotherBlock','newPerimeter'],'next-block'),['anotherBlock','newPerimeter'],5.8,
        {test:()=>r.speed>26&&(!r.police?.live||r.police.live===post),sent:()=>{r.voxGridRequest=r.t}});
    }
  }
  function impact(pos,traffic,post){
    const t=r.t,v=r.speed,dt=t-prior?.t;
    const old=prior;
    prior={pos,t,v,id:r.humanId};
    if(!old||old.id!==r.humanId||!(dt>.01&&dt<.32)||Math.hypot(...pos.map((x,i)=>x-old.pos[i]))>Math.max(v,old.v)*dt+5){
      climb=null;gap=null;return;
    }
    if(traffic){
      const nearest=traffic.find(o=>Math.abs(o.pos[1]-pos[1])<2&&
        Math.hypot(o.pos[0]-pos[0],o.pos[2]-pos[2])<7);
      if(nearest)gap=t;
    }
    if(old.v>21&&old.v-v>5&&t-heavy>10){
      heavy=t;r.voxCrash=t;
      const b=variety?ch.officer(team('ABCDE',80),['civvy'],'civvy'):r.units[3];
      if(gap!=null&&t-gap<.48&&v>9&&active(b,80)){
        offer('civvy',b,['civvy'],9,1.8,{cooldown:42,test:()=>r.speed>8});
      }else if(old.v-v>8){
        const w=ch.officer(team('ABCDE',60),['debris','crashGroup','crashSolo'],'damage');
        if(w){
          const group=team('ABCDE',70).length>1;
          const keys=[group?'crashGroup':'crashSolo'];
          if(old.v-v>13)keys.push('debris');
          if(v<14)keys.push('nearlyStopped');
          offer('debris',w,keys,7,2.4,{cooldown:38,protected:true});
        }
      }
    }
    // Measure lift relative to the height of the actual live line. A slope,
    // flyover, reset or hill with no post cannot trigger the call.
    if(!post||post.removing||post.voxJump||v<22)return;
    const near=post.team.filter(u=>ch.alive(u)&&r.previous[u.j]&&(u.parked||u.slide)&&r.gaps[u.j]<60);
    if(!near.length)return;
    const u=near.sort((a,b)=>r.gaps[a.j]-r.gaps[b.j])[0],rel=r.relative[u.j];
    if(!rel)return;
    const height=pos[1]-r.previous[u.j][1];
    if(rel.z>0&&Math.abs(rel.x)<12){
      climb={t,post,z:rel.z,y:height,wasClose:Math.abs(height)<1.4||!!(climb?.post===post&&climb.wasClose)};
      return;
    }
    if(!climb||climb.post!==post||t-climb.t>.32||rel.z>0)return;
    // At a crest the road can fall away under a nearly level car. Estimate
    // vertical separation at the line itself, not 10 metres down the slope.
    const lift=height+(climb.y-height)*(-rel.z)/(climb.z-rel.z);
    if(rel.z>=-16&&Math.abs(rel.x)<7&&lift>1.8&&lift<8&&
       (climb.wasClose||Math.abs(height-climb.y)>.15)){
      const witness=speaker('AE',95);
      if(witness&&Math.max(r.sayAt||0,r.roadBusy||0)<t+2.6){
        offer('jump-block',witness,['jumpBlock'],11,2.8,
          {cooldown:36,test:()=>r.police?.live===post&&r.speed>18,sent:()=>{post.voxJump=true}});
        post.voxAirUntil=t+2.8;
      }
      climb=null;
    }
  }
  function tick(pos,dir,traffic){
    const t=r.t,pct=r.progress?.pct,post=r.police?.live;
    postPassed(post);
    impact(pos,traffic,post);
    if(!r.called)return;
    if(radio27Parts.secondary){
      handover();
      closing(t,pct);
      if(!r.voxWithdrawn&&!r.voxEvaded)cityOrder(t);
      if(pct>90)return;
      const rear=team('C',160).find(u=>r.relative[u.j]?.z< -35);
      if(ch.admits(301)&&r.speed>46&&rear&&t>=nextRisk){
        nextRisk=t+16;
        if(draw()<.45)call('flight-risk',rear,['flightRisk'],2.3,{range:180,protected:true,
          test:()=>r.speed>40&&r.relative[rear.j]?.z< -15});
      }
      if(ch.admits(298)&&r.plan.level==='Moderate'&&r.fleet.count===3&&r.sent&&
        r.units.slice(3,5).every(u=>ch.alive(u)&&u.coverId===u.id&&t-u.coverAt<7)&&team('D',95).length&&!once.has('charlie-test')){
        once.add('charlie-test');
        if(draw()<.36){
          once.add('help-choice');
          call('charlie-pair',speaker('D',95),['charliePair'],5.5,{priority:10,test:()=>r.sent&&!r.supportCalled,sent:()=>{r.supportCalled=true}});
        }
      }
    }
    if(r.speed<14)return;
    if(variety)regroup();
    const a=r.units[1];
    if(a?.cinematic)otherTarget=true;
    if(otherTarget&&active(a,75)){
      otherTarget=false;
      const style=draw();
      const briefing=radio27Parts.scanner&&ch.admits(207)&&voice(a.j)==='A'&&style>.55&&style<.74&&pct<42&&!post;
      if(style<.55||briefing)call('primary-target',a,briefing?['scanner']:style<.28?['known','newContact']:['checkIn','newContact'],4.6,
        {priority:4,stock:()=>style<.12&&r.voxSay?.(1,'beginSingle')});
    }
    if(t>4&&t<12&&!once.has('opening')){
      once.add('opening');
      const keys=['checkIn','onSite','charlieFive','passedAtSpeed'];
      if(r.voxPack>=2)keys.push('alphaOut');
      const u=ch.officer(team('ABCDE',80),keys,'identity');
      if(u&&draw()<.45)call('check-in',u,keys,2.3,{priority:3});
    }
    if(r.voxNoSite&&t-r.voxNoSite<3&&!post&&t-lastSupport>16&&pct<88){
      request({outcome:true});
    }
    if(r.plan.level==='Low'&&t>32&&pct<67||!r.sent&&pct>=12&&pct<=42&&t>15||
       pct>70&&pct<86&&t>70){
      if(!once.has('help-choice')&&team('ABCDE').length>=1){
        once.add('help-choice');if(draw()<.62)request(null);
      }
    }
    if([1871112108,1511544472].includes(r.route)&&dir[0]<-.5){
      const [x,y,z]=pos;
      if(x>=2720&&x<=2980&&z>=-1480&&z<=-1250&&y<75){
        const candidates=team('ABCDE',105);
        const behind=candidates.filter(u=>'BC'.includes(voice(u.j))&&r.relative[u.j]?.z< -48&&r.speed>38&&x<2840);
        const u=ch.officer(behind,['tunnelLoss'],'tunnel')||ch.officer(candidates,['tunnel'],'tunnel');
        const losing=variety&&u&&behind.includes(u);
        call('industrial-tunnel',u,[losing?'tunnelLoss':'tunnel'],2.2,{priority:8,test:()=>r.speed>12});
      }
      if(x>=1820&&x<=2090&&y>=51&&y<=65&&z>=-1740&&z<=-1600&&active(r.units[4],90)){
        call('train-yard',r.units[4],['yard'],2.2,{priority:9,range:105,
          sent:()=>{r.lostVisual=false}});
      }
    }
    if(r.reaction?.tag==='spin'&&t-r.reaction.at<.5&&t-heavy>2&&team('ABCDE',65).length>=2){
      const w=speaker('ABCDE',55);
        if(w)offer('press',w,['pressOrder','increase'],5,1.4,{cooldown:33});
    }
  }
  return {tick};
}

