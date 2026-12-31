;'use strict';
function voxPick(r,items){
  return items.length>1&&r.vox?.ch?r.vox.ch.pick(items):items[0];
}
function makeRadio27(clips,alternatives,roads,log){
  const memory=new Map();
  function assign(r,apply){
    if(typeof voxDeckData==='undefined'||r.voxSelection)return;
    const deck=r.voxSelection=makeVoxSelection(r,memory,log,voxDeckData,voxPinned);
    const cast=deck.patrol+'--'+deck.road;
    if(apply(cast)){
      r.voxCast=cast;
      log(['vox-cast',deck.id,deck.patrol,deck.road]);
    }else log(['vox-cast-fallback',deck.id,r.route]);
  }
  const reset=(r,reason,e)=>{
    r.vox={failed:true};
    log(['radio27-error',r.t,reason,String(e)]);
  };
  function tick(r,emit,pos,dir,scan){
    if(!r.live||!r.fleet||r.failure||!r.humanId||r.vox?.failed)return;
    try{
      if(!r.vox){
        const road=makeRadioRoad(r.route,alternatives,roads[r.route][0]);
        // The long gravel route is the main road on two Desert Hills keys.
        // Reuse its surveyed centreline without treating it as a shortcut.
        const shared={3155576792:[3367355324,'B20'],3789417884:[2712873868,'B25']}[r.route];
        if(shared){
          const path=alternatives[shared[0]]?.find(p=>p.id===shared[1]);
          if(path)road.gravel=makeRadioRoad(r.route,{[r.route]:[path]},[]).locate;
        }
        const ch=makeRadioChannel(r,clips,radio27Parts,radio27Zones,log,memory);
        r.vox={ch,scenes:makePoliceScenes(r,ch,road,log),next:0};
      }
      const v=r.vox;
      // The base patrol consumes r.voice in the same frame. Give the
      // alternative reading its chance even between two ordinary VO ticks.
      const attack=r.voice&&r.voice!==v.lastAttack&&r.t-r.voice.at<.25;
      const motion=r.reaction&&r.reaction!==v.lastMotion&&r.t-r.reaction.at<.25;
      if(r.t<v.next&&!attack&&!motion){
        // A stock damage report can grab the first free frame between
        // samples. Check the existing crossing offer before that report.
        if(v.ch.crossing&&r.t>=r.sayAt)v.ch.play(emit);
        return;
      }
      if(attack)v.lastAttack=r.voice;
      if(motion)v.lastMotion=r.reaction;
      v.next=r.t+.09;
      v.scenes.tick(pos,dir,scan);
      v.ch.play(emit);
    }catch(e){reset(r,'update',e)}
  }
  function receipt(r,j,i){
    try{
      const a=r.vox?.arrest;
      if(r.vox?.arrestReply?.i===i&&r.vox.arrestReply.j===j){
        log(['radio27-end',r.t,j,i]);delete r.vox.arrestReply;return;
      }
      if(a&&r.failure==='arrest'&&((i===74&&j===1)||(i===75&&j===2))){
        log(['radio27-end',r.t,j,i]);
        if(i===74&&r.units[1].id===a.id&&r.t>a.t+.15&&r.t-a.t<4)a.done=r.t;
      }else r.vox?.ch?.receipt(j,i);
    }catch(e){reset(r,'completion',e)}
  }
  function custody(r,emit){
    if(!r.vox?.ch||!r.fleet||r.failure!=='arrest'||!r.radioLocal||r.end)return false;
    const channel=r.vox.ch,officer=r.units[1],t=r.t;
    if(r.stamp==null&&channel.voice(1)==='A'&&channel.local(officer)&&r.gaps[1]<30&&r.gaps[1]<=Math.min(...r.gaps.slice(0,5))){
      if(!emit(1,74))return false;
      channel.clear();r.radioReply=null;
      const others=r.units.slice(0,5).filter(u=>u!==officer&&channel.local(u)&&r.gaps[u.j]<70&&
        (channel.voice(u.j)==='E'||radio27Parts.afterArrest&&'DC'.includes(channel.voice(u.j))));
      const partner=channel.vary('arrest-response',others,u=>u.j);
      r.vox.arrest={id:officer.id,t,other:partner?.id,j:partner?.j};
      log(['radio27-call',t,1,74,true,clips[74].en,'arrest',officer.id]);
    }
    const a=r.vox.arrest;if(!a)return false;
    const partner=r.units[a.j];
    if(!a.sent&&a.done!=null&&a.other&&t-a.done>.35&&t-a.t<4&&channel.local(partner)&&
       partner.id===a.other&&officer.id===a.id&&r.gaps[a.j]<85){
      a.sent=true;
      const i=channel.voice(a.j)==='E'?75:radio27Parts.afterArrest.find(i=>clips[i].who===channel.voice(a.j));
      const wire=clips[i].slot??a.j;
      if(i!==75)r.vox.arrestReply={j:wire,i};
      log(['radio27-call',t,wire,i,emit(wire,i),clips[i].en,'stand-down',partner.id,a.j]);
    }
    return true;
  }
  return {tick,receipt,custody,assign};
}
if(typeof module!=='undefined')module.exports={makeRadio27};

const radio27=makeRadio27(voiceClips,JSON.parse(qrQuoted("radio")),qrRelayRoads,send);

send(['radio27-bank',voiceClips.length]);

