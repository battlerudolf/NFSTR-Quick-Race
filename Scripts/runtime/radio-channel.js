;'use strict';
// The channel never issues pursuit or driving commands. An offer is valid
// only for the current life of a particular speaker, and expires quickly.
function makeRadioChannel(r,clips,parts,zones,log,memory=new Map()){
  const deck=r.voxSelection||(typeof voxDeckData==='undefined'?null:makeVoxSelection(r,memory,log,voxDeckData,voxPinned));
  const admits=(i,j)=>!deck||deck.admits(i,j);
  const prefers=(i,j)=>!!deck?.prefers(i,j);
  const idsFor=keys=>keys.flatMap(k=>parts[k]||[]);
  const withBranches=ids=>[...new Set(ids.flatMap(i=>[i,...(voxDeckData.additions[i]||[])]))];
  const matches=(i,j)=>clips[i]&&clips[i].who===voice(j)&&
    (i===320?j===7:clips[i].slot==null||(clips[i].slot<5)===(j<5));
  const allowedZone=(i,id,j)=>!zones[i]||(!zonesByCar.has(id)||zonesByCar.get(id)===zones[i])&&
    (!reserveArea||j<3||j>4||zones[i]===reserveArea);
  const possible=(u,i)=>matches(i,u.j)&&admits(i)&&r.t>=(history.get(i)||0)&&allowedZone(i,u.id,u.j);
  const eligible=(u,keys)=>u&&idsFor(keys).some(i=>possible(u,i));
  const officer=(list,keys,tag)=>{
    const available=list.filter(u=>eligible(u,keys));
    const top=deck?deck.best(available,u=>idsFor(keys).filter(i=>possible(u,i)).map(i=>'p'+i)):available;
    return top.length?vary('voice:'+tag,top,u=>u.j):undefined;
  };
  const pending=new Map(),history=new Map(),zonesByCar=new Map();
  const recent=[];
  function mark(){
    while(recent.length&&r.t-recent[0]>=28)recent.shift();
    recent.push(r.t);
  }
  let token=(r.plan.code^0x7d27a875^Math.imul(deck?.id||0,0x85ebca6b))>>>0,busy=null,next=0,reserveArea=0,replyFrom=null;
  const draw=()=>((token=(Math.imul(token,1664525)+1013904223)>>>0)/4294967296);
  const pick=a=>a[Math.floor(draw()*a.length)];
  // Keep the last selection across legs and retries in the same game.
  // Only rank alternatives after all actor, target and location checks.
  function vary(tag,choices,key){
    const last=memory.get(tag),fresh=choices.filter(x=>key(x)!==last);
    const selected=pick(fresh.length?fresh:choices);
    if(selected!=null)memory.set(tag,key(selected));
    return selected;
  }
  const voice=j=>deck?deck.voice(j):j<5?'DAEBC'[j]:'ABCDEA'[j-7];
  const alive=u=>!!(u?.present&&u.id&&u.id!==r.humanId&&!u.dead&&!u.waiting&&!u.transfer&&!u.request);
  const local=u=>alive(u)&&!u.cinematic&&!u.hold&&(!u.target||u.target===r.humanId);
  function fits(i,u,q){
    const at=r.t,j=u.j,p=r.police?.live;
    const within=d=>r.units.slice(0,5).filter(v=>local(v)&&r.gaps[v.j]<d);
    switch(voxDeckData.restrictions[i]){
      case undefined:return true;
      case 'team':return within(100).some(v=>v!==u);
      case 'lostCut':return q.tag==='shortcut-entry';
      case 'behind':return r.relative[j]?.z< -2;
      case 'sharpLoss':return r.speed<q.entrySpeed*.6;
      case 'front':return r.relative[j]?.z>=-3;
      case 'unstable':return at-r.voxUnstable<3;
      case 'failedRam':return q.retryRam;
      case 'noHit':return q.noHit;
      case 'failedTwice':return q.repeated;
      case 'noSlow':return r.speed>=q.beforeSpeed*.93;
      case 'hpLoss':return at-u.voxHurt<2.6;
      case 'criticalHP':return at-u.voxHurt<2.6&&u.radioHP<25;
      case 'slow':return r.speed<14;
      case 'slowed':return r.speed<q.beforeSpeed-2;
      case 'crash':return at-r.voxCrash<2.6;
      case 'aggressive':return at-r.voxUnstable<2||at-r.voxContact<2.5;
      case 'dirtMerge':return q.dirt&&q.reported;
      case 'dirtVisual':return q.dirt&&q.reported&&r.speed>=39;
      case 'accelerating':return q.dirt&&r.speed>=39&&r.speed>q.exitSpeed+2;
      case 'alone':return r.voxSolo&&at-r.voxPackAt<1;
      case 'nearVisual':return r.gaps[j]<40;
      case 'reply':return q.answer;
      case 'priorPost':return p?.outcome||at-r.voxPastPost?.t<8;
      case 'multiplePosts':return p?.number>1&&at-r.voxPastPost?.t<45;
      case 'otherCars':return q.answer&&p&&p===r.voxOtherPost;
      case 'gridReply':return q.answer&&p&&!p.removing&&!p.outcome;
      case 'failedStatic':return p?.number>1&&r.voxPastPost?.stationary;
      case 'building':return p&&!p.outcome&&p.team.some(v=>alive(v)&&!v.parked&&!v.slide);
      case 'departing':return q.tag==='check-in'||q.tag.startsWith('enter-chase-');
      case 'twoReserves':return r.sent&&r.fleet.count===3&&r.units.slice(3,5).every(v=>alive(v)&&v.coverId===v.id&&!v.reborn&&!v.returnEntry);
      case 'twoElite':return q.tag==='arrival'&&u.hold&&u.coverId===u.id&&r.fleet.reserve?.includes('gallardo');
      case 'racers':return r.voxPack>=1&&at-r.voxPackAt<1;
      case 'aloneOfficer':return within(100).length===1;
      case 'ignored':return at-r.voxOrdered>2&&at-r.voxOrdered<35&&r.speed>22;
      case 'passed':return at-u.voxPassed<2.5&&r.voxGroup>=1&&at-r.voxPackAt<1&&r.speed>30;
      case 'stopping':return r.gaps[j]<35&&r.speed<19;
      default:return false;
    }
  }
  function offer(tag,who,keys,priority,ttl,opts={}){
    if(!who||r.t<(history.get(tag)||0)||!alive(who))return;
    const ids=opts.ids?withBranches(opts.ids):idsFor(keys);
    if(airQuiet(r)&&!ids.some(i=>airPostClips.has(i)))return;
    const context={...opts,tag};
    const explicit=ids.filter(i=>possible(who,i)&&fits(i,who,context));
    // Unique situational dispatches (e.g. train yard) remain available even
    // when the local voice has no such line. Never substitute a PA vehicle.
    const incident=!explicit.length&&deck&&ids.some(i=>i!==320&&deck.isFixed(i)&&clips[i]?.slot===who.j&&
      admits(i)&&fits(i,who,context));
    if(opts.answer&&replyFrom&&(incident?clips[ids.find(i=>clips[i]?.slot===who.j&&deck.isFixed(i))].who:voice(who.j))===replyFrom)return;
    if(deck&&!opts.stock&&!explicit.length&&!incident)return;
    const old=pending.get(tag);
    if(old&&old.until>=r.t&&old.priority>=priority)return;
    const planned=deck&&explicit.some(i=>prefers(i));
    pending.set(tag,{tag,j:who.j,id:who.id,human:r.humanId,keys,priority,planned,incident,until:r.t+ttl,...opts,ids});
  }
  function ready(q){
    const u=r.units[q.j];
    if(q.human!==r.humanId||!alive(u)||u.id!==q.id||!(r.gaps[q.j]<(q.range||120)))return false;
    if(q.j>=7){
      const post=r.police?.live;
      if(!post||post.removing||!post.team.includes(u))return false;
    }else if(!q.broadcast&&(q.staged?!u.hold:q.rival?(!u.cinematic||u.target!==q.rival):!local(u)))return false;
    return !q.test||q.test(u);
  }
  function receipt(j,i){
    if(!busy||busy.wire!==j||busy.i!==i||r.t<busy.at+.12||r.t>busy.end)return;
    log(['radio27-end',r.t,j,i]);
    busy.done=r.t;
  }
  function play(emit){
    const t=r.t;
    const blocked=r.failure||!r.live||r.cinema?.active||!r.radioLocal||!r.called;
    if(blocked){pending.clear();busy=null;return false}
    if(busy){
      if(busy.done!=null&&t>=busy.done+.45){
        const q=busy;busy=null;
        if(q.reply&&ready(q)&&!r.radioReply&&t>=(r.roadBusy||0)&&t<=q.end){
          replyFrom=clips[q.i].who;
          try{q.reply()}finally{replyFrom=null}
        }
      }else if(t>busy.end)busy=null;
    }
    for(const [k,q] of pending)if(t>q.until||!ready(q))pending.delete(k);
    if(!pending.size||busy||r.radioReply||t<(r.roadBusy||0)||t<r.voxProtectedUntil||voxOccupied(r))return false;
    const queue=[...pending.values()].sort((a,b)=>b.priority-a.priority||Number(b.planned)-Number(a.planned)||a.until-b.until);
    while(recent.length&&t-recent[0]>=28)recent.shift();
    for(const q of queue){
      if(r.down&&!q.answer)continue;
      // A sharp slowdown at a six-car line can also report debris. Leave
      // the line free while checking for a stall, but finish any reply.
      if(t<r.voxStallUntil&&q.tag!=='blocked-pa'&&!q.answer)continue;
      if(r.speed<6&&!['box','blocked-pa','city-panic'].includes(q.tag))continue;
      if(q.start&&!q.start()){pending.delete(q.tag);continue}
      if(q.wait?.())continue;
      if(!q.answer&&(t<next||t<r.sayAt))return false;
      // Protect answers, urgent reactions and post handoffs. Optional chatter
      // gives way if the native caller or other scenes recently filled the air.
      if(!q.answer&&q.priority<8&&recent.length>=(r.plan.level==='Intense'?6:5))continue;
      if(q.stock&&!q.planned&&q.stock()){
        pending.delete(q.tag);history.set(q.tag,t+(q.cooldown??18));next=t+4;
        if(q.sent)q.sent(-1);return true;
      }
      const options=[...new Set(q.ids||q.keys.flatMap(k=>parts[k]))].filter(i=>{
        const c=clips[i];
        if(!airFits(r,i))return false;
        return (q.incident?c.slot===q.j&&deck.isFixed(i):matches(i,q.j))&&admits(i)&&t>=(history.get(i)||0)
          &&allowedZone(i,q.id,q.j)&&fits(i,r.units[q.j],q);
      });
      pending.delete(q.tag);
      if(!options.length)continue;
      const nativeTag=q.tag==='regained'?'regain':q.tag==='losing'?'lost':null;
      if(nativeTag&&r.voxSay){
        const k=deck.key(nativeTag,q.j);
        if(k&&deck.choose([...options.map(i=>'p'+i),k])===k&&r.voxSay(q.j,nativeTag)){
          if(q.sent)q.sent(-1);
          return true;
        }
      }
      const ranked=deck?deck.variants(options):options;
      if(!ranked.length)continue;
      const i=vary('clip:'+q.tag,ranked,x=>x),c=clips[i];
      const wire=c.slot??q.j;
      const ok=emit({j:wire,i,owner:q.j,incident:q.incident});
      log(['radio27-call',t,wire,i,!!ok,c.en,q.tag,q.id,q.j,!!q.incident]);
      if(!ok)continue;
      deck?.record(i,q.j);
      mark();
      if(zones[i])zonesByCar.set(q.id,zones[i]);
      if(zones[i]&&r.fleet.count===3&&(q.j===3||q.j===4))reserveArea=zones[i];
      // The old 55 seconds excluded all variants, even a pool of 29.
      // Keep that protection for single lines and short exclamations.
      const gap=c.count>=8?19:c.count>=4?30:55;
      history.set(i,t+gap);history.set(q.tag,t+(q.cooldown??18));
      next=t+Math.max(q.answer?4.8:4.6,c.duration+1.15);
      busy={...q,i,wire,at:t,end:t+c.duration+2.4};
      r.sayAt=Math.max(r.sayAt||0,next);
      r.radioGuard=Math.max(r.radioGuard||0,t+c.duration+.4);
      if(q.protected){
        r.voxProtectedUntil=t+c.duration+.85;
        r.radioGuard=Math.max(r.radioGuard,r.voxProtectedUntil);
        r.sayAt=Math.max(r.sayAt,r.voxProtectedUntil);
      }
      if(q.reply)r.radioGuard=Math.max(r.radioGuard,t+c.duration+.85);
      if(q.sent)q.sent(i);
      return true;
    }
    return false;
  }
  return {draw,pick,vary,alive,local,offer,play,receipt,voice,mark,deck,admits,prefers,officer,eligible,matches,
    identified:id=>zonesByCar.has(id),has:tag=>pending.has(tag),
    get urgent(){return [...pending.values()].some(q=>q.priority>=6)},
    get answering(){return !!busy?.reply||[...pending.values()].some(q=>q.answer)},
    get crossing(){return pending.has('jump-block')},
    airReset(cut){
      pending.clear();next=r.t;
      if(cut)busy=null;
      else if(busy)busy.reply=null;
    },
    cancel:tag=>pending.delete(tag),clear(){pending.clear();busy=null},
    get busy(){return !!busy||pending.size>0}};
}
if(typeof module!=='undefined')module.exports={makeRadioChannel};

