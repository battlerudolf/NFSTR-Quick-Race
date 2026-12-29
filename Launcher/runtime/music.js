const qrMusic=__QR_MUSIC__;
'use strict';
function installMusic(config){
  const P=(p,i)=>p.add(i).readPointer(),U=(p,i)=>p.add(i).readU32();
  const licensed='_c4/Sound/Music/RaceMusic/MX_BasicRaceSongs_SongPatch';
  const results='_c4/Sound/Music/PostRaceFlow/MX_BasicPostRaceFlow_SongPatch';
  const START=230748069,STOP=2089401213,BODY=-1191796148,LOSE=2089020048;
  const postEvent=checked(0x5cbd10,'568bf18b4e7885c90f84810000008b01');
  const emit=new NativeFunction(postEvent,'void',['pointer','uint'],'thiscall');
  const choices=new Map(),roles=new Map(config.roles.map(t=>[t.name,t]));
  // Keep the entire sound registry so disabled cues are still recognised and muted.
  const pool=config.roles.filter(t=>config.enabled.includes(t.role));
  let race=null,playing=null,post=null,outcome=null,progress=0,bin=-1;
  function reset(){
    choices.clear();race=null;playing=null;post=null;outcome=null;
  }
  function grid(s){
    if(!choices.has(s.index)){
      const selected=config.force||(pool.length&&Math.random()*100<config.percent?
        pool[Math.floor(Math.random()*pool.length)].role:'Licensed');
      choices.set(s.index,typeof qrGuardReplay!=='undefined'&&s.index===0?'Licensed':selected);
    }
    race={key:s.key,choice:choices.get(s.index)};
    progress=0;bin=-1;playing=null;post=null;outcome=null;
    send(['music-choice',race.key,race.choice]);
  }
  function position(s,pct,place){
    if(!race||race.key!==s.key)return;
    if(s.phase===6&&s.sub===6&&Number.isFinite(pct)&&pct>=0&&pct<=100){
      // MP resets can move the car backwards. Don't rewind the arrangement.
      progress=Math.max(progress,pct/100);
      if(race.t0===undefined)race.t0=s.time;
      if(config.ramp)progress=Math.min(.91,.10+Math.max(0,s.time-race.t0)/25);
    }
    if(s.phase===7&&s.sub===7&&place>0&&place<=12)outcome=place;
  }
  function sound(data){
    const index=data.add(12).readU16();
    if(index>10||index>1&&index<6)return;
    const asset=P(data,80);
    if(asset.isNull())return;
    const n=P(asset,12);
    if(n.isNull()||n.readU8()!==95)return;
    const name=n.readUtf8String();
    if(index===1&&name===licensed)return 'Licensed';
    if(index===0&&name===results)return 'Post';
    const role=roles.get(name);
    if(role&&role.index===index)return role.role;
  }
  Interceptor.attach(checked(0x5d712d,'3de423a48b750cc64638015f5e5d5b59'),function(){
    if(!race)return;
    const {esi:entity,edi:data,eax}=this.context,id=eax.toInt32();
    if(U(entity,0)!==0x23f5b40)return;
    if(config.watchBurst&&data.add(12).readU16()===18&&[2088671869,1920007028].includes(id)){
      const patch=P(data,80);
      send(['burst-event',id,entity,entity.add(56).readU8(),patch.isNull()?null:P(patch,12).readUtf8String()]);
    }
    const role=sound(data);
    if(!role)return;
    if(role==='Post'){
      send(['music-post',id,outcome,entity.toString()]);
      if(id===START)post={entity,notified:false};
      if(id===STOP||id===-117303631)post=null;
      return;
    }
    if(id===START||id===BODY){
      const s=state(current());
      const chosen=s&&s.key===race.key&&s.phase===6?race.choice:'Licensed';
      if(role!==chosen){
        // This dispatch only: use SoundEntity's normal Disable branch.
        this.context.eax=ptr(0xf90216b1);
        return;
      }
      if(role!=='Licensed')entity.add(56).writeByteArray([1]);
      playing=entity;
      send(['music-start',role,id,s&&s.key,entity.toString()]);
    }
    if(id===STOP&&playing&&playing.equals(entity))send(['music-stop',role]);
  });
  Interceptor.attach(checked(0x5d71fb,'807c24130075418b4e348b018b5028ff'),function(){
    const {esi,ebx}=this.context;
    if(config.watchBurst&&[2088671869,1920007028].includes(U(ebx,4)))
      send(['burst-voice',U(ebx,4),esi,P(esi,52)]);
    if(playing&&playing.equals(esi))send(['music-voice',U(ebx,4)|0,P(esi,52).toString()]);
    if(!post||!post.entity.equals(esi))return;
    const voice=P(esi,52);
    if(voice.isNull())return;
    const event=U(ebx,4);
    if(event===LOSE)post.notified=true;
    send(['post-voice',event|0,voice.toString(),outcome]);
  });
  function failed(){
    if(!post||post.notified||!(outcome>1)||!race){send(['post-skip','state',!!post,outcome]);return;}
    const s=state(current());
    if(!s||s.phase!==7||s.sub!==7||s.key!==race.key)return;
    const entity=post.entity;
    if(U(entity,0)!==0x23f5b40||sound(P(entity,16))!=='Post')return;
    const voice=P(entity,52);
    if(voice.isNull()||entity.add(56).readU8()!==1){send(['post-skip','voice',voice.toString()]);return;}
    const fn=P(P(voice,0),0);
    if(!fn.equals(postEvent))return;
    post.notified=true;
    // Same one-argument thiscall as 005d71f9, using the existing post player.
    emit(voice,LOSE);
    send(['post-lose',s.key,outcome,fn.toString()]);
  }
  Interceptor.attach(checked(0x5d739e,'8b4f348b018b5008ffd283c3043b5c24'),function(){
    if(!race||!playing||race.choice==='Licensed'||!playing.equals(this.context.edi))return;
    const sp=this.context.esp;
    if(U(sp,0)!==293310644)return;
    const slot=sp.add(4),input=slot.readFloat();
    slot.writeFloat(progress);
    const band=Math.floor(progress*10);
    if(bin!==band){bin=band;send(['music-progress',race.key,input,slot.readFloat()]);}
  });
  Interceptor.attach(checked(0x5d7080,'568bf157c706405b3f028b3d68c08702'),function(){
    const e=this.context.ecx;
    if(playing&&playing.equals(e))playing=null;
    if(post&&post.entity.equals(e))post=null;
  });
  return {grid,reset,position,failed};
}

const scorePlayer=installMusic(qrMusic);
