;'use strict';
function makePoliceScenes(r,ch,road,log){
  const {offer,local,alive,draw,pick}=ch;
  const length=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
  const chase=makeShortcutRadio(r,ch,road,log);
  const ready=new Set(),engaged=new Set(),held=new Set(),maneuvers=new Map();
  let approach=false,nextSurvey=0,clusterAt=10,lastMotion=0,seenPost=null;
  let presentGroup=0,split=false,splitAt=null,intro=false,another=null;
  const reactions=makeRadioReactions(r,ch,road);
  const expanded=!!radio27Parts.checkIn;
  const variety=!!radio27Parts.elite;
  const elite=u=>variety&&u.j===4&&(r.fleet.tier===4&&r.fleet.special||[5,6].includes(r.fleet.tier))&&
    r.fleet.reserve?.[4-r.fleet.count]==='gallardo'&&u.coverId===u.id&&!u.reborn;
  const stories=expanded?makeVoxStories(r,ch):null;
  const unit=j=>r.units[j];
  const near=(j,d)=>local(unit(j))&&r.gaps[j]<d&&!unit(j).returnEntry;
  const answer=(tag,u,keys,ttl=1.6,extra={})=>offer(tag,u,keys,12,ttl,{answer:true,...extra});
  function backup(){
    const t=r.t;
    if(!r.sent)return;
    const cover=unit(4);
    if(variety&&alive(cover)&&elite(cover)&&cover.hold&&!cover.returnEntry&&r.gaps[4]>90&&r.gaps[4]<760&&t-cover.coverAt<6&&
       r.eliteChoice!==cover.id&&!r.supportCalled){
      r.eliteChoice=cover.id;
      if(draw()<.48){
        const id=cover.id;
        r.eliteUntil=t+5;
        offer('arrival',cover,['elite'],11,5,{range:760,staged:true,
          test:x=>elite(x)&&x.id===id&&!x.returnEntry&&!r.supportCalled&&r.gaps[4]>70,
          sent:()=>{r.supportCalled=true}});
      }
    }
    // A replacement or a live recall cannot supply this coverId + hold pair.
    for(const u of r.units.slice(r.fleet.count,5)){
      if(!alive(u)||u.coverId!==u.id||u.reborn||u.returnEntry)continue;
      const {id,j}=u;
      if(u.hold){
        held.add(id);
        if(!ready.has(id)&&t-u.coverAt<6&&r.gaps[j]>90){
          ready.add(id);
          const voice=ch.voice(j);
          if(variety&&'ADE'.includes(voice)){
            const responders=[0,1,2,3].filter(k=>near(k,90)&&ch.voice(k)!==voice);
            const peer=responders.length?unit(pick(responders)):null;
            const ask=peer&&draw()<.4;
            offer('arrival',u,[ask?'update20':'onSite'],10,5.6,{range:760,staged:true,start:()=>!r.supportCalled,
              test:x=>x.coverId===id,reply:ask?()=>{
                if(unit(peer.j)===peer&&near(peer.j,105))answer('coordinates',peer,['coordinates','send20']);
              }:null,sent:()=>{r.supportCalled=true}});
          }else if(r.fleet.count===3&&j===3){
            // Only one car checks in. Either one may speak when they engage.
            const pair=variety&&alive(cover)&&cover.hold&&cover.id===cover.coverId&&!cover.reborn&&draw()<.24;
            const ask=!pair&&expanded&&near(1,85)&&draw()<.32;
            const respond=!ask&&draw()<.32;
            offer('arrival',u,[pair?'extraCover':ask?'askLocation':'arrived'+voice],10,6,{range:760,staged:true,start:()=>!r.supportCalled,test:x=>x.coverId===id&&(!pair||alive(cover)&&cover.hold),
              stock:()=>!pair&&respond&&t-r.voxAsked<8&&r.voxSay?.(3,'respond'),
              reply:ask?()=>{if(near(1,100))answer('coordinates',unit(1),radio27Parts.checkScreen?['coordinates','checkScreen']:['coordinates'])}:null,
              sent:()=>{r.supportCalled=true}});
          }else if(j===4&&(r.fleet.count===4||r.fleet.count===3&&(!alive(unit(3))||unit(3).hold&&!r.supportCalled&&ch.prefers(11)))){
            const responders=(expanded?[0,1,2]:[0]).filter(i=>near(i,65));
            const d=responders.length?unit(pick(responders)):null;
            if(d&&draw()<.4){
              offer('arrival',u,['askLocation'],9,3,{range:760,staged:true,start:()=>!r.supportCalled,reply:()=>{
                if(near(d.j,90)&&unit(d.j)===d)answer('coordinates',d,d.j===1&&radio27Parts.checkScreen?['coordinates','checkScreen']:['coordinates']);
              },sent:()=>{r.supportCalled=true}});
            }else if(!near(0,65)&&!near(2,65)||draw()<.5){
              offer('arrival',u,['arrived'+voice],10,5.6,{range:760,staged:true,test:()=>!r.supportCalled,sent:()=>{r.supportCalled=true}});
            }
          }
        }
        if(!approach&&t-u.coverAt>4&&r.gaps[j]<325&&r.gaps[j]>110){
          const callers=[0,1,2,3,4].filter(k=>near(k,90)&&k!==j&&ch.voice(k)!==ch.voice(j)&&ch.eligible(unit(k),['coming','meetCover']));
          if(callers.length&&(j===4||variety&&j===3&&!cover?.hold)){
            approach=true;
            const k=pick(callers);
            offer('approach-cover',unit(k),[ch.voice(k)==='D'?'coming':'meetCover'],7,2.4,{test:()=>u.id===id&&u.hold&&r.gaps[j]>70,reply:()=>{
              if(u.id===id&&u.hold)answer('cover-ready',u,['ready','onSite','arrivedB','arrivedC'],1.5,{range:340,staged:true});
            }});
          }
        }
        if(variety&&j===4&&near(0,28)&&r.speed<14&&r.speed>6&&r.gaps[j]<270&&r.relative[j]?.z>0){
          offer('pinned',u,['pinned'],7,1,{range:280,staged:true,cooldown:60,test:()=>near(0,32)&&r.speed<16});
        }
      }else if(held.has(id)&&!engaged.has(id)&&local(u)&&r.gaps[j]<170){
        engaged.add(id);
        // One dispatch window for the pair; if the preferred car drops out,
        // keep the other eligible instead of overwriting its offer.
        if(r.voxJoin==null)r.voxJoin=draw()<.5?3:4;
        const mode=expanded?draw():1;
        const voice=ch.voice(j);
        const key=mode<.12?'known':elite(u)&&mode>.74?'deltaJoin':voice==='C'?'joinC':
          voice!=='B'?'checkIn':radio27Parts.charlieFive&&ch.admits(305)&&mode>.82&&!ch.identified(id)?'charlieFive':'joinB';
        offer('enter-chase-'+j,u,mode<.12?['newContact','known']:ch.identified(id)?[key]:[key,'onSite'],j===r.voxJoin?11:10,6.5,
          {range:170,cooldown:9,test:x=>x.coverId===id&&!x.returnEntry&&!r.voxJoined,
            stock:()=>mode>=.12&&mode<.25&&r.voxSay?.(j,'beginSingle'),
            sent:()=>{r.voxJoined=true}});
      }
    }
  }
  function trapped(post){
    if(!radio27Parts.blockedPA||post.l?.n!==6||!['double','combined'].includes(post.l.kind)||
       !post.entered||post.voxPA||post.voxJump||r.t<r.voxAirUntil)return false;
    const speaker=unit(7);
    // At 30 Hz a collision can report a speed of 22 m/s one sample
    // before the driver actually stalls. Reserve only the transition;
    // the PA itself still requires sustained low speed at the line.
    if(post.voxLine>=-3&&post.voxLine<32&&r.gaps[7]<44&&r.speed<26&&
       alive(speaker)&&post.team.includes(speaker))r.voxStallUntil=r.t+.25;
    const blocked=()=>r.police?.live===post&&!post.removing&&!post.outcome&&!post.voxJump&&
      !(r.t<r.voxAirUntil)&&r.radioLocal&&r.speed<11&&post.voxLine>=-3&&post.voxLine<17&&
      post.team.includes(speaker)&&alive(speaker)&&speaker.parked&&r.gaps[7]<44&&
      post.team.some(u=>alive(u)&&(u.parked||u.slide)&&r.gaps[u.j]<14);
    if(!blocked()){post.voxStuck=null;ch.cancel('blocked-pa');return false}
    post.voxStuck??=r.t;
    // Let a car that merely brushed the line escape. A live six-place
    // deployment replaces the short box call with one local PA command.
    r.voxStallUntil=r.t+.25;
    if(r.t-post.voxStuck>=.65){
      offer('blocked-pa',speaker,['blockedPA'],11,1.3,{range:44,protected:true,
        test:blocked,wait:()=>r.t<r.radioGuard||r.t<(r.voxEnd??-10)+.4,
        sent:()=>{post.voxPA=true;post.voxHornUntil=r.voxProtectedUntil;r.nextCall=r.t+32}});
    }
    return true;
  }
  function roadblock(){
    const post=r.police?.live;
    if(!post||post.removing)return;
    const team=post.team.filter(v=>alive(v)&&(v.parked||v.slide));
    if(!team.length)return;
    const at=(j,max)=>team.find(v=>v.j===j&&r.gaps[j]<max);
    const ahead=team.filter(v=>r.relative[v.j]?.z>0);
    const distance=Math.min(...ahead.map(v=>r.gaps[v.j]));
    if(post.outcome){
      if(!expanded&&!post.voxFollow&&post.number===1&&r.t-post.response?.at<3&&near(1,75)&&r.speed>26&&r.progress?.pct<87){
        post.voxFollow=true;
        if(draw()<.45)offer('another-block',unit(1),['anotherBlock'],4,5.8,
          {test:()=>r.speed>26&&(!r.police?.live||r.police.live===post)});
      }
      return;
    }
    if(trapped(post)||post.voxPA)return;
    // Replace a request/ack pair, never stack a third announcement on top.
    // The timer is the time to the answering car, not the first car of a hybrid.
    if(post.voice==null&&!post.voxPlan&&distance<475&&r.speed>18&&r.called){
      const options=[];
      function exchange(j,k,seconds,tag,key,reply,replyKey,weight){
        const peer=at(k,480);
        if(!near(j,tag==='hold-post'?110:88)||!peer||!(r.relative[k]?.z>10)||r.gaps[k]<seconds*r.speed)return;
        if(ch.deck&&(ch.voice(j)===ch.voice(k)||!ch.eligible(unit(j),[key])||!ch.eligible(peer,[replyKey])))return;
        for(let n=0;n<weight;n++)options.push({j,k,seconds,tag,key,reply,replyKey,peer});
      }
      function pair(key,replyKey,seconds,tag,reply,weight,who='ABCDE'){
        for(let j=0;j<5;j++)if(near(j,88)&&who.includes(ch.voice(j))&&ch.eligible(unit(j),[key])){
          const possible=ahead.filter(u=>ch.voice(u.j)!==ch.voice(j)&&ch.eligible(u,[replyKey])&&r.gaps[u.j]>seconds*r.speed);
          if(possible.length)exchange(j,pick(possible).j,seconds,tag,key,reply,replyKey,weight);
        }
      }
      if(another===post)pair('secondCar','bringIn',3.5,'incoming-racer','bring-in',4);
      if(post.number>1&&r.voxPastPost?.stationary&&r.speed>24){
        const peer=ahead.find(v=>ch.voice(v.j)==='B'&&r.gaps[v.j]>r.speed*2);
        const owner=r.units.slice(0,5).find(v=>near(v.j,115)&&ch.voice(v.j)==='B');
        if(peer&&owner&&!post.voxRetry){
          post.voxRetry=true;
          offer('retry-block',peer,['requestFailed'],9,1.8,{range:475,
            test:()=>near(owner.j,125)&&post===r.police.live&&!post.outcome&&post.voice==null&&r.relative[peer.j]?.z>10,
            sent:()=>{post.voice=r.t;post.caller=peer.j;r.roadRequested=true}});
        }
      }
      if(post.team.some(u=>!u.parked&&!u.slide))pair('setup','notReady',3.3,'post-building','still-building',3);
      if(r.speed>34){
        const chaseE=[2,0,1,3,4].find(j=>near(j,88)&&ch.voice(j)==='E');
        const postC=ahead.find(x=>ch.voice(x.j)==='C'&&r.gaps[x.j]>r.speed*2.4);
        if(chaseE!=null&&postC)exchange(chaseE,postC.j,2.4,'push-block','notStopping','hold-line','hold',5);
      }
      if(r.speed>30)pair('setup','postVisual',3.8,'post-status','post-visual',1,'A');
      if(variety){
        if(radio27Parts.reduceSpeed){
          const approaching=ahead.filter(u=>r.gaps[u.j]>r.speed*1.35);
          const single=[];
          for(let j=0;j<5;j++){
            if(!near(j,120))continue;
            if(ch.voice(j)==='E'){
              single.push([j,'intercept74']);
              if(r.speed>=34)single.push([j,'reduceSpeed'],[j,'reduceSpeed']);
            }
            if(ch.voice(j)==='D'){
              single.push([j,'alphaPost']);
              if(r.voxCity&&ch.admits(310))single.push([j,'deltaStreets']);
            }
            if('EB'.includes(ch.voice(j)))single.push([j,'holdPost']);
            if(ch.voice(j)==='A'&&near(j,88)&&[0,1,2,3,4].some(k=>k!==j&&near(k,95)))single.push([j,'holdCover']);
            if(ch.voice(j)==='A'&&r.progress?.pct>80)single.push([j,'lastPost']);
            if(ch.voice(j)==='C'&&presentGroup>=1)single.push([j,'dispatch']);
            if(ch.voice(j)==='C'&&post.number>1&&r.t-r.voxPastPost?.t<45)single.push([j,'morePosts']);
          }
          const direct=single.filter(([j,key])=>ch.eligible(unit(j),[key]));
          if(approaching.length&&direct.length&&draw()<(options.length?.24:.42)){
            const choices=ch.deck.best(direct,([j,k])=>radio27Parts[k].filter(i=>ch.matches(i,j)).map(i=>'p'+i));
            const [j,key]=ch.vary('approach-warning',choices,v=>v[1]);
            const peer=approaching[0],id=peer.id;
            post.voxPlan=true;post.voxUntil=r.t+2.6;
            offer('approach-warning',unit(j),[key],10,2.6,{range:125,
              test:()=>post===r.police?.live&&!post.removing&&!post.outcome&&post.voice==null&&
                alive(peer)&&peer.id===id&&r.relative[peer.j]?.z>12&&r.speed>(key==='reduceSpeed'?29:15),
              sent:()=>{post.voice=r.t;post.caller=peer.j;post.detail=true;post.voxScene=key}});
            return;
          }
        }
        const stationary=ahead.filter(u=>u.parked&&r.gaps[u.j]>r.speed*2.35);
        const order=[];
        for(let j=0;j<5;j++)if(near(j,110)){
          if('EB'.includes(ch.voice(j)))order.push([j,'holdPost']);
          if(ch.voice(j)==='E')order.push([j,'orderPost']);
        }
        if(near(1,88)&&near(0,95))order.push([1,'holdCover']);
        if(near(1,88)&&r.progress?.pct>80)order.push([1,'lastPost']);
        if(near(4,88)&&presentGroup>=1)order.push([4,'dispatch']);
        if(near(4,88)&&post.number>1&&r.plan.level==='Intense')order.push([4,'morePosts']);
          const compatible=order.filter(([j,key])=>ch.eligible(unit(j),[key])&&stationary.some(u=>ch.voice(u.j)!==ch.voice(j)));
        if(stationary.length&&compatible.length&&(!options.length||draw()<.43)){
          const ranked=ch.deck?ch.deck.best(compatible,([j,k])=>radio27Parts[k].filter(i=>ch.matches(i,j)).map(i=>'p'+i)):compatible;
          const [j,key]=ch.vary('post-order',ranked,v=>v[1]);
          const peer=pick(stationary.filter(u=>ch.voice(u.j)!==ch.voice(j)));
          if(peer){
            const k=peer.j;
            const v=ch.voice(k);
            const replyKey=v==='B'?'postVisual':v==='C'&&another===post?'otherCars':
              v==='C'&&key!=='holdPost'&&draw()<.45?'hold':v!=='C'&&draw()<.4?'siteReady':'sightPost';
            exchange(j,k,key==='holdPost'?2.35:2.7,'hold-post',key,'post-response',replyKey,6);
          }
        }
        if(another===post)pair('secondCar','otherCars',3.5,'incoming-racer','more-cars',2);
        if(post.team.some(u=>!u.parked&&!u.slide))pair('setup','stillBuilding',3.8,'post-building','still-building',3);
      }
      if(options.length){
        post.voxPlan=true;
        const preferred=options.filter(p=>ch.deck&&[p.key,p.replyKey].some(k=>radio27Parts[k].some(i=>ch.prefers(i))));
        const plan=pick(preferred.length?preferred:options);
        if(draw()<(plan.k===9||plan.tag==='hold-post' ? .78 : .46)){
          const {j,k,seconds,tag,key,reply,replyKey,peer}=plan,id=peer.id;
          const valid=()=>r.police?.live===post&&!post.outcome&&!post.removing&&unit(k)===peer&&
            peer.id===id&&alive(peer)&&r.relative[k]?.z>5;
          const expires=Math.min(3.3,r.gaps[k]/r.speed-seconds+.15);
          post.voxUntil=r.t+expires;
          offer(tag,unit(j),[key],10,expires,{range:120,
            start:()=>post.voice==null&&r.gaps[k]>r.speed*(seconds-.18)&&
              (tag!=='push-block'||r.speed>30),
            test:valid,
            sent:()=>{post.voice=r.t;post.caller=k;post.detail=true;post.voxScene=tag},
            reply:()=>{
              if(valid()&&(replyKey!=='otherCars'||another===post))answer(reply,peer,[replyKey],1.1,{range:475,test:valid});
            }});
        }
      }
    }
    const box=team.find(u=>ch.voice(u.j)==='B'&&r.gaps[u.j]<20)||at(8,20);
    if(post.hit!=null&&r.speed<10&&box&&[0,1,2,3,4].some(j=>near(j,32))){
      offer('box',box,['box'],10,.5,{test:()=>r.speed<12&&[0,1,2,3,4].some(j=>near(j,32))});
    }
  }
  function race(pos,forward,scan){
    if(r.t<nextSurvey||!scan)return;
    nextSurvey=r.t+(near(4,50) ? .22 : .5);
    const cars=scan();if(!cars)return;
    const rivals=cars.filter(c=>!c.traffic&&c.id!==r.humanId&&r.order?.drivers?.has(c.p.toString()));
    const here=rivals.filter(c=>length(c.pos,pos)<65);
    presentGroup=here.length;
    r.voxGroup=here.length;
    r.voxPack=rivals.filter(c=>c.speed>18&&length(c.pos,pos)<230).length;
    r.voxPackAt=r.t;
    for(let j=0;j<5;j++){
      const u=unit(j),z=r.relative[j]?.z;
      if(!near(j,125)||u.voxSeenId!==u.id){
        u.voxSeenId=u.id;delete u.voxAhead;delete u.voxPassed;
        if(!near(j,125))continue;
      }
      if(z>3)u.voxAhead=r.t;
      if(z< -3&&r.t-u.voxAhead<1.6&&r.previous[j]){
        const passed=here.some(v=>v.speed>28&&length(v.pos,r.previous[j])<72&&
          (v.pos[0]-r.previous[j][0])*forward[0]+(v.pos[2]-r.previous[j][2])*forward[1]>2);
        if(passed){u.voxPassed=r.t;delete u.voxAhead}
      }
    }
    const post=r.police?.live;
    if(post&&!post.removing&&!post.outcome){
      another=post.team.some(u=>alive(u)&&r.relative[u.j]?.z>120&&r.previous[u.j]&&
        rivals.some(v=>v.speed>17&&length(v.pos,r.previous[u.j])<100&&length(v.pos,pos)>55))?post:null;
    }
    r.voxOtherPost=another;
    const a=unit(1),d=r.units.slice(0,5).find(v=>ch.voice(v.j)==='D'&&near(v.j,65));
    const contact=()=>r.units.slice(0,5).filter(v=>near(v.j,85)&&'BA'.includes(ch.voice(v.j)));
    if(!intro&&r.called&&r.t>=5&&r.t<14&&d&&contact().length){
      intro=true;
      if(draw()<.44)offer('identify',d,['identify'],5,2.1,{reply:()=>{
        const u=ch.officer(contact(),['noMake','sending'],'details');
        if(u)answer('identify-details',u,['noMake','sending']);
      }});
    }
    if(!split&&a.cinematic&&a.target&&a.target!==r.humanId&&alive(a)&&d&&r.gaps[1]<180){
      const other=rivals.find(x=>x.id===a.target);
      if(other&&length(other.pos,r.previous[1])<70){
        const x=other.pos[0]-pos[0],z=other.pos[2]-pos[2],side=Math.abs(x*forward[1]-z*forward[0]);
        const alt=road.locate(other.pos,a.heading),own=road.locate(pos,forward);
        if(side>20&&length(pos,other.pos)>40&&alt?.path!==own?.path){
          splitAt??=r.t;
          if(r.t-splitAt>=.5){
            const target=a.target;
            offer('split',d,here.length>1?['keepPlayer','lostOne']:['keepPlayer'],8,1.2,{test:()=>a.cinematic&&a.target===target,sent:()=>{split=true},
              reply:()=>answer('pursue-other',a,['otherTarget','secondary'],1.5,{rival:target,range:210})});
          }
        }else splitAt=null;
      }else splitAt=null;
    }else if(!split&&(variety||near(1,70))&&here.length>=2){
      const localBranch=road.locate(pos,forward)?.path;
      r.voxSolo=here.every(v=>road.locate(v.pos,forward)?.path!==localBranch);
      if(here.some(v=>road.locate(v.pos,forward)?.path!==localBranch)){
        splitAt??=r.t;
        if(r.t-splitAt>=.5){
          const j=variety?ch.vary('fork-speaker',[1,2,3,4,0].filter(k=>near(k,70)),k=>k):1;
          if(j!=null){
            const witness=here.some(v=>r.previous[j]&&length(v.pos,r.previous[j])<50&&road.locate(v.pos,forward)?.path!==localBranch);
            const keys=['split','holdTarget','changeHeading','keepPlayer'];
            if(!r.voxSolo)keys.push('holdGroup');
            if(witness)keys.push('secondVisual');
            offer('targets-split',unit(j),keys,7,1.4,{test:()=>presentGroup>=2&&splitAt!=null,sent:()=>{split=true}});
          }
        }
      }else splitAt=null;
    }else{
      splitAt=null;
    }
    const passedByGroup=here.length>0&&r.units.slice(0,5).some(u=>r.t-u.voxPassed<1.6);
    if((here.length>=2||passedByGroup)&&r.t>=clusterAt&&r.speed>=30){
      const fast=here.filter(v=>v.speed>=42).length>=2&&r.speed>=42;
      const speakers=[0,1,2,3,4].filter(j=>near(j,80)&&(ch.voice(j)!=='D'||fast)&&
        (here.length>=2||r.t-unit(j).voxPassed<1.6&&ch.eligible(unit(j),['passedAtSpeed'])));
      if(speakers.length&&splitAt==null){
        clusterAt=r.t+12;
        const u=unit(pick(speakers));
        const fresh=ch.voice(u.j)!=='D'&&draw()<.32;
        const many=here.length>=2;
        offer('cluster',u,many?['cluster','several','redAlert','passedAtSpeed']:['passedAtSpeed'],3,2,
          {cooldown:48,test:()=>presentGroup>=(many?2:1)&&r.speed>25,
          stock:()=>fresh&&r.t>20&&r.voxSay?.(u.j,'beginGroup')});
      }
    }
    if(!r.sent&&r.plan.level==='Intense'&&r.progress?.pct>=20&&r.progress.pct<55&&r.speed>30&&r.t>22&&r.t>=(r.voxHelpAfter||0)&&
       r.units.slice(0,4).some(v=>v.dead)){
      const voices=[0,1,3].filter(j=>near(j,85));
      if(voices.length)offer('help',unit(pick(voices)),['needHelp'],5,1.8,{cooldown:90,test:()=>!r.sent});
    }
    return cars.filter(c=>c.traffic);
  }
  function tactics(){
    const t=r.t;
    for(const [j,prev] of maneuvers){
      const u=unit(j);
      if(!near(j,95)||u.id!==prev.id){maneuvers.delete(j);continue}
      if(prev.turn===r.clock.active[j]?.turn)continue;
      maneuvers.delete(j);
      if(t-prev.at<.5||t-prev.at>8||r.speed<31||r.gaps[j]<10)continue;
      const team=r.units.slice(0,5).filter(v=>near(v.j,70));
      const partner=team.find(v=>v!==u&&ch.voice(v.j)==='D');
      const again=t-u.voxFailed<30&&u.voxFailedId===u.id;
      u.voxFailed=t;u.voxFailedId=u.id;
      if(prev.ram)u.voxFailedRam=t;
      const keys=['miss','advance'];
      if(team.length===1)keys.push('solo');
      if(again&&team.length>1)keys.push('regroup');
      offer('miss',u,keys,6,4.6,{cooldown:14,noHit:!(u.voxContact>=prev.at),beforeSpeed:prev.speed,repeated:again,
        test:()=>r.speed>=28&&r.gaps[j]<105&&!r.clock.active[j],
        reply:()=>{if(partner&&near(partner.j,65)&&again)answer('regroup',partner,['regroup'])}});
    }
    const a=r.voice;
    if(a&&t-a.at<.25&&near(a.j,65)){
      const u=unit(a.j),act=r.clock.active[a.j];
      if(act?.id===u.id&&act.started!=null&&!maneuvers.has(a.j)){
        const repeat=u.radio27Last!=null&&t-u.radio27Last<20;
        maneuvers.set(a.j,{turn:act.turn,at:t,id:u.id,repeat,ram:a.tag==='ram',speed:r.speed});
        u.radio27Last=t;
        const ram=a.tag==='ram',repeatedRam=ram&&t-(u.lastSide??-100)<25,v=ch.voice(a.j);
        if(ram)u.lastSide=t;
        const keys=ram?(repeatedRam?['again','push']:['push']):['brakeFront'];
        if(ram&&r.relative[a.j]?.z>=-3)keys.push('ram45');
        const stock=ram?('AC'.includes(v)&&t>=(r.lastTactic?.ram??-100)+30.1?'ram':'attackBegin'):'brake';
        const native=ch.deck.key(stock,a.j);
        const opts=keys.flatMap(k=>radio27Parts[k]).filter(i=>ch.matches(i,a.j)&&ch.admits(i)).map(i=>'p'+i);
        if(stock==='attackBegin'?t>=(r.nextAttackBegin||0):t>=(r.lastTactic?.[stock]??-100)+(ram?30.1:20.1))opts.push(native);
        if(ch.deck.choose(opts)?.startsWith('p')){
          offer(ram?'side-push':'front-brake',u,keys,8,2.7,{cooldown:8,retryRam:repeatedRam&&t-u.voxFailedRam<25&&u.voxFailedId===u.id,
            test:()=>r.voice===a&&r.clock.active[a.j]?.turn===act.turn&&r.gaps[a.j]<75,
            sent:()=>{if(r.voice===a)r.voice=null}});
        }
      }
    }
    const alert=r.reaction;
    if(alert&&alert.id===r.humanId&&alert.at>lastMotion&&t-alert.at<=.65&&t>=(r.nextMotion||0)){
      lastMotion=alert.at;
      const spin=alert.tag==='spin';
      const j=[0,1,2,3,4].find(k=>near(k,55)&&ch.voice(k)===(spin?'E':'C'));
      if(near(j,55)&&(spin||r.relative[j]?.z< -4&&Math.abs(r.relative[j]?.x)<9)){
        offer('motion',unit(j),[spin?'spin':'urgentBrake'],9,.55,{test:()=>r.reaction===alert,
          sent:()=>{r.reaction=null;r.nextMotion=t+(spin?30:22)}});
      }
    }
  }
  function tick(pos,dir,scan){
    if(r.cinema?.active||r.failure||!r.radioLocal){ch.clear();return}
    const post=r.police?.live;
    if(post!==seenPost){
      seenPost=post;another=null;
      if(post)nextSurvey=r.t;
    }
    if(post&&!post.voxSurveyed&&post.team.some(alive)){
      nextSurvey=r.t;post.voxSurveyed=true;
    }
    const traffic=race(pos,dir,scan);
    if(r.reaction?.tag==='spin'&&r.reaction.id===r.humanId&&r.t-r.reaction.at<.65)r.voxUnstable=r.t;
    if(r.called&&r.speed>=8&&r.speed<19&&r.t>10&&!r.warn&&!post&&!r.voxAttempted){
      const speaker=ch.officer(r.units.slice(0,5).filter(u=>near(u.j,35)),['attemptStop'],'slow');
      if(speaker)offer('stopping',speaker,['attemptStop'],5,1.3,{sent:()=>{r.voxAttempted=true}});
    }
    if(r.t-r.voxOrdered>2&&r.t-r.voxOrdered<35&&r.speed>22&&!r.voxDefied){
      const officer=ch.officer(r.units.slice(0,5).filter(u=>near(u.j,70)),['ignoredOrder'],'defiance');
      if(officer)offer('ignored-order',officer,['ignoredOrder'],4,2.3,{sent:()=>{r.voxDefied=true}});
    }
    backup();
    roadblock();
    tactics();
    if(r.t>3&&r.speed>8)chase.tick(pos,dir);
    reactions.sample(pos,dir,traffic);
    stories?.tick(pos,dir,traffic);
    if(!r.lostVisual&&r.t>=(r.nextLost||0)){
      const far=r.units.slice(0,5).filter(local).sort((a,b)=>r.gaps[a.j]-r.gaps[b.j])[0];
      if(far&&r.gaps[far.j]>180&&ch.eligible(far,['lost'])){
        offer('losing',far,['lost'],6,1.35,{range:400,cooldown:24,
          test:u=>!r.lostVisual&&r.gaps[u.j]>180&&!u.returnEntry,
          sent:()=>{r.lostVisual=true;r.nextLost=r.t+20}});
      }
    }else if(r.lostVisual){
      const u=ch.officer(r.units.slice(0,5).filter(v=>near(v.j,90)),['found'],'regain');
      if(u)offer('regained',u,['found'],6,1,{test:()=>r.lostVisual&&near(u.j,90),sent:()=>{r.lostVisual=false}});
    }
  }
  return {tick};
}
if(typeof module!=='undefined')module.exports={makePoliceScenes};

