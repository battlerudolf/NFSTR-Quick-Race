function installRefined(){
  const P=(p,i)=>p.add(i).readPointer(),U=(p,i)=>p.add(i).readU32(),F=(p,i)=>p.add(i).readFloat();
  const modes=new Map(),cameras=new Map(),seen=new Set(),gaps=[];
  let race=null,a=null,driving=false,lost=false,logged=false,choice=null,clock=-1;
  const lamps=makeRivalLights(P,U);
  const updateQuickBoard=installQuickBoard(()=>driving&&race&&a?race:null,U,P);
  const visibility=(function makeRivalVisibility(P,U){
  checked(0xea442c,'e8cfa407008b5c24388b4424342bd8c1');
  checked(0xea4461,'80be81050000000f84a20b0000807c24');
  checked(0xea5010,'85c074188b54243c2bd0c1fa0203d203');
  checked(0xf201c1,'c786e002000084d05402c786f8020000');
  checked(0xf20345,'889e80050000c6868105000001889e82');
  checked(0x8d089e,'c681810500000050e8b5d9c2ff83c404');
  checked(0x125d854,'3bc3741b8bc8e82157feff3bc3740705');
  const clientVehicle=new NativeFunction(checked(0x1242f80,'8b89bc4000008b018b5048ffe2cccccc'),
    'pointer',['pointer'],'thiscall');
  // Store identities only. Always get live pointers from a new actor snapshot.
  const slots=new Map();
  let reason=null,attempts=0,restores=0;
  function reset(){
    lamps.reset();slots.clear();reason=null;attempts=restores=0;
  }
  function bind(slot,count,c){
    if(reason||!Number.isInteger(slot)||slot<1||slot>count||(c.readU16()&0x30)!==0x20)return;
    const actor=c.sub(0x3c94),id=U(actor,8),addr=actor.toUInt32(),old=slots.get(slot);
    if(id&&(!old||old.id!==id||old.addr!==addr))slots.set(slot,{id,addr});
  }
  function change(row,car,restore){
    const actor=row.p;
    if(!row.id||row.id!==car.id||actor.toUInt32()!==car.addr||
       U(actor,8)!==car.id||(actor.add(0x3c94).readU16()&0x30)!==0x20||
       P(actor,0x40bc).isNull())return;
    const iface=clientVehicle(actor);
    if(iface.isNull()||U(iface,0)!==0x254d084)return;
    const view=iface.sub(0x2e0);
    if(U(view,0)!==0x254d220||restore&&car.owned!==view.toUInt32())return;
    const link=P(view,0x7c);
    if(link.isNull()||!P(link,8).equals(actor)||U(actor,8)!==car.id)return;
    const field=view.add(0x581),before=field.readU8();
    if(!restore&&before===0){car.skipped=true;return}
    if(before!==0&&before!==1)return;
    if(before!==+restore){
      field.writeByteArray([+restore]);
      if(field.readU8()!==+restore)return;
    }
    lamps.change(view,car,restore);
    car.owned=restore?0:view.toUInt32();
    return true;
  }
  function apply(key,count,why,retry){
    if(!reason&&!why)return;
    if(!reason)reason=why;
    if(!retry&&restores)return;
    const pass=retry?++restores:++attempts;
    if(pass>5)return;
    const pending=[...slots].filter(([,c])=>retry?c.owned:!c.owned&&!c.skipped);
    if(!pending.length&&pass>1)return;
    const world=qrActorSnapshot(P,U,384),changed=[],miss=[];
    for(const [slot,car] of pending){
      const row=world?.find(x=>x.id===car.id);
      try{
        if(row&&change(row,car,retry))changed.push([slot,car.id]);
        else miss.push(slot);
      }catch(e){
        if(!/access violation accessing/i.test(String(e)))throw e;
        miss.push(slot);
      }
    }
    if(pass===1||pass===5||changed.length)
      send([retry?'rivals-restore':'rivals-hide',key,reason,pass,count,slots.size,changed,miss]);
  }
  return {bind,apply,reset};
})(P,U);
  function reset(){
    visibility.reset();modes.clear();seen.clear();gaps.length=0;race=null;a=null;driving=lost=logged=false;choice=null;clock=-1;
  }
  const force=new NativeFunction(checked(0x12702e0,'f30f10442404568bf1c6861801000001'),'void',['pointer','float'],'thiscall');
  Interceptor.attach(checked(0x869915,'e8b6969d005ec20400cccc518b491051'),function(){
    if(race)send(['career-skill',this.context.ecx.add(0x3c94),F(this.context.esp,0)]);
  });
  Interceptor.attach(checked(0x1266ac5,'8d542440528bcee85fdf0000807c2458'),function(){
    if(!driving)return;
    const {esi:c,edi}=this.context,slot=modes.get(P(edi,16).toString());
    if(!slot||gaps[slot]===undefined)return;
    // The local driving reference (0x10) must never be boosted, even
    // if a malformed grid links it as an opponent.
    const flags=c.readU16();
    if((flags&0x30)!==0x20)return;
    if(race.limits||a.pursuit?.type==='Police')race.actors.set(c.sub(0x3c94).toString(),slot);
    if(!race.limits&&a.pursuit?.type==='Mob')race.actors.set(c.sub(0x3c94).toString(),slot);
    race.launch?.bind(slot,c);
    visibility.bind(slot,a.count,c);
    const skill=raceSkill(a,slot,gaps[slot],qrTuning);
    const enabled=c.add(0x118).readU8(),old=F(c,0x114);
    if(!enabled||Math.abs(old-skill)>.01)force(c,skill);
    if(!seen.has(slot)){
      seen.add(slot);
      send(['skill',slot,c,[flags,enabled,old,F(c,0x40)],skill,[316,320,324].map(i=>F(c,i))]);
      if(typeof qrDraws!=='undefined')send(['skill-readback',slot,c.add(0x118).readU8(),F(c,0x114)]);
    }
  });
  if(typeof spreadSpeed==='function'){
    const trace=typeof qrHeadTrace!=='undefined';
    const bench=trace&&typeof qrHeadBench!=='undefined';
    // PC 406667: after speed overrides, before scaling the route tangent.
    // Edit only the current AI command, not the car's shared tuning.
    Interceptor.attach(checked(0x125219b,'8b47144883f8030f873b080000ff2485'),function(){
      if(!driving||!race)return;
      const {esi:v,esp:p,edi}=this.context;
      if((a.pursuit?.type==='Mob'||a.pursuit?.type==='Police')&&qrMob.approach){
        const desired=F(p,24),limit=qrMob.approach(v,desired);
        if(limit!==desired&&Number.isFinite(limit)){p.add(24).writeFloat(limit);return}
      }
      if(U(edi,20)!==2)return;
      const slot=race.actors.get(v.toString()),rule=slot&&race.limits?.slots[slot-1];
      if(!rule)return;
      if(slot&&((v.add(0x3c94).readU16()&0x30)!==0x20||(!race.recurring&&slot>a.count-a.rivals)))return;
      const desired=F(p,24),base=F(v,0x390);
      const next=spreadSpeed(rule,desired,base);
      if(next!==desired&&Number.isFinite(next))p.add(24).writeFloat(next);
      const tag='spread-speed',id=slot,stamp=tag+id;
      const bucket=Math.floor(clock/(trace?2:25));
      if(race[stamp]===bucket)return;
      race[stamp]=bucket;
      const actual=Math.hypot(F(v,56),F(v,60),F(v,64));
      send([tag,id,clock,...[base,desired,F(p,24),actual].map(x=>+x.toFixed(2)),rule.done,bench]);
    });
    if(trace)Interceptor.attach(checked(0x12529e3,'8d9f48020000c7442420030000008b03'),function(){
      if(!driving||!race)return;
      const {esi:v,esp:p,edi}=this.context,slot=race.actors.get(v.toString());
      if(!slot||slot>2||U(edi,20)!==2)return;
      const id=slot,stamp='after'+id;
      if(race[stamp]===clock)return;
      race[stamp]=clock;
      send(['after-target',id,clock,F(p,24),Math.hypot(F(v,0x350),F(v,0x354),F(v,0x358))]);
    });
  }
  // Disabled priority overrides identify private, unwired camera nodes.
  Interceptor.attach(checked(0x11596e0,'56578b7c240c8b47248b48686a106a28'),function(args){
    const d=P(args[0],0xc0),i=d.add(12).readU16();
    if(F(d,20)===4000+i&&d.add(24).readU8()===0){
      const s=state(current());
      if(s&&s.phase===3)cameras.set(i,{mode:P(d,16),key:s.key});
    }
  });
  function cut(reg){
    if(!race||!choice||driving)return;
    const s=state(current());
    if(!s||s.phase!==6||s.sub!==5||race.key!==s.key)return;
    const c=this.context,p=c[reg],name=P(p,12);
    if(name.isNull())return;
    const v=name.readUtf8String().split('/').pop().toLowerCase();
    const i=['sprint_intro_l_medium1_mode','sprint_intro_l_intimate1_mode','sprint_intro_l_intimate2_mode'].indexOf(v);
    if(i<0)return;
    const next=P(choice[i],12).readUtf8String();
    if(!/\/(?:sprint|generic)_intro_\w+_mode$/i.test(next))return;
    c[reg]=choice[i];
    send(['cut',i,v,next]);
  }
  Interceptor.attach(checked(0x1154140,'52508d4e18e8c64f0200eb2a8b461480'),function(){cut.call(this,'edx')});
  Interceptor.attach(checked(0x115416d,'518d4e18e88a5202008d4c2418e8'),function(){cut.call(this,'ecx')});
  // Suppress the post-leader countdown while the human is still driving.
  Interceptor.attach(checked(0x13d6905,'f30f1087d00500000f57c90f2fc17633'),function(){
    if(!driving||!this.context.edi.equals(race.m))return;
    if(typeof qrMob!=='undefined'&&qrMob.end(race.key)&&!race.forced){
      race.forced=lost=true;race.m.add(0x5d0).writeFloat(.0001);
      send(['mob-result',race.key]);
    }else if(F(race.m,0x5d0)>0)race.m.add(0x5d0).writeFloat(0);
  });
  // Outro_Prefab_Online selects Win even for a human who finished second.
  // Select Fail for this dispatch only, before any victory shots start.
  Interceptor.attach(checked(0x43e048,'8b14900fb602b90515000085c074118b'),function(){
    if(!lost||!race)return;
    const {eax:events,ebx:selector,edx}=this.context;
    if(edx.toInt32()!==1||U(selector,0)!==0x23e1fc0)return;
    const data=P(selector,16);
    if(data.add(12).readU16()!==0||!P(data,20).equals(events)||events.isNull()||events.sub(4).readU32()!==2)return;
    if(P(events,0).readUtf8String()!=='Fail'||P(events,4).readUtf8String()!=='Win')return;
    const s=state(current());
    if(s&&s.key===race.key&&s.phase===7&&s.sub===7){
      this.context.edx=ptr(0);
      send(['outro-fail',race.key,s.time]);
    }
  });
  // Only the presentation comparison is remapped, never the CareerState.
  Interceptor.attach(checked(0x94835e,'535650e86a229e018bf083c40433db8b'),function(){
    if(!lost||![6,7].includes(this.context.eax.toInt32()))return;
    this.context.eax=ptr(10);
    if(!logged){
      logged=true;
      send(['loss-menu',race.key]);
      if(typeof qrMusic!=='undefined')scorePlayer.failed();
    }
  });
  let retry=null;
  checked(0x14040c7,'a1905c8e028bb0700500002bb06c050000');
  checked(0x14042b8,'5e5d5b5f83c430c20c00');
  Interceptor.attach(checked(0x1404109,'85f60f85a70100008d8f88000000e824'),function(){
    if(!lost||!logged||retry||!this.context.esi.isNull())return;
    const p=current(),s=state(p);
    if(!(function leaving(race,lost,logged,retry,s,ctx,current,manager){
  return !!(lost&&logged&&!retry&&race?.finished&&race.revealed&&s?.key===race.key&&
    s.phase===7&&s.sub===-1&&ctx.edi.equals(current)&&ctx.esi.isNull()&&
    race.m.equals(manager)&&!manager.isNull()&&manager.add(0x5ac).readPointer().isNull()&&
    manager.add(0x56c).readPointer().equals(manager.add(0x570).readPointer()));
})(race,lost,logged,retry,s,this.context,p,ptr(0x28e5c90).readPointer()))return;
    this.context.esi=ptr(1);
    if(!race.leaving){race.leaving=true;send(['quit-no-advance',race.key,s.time])}
  });
  Interceptor.attach(fade,{onEnter(args){
    if(!lost||retry)return;
    const params=args[0].readPointer().readPointer();
    if(!params.isNull()&&params.sub(4).readU32()===3&&P(params,8).readUtf8String()==='QR_LostRetry_v2'){
      retry={key:race.key,ticks:0};send(['lost-retry',race.key]);
    }
  }});
  function tick(s){
    driving=!!(race&&s&&s.key===race.key&&s.phase===6&&s.sub===6);
    if(!race||!s||race.key!==s.key||![6,7].includes(s.phase)){lost=false;retry=null;return;}
    const m=race.m;
    if(!ptr(0x28e5c90).readPointer().equals(m))return;
    if(race.finished&&s.sub===7)visibility.apply(race.key,a.count,null,!!retry);
    if(lost&&s.phase===7&&race.finished){
      if((retry||s.sub!==7)&&typeof qrMob!=='undefined')qrMob.endLoss?.(race.key);
      // The result banner issues its own fade-out before loss-menu. Reveal
      // OutOfRewinds only after that event or the world stays black.
      if(logged&&!race.revealed&&!retry&&typeof qrMob!=='undefined'&&qrMob.showLoss){
        race.revealed=true;
        qrMob.showLoss(race.key,!!(race.forcedLoss||race.forced));
      }
      if(s.time>2)current().add(0x1074).writeFloat(1);
      if(retry&&retry.key===s.key&&++retry.ticks===5){
        const p=current(),index=p.add(8);
        retry=null;lost=false;
        index.writeU32((s.index+s.count-1)%s.count);
        try{enter(p);}finally{if(p.equals(current())&&index.readU32()!==s.index)index.writeU32(s.index);}
        send(['loss-reload',s.key,state(p)]);
      }
      return;
    }
    if(!driving&&s.sub!==7)return;
    const base=P(m,0x56c);
    if(U(m,0x570)-base.toUInt32()!==(a.count+1)*4)return;
    const rows=Array.from({length:a.count+1},(_,i)=>P(base,i*4));
    if(rows.some((p,i)=>U(p,0)!==0x25b6df8||U(p,20)!==(i?1:0)))return;
    const player=rows[0],position=U(player,32);race.hudTime=s.time;race.hudCount=rows.length;if(driving)updateQuickBoard(race,rows);
    if(driving&&typeof qrMob!=='undefined')qrMob.trafficDrivers?.(race.key,race.actors);
    if(driving&&typeof qrMob!=='undefined'&&qrMob.progress)qrMob.progress(race.key,F(player,40),F(player,36));
    if(typeof qrMob!=='undefined'&&qrMob.failed(race.key))race.forcedLoss=true;
    if(driving&&race.forcedLoss)visibility.apply(race.key,a.count,'capture',false);
    if(typeof qrMusic!=='undefined')scorePlayer.position(s,F(player,36),race.forcedLoss?Math.max(2,position):position);
    if(driving)race.launch?.tick(s,rows,race.forcedLoss||race.finished);
    if(driving&&clock!==Math.floor(s.time*5)){
      race.started??=s.time;
      clock=Math.floor(s.time*5);
      // The first update still lists the human as first and bots at zero.
      // Wait for real route samples before committing the cinematic cop.
      if(a.pursuit?.type==='Police'&&typeof qrMob!=='undefined'&&qrMob.order&&
        (!race.recurring||rows.slice(1).every(p=>F(p,40)>0)||s.time-race.started>=1))
        qrMob.order(race.key,position,rows.slice(1).map((p,i)=>({slot:i+1,rank:U(p,32)})),race.actors);
      if(race.limits){
        const positions=rows.slice(1).map(p=>F(p,40));
        const human=F(player,40);
        if(typeof qrHeadBench!=='undefined'&&s.time-race.started>3.5&&s.time-race.started<4.2)positions[0]=human+40;
        for(const e of race.limits.update(s.time,human,positions))send([race.recurring?'gap-limit':'spread-release',race.key,...e]);
        if(clock%25===0)send(['spread-distance',race.key,s.time,Math.round(F(player,40)),positions.map(Math.round)]);
      }
      for(let i=1;i<rows.length;i++){
        const human=F(player,40),bot=F(rows[i],40);
        // The first sample after handoff still has zero progress for AI.
        const gap=bot>0&&human>0?human-bot:0;
        if(Number.isFinite(gap))gaps[i]=gap;
      }
    }
    if(s.sub===7&&!race.finished){
      race.finished=true;
      lost=!!race.forcedLoss||!!race.forced||position>1&&position<=rows.length;
      if(lost||position===1)visibility.apply(race.key,a.count,lost?'loss':'first',false);
      send(['finish-place',position,lost,rows.map(p=>[U(p,24),U(p,28),U(p,32),F(p,36)])]);
    }
  }
  return {reset,tick,mode:(d,slot)=>modes.set(d.toString(),slot),start(options,g){
    visibility.reset();a=options;race={m:g.m,key:g.s.key,actors:new Map()};race.launch=qrLaunchWatch.start(g,options.count);
    if(typeof timeAdvantage==='function'){
      race.recurring=true;
      race.limits=timeAdvantage(a.count);
    }else if(g.stage.limits?.some(Boolean)){
      race.limits=spreadAttempt(g.stage.limits);
      send(['spread-limit-plan',race.key,g.stage.limits.map(x=>x&&[x.start,x.cut])]);
    }
    const intro=g.stage.intro,refs=intro.ids.map(i=>cameras.get(i));
    choice=refs.every(x=>x&&x.key===race.key&&!x.mode.isNull())?refs.map(x=>x.mode):null;
    cameras.clear();
    send(['intro',race.key,intro.id,!!choice,modes.size]);
  }};
}

