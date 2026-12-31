// Final safety check shared by patrol, roadblock, custody and QR tracks.
// Timers on the individual schedulers regulate density, not end-of-speech.
function voxOccupied(r){
  return r.t<(r.voxPlaying?.until??-1);
}
// One pursuit owns one reservation. IDs are checked against the complete EN
// ledger in radio29/air31. Do not infer the meaning from "arrest" alone.
const airPostClips=new Set([
  46,47,48,49,50,51,52,53,54,55,56,57,192,195,196,197,205,
  210,211,212,215,216,217,218,219,220,221,222,223,224,225,226,227,228,
  251,252,289,293,300,306,310,311,312,320,354,355,356,357
]);
function airKind(code){
  if(code===17030621||code===17030626)return 'down';
  if(code===17030628||code===17030629||code===17032174||code===17032175||
      code>=17032383&&code<=17032385)return 'custody';
  if(code>=17030510&&code<=17030518&&code!==17030515||code===17030643||
      airPostClips.has(code-17032100))return 'post';
  return 'normal';
}
function airLive(r){
  const p=r.airPost;
  return !!(p&&!r.failure&&!r.end&&!p.removing&&!p.outcome&&!p.airPassed);
}
function airQuiet(r){
  return airLive(r)||!r.failure&&r.t<r.airSoon;
}
function airPrepare(r,clock,config,plan){
  if(!r.fleet||r.failure||plan.level==='Low')return;
  // Bounded lead only. If no site is viable, ordinary speech resumes.
  if(plan.level==='Intense'){
    const dt=clock.due-r.t;
    if(dt>0&&dt<=1.65&&r.airSkipDue!==clock.due)r.airSoon=clock.due+.12;
  }else if(!clock.call&&!r.airTried&&r.progress?.pct>=config.minimumProgress-1.25){
    r.airTried=true;r.airSoon=r.t+1.65;
  }
}
function airBegin(r,p){
  if(!r.fleet||!p.team.length||r.failure||p.airInterrupted)return;
  r.airPost=p;r.airSoon=0;
  // Cancel unspoken replies, not the current audio. voxPlaying still owns
  // its entire slot until the engine's receipt (or its bounded timeout).
  r.radioReply=null;r.voice=null;r.vox?.ch?.airReset(false);
  if(!r.voxPlaying||airKind(r.voxPlaying.code)==='normal'){
    r.radioGuard=r.t;r.sayAt=r.t;r.voxProtectedUntil=r.t;
  }
}
function airEnd(r,p){
  if(!p||r.airPost!==p)return;
  r.airPost=null;r.airSoon=0;r.voice=null;r.voxStallUntil=0;
}
// VO can outlive the controller at RaceState 7. Check the entire family
// before taking the channel: a skipped takedown must not cut or unlock it.
function airBeforeFinish(r,code,duration){
  if(r.live===false||r.end)return false;
  if(airKind(code)==='custody')return true;
  const {m,pct}=r.progress||{};
  if(pct>=100)return false;
  if(!(pct>0&&Number.isFinite(m)&&m>0))return true;
  // Both fields come from the same player sample. A reset can move the
  // car back; unlike music, use the actual distance on this frame.
  const left=m*(100-pct)/pct;
  const seconds=duration+.4;
  const speed=Number.isFinite(r.speed)?Math.max(0,r.speed):0;
  return left>speed*seconds+4*seconds*seconds;
}
function airTake(r,code){
  const kind=airKind(code);
  if(kind==='normal'&&airQuiet(r))return false;
  if(kind!=='down'&&kind!=='custody')return !voxOccupied(r);
  const p=r.voxPlaying,active=p&&!p.done&&voxOccupied(r);
  if(active&&(airKind(p.code)==='custody'||kind==='down'&&airKind(p.code)==='down'))return false;
  // The actual cut uses the native conversation priority and interrupt
  // flags. The urgent message releases the reservation immediately. It
  // still owns its own audio until the normal completion or timeout.
  if(active)send(['air-cut',r.t,p.code,code,r.t-p.at]);
  if(r.t<r.airSoon)r.airSkipDue=r.police?.due;
  r.airSoon=0;
  if(r.airPost){
    r.airPost.airInterrupted=true;
    airEnd(r,r.airPost);
  }
  r.vox?.ch?.airReset(true);r.radioReply=null;r.voxHorn=null;
  r.voxProtectedUntil=r.t;r.sayAt=r.t;r.radioGuard=r.t;r.roadBusy=r.t;
  return true;
}
function airRoadTag(tag,r,speaker,caller,delta,speed){
  if(!['request','requestAgain','rolling','approach','requestAck','veryClose'].includes(tag))return tag;
  const voice=r.vox?.ch?.voice(speaker.j)||'ABCDEA'[speaker.j-7];
  const duration=k=>voxDeckData.spans[voxDeckData.native[k+':'+voice]]?.[1]??Infinity;
  const eta=delta/Math.max(1,speed);
  // Never ask to set up a line that is already under the driver's nose.
  if(tag==='request'||tag==='requestAgain'){
    if(eta>=Math.max(3.2,duration(tag)+.75))return tag;
    if(caller&&speed>24&&eta>=duration('approach')+.4)return 'approach';
    return null;
  }
  return eta>=duration(tag)+.15?tag:null;
}
function airFits(r,i){
  if(!airPostClips.has(i))return !airLive(r);
  const p=r.airPost||r.police?.live;
  if(!p||p.outcome||p.removing||p.airPassed)return true;
  // Stop commands to a stalled driver and immediate outcomes have no
  // approach deadline. Other queued calls must still fit at dispatch.
  if([54,55,192,205,320].includes(i))return true;
  if(!Number.isFinite(p.airLine))return true;
  const distance=p.airLine-r.speed*Math.max(0,r.t-p.airAt);
  const eta=distance/Math.max(1,r.speed);
  return eta>=Math.max(i===300||i===357?3.2:0,voiceClips[i].duration+.2);
}

function voxReserve(r,j,code){
  const extra=code-17032100,clip=voiceClips[extra];
  if(!clip&&!(code>=17030510&&code<=17030518||code>=17030610&&code<=17030643))return true;
  const physical=j<5?'DAEBC'[j]:'ABCDEA'[j-7];
  const binding=clip?'p'+extra:code+'-'+(code>=17030621?physical:r.voxCast?.[j]||physical);
  const span=voxDeckData.spans[binding];
  if(!span||voxDeckData.muted[binding]||!airBeforeFinish(r,code,span[1])||!airTake(r,code))return false;
  r.voxPlaying={j,code,at:r.t,until:r.t+span[1]+1.2,earliest:r.t+Math.max(.15,span[0]-.2)};
  return true;
}
function voxRelease(r,j,event,spoken){
  const p=r.voxPlaying;
  if(!p||p.j!==j||p.done||r.t<p.earliest||r.t>p.until)return false;
  const expected=p.code>=17032100?p.code+400:
    p.code>=17030628&&p.code<=17030639&&![17030629,17030631,17030632,17030633].includes(p.code)?p.code+40:spoken;
  if(event!==expected)return false;
  p.done=true;p.until=r.t+.14;r.voxEnd=r.t;
  return true;
}

