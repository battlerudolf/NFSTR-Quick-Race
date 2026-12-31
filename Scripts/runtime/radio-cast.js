const qrTunnelStarts=qrTable("tunnels");

const voiceClips=qrTable("voices");

;const radio27Parts=qrTable("radio-parts");
const radio27Zones=qrTable("radio-zones");
const voxDeckData=qrTable("radio-seeds");const voxPinned=0;
'use strict';
// No calls to the race RNG. A replay may have a different traffic situation
// and different SwvsRandom takes, but keeps the same ordered set of ports.
function makeVoxSelection(r,memory,log,data,pinned=0){
  const mix=n=>{
    n=Math.imul(n^(n>>>16),0x7feb352d);
    n=Math.imul(n^(n>>>15),0x846ca68b);
    return (n^(n>>>16))>>>0;
  };
  const code=r.plan.code>>>0,route=r.route>>>0,token=route+':'+code;
  let recent=memory.get('vox:legs');
  if(!recent){recent=[];memory.set('vox:legs',recent)}
  const prior=recent.find(q=>q.token===token);
  let index=prior?.index;
  if(index==null){
    index=pinned?pinned-1:mix(code^Math.imul(route,0x27d4eb2d))%data.packs.length;
    if(!pinned){
      // Each set gets one turn per cycle. Avoid topic repeats inside the
      // least-used cohort rather than starving sets with a larger vocabulary.
      const visits=memory.get('vox:visits')||Array(data.packs.length).fill(0);
      const recentTopics=new Set(recent.slice(0,2).flatMap(q=>[...q.heard]));
      let candidate=index,least=Infinity;
      for(let j=0;j<data.packs.length;j++,candidate=(candidate+37)%data.packs.length){
        if(recent.some(q=>q.index===candidate))continue;
        const score=visits[candidate]*100+data.packs[candidate].topics.filter(s=>recentTopics.has(s)).length;
        if(score<least){index=candidate;least=score}
        if(!score)break;
      }
      visits[index]++;
      memory.set('vox:visits',visits);
    }
    const skip=pinned?new Set():new Set(recent.slice(0,2).flatMap(q=>[...q.heard]));
    recent.unshift({token,index,heard:new Set(),skip});
    if(recent.length>16)recent.pop();
  }
  const deck=data.packs[index],priority=new Set(deck.keys),optional=new Set(data.optional);
  const leg=prior||recent[0];
  const used=new Map(),fixed=new Set(data.fixed);
  const voice=j=>r.voxCast?.[j]||(j<5?'DAEBC'[j]:'ABCDEA'[j-7]);
  const key=(tag,j)=>typeof tag==='number'?'p'+tag:data.native[tag+':'+voice(j)];
  const said=new Set(),words=k=>data.words[k]||[];
  const allowed=k=>!!data.weights[k]&&!data.muted[k]&&(!optional.has(k)||priority.has(k)&&!used.has(k)&&!words(k).some(x=>said.has(x))&&
    !data.topics[k].some(x=>leg.skip.has(x)));
  const admits=(tag,j)=>!!key(tag,j)&&allowed(key(tag,j));
  const prefers=(tag,j)=>priority.has(key(tag,j));
  function record(tag,j){
    const k=key(tag,j);if(!k)return;
    const speaker=typeof tag==='number'?voiceClips[tag].who:voice(j);
    r.voxStreak=r.voxLast===speaker?(r.voxStreak||0)+1:1;
    r.voxLast=speaker;
    used.set(k,(used.get(k)||0)+1);
    memory.set('vox:last:'+k,token);
    if(optional.has(k))for(const topic of data.topics[k])leg.heard.add(topic);
    for(const word of words(k)){
      said.add(word);
      memory.set('vox:text:'+word,token);
    }
    log(['vox-choice',deck.id,+r.t.toFixed(2),k,priority.has(k)?'plan':fixed.has(k)?'fixed':'alternate',j,speaker]);
  }
  // Availability and the meaning of the event are checked by the caller.
  // Rotate away from an already used binding, then prefer this race's set.
  function rank(k){
    if(!allowed(k))return -Infinity;
    if(!k)return 0;
    const hits=used.get(k)||0;
    const last=memory.get('vox:last:'+k);
    const priorRace=last&&last!==token&&recent[1]?.token===last;
    const speaker=k[0]==='p'?voiceClips[+k.slice(1)].who:k.slice(-1);
    const repetition=speaker===r.voxLast?(r.voxStreak>=2?14:2):0;
    const overlap=words(k).some(x=>said.has(x)||recent[1]&&memory.get('vox:text:'+x)===recent[1].token);
    return (priority.has(k)?3:0)-Math.min(hits,4)*6-(priorRace?3:0)-(overlap?2:0)-repetition;
  }
  function best(list,getKeys){
    let score=-Infinity,winners=[];
    for(const entry of list){
      const value=Math.max(...getKeys(entry).map(rank));
      if(value===-Infinity)continue;
      if(value>score){winners=[];score=value}
      if(value===score)winners.push(entry);
    }
    return winners;
  }
  // Only for equivalent, already legal calls of the SAME actor. The
  // deterministic draw doesn't consume AI RNG or advance on polling.
  function choose(keys){
    let winner,top=-Infinity;
    for(const k of new Set(keys)){
      if(!k||!allowed(k))continue;
      const count=used.get(k)||0,meta=data.weights[k];
      if(!meta)continue;
      const roll=(mix(code^deck.id^meta[0]^Math.imul(count,0x9e3779b1))+.5)/4294967296;
      const score=rank(k)*.46+Math.log(meta[1])-Math.log(-Math.log(roll));
      if(score>top){top=score;winner=k}
    }
    return winner;
  }
  const variants=ids=>{
    const selected=choose(ids.map(i=>'p'+i));
    return selected?[+selected.slice(1)]:[];
  };
  function voices(list,tags){
    return best(list,u=>tags.map(tag=>key(tag,u.j)).filter(Boolean));
  }
  log(['vox-seed',deck.id,deck.stamp,route,code,prior?'retry':pinned?'pinned':'auto',deck.keys.length]);
  return {id:deck.id,stamp:deck.stamp,patrol:deck.patrol,road:deck.road,admits,prefers,record,variants,voices,rank,key,best,voice,choose,
    isFixed:i=>fixed.has('p'+i),isRare:i=>rare.has('p'+i)};
}
// Dynamic native events already obtain SpeakerID from the local spawner.
// The original QR reactions use one fixed track per controller. Emit these
// on the matching track, while leaving AI, car ID and physical owner alone.
function voxWire(r,j,code){
  if(!r?.voxCast||code<17030621||code>17030643)return j;
  const v=r.voxCast[j];
  if(!v||v==='-')return j;
  const supplied=voxDeckData.native;
  const tag=voxDeckData.byCode[code];
  if(!tag||!supplied[tag+':'+v])return -1;
  if(j>=7)return 'ABCDEA'[j-7]===v?j:7+'ABCDE'.indexOf(v);
  return 'DAEBC'.indexOf(v);
}
function applyVoxCast(r,U,available,cast){
  const slots=[0,1,2,3,4,7,8,9,10,11,12],before=[],base='DAEBC--ABCDEA';
  for(const j of slots){
    if(!available(r,j)||r.units[j].present||r.units[j].request)return false;
    const d=r.cars[j].d,original=U(d,0x26c);
    if(original!==base.charCodeAt(j)-64&&original!==cast.charCodeAt(j)-64)return false;
    before.push([d,original,cast.charCodeAt(j)-64]);
  }
  try{
    for(const [d,old,value] of before){
      if(value!==old)d.add(0x26c).writeU32(value);
      if(U(d,0x26c)!==value)throw Error('voice mismatch');
    }
    return true;
  }catch(e){
    for(const [d,old,value] of before)if(U(d,0x26c)===value&&old!==value)d.add(0x26c).writeU32(old);
    if(before.some(([d,old])=>U(d,0x26c)!==old))throw Error('voice restore failed');
    return false;
  }
}
if(typeof module!=='undefined')module.exports={makeVoxSelection};

