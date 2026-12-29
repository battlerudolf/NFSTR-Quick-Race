const qrTunnelStarts=qrTable("tunnels");

const voiceClips=qrTable("voices");

;'use strict';
// Indices refer to the immutable EN/RU pair in clips.json. Filter by scene
// first, by live speaker second. A street name in an asset path is irrelevant.
const radio27Parts={
  arrivedB:[0,10,14,16],arrivedC:[11,12,21],
  joinB:[6,7,8,9,13],joinC:[1,2,3,4,5,15,17],
  askLocation:[18],coordinates:[19],coming:[20],ready:[21],needHelp:[22,23,24,25],
  keepPlayer:[26],otherTarget:[27,100],lostOne:[99],cluster:[28,29,30],split:[31],
  lost:[32,83,85,89,122],found:[33,34,35,84,90,123,127],several:[36],
  wrongWay:[43],urgentBrake:[44],spin:[45],identify:[72],sending:[73],
  setup:[46,48],notReady:[47],postVisual:[49],notStopping:[50],hold:[51],
  secondCar:[52],bringIn:[53],box:[54],jumpBlock:[55],anotherBlock:[56],denied:[57],
  miss:[58,62],regroup:[59],solo:[60,61],push:[63],again:[64],
  hit:[65,67],repeatHit:[66],civvy:[68],slide:[69,71],debris:[70],
  arrest:[74],standDown:[75],air:[124],landing:[125],
  // Explicit causes (civilian destroyed, visible debris, denied request)
  // stay dormant until those facts can be distinguished from other events.
  following:[91,98,106,107,108,109,110,116],fast:[117],
  lostCut:[77,81,83,85,89,97,122,126],streetLost:[39,87],
  streetFollow:[40],alleyFollow:[114,115],
  dirtFollow:[37,41,76,79],rough:[93],mistake:[95],
  seeAgain:[82,84,86,88,90,101,102,103,104,105,123,127],
  exit:[38,80,92,118,121],exitFast:[42,78,94,96,119,125],
  taunt:[111,112,113],traffic:[120]
};
// High/Normal describe a reading, not pursuit difficulty.
const radio27Zones={0:2,1:2,2:2,3:1,4:3,5:4,6:1,7:2,8:3,9:4,12:1,13:1,14:3,15:3,16:4,17:4};
if(typeof module!=='undefined')module.exports={radio27Parts,radio27Zones};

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
  if(paths.length){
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
  return {locate,sample,aboveJump};
}
if(typeof module!=='undefined')module.exports={makeRadioRoad};

;'use strict';
// The channel never issues pursuit or driving commands. An offer is valid
// only for the current life of a particular speaker, and expires quickly.
function makeRadioChannel(r,clips,parts,zones,log){
  const pending=new Map(),history=new Map(),zonesByCar=new Map();
  let token=(r.plan.code^0x7d27a875)>>>0,busy=null,next=0;
  const draw=()=>((token=(Math.imul(token,1664525)+1013904223)>>>0)/4294967296);
  const pick=a=>a[Math.floor(draw()*a.length)];
  const voice=j=>j<5?'DAEBC'[j]:'ABCDEA'[j-7];
  const alive=u=>!!(u?.present&&u.id&&u.id!==r.humanId&&!u.dead&&!u.waiting&&!u.transfer&&!u.request);
  const local=u=>alive(u)&&!u.cinematic&&!u.hold&&(!u.target||u.target===r.humanId);
  function offer(tag,who,keys,priority,ttl,opts={}){
    if(!who||r.t<(history.get(tag)||0)||!alive(who))return;
    const old=pending.get(tag);
    if(old&&old.until>=r.t&&old.priority>=priority)return;
    pending.set(tag,{tag,j:who.j,id:who.id,human:r.humanId,keys,priority,until:r.t+ttl,...opts});
  }
  function ready(q){
    const u=r.units[q.j];
    if(q.human!==r.humanId||!alive(u)||u.id!==q.id||!(r.gaps[q.j]<(q.range||120)))return false;
    if(q.j>=7){
      const post=r.police?.live;
      if(!post||post.removing||!post.team.includes(u))return false;
    }else if(q.staged?!u.hold:q.rival?(!u.cinematic||u.target!==q.rival):!local(u))return false;
    return !q.test||q.test(u);
  }
  function receipt(j,i){
    if(!busy||busy.j!==j||busy.i!==i||r.t<busy.at+.12||r.t>busy.end)return;
    log(['radio27-end',r.t,j,i]);
    busy.done=r.t;
  }
  function play(emit){
    const t=r.t;
    const blocked=r.down||r.failure||!r.live||r.cinema?.active||!r.radioLocal||!r.called;
    if(blocked){pending.clear();busy=null;return false}
    if(busy){
      if(busy.done!=null&&t>=busy.done+.45){
        const q=busy;busy=null;
        if(q.reply&&ready(q)&&!r.radioReply&&t>=(r.roadBusy||0)&&t<=q.end)q.reply();
      }else if(t>busy.end)busy=null;
    }
    for(const [k,q] of pending)if(t>q.until||!ready(q))pending.delete(k);
    if(!pending.size||busy||r.radioReply||t<(r.roadBusy||0)||r.speed<6)return false;
    const queue=[...pending.values()].sort((a,b)=>b.priority-a.priority||a.until-b.until);
    for(const q of queue){
      if(q.wait?.())continue;
      if(!q.answer&&(t<next||t<r.sayAt))return false;
      const options=(q.ids||q.keys.flatMap(k=>parts[k])).filter(i=>{
        const c=clips[i];
        return c.who===voice(q.j)&&t>=(history.get(i)||0)
          &&(!zones[i]||!zonesByCar.has(q.id)||zonesByCar.get(q.id)===zones[i]);
      });
      pending.delete(q.tag);
      if(!options.length)continue;
      const i=pick(options),c=clips[i];
      const ok=emit({j:q.j,i});
      log(['radio27-call',t,q.j,i,!!ok,c.en,q.tag,q.id]);
      if(!ok)continue;
      if(zones[i])zonesByCar.set(q.id,zones[i]);
      history.set(i,t+55);history.set(q.tag,t+(q.cooldown??18));
      next=t+(q.answer?4.5:Math.max(4,c.duration+1.15));
      busy={...q,i,at:t,end:t+c.duration+2.4};
      r.sayAt=Math.max(r.sayAt||0,next);
      r.radioGuard=Math.max(r.radioGuard||0,t+c.duration+.4);
      if(q.reply)r.radioGuard=Math.max(r.radioGuard,t+c.duration+.85);
      if(q.sent)q.sent(i);
      return true;
    }
    return false;
  }
  return {draw,pick,alive,local,offer,play,receipt,voice,
    cancel:tag=>pending.delete(tag),clear(){pending.clear();busy=null},
    get busy(){return !!busy||pending.size>0}};
}
if(typeof module!=='undefined')module.exports={makeRadioChannel};

;'use strict';
function makeShortcutRadio(r,ch,road,log){
  const {offer,local,draw,pick}=ch;
  const on=(u,range)=>local(u)&&r.gaps[u.j]<range&&r.previous[u.j]&&u.heading;
  const vehicle=u=>({id:u.id,pos:r.previous[u.j],axis:u.heading,gap:r.gaps[u.j],returning:!!u.returnEntry});
  let visits=0;
  function tick(pos,dir){
    const t=r.t,patrol=r.units.slice(0,5).filter(u=>on(u,170)&&!u.returnEntry);
    patrol.sort((a,b)=>r.gaps[a.j]-r.gaps[b.j]);
    const event=road.sample(t,pos,dir,patrol.map(vehicle));
    if(!event)return;
    const {type,a}=event,id=a.path.id,style=a.path.style;
    const urban=style==='alley'||style==='street';
    const rural=style==='rural';
    const accompanying=patrol.filter(u=>a.followers.has(u.id));
    if(type==='exit'){
      ch.cancel('shortcut-entry');
      log(['radio27-exit',t,id,[...a.followers]]);
      if(a.spokenAt!=null&&t-a.spokenAt<2.8)return;
      const speaker=accompanying.find(u=>u.id===a.speaker)||accompanying[0];
      if(speaker){
        const u=speaker,fast=r.speed>=39;
        const ids={D:[118],A:[38],B:[92],C:[121],E:[78]};
        if(fast){ids.C.push(96);ids.E.push(119,42);ids.B.push(94)}
        if(t-r.voxTraffic<.6)ids.A.push(120);
        const merged=()=>!road.locate(r.previous[u.j],u.heading)&&r.gaps[u.j]<58;
        if(a.spokenAt!=null&&a.speaker===u.id&&rural&&merged())ids.D.push(80);
        if(a.speaker===u.id&&r.gaps[u.j]<32&&visits>1&&draw()<.4){
          ids.A.push(111);ids.C.push(112);
          if(r.speed<a.entrySpeed*.6)ids.E.push(113);
        }
        offer('shortcut-exit',u,[],8,2.4,{ids:ids[ch.voice(u.j)],cooldown:9,test:v=>!v.returnEntry&&r.gaps[v.j]<105,
          wait:()=>!merged()});
      }else{
        const witness=patrol.find(u=>r.gaps[u.j]<75&&r.gaps[u.j]+15<(a.high.get(u.id)||0));
        if(!witness)return;
        const ids={D:[127,104],A:[101],B:[82],C:[86,103],E:[90,105]};
        if(a.lost===witness.id){
          ids.D.push(88);ids.B.push(123);ids.A.push(84);
        }
        if(r.gaps[witness.j]>35)ids.A=[];
        offer('shortcut-exit',witness,[],8,2,{ids:ids[ch.voice(witness.j)],cooldown:9,
          test:u=>!u.returnEntry&&r.gaps[u.j]<78,sent:()=>{r.lostVisual=false}});
      }
      return;
    }
    if(type==='entry'){
      visits++;a.high=new Map();a.entrySpeed=r.speed;
      log(['radio27-entry',t,id,style,a.path.length]);
    }
    for(const u of patrol)a.high.set(u.id,Math.max(a.high.get(u.id)||0,r.gaps[u.j]));
    if(a.spokenAt!=null||a.offered||t-a.start>4.5||r.speed<14)return;
    if(a.path.length-a.peak<r.speed*1.35)return;
    // Let the patrol reach the actual fork before assigning a role.
    const u=accompanying.find(x=>r.gaps[x.j]<105);
    let keys=[],speaker=u;
    if(u){
      keys=['following'];
      if(rural)keys.push('dirtFollow');
      if(urban)keys.push('streetFollow');
      if(style==='alley')keys.push('alleyFollow');
      if(r.speed>49)keys.push('fast');
      if(rural&&r.speed<a.entrySpeed*.65)keys.push('mistake');
      if(rural&&Math.abs(pos[1]-a.path.end[1])>25&&t-a.start>1.2)keys.push('rough');
      const has=keys.some(k=>radio27Parts[k].some(i=>voiceClips[i].who===ch.voice(u.j)));
      if(!has)return;
    }else{
      if(t-a.start<1.2)return;
      speaker=patrol.find(x=>!a.followers.has(x.id)&&r.gaps[x.j]>68&&r.gaps[x.j]<165);
      if(!speaker)return;
      keys=['lostCut'];
      if(urban)keys.push('streetLost');
    }
    a.offered=true;
    const followed=!!u;
    offer('shortcut-entry',speaker,keys,9,2,{range:165,cooldown:10,
      test:s=>!s.returnEntry&&a.followers.has(s.id)===followed&&(followed||r.gaps[s.j]>60),
      sent:()=>{
        a.spokenAt=r.t;a.speaker=speaker.id;
        if(!followed)a.lost=speaker.id;
      }});
  }
  return {tick};
}
if(typeof module!=='undefined')module.exports={makeShortcutRadio};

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
    for(const u of [b,e]){
      if(!active(u,20)||!r.previous[u.j])continue;
      const rel=r.relative[u.j],hp=u.radioHP,last=contacts.get(u.id);
      if(!rel||!(hp>0))continue;
      const touching=Math.abs(rel.x)<2.35&&Math.abs(rel.z)<4.35&&Math.abs(pos[1]-r.previous[u.j][1])<1.6;
      const recent=last&&t-last.t<.32;
      const hit=recent&&t-last.close<.44&&last.hp-hp>=2&&t-last.hit>2.5;
      const record={t,hp,close:touching?t:last?.close??-99,hit:last?.hit??-99,count:last?.count||0};
      if(hit&&prior.v>19&&prior.v-v>1.3&&rel.z>0&&r.gaps[u.j]<7){
        record.hit=t;record.count++;
        const again=u===b&&record.count>1&&t-last.hit<28;
        ch.offer('contact',u,[again?'repeatHit':'hit'],7,1.3,{cooldown:5,range:50});
      }
      contacts.set(u.id,record);
    }
    if(traffic)r.voxTraffic=traffic.some(o=>distance(o.pos,pos)<65)?t:-1;
    if(active(c,50)&&v>23&&traffic){
      const approaching=traffic.some(o=>{
        const x=o.pos[0]-pos[0],z=o.pos[2]-pos[2],ahead=x*dir[0]+z*dir[1];
        return ahead>6&&ahead<75&&Math.abs(o.pos[1]-pos[1])<1.8&&Math.abs(x*dir[1]-z*dir[0])<1.7&&
          o.speed>8&&o.vx*dir[0]+o.vz*dir[1]<-.96*o.speed;
      });
      if(!approaching)headingAt=null;else headingAt??=t;
      if(headingAt!=null&&t-headingAt>.45)ch.offer('oncoming',c,['wrongWay'],8,.5,{cooldown:35,range:60});
    }else if(!active(c,50)||v<23)headingAt=null;
    if(prior.v>26&&v>12&&t>lastCaution&&prior.dir){
      const dot=dir[0]*prior.dir[0]+dir[1]*prior.dir[1];
      if(dot<.85&&prior.v-v>4&&active(d,65)){
        ch.offer('slide',d,['slide'],6,.9,{cooldown:28,ids:[team.filter(u=>active(u,55)).length>1?71:69]});
        lastCaution=t+10;
      }
    }
    // Airborne call only on the marked highway jump, not the overpasses.
    const vy=(pos[1]-prior.p[1])/dt;
    if([1527338055,1816023978,2999650402].includes(r.route)){
      if(!jump&&vy>6&&v>28)jump={t,y:pos[1],dir};
      if(jump&&t-jump.t>3)jump=null;
      if(jump&&pos[1]>jump.y+3&&t-jump.t>.36&&dir[0]*jump.dir[0]+dir[1]*jump.dir[1]<.84&&
         active(d,65)&&!jump.called&&road.aboveJump(pos)){
        jump.called=true;ch.offer('air',d,['air'],9,.65,{cooldown:40,sent:()=>{jump&&(jump.announced=d.id)}});
      }
      if(jump?.announced===d.id&&jump?.called&&prior.vy< -3&&Math.abs(vy)<1.8&&active(d,65)&&v>40){
        ch.offer('landing',d,['landing'],7,2.4,{cooldown:40,test:()=>r.speed>38});
        jump=null;
      }
    }
    prior={id:r.humanId,t,p:pos,v,dir,vy};
  }
  return {sample};
}
if(typeof module!=='undefined')module.exports={makeRadioReactions};

;'use strict';
function makePoliceScenes(r,ch,road,log){
  const {offer,local,alive,draw,pick}=ch;
  const length=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
  const chase=makeShortcutRadio(r,ch,road,log);
  const ready=new Set(),engaged=new Set(),held=new Set(),maneuvers=new Map();
  let approach=false,nextSurvey=5,clusterAt=10,lastMotion=0,seenPost=null;
  let presentGroup=0,split=false,splitAt=null,postAsked=false,postAnswered=false,intro=false,another=null;
  const reactions=makeRadioReactions(r,ch,road);
  const unit=j=>r.units[j];
  const near=(j,d)=>local(unit(j))&&r.gaps[j]<d&&!unit(j).returnEntry;
  const answer=(tag,u,keys,ttl=1.6,extra={})=>offer(tag,u,keys,12,ttl,{answer:true,...extra});
  function backup(){
    const t=r.t;
    if(!r.sent)return;
    // A replacement or a live recall cannot supply this coverId + hold pair.
    for(const u of r.units.slice(r.fleet.count,5)){
      if(!alive(u)||u.coverId!==u.id||u.reborn||u.returnEntry)continue;
      const {id,j}=u;
      if(u.hold){
        held.add(id);
        if(!ready.has(id)&&t-u.coverAt<6&&r.gaps[j]>90){
          ready.add(id);
          if(r.fleet.count===3&&j===3){
            offer('arrival',u,['arrivedB'],10,5,{range:760,staged:true,test:x=>x.coverId===id,
              sent:()=>{r.supportCalled=true}});
          }else if(r.fleet.count===4&&j===4){
            const d=unit(0);
            if(near(0,65)&&draw()<.4){
              offer('location',u,['askLocation'],9,3,{range:760,staged:true,reply:()=>{
                if(near(0,90)&&unit(0)===d)answer('coordinates',d,['coordinates']);
              },sent:()=>{r.supportCalled=true}});
            }else if(!near(0,65)&&!near(2,65)||draw()<.5){
              offer('arrival',u,['arrivedC'],10,4,{range:760,staged:true,sent:()=>{r.supportCalled=true}});
            }
          }
        }
        if(!approach&&j===4&&t-u.coverAt>7&&r.gaps[j]<260&&r.gaps[j]>135&&near(0,70)){
          approach=true;
          offer('approach-cover',unit(0),['coming'],6,1.3,{reply:()=>{
            if(u.id===id&&u.hold)answer('cover-ready',u,['ready'],1,{range:320,staged:true});
          }});
        }
      }else if(held.has(id)&&!engaged.has(id)&&local(u)){
        engaged.add(id);
        // Prefer C when both cars engage in quick succession.
        offer('enter-chase',u,[j===4?'joinC':'joinB'],j===4?11:8,3.8,
          {range:145,cooldown:6,test:x=>x.coverId===id&&!x.returnEntry});
      }
    }
  }
  function roadblock(){
    const post=r.police?.live;
    if(!post||post.removing)return;
    if(post!==seenPost){seenPost=post;postAsked=false;postAnswered=false;another=null}
    const team=post.team.filter(v=>alive(v)&&(v.parked||v.slide));
    if(!team.length)return;
    const at=(j,max)=>team.find(v=>v.j===j&&r.gaps[j]<max);
    const ahead=team.filter(v=>r.relative[v.j]?.z>0);
    const distance=Math.min(...ahead.map(v=>r.gaps[v.j]));
    if(post.outcome){
      if(!postAnswered&&post.number===1&&r.t-post.response?.at<2&&near(1,60)&&r.speed>26){
        postAnswered=true;
        offer('another-block',unit(1),['anotherBlock'],4,2,{test:()=>r.speed>26});
      }
      return;
    }
    if(!postAsked&&post.voice!=null&&another===post&&distance>r.speed*4&&near(3,60)&&at(9,390)){
      const speaker=at(9,390),id=speaker.id;
      postAsked=true;
      offer('incoming-racer',unit(3),['secondCar'],6,1,{test:()=>!post.outcome&&another===post,reply:()=>{
        if(speaker.id===id&&!post.outcome&&r.relative[9]?.z>0)
          answer('bring-in',speaker,['bringIn'],1.2,{range:360,test:()=>!post.outcome});
      }});
    }
    if(!postAsked&&post.voice!=null&&distance>r.speed*4.5&&near(3,65)&&at(7,450)&&team.some(u=>!u.parked)){
      const a=at(7,450),id=a.id;
      const setting=()=>!post.outcome&&!post.removing&&post.team.some(v=>!v.parked&&!v.slide&&v.present);
      if(setting()){
        postAsked=true;
        offer('post-building',unit(3),['setup'],6,.9,{test:setting,reply:()=>{
          if(a.id===id&&setting())answer('still-building',a,['notReady'],.8,{range:420,test:setting});
        }});
      }
    }
    if(!postAsked&&post.voice!=null&&distance>170&&distance<390&&distance>r.speed*3.4&&near(1,65)&&at(8,420)){
      postAsked=true;
      const b=at(8,420),id=b.id;
      offer('post-status',unit(1),['setup'],6,.9,{test:()=>!post.outcome,reply:()=>{
        if(b.id===id&&!post.outcome&&r.gaps[8]<145&&r.relative[8]?.z>0)
          answer('post-visual',b,['postVisual'],.8,{range:145,test:()=>!post.outcome&&r.relative[8]?.z>0});
      }});
    }
    if(!postAnswered&&distance<145&&distance>60&&near(2,60)&&r.speed>34&&at(9,175)){
      postAnswered=true;
      const c=at(9,175),id=c.id;
      offer('push-block',unit(2),['notStopping'],7,.7,{test:()=>!post.outcome&&r.speed>30,reply:()=>{
        if(c.id===id&&!post.outcome&&r.relative[9]?.z>5)
          answer('hold-line',c,['hold'],.6,{range:170,test:()=>!post.outcome&&r.relative[9]?.z>5});
      }});
    }
    if(post.hit!=null&&r.speed<10&&at(8,20)&&near(0,32)){
      offer('box',at(8,20),['box'],10,.5,{test:()=>r.speed<12&&near(0,32)});
    }
  }
  function race(pos,forward,scan){
    if(r.t<nextSurvey||!scan)return;
    nextSurvey=r.t+(near(4,50) ? .22 : .5);
    const cars=scan();if(!cars)return;
    const rivals=cars.filter(c=>!c.traffic&&c.id!==r.humanId&&r.order?.drivers?.has(c.p.toString()));
    const here=rivals.filter(c=>length(c.pos,pos)<65);
    presentGroup=here.length;
    const post=r.police?.live;
    if(post&&!post.removing&&!post.outcome){
      another=post.team.some(u=>alive(u)&&r.relative[u.j]?.z>120&&r.previous[u.j]&&
        rivals.some(v=>v.speed>17&&length(v.pos,r.previous[u.j])<100&&length(v.pos,pos)>55))?post:null;
    }
    const a=unit(1),d=unit(0);
    if(!intro&&r.t>=5&&r.t<14&&near(0,65)&&near(3,65)){
      intro=true;
      if(draw()<.44)offer('identify',d,['identify'],5,2.1,{reply:()=>{
        if(near(3,85))answer('identify-details',unit(3),['sending']);
      }});
    }
    if(!split&&a.cinematic&&a.target&&a.target!==r.humanId&&alive(a)&&near(0,65)&&r.gaps[1]<180){
      const other=rivals.find(x=>x.id===a.target);
      if(other&&length(other.pos,r.previous[1])<70){
        const x=other.pos[0]-pos[0],z=other.pos[2]-pos[2],side=Math.abs(x*forward[1]-z*forward[0]);
        const alt=road.locate(other.pos,a.heading),own=road.locate(pos,forward);
        if(side>20&&length(pos,other.pos)>40&&alt?.path!==own?.path){
          splitAt??=r.t;
          if(r.t-splitAt>=.5){
            const target=a.target;
            offer('split',d,here.length>1?['keepPlayer','lostOne']:['keepPlayer'],8,1.2,{test:()=>a.cinematic&&a.target===target,sent:()=>{split=true},
              reply:()=>answer('pursue-other',a,['otherTarget'],1.5,{rival:target,range:210})});
          }
        }else splitAt=null;
      }else splitAt=null;
    }else if(!split&&near(1,70)&&here.length>=2){
      const localBranch=road.locate(pos,forward)?.path;
      if(here.some(v=>road.locate(v.pos,forward)?.path!==localBranch)){
        splitAt??=r.t;
        if(r.t-splitAt>=.5)offer('targets-split',a,['split'],7,1.4,{test:()=>presentGroup>=2,sent:()=>{split=true}});
      }else splitAt=null;
    }else{
      splitAt=null;
    }
    if(here.length>=2&&r.t>=clusterAt&&r.speed>=30){
      const fast=here.filter(v=>v.speed>=42).length>=2&&r.speed>=42;
      const speakers=[0,1,4].filter(j=>near(j,80)&&(j!==0||fast));
      if(speakers.length){
        clusterAt=r.t+12;
        const u=unit(pick(speakers));
        offer('cluster',u,['cluster','several'],3,2,{cooldown:48,test:()=>presentGroup>=2&&r.speed>25});
      }
    }
    if(!r.sent&&r.plan.level==='Intense'&&r.progress?.pct>=20&&r.progress.pct<55&&r.speed>30&&r.t>22&&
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
      if(j===0||j===3){
        offer('miss',u,['miss'],4,2.4,{cooldown:22,test:()=>r.speed>=28,reply:()=>{
          if(j===3&&near(0,60)&&near(3,80)&&prev.repeat)answer('regroup',unit(0),['regroup']);
        }});
      }else if(team.length===1&&team[0]===u&&prev.repeat){
        offer('solo',u,['solo'],4,2,{cooldown:35,test:()=>r.speed>=28});
      }
    }
    const a=r.voice;
    if(a&&t-a.at<.25&&near(a.j,65)){
      const u=unit(a.j),act=r.clock.active[a.j];
      if(act?.id===u.id&&act.started!=null&&!maneuvers.has(a.j)){
        const repeat=u.radio27Last!=null&&t-u.radio27Last<20;
        maneuvers.set(a.j,{turn:act.turn,at:t,id:u.id,repeat});
        u.radio27Last=t;
        if(a.tag==='ram'&&a.j===3){
          offer('side-push',u,[repeat?'again':'push'],6,.75,{cooldown:12,test:()=>r.voice===a,
            sent:()=>{if(r.voice===a)r.voice=null}});
        }
      }
    }
    const alert=r.reaction;
    if(alert&&alert.id===r.humanId&&alert.at>lastMotion&&t-alert.at<=.65&&t>=(r.nextMotion||0)){
      lastMotion=alert.at;
      const spin=alert.tag==='spin',j=spin?2:4;
      if(near(j,55)&&(spin||r.relative[j]?.z< -4&&Math.abs(r.relative[j]?.x)<9)){
        offer('motion',unit(j),[spin?'spin':'urgentBrake'],9,.55,{test:()=>r.reaction===alert,
          sent:()=>{r.reaction=null;r.nextMotion=t+(spin?30:22)}});
      }
    }
  }
  function tick(pos,dir,scan){
    if(r.cinema?.active||r.failure||!r.radioLocal){ch.clear();return}
    backup();
    roadblock();
    tactics();
    if(r.t>3&&r.speed>8)chase.tick(pos,dir);
    reactions.sample(pos,dir,race(pos,dir,scan));
    if(!r.lostVisual&&r.t>=(r.nextLost||0)){
      const far=r.units.slice(0,5).filter(local).sort((a,b)=>r.gaps[a.j]-r.gaps[b.j])[0];
      if(far&&r.gaps[far.j]>180&&[0,3].includes(far.j)){
        offer('losing',far,[],6,.75,{ids:[far.j===0?32:122],range:400,cooldown:24,
          test:u=>!r.lostVisual&&r.gaps[u.j]>180&&!u.returnEntry,
          sent:()=>{r.lostVisual=true;r.nextLost=r.t+20}});
      }
    }else if(r.lostVisual){
      const j=[0,1,3,4].find(j=>near(j,90));
      if(j!=null&&draw()<.55)
        offer('regained',unit(j),['found'],6,1,{test:()=>r.lostVisual&&near(j,90),sent:()=>{r.lostVisual=false}});
    }
  }
  return {tick};
}
if(typeof module!=='undefined')module.exports={makePoliceScenes};

;'use strict';
function makeRadio27(clips,alternatives,roads,log){
  const reset=(r,reason,e)=>{
    r.vox={failed:true};
    log(['radio27-error',r.t,reason,String(e)]);
  };
  function tick(r,emit,pos,dir,scan){
    if(!r.live||!r.fleet||r.failure||!r.humanId||r.vox?.failed)return;
    try{
      if(!r.vox){
        const road=makeRadioRoad(r.route,alternatives,roads[r.route][0]);
        const ch=makeRadioChannel(r,clips,radio27Parts,radio27Zones,log);
        r.vox={ch,scenes:makePoliceScenes(r,ch,road,log),next:0};
      }
      const v=r.vox;
      if(r.t<v.next)return;
      v.next=r.t+.09;
      v.scenes.tick(pos,dir,scan);
      v.ch.play(emit);
    }catch(e){reset(r,'update',e)}
  }
  function receipt(r,j,i){
    try{
      const a=r.vox?.arrest;
      if(a&&r.failure==='arrest'&&((i===74&&j===1)||(i===75&&j===2))){
        log(['radio27-end',r.t,j,i]);
        if(i===74&&r.units[1].id===a.id&&r.t>a.t+.15&&r.t-a.t<4)a.done=r.t;
      }else r.vox?.ch?.receipt(j,i);
    }catch(e){reset(r,'completion',e)}
  }
  function custody(r,emit){
    if(!r.vox?.ch||!r.fleet||r.failure!=='arrest'||!r.radioLocal||r.end)return false;
    const channel=r.vox.ch,officer=r.units[1],partner=r.units[2],t=r.t;
    if(r.stamp==null&&channel.local(officer)&&r.gaps[1]<30&&r.gaps[1]<=Math.min(...r.gaps.slice(0,5))){
      if(!emit(1,74))return false;
      channel.clear();r.radioReply=null;
      r.vox.arrest={id:officer.id,t,other:channel.local(partner)&&r.gaps[2]<70?partner.id:null};
      log(['radio27-call',t,1,74,true,clips[74].en,'arrest',officer.id]);
    }
    const a=r.vox.arrest;if(!a)return false;
    if(!a.sent&&a.done!=null&&a.other&&t-a.done>.35&&t-a.t<4&&channel.local(partner)&&
       partner.id===a.other&&officer.id===a.id&&r.gaps[2]<85){
      a.sent=true;
      log(['radio27-call',t,2,75,emit(2,75),clips[75].en,'stand-down',partner.id]);
    }
    return true;
  }
  return {tick,receipt,custody};
}
if(typeof module!=='undefined')module.exports={makeRadio27};

const radio27=makeRadio27(voiceClips,JSON.parse(qrQuoted("radio")),qrRelayRoads,send);

send(['radio27-bank',voiceClips.length]);
