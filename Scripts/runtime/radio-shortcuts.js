;'use strict';
function makeShortcutRadio(r,ch,road,log){
  const {offer,local,draw,pick}=ch;
  const on=(u,range)=>local(u)&&r.gaps[u.j]<range&&r.previous[u.j]&&u.heading;
  const vehicle=u=>({id:u.id,pos:r.previous[u.j],axis:u.heading,gap:r.gaps[u.j],returning:!!u.returnEntry});
  const hills={3367355324:['B20','B21'],2712873868:['B25','B26'],3155576792:['B23'],3789417884:['B27']}[r.route];
  let visits=0,gravelSince=null,onDirt=null,gravelReport=false;
  function desert(t,pos,dir,patrol){
    const cut=road.locate(pos,dir),here=cut||road.gravel?.(pos,dir);
    if(!here||cut&&!hills.includes(here.path.id)||here.arc<(cut?18:60)||here.arc>here.path.length-(cut?20:70)){
      gravelSince=null;onDirt=null;return false;
    }
    // Sample the inner path separately: the outer path stays active until
    // two seconds after the driver has left it at the nested fork.
    if(here.path!==onDirt){gravelSince=t;onDirt=here.path}
    if(t-gravelSince<.18||r.speed<15||gravelReport)return false;
    const a=patrol.find(u=>ch.voice(u.j)==='A'&&r.gaps[u.j]<105)||patrol.find(u=>u.j===1&&r.gaps[1]<105);
    const b=patrol.find(u=>ch.voice(u.j)==='B'&&r.gaps[u.j]<140)||patrol.find(u=>u.j===3&&r.gaps[3]<140);
    const failed=()=>r.voxPastPost&&r.t-r.voxPastPost.t<11&&['broken','dodged'].includes(r.voxPastPost.result);
    const group=()=>r.voxPack>=2&&r.t-r.voxPackAt<.85;
    const key=a&&failed()&&(cut||t-gravelSince<7)?'desertRoad':b&&group()?'desertRace':null;
    if(!key)return false;
    const u=key==='desertRoad'?a:b;
    ch.cancel('shortcut-entry');
    offer('desert-gravel',u,[key],9,1.1,{range:150,cooldown:60,protected:true,
      test:()=>onDirt&&r.speed>12&&(key==='desertRoad'?failed():group()),
      sent:()=>{gravelReport=true;log(['gravel-report',r.t,r.route,onDirt.id,key])}});
    return true;
  }
  function tick(pos,dir){
    const t=r.t,patrol=r.units.slice(0,5).filter(u=>on(u,170)&&!u.returnEntry);
    patrol.sort((a,b)=>r.gaps[a.j]-r.gaps[b.j]);
    const event=road.sample(t,pos,dir,patrol.map(vehicle));
    const report=hills&&radio27Parts.desertRace&&desert(t,pos,dir,patrol);
    if(!event)return;
    const {type,a}=event,id=a.path.id;
    // Both directions use the same physical turns. SF crosses a promenade,
    // a plaza and a parking lot; the Chicago shortcut runs under the tracks.
    const style=['B2','B3','B4','B5','B6','B7','X115','B40'].includes(id)?'plain':
      id==='B91'||id==='B93'?'street':r.route===1061473582&&id==='B45'?'alley':a.path.style;
    const urban=style==='alley'||style==='street';
    const rural=style==='rural'||hills?.includes(id);
    const accompanying=patrol.filter(u=>a.followers.has(u.id));
    if(type==='exit'){
      ch.cancel('shortcut-entry');
      log(['radio27-exit',t,id,[...a.followers]]);
      if(a.spokenAt!=null&&t-a.spokenAt<2.8)return;
        const speaker=accompanying.find(u=>u.id===a.speaker&&r.gaps[u.j]<58&&!road.locate(r.previous[u.j],u.heading))||
          ch.officer(accompanying.filter(u=>r.gaps[u.j]<58&&!road.locate(r.previous[u.j],u.heading)),['exit','exitFast'],'cut-exit')||
          accompanying.find(u=>u.id===a.speaker)||accompanying[0];
      if(speaker){
        const u=speaker,fast=r.speed>=39;
        const ids={D:[118],A:[38],B:[92],C:[121],E:[78]};
         if(fast){ids.C.push(96);ids.E.push(42);ids.B.push(94);ids.D.push(125)}
         if(fast&&rural&&r.speed>a.lastSpeed+2)ids.E.push(119);
         if(fast&&radio27Parts.backOnRoad)ids.A.push(...radio27Parts.backOnRoad);
        if(rural&&t-r.voxTraffic<.6)ids.A.push(120);
        const merged=()=>!road.locate(r.previous[u.j],u.heading)&&r.gaps[u.j]<58;
        if(a.spokenAt!=null&&a.speaker===u.id&&rural&&merged())ids.D.push(80);
        if(a.speaker===u.id&&r.gaps[u.j]<45){
          ids.A.push(111);ids.C.push(112);
          if(r.speed<a.entrySpeed*.6)ids.E.push(113);
        }
        offer('shortcut-exit',u,[],8,3.2,{ids:ids[ch.voice(u.j)],cooldown:9,dirt:rural,reported:a.speaker===u.id,
          entrySpeed:a.entrySpeed,exitSpeed:a.lastSpeed,test:v=>!v.returnEntry&&r.gaps[v.j]<105,
          wait:()=>!merged()});
      }else{
        const witness=ch.officer(patrol.filter(u=>r.gaps[u.j]<75&&(a.lost===u.id||a.high.get(u.id)>68)&&r.gaps[u.j]+15<(a.high.get(u.id)||0)&&
          (ch.voice(u.j)!=='A'||r.gaps[u.j]<=35)),['seeAgain'],'cut-visual');
        if(!witness)return;
        const ids={D:[127,104],A:[101],B:[82,102],C:[86,103],E:[90]};
        if(a.lost===witness.id){
          ids.D.push(88);ids.B.push(123);ids.A.push(84);ids.E.push(105);
        }
        if(r.gaps[witness.j]>35)ids.A=[];
        offer('shortcut-exit',witness,[],8,2,{ids:ids[ch.voice(witness.j)],cooldown:9,dirt:rural,reported:a.lost===witness.id,
          test:u=>!u.returnEntry&&r.gaps[u.j]<78,sent:()=>{r.lostVisual=false}});
      }
      return;
    }
    if(type==='entry'){
      visits++;a.high=new Map();a.entrySpeed=r.speed;
      log(['radio27-entry',t,id,style,a.path.length]);
    }
    a.lastSpeed=r.speed;
    for(const u of patrol)a.high.set(u.id,Math.max(a.high.get(u.id)||0,r.gaps[u.j]));
    if(hills?.includes(id)&&(report||gravelReport))return;
    // On the inspected route B46 runs through two residential fences. The
    // middle section is grass, while its entrance and exit are paved streets.
    if(radio27Parts.frontYard&&r.route===1061473582&&id==='B46'&&a.spokenAt==null){
      const e=patrol.find(u=>ch.voice(u.j)==='E'&&r.gaps[u.j]<155)||patrol.find(u=>u.j===2&&r.gaps[2]<155);
      if(e&&a.peak<165)return;
      if(e&&a.peak<=350&&a.peak>=165&&r.speed>12&&road.locate(pos,dir)?.path===a.path){
        a.yardAt=t;
        offer('shortcut-entry',e,['frontYard'],9,.85,{range:155,cooldown:10,
          test:u=>!u.returnEntry&&r.t-a.yardAt<.25&&a.peak<366,
          sent:()=>{a.spokenAt=r.t;a.speaker=e.id}});
        return;
      }
    }
    if(a.spokenAt!=null||t-a.start>4.5||r.speed<14)return;
    if(a.path.length-a.peak<r.speed*1.35)return;
    // Let the patrol reach the actual fork before assigning a role.
    const roles=['following'];
    if(rural)roles.push('dirtFollow','dirtTrack','ruralTurn');
    if(urban)roles.push('streetFollow');
    if(style==='alley'&&(id!=='B41'||a.peak>=154)&&(id!=='B43'||a.peak<398))roles.push('alleyFollow');
    if(r.speed>49)roles.push('fast');
    if(rural&&r.speed<a.entrySpeed*.65)roles.push('mistake');
    if(rural&&Math.abs(pos[1]-a.path.end[1])>25)roles.push('rough');
    const eligible=accompanying.filter(x=>r.gaps[x.j]<105);
    const u=ch.deck?ch.officer(eligible,roles,'cut-entry'):eligible[0];
    if(!u&&eligible.length)return;
    let keys=[],speaker=u;
    if(u){
      keys=['following'];
      if(rural)keys.push('dirtFollow');
      if(rural&&radio27Parts.dirtTrack&&r.speed>=a.entrySpeed*.65)keys.push('dirtTrack');
      if(rural&&radio27Parts.ruralTurn)keys.push('ruralTurn');
      if(urban)keys.push('streetFollow');
      // Vegas: broad access road first, walled service passage after the bend.
      // The reverse route starts on the confined side. NYC stays a side street.
      const alley=style==='alley'&&(id!=='B41'||a.peak>=154)&&(id!=='B43'||a.peak<398);
      if(alley)keys.push('alleyFollow');
      if(r.speed>49)keys.push('fast');
      if(rural&&r.speed<a.entrySpeed*.65)keys.push('mistake');
      if(rural&&Math.abs(pos[1]-a.path.end[1])>25)keys.push('rough');
      const has=keys.some(k=>radio27Parts[k].some(i=>voiceClips[i].who===ch.voice(u.j)));
      if(!has)return;
    }else{
      if(t-a.start<1.2)return;
      speaker=ch.officer(patrol.filter(x=>!a.followers.has(x.id)&&r.gaps[x.j]>68&&r.gaps[x.j]<165),
        urban?['lostCut','streetLost']:['lostCut'],'cut-lost');
      if(!speaker)return;
      keys=['lostCut'];
      if(urban)keys.push('streetLost');
    }
    if(followedLater()||a.offered&&t-a.offered<1.6)return;
    function followedLater(){
      if(!u||id!=='B41'||!['A','B','C'].includes(ch.voice(u.j)))return false;
      return a.peak<154&&t-a.start<3.6;
    }
    a.offered=t;
    const followed=!!u;
    offer('shortcut-entry',speaker,keys,9,2,{range:165,cooldown:10,
      test:s=>!s.returnEntry&&a.spokenAt==null&&a.followers.has(s.id)===followed&&(followed||r.gaps[s.j]>60),
      sent:()=>{
        a.spokenAt=r.t;a.speaker=speaker.id;
        if(!followed)a.lost=speaker.id;
      }});
  }
  return {tick};
}
if(typeof module!=='undefined')module.exports={makeShortcutRadio};

