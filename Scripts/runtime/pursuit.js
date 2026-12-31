function installMob(spec){
  if(spec.rampage!==1)throw Error('Rampage package missing');
  send(['rampage',8]);
  const exp=spec.experiment===1;
  const grace=exp?0:10;
  const ports=spec.ports,road=new Map();
  for(const [level,m] of Object.entries(spec.maps))for(const [key,slots] of Object.entries(m.starts))
    road.set(+key,{level,marks:m.marks,slots});
  const P=(p,i)=>p.add(i).readPointer(),U=(p,i)=>p.add(i).readU32(),idx=p=>p.add(12).readU16();
  const emit=new NativeFunction(checked(0x44bef0,'83ec0c8b442410568bf18b1689442408'),'void',['pointer','int'],'thiscall');
  const trigger=new NativeFunction(checked(0x127a990,'8b4424048b400483ec0c563d456548ce'),'void',['pointer','pointer'],'thiscall');
  const target=new NativeFunction(checked(0x1260130,'83ec4c568bf18b463c50e8d1b2feff83'),'pointer',['pointer'],'thiscall');
  const spawn=Memory.alloc(12);
  spawn.writePointer(ptr(0x23e1dcc));spawn.add(4).writeU32(230891742);spawn.add(8).writeU32(0);
  const remove=Memory.alloc(12);
  remove.writePointer(ptr(0x23e1dcc));remove.add(4).writeU32(0xce486545);remove.add(8).writeU32(0);
  const command=new NativeFunction(checked(0x12651a0,'51568bf1f64638010f843e0100008b44'),'void',['pointer','pointer'],'thiscall');
  function order(id){
    const p=Memory.alloc(12);p.writePointer(ptr(0x23e1dcc));p.add(4).writeU32(id);p.add(8).writeU32(0);
    return p;
  }
  const startPursuit=order(2075855017),endPursuit=order(0xc5d02726);
  const gasTest=spec.test==='drive'&&spec.fixture==='gas';
  const fixture=spec.test==='drive'&&(spec.fixture==='relay'||gasTest);
  const blockTest=spec.test==='drive'&&['block','block-gas'].includes(spec.fixture);
  const clientVT=j=>j>=5?0x2590798:0x2590408;
  const serverVT=j=>j>=5?0x2591220:0x25911d0;
  const allCars=Array.from({length:spec.police?13:7},(_,i)=>i);
  let options=null,plans=null,load=null,run=null,backdrop=null;
  let heldLoss=null;
  installPatrolPace(()=>run,U);
  const burst=typeof qrBurstData==='undefined'?null:makeMobAudio(qrBurstData);
  function shooters(probe=false){
    if(!run?.live||run.failure)return [];
    return run.clock.active.filter(a=>a?.firing&&run.relative?.[a.car]?.ok&&broadside(run.relative[a.car]))
      .concat((run.blocks?.guns()||[]).filter(a=>run.units[a.car]?.present&&(probe||a.open||run.t-a.sectorAt<3)&&mobAudible(run.relative?.[a.car])));
  }
  // The held native sector is checked every update, including when a
  // synchronous Start was not visible to the event observer. Match the
  // muzzle position to the closest live Cayenne, not the first requester.
  Interceptor.attach(checked(0x994650,'b0015f5e8be55dc35f32c05e8be55dc3'),function(){
    if(!run?.live||!run.armed||run.failure||!run.previous)return;
    const gate=this.context.edi,sp=this.context.esp;
    if(gate.add(32).readU8()!==1)return;
    const muzzle=[128,132,136].map(i=>sp.add(i).readFloat());
    let best=null,dist=4;
    for(const a of shooters(true)){
      const car=run.previous[a.car];if(!car)continue;
      const gap=Math.hypot(...car.map((x,j)=>x-muzzle[j]));
      if(gap<dist){dist=gap;best=a}
    }
    if(!best)return;
    if(!best.sectorAt||run.t-best.sectorAt>.15)
      send(['mob-channel',best.car,run.t,gate,+dist.toFixed(2),run.relative[best.car].x]);
    best.sectorAt=run.t;
    run.clock.fired(run,best);
    burst?.pulse(best.car,run.relative[best.car],run.t,'sector');
  });
  Interceptor.attach(checked(0xe54ba9,'837e380075358b4e048b515c85d27505'),function(){
    const guns=shooters();
    if(!guns.length)return;
    // At onset the first per-frame sector sample may still be pending.
    const open=guns.filter(a=>a.open||run.t-a.sectorAt<.1);
    if(guns.length===1||open.length===1){
      const a=open[0]||guns[0];
      run.clock.fired(run,a);
      burst?.pulse(a.car,run.relative[a.car],run.t,'fire');
    }
  });
  function submit(a){
    burst?.stop();
    backdrop=null;
    // Replay the first shooting choice from 204153539 in the lab only.
    options=a;
    const config=policing()?{...a,pursuit:{...a.pursuit,type:'Mob'}}:a;
    plans=makeMobPlan(config,['live','range','drive'].includes(spec.test)?2405879954:Date.now()>>>0);load=run=null;
  }
  function isProfile(s,index,d){
    const map=road.get(qrStages[s.session]?.[s.index]);
    if(index!==map?.marks.skill)return false;
    const row=[.4,1.5,-.7,1];
    return [1,2,3,4].every(n=>row.every((v,i)=>d.add(16*n+4*i).readFloat()===Math.fround(v)));
  }
  function policing(){return !!spec.police&&options?.pursuit?.type==='Police'}
  const police=spec.police?policeNative(spec.police,{P,U,order,stage,active:policing,debug:!!spec.copTest}):null;
  let policeFeedback;
  function stage(){
    if(!options||!policing()&&options.pursuit?.type!=='Mob')return null;
    const s=state(current());
    if(!s||s.session!==options.session||![3,6].includes(s.phase))return null;
    const key=qrStages[s.session][s.index],r=road.get(key);
    if(!r)return null;
    if(!load||load.key!==s.key){
      let plan=plans.stage(s.index,key);
      if(!plan)return null;
      if(exp)plan={...plan,experiment:true,difficulty:experimentLevel(plan.level)};
      if(policing())plan={...plan,count:0,police:true};
      load={key:s.key,route:key,plan,level:r.level,marks:{...r.marks},mat:r.slots[Math.max(0,options.count-1)],server:[],client:[],cars:[],boards:{client:[],server:[]}};
      if(policing()&&spec.patrol){
        load.bank={server:{},client:{},cars:{},indices:{}};
        for(const [k,i] of Object.entries(r.marks)){
          const m=/^([a-z]+)_(ctrl|car)(\d+)$/.exec(k);
          if(m)load.bank.indices[i]={slot:+m[3],type:m[1],kind:m[2]};
        }
      }
      const aligned=qrTunnelStarts[key]?.[options.count];
      const baseStart=rollingStart(load.mat,key);
      const size=plan.police?({Intense:4,Moderate:3,Low:2}[plan.level]||0):plan.count;
      const start=aligned?baseStart.map((row,j)=>j<size?aligned[j].slice():row):baseStart;
      if(aligned)load.parkedStart=baseStart[2];
      if(aligned)send(['tunnel-start',key,options.count]);
      if(start!==load.mat){
        load.mat=start;
        send(['rolling-grid',key,options.count,start.map(m=>m.slice(9))]);
      }
      send(['mob-stage',s.key,key,plan.code,plan.count,plan.difficulty]);
    }
    return load;
  }
  const valid=(item,vt,at=16)=>item&&!item.p.isNull()&&U(item.p,0)===vt&&P(item.p,at).equals(item.d)&&idx(item.d)===item.i;
  function out(j,code){
    if(code>=17030621&&code<=17030643&&run?.fleet){
      const owner=j;
      j=voxWire(run,j,code);
      if(j<0)return false;
      if(j!==owner)send(['vox-wire',run.t,owner,j,code]);
    }
    if(code===ports.hitTest&&run?.cinema.active){run.cinema.block();return false}
    const c=j===0&&run.bus&&((exp&&code>=17030690&&code<=17030736)||[ports.camera,ports.stop,ports.copStart,ports.copStop,ports.copScene,ports.copRed,ports.copBlue,ports.copClear].includes(code))?run.bus:run.client[j];
    if(!valid(c,clientVT(j)))return false;
    if(run?.fleet&&!voxReserve(run,j,code))return false;
    emit(c.p,code);return true;
  }
  function bind(side,addr,sig,vt){
    Interceptor.attach(checked(addr,sig),{onEnter(args){
      const l=stage();
      if(!l&&side==='client'&&options){
        const s=state(current());
        if(!s||s.phase!==3||s.session!==options.session)return;
        const d=args[1],i=idx(d);
        if(road.get(qrStages[s.session]?.[s.index])?.marks.ctrl0===i&&d.add(0x24).readU8()===1&&d.add(0x25).readU8()===1)
          this.menu={key:s.key,d,i};
      }
      if(!l)return;
      const d=side==='server'?P(args[0],0xc0):args[1],i=idx(d);
      const bank=l.bank?.indices[i];
      const j=bank?.kind==='ctrl'?bank.slot:allCars.findIndex(j=>l.marks['ctrl'+j]===i);
      if(j>=0&&d.add(0x24).readU8()===1&&d.add(0x25).readU8()===Number(j<3))this.hit={l,d,i,j};
    },onLeave(p){
      if(p.isNull())return;
      if(this.menu&&U(p,0)===vt&&P(p,16).equals(this.menu.d))
        backdrop={...this.menu,p:ptr(p.toUInt32())};
      if(!this.hit)return;
      const {l,d,i,j}=this.hit;
      if(U(p,0)!==vt||!P(p,16).equals(d))return;
      if(l.bank?.indices[i]){
        l.bank[side][i]={p:ptr(p.toUInt32()),d,i};return;
      }
      // Frida recycles the return-value wrapper as soon as onLeave returns.
      l[side][j]={p:ptr(p.toUInt32()),d,i};send(['mob-bind',side,j,i,p]);
      if(side==='client'&&j===0)backdrop={...l.client[j],key:l.key};
    }});
  }
  bind('server',0x126e5e0,'538b5c24088b43248b4868566a106a14',0x25911d0);
  bind('server',0x126e650,'538b5c24088b43248b4868566a106a14',0x2591220);
  bind('client',0x1266c00,'83ec30535556578b7c2444578bf1e81d',0x2590408);
  Interceptor.attach(checked(0x127cc90,'558bec83e4f083ec448b450c5356578b'),{onEnter(args){
    const l=stage();if(!l)return;
    const d=args[1],i=idx(d),bank=l.bank?.indices[i],j=bank?.kind==='car'?bank.slot:allCars.findIndex(j=>l.marks['car'+j]===i);
    if(j<0)return;
    const variant=P(d,0x54);
    const expected=bank?spec.patrol.vehicles[bank.type].variation:j>=7?spec.police.vehicle.variation:'trf_por_cay_08_mob_ai';
    if(variant.isNull()||!P(variant,12).readUtf8String().toLowerCase().endsWith('/'+expected))return;
    const m=l.mat[j]||l.parkedStart||l.mat[2];
    for(let k=0;k<12;k++)d.add(16+16*Math.floor(k/3)+4*(k%3)).writeFloat(m[k]);
    d.add(0x260).writeFloat(30);
    if(bank){l.bank.cars[i]={p:ptr(this.context.ecx.toUInt32()),d,i};return}
    l.cars[j]={p:ptr(this.context.ecx.toUInt32()),d,i};send(['mob-pose',j,i,m.slice(9)]);
  }});
  function indexOf(list,p){return list.findIndex(x=>x&&x.p.equals(p))}
  // The split hybrid has two independent waypoints. At activation select
  // a resident BrakeSlide for this invocation only. Never edit shared EBX.
  if(spec.police)Interceptor.attach(checked(0x1265be7,'8bce8954243ce88ea4ffff894424048d'),function(){
    const r=run;
    if(!r?.live||!r.plan.police||r.police?.live?.l.advance!=='split')return;
    const j=indexOf(r.client,this.context.esi),u=r.units[j];
    if((j!==11&&j!==12)||!u?.present||u.id===r.humanId||!u.slideAs||u.slideAs===j)return;
    const other=u.slideAs;
    if((other!==11&&other!==12)||!available(r,j)||!available(r,other))return;
    const original=P(r.client[j].d,40),wanted=P(r.client[other].d,40);
    if(!this.context.edx.equals(original)||wanted.isNull()||P(wanted,12).isNull())return;
    const label=P(wanted,12).readUtf8String().toLowerCase();
    if(label!=='_c4/ai/behaviors/b_brakeslide_'+(other===11?'left':'right')){
      send(['police-slide-mismatch',j,other,label]);return;
    }
    this.context.edx=wanted;
    send(['police-slide-hand',r.route,j,other,r.t]);
  });
  checked(0x1248ad0,'8b5424045685d276188b410883c1083b');
  function actors(r){
    const rows=qrActorSnapshot(P,U,384);
    if(!rows)return null;
    const world=rows.map(a=>a.pos),ids=rows.map(a=>a.id);
    if(exp)for(const a of rows){
      try{
        if(U(a.p,8)!==a.id)return null;
        a.pos.fx=a.p.add(80).readFloat();a.pos.fz=a.p.add(88).readFloat();
      }catch(_){return null}
    }
    if(fixture&&r.t>=(r.snapshot||0)){
      r.snapshot=r.t+2;
      send(['relay-list',r.t,world.length,ids.slice(0,20),r.humanId,r.units.map(u=>u.id),world.slice(0,2)]);
    }
    if(!ids.includes(r.humanId)||world.length<options.count+1||
       r.units.some(u=>u.present&&!(exp&&u.dead)&&!ids.includes(u.id)))return null;
    r.actorIds=ids;r.actorRows=rows;
    return world;
  }
  Interceptor.attach(checked(0x990df3,'3d71291ac20f85ab0000008d4ee0e81a'),function(){
    if(run&&this.context.eax.toUInt32()===0xc21a2971){run.look=true;send(['relay-look',true,run.t])}
  });
  Interceptor.attach(checked(0x990e53,'3de930943674183d561b2c5f75486814'),function(){
    if(run&&this.context.eax.toUInt32()===0x369430e9){run.look=false;run.guard=Math.max(run.guard,run.t+1);send(['relay-look',false,run.t])}
  });
  Interceptor.attach(checked(0x1177630,'83ec14538b5c241c578bf985db750a5f'),{onEnter(args){
    if(!run||args[0].isNull())return;
    const name=P(args[0],12);
    if(!name.isNull()&&/lookback|takeout|takedown|deathstate|crash|rewind/i.test(name.readUtf8String())){
      const label=name.readUtf8String();
      if(/lookback/i.test(label))this.view=run;
      else {this.race=run;this.shot=label;this.stackHas=cameraStack(this.context.ecx)}
      if(exp)run.postGuard=Math.max(run.postGuard||0,run.t+(/lookback/i.test(label)?1:/takeout|takedown/i.test(label)?2.5:5));
      run.guard=Math.max(run.guard,run.t+(/lookback/i.test(label)?1:5));
      send(['relay-camera-block',label,run.t]);
    }
  },onLeave(p){
    if(this.race&&this.race===run)run.cinema.push(this.shot,p.toUInt32(),this.stackHas);
    if(this.view&&this.view===run&&!p.isNull())run.lookModes.add(p.toUInt32());
  }});
  Interceptor.attach(checked(0x1178770,'56578b7c240c8bf185ff0f84b4000000'),function(args){
    run?.cinema.pop(args[0].toUInt32());
    if(run?.lookModes.delete(args[0].toUInt32()))run.guard=Math.max(run.guard,run.t+1);
  });
  Interceptor.attach(checked(0x125d844,'8b0da4c972023bcb742550e87cb2feff'),function(){
    if(!run?.live)return;
    const id=U(this.context.edi,40),u=run.units.find(x=>x.id===id);
    if(u&&!u.dead&&!u.waiting){
      u.dead=true;run.guard=run.t+7;u.deathAt=run.t;
      if(exp)experimentDeath(run,u);
      if(exp&&run.fleet)(function radioTotaled(r,u,id){
  if(!r.live||!r.fleet||r.failure||!u.dead||!id||id===r.humanId||u.id!==id||
    r.units[u.j]!==u||!(u.j<5||u.j>=7&&u.j<=12)||u.waiting||u.request||u.transfer||
    !(r.gaps?.[u.j]<160)||r.t<(r.nextDown||0)||u.radioDeath===id)return;
  u.radioDeath=id;
  const b=r.units[3];
  const witness=(r.nextDown||u.j>=7)&&!r.witnessUsed&&b&&b!==u&&b.present&&!b.dead&&
    !b.cinematic&&!b.request&&!b.waiting&&!b.hold&&!b.transfer&&b.id&&b.id!==id&&
    r.gaps[3]+r.gaps[u.j]<90?b.id:null;
  r.down={u,id,at:r.t,gap:r.gaps[u.j],witness};
})(run,u,id);
      if(u.j<5||run.fleet)relayCredit(run.units.slice(0,run.fleet?13:5),run.totals);
      send(['relay-totaled',u.j,id,run.t]);
    }
  });
  Interceptor.attach(checked(0x876915,'807a2c007409ff81b4280000c20400ff'),function(){
    if(!run?.live)return;
    run.guard=run.t+7;
    if(U(this.context.edx,40)===run.humanId){
      run.totals.push(run.t);
      relayCredit(run.units.slice(0,run.fleet?13:5),run.totals);
    }
    send(['relay-total-message',U(this.context.edx,40),this.context.edx.add(44).readU8(),run.t]);
  });
  Interceptor.attach(checked(0x127eb4e,'8b4424188b40184883f8070f874d0100'),function(){
    if(!run)return;
    const j=indexOf(run.cars,this.context.ebx);if(j<0)return;
    const u=run.units[j],sp=this.context.esp;
    if(u.request){
      const {m,speed}=u.request;
      for(let k=0;k<12;k++)sp.add(48+16*Math.floor(k/3)+4*(k%3)).writeFloat(m[k]);
      for(let k=0;k<3;k++)sp.add(32+k*4).writeFloat(m[k+6]*speed);
    }
    if(fixture||u.request)send(['relay-native',j,run.t,[96,100,104,32,36,40].map(k=>sp.add(k).readFloat())]);
  });
  function available(r,j){
    return valid(r.server[j],serverVT(j))&&valid(r.client[j],clientVT(j))&&valid(r.cars[j],0x25918f0,20);
  }
  const relayApi={P,U,available};
  const liveRelay=spec.liveRelay?makeLiveRelay(relayApi):null;
  const traction=makeTraction(relayApi);
  const replacement=liveRelay&&!exp?null:makeRelayReplacement({retire,out,ports,deploy});
  // Both the seek command and the arrival test read the spatial transform.
  // Give only our four waypoint instances a private destination for those
  // reads. No changes to the level transform or to the story waypoints.
  const pointBuffers=allCars.map(()=>Memory.alloc(64));
  function waypoint(p){
    if(!run?.live||U(p,0)!==0x258f0f0)return;
    const d=P(p,20),i=idx(d);
    return run.units.find(u=>u.goal&&run.marks['wp'+u.j]===i);
  }
  Interceptor.attach(checked(0x124dd4e,'f30f104130f30f104934f30f105138f3'),function(){
    const u=waypoint(this.context.esi);
    if(!u||!u.present||!u.actor.equals(this.context.eax))return;
    this.context.ecx=pointBuffers[u.j];
    u.seeking=true;
    send(['mob-seek',u.j,run.t,u.arc,u.goal[0],relayXYZ(u.goal)]);
  });
  Interceptor.attach(checked(0x124ddff,'f30f104030f30f1048388b56140f5ac0'),function(){
    const u=waypoint(this.context.esi);
    if(u?.seeking){
      this.context.eax=pointBuffers[u.j];
      if(spec.test&&!u.checkedGoal){send(['mob-seek-test',u.j,run.t]);u.checkedGoal=true}
    }else if(spec.test&&run?.live&&!run.unknownPoint){
      const p=this.context.esi;
      send(['point-info',p,U(p,0),idx(P(p,20)),U(p,68)]);
      run.unknownPoint=true;
    }
  });
  function seek(u,row){
    if(!row||!u.present||!available(run,u.j))return;
    u.goal=row;u.seeking=false;
    relayXYZ(row).forEach((v,i)=>pointBuffers[u.j].add(48+4*i).writeFloat(v));
    if(!out(u.j,ports.seek))return;
    // Synchronous dispatch may complete the native copy without entering
    // the observer. Check the actor, waypoint speed and donor destination
    // before replacing only the three per-actor goal coordinates.
    const v=u.actor;
    if(U(v,8)!==u.id||u.id===run.humanId)return;
    const pos=[0,4,8].map(i=>v.add(0x3aa0+i).readFloat()),speed=v.add(0x3de0).readFloat();
    const original=u.j===6||u.j===12?[380.452,73.667,430.415]:[375.709,73.999,413.395];
    const expected=u.j===6?70*.44703:u.j>=5?60*.44703:relayTemplates.advance.speed();
    if(spec.test&&(!u.logged||run.t>=u.logged)){
      send(['point-copy',u.j,run.t,pos,speed,u.seeking]);u.logged=run.t+2;
    }
    if(Math.abs(speed-expected)<.01&&relayDistance(pos,original)<.02){
      relayXYZ(row).forEach((x,i)=>v.add(0x3aa0+4*i).writeFloat(x));
      u.seeking=true;
      send(['mob-seek-copy',u.j,run.t,u.arc,row[0],relayXYZ(row)]);
    }
    if(u.seeking&&u.j===6&&Math.abs(speed-expected)<.01)v.add(0x3de0).writeFloat(60*.44703);
    if(u.seeking&&u.patrolSpeed&&u.j>=11&&run.cars[u.j].type==='gtr'&&Math.abs(speed-expected)<.01){
      const mph=(u.slideAs||u.j)===11?(u.patrolSpeed==='turn'?76:70):(u.patrolSpeed==='turn'?62:65);
      v.add(0x3de0).writeFloat(mph*.44703);
      if(Math.abs(v.add(0x3de0).readFloat()-mph*.44703)<.01)
        send(['patrol-speed',run.route,u.trialId,u.j,mph]);
    }
    if(u.hold&&u.seeking&&u.cruise&&Math.abs(speed-expected)<.01)
      v.add(0x3de0).writeFloat(u.cruise);
  }
  function advance(u,paths){
    const guide=relayGuide(paths,u.path,u.arc,u.lateral);
    if(!guide)return;
    const {goal,speed}=guide;
    u.cruise=speed;
    if(!u.seeking||goal[0]!==u.goal[0]&&u.goal[0]-u.arc<Math.max(30,speed*1.6))
      seek(u,goal);
  }
  function cancel(u){
    if(u.seeking)out(u.j,ports.cancel);
    u.seeking=false;u.goal=null;
  }
  function retire(r,j){
    command(r.client[j].p,remove);
    trigger(r.server[j].p,remove);
  }
  function deploy(r,u,row,speed,why){
    if(!available(r,u.j)||!Number.isFinite(speed)||speed<0||speed>relayTemplates.recall.speed(145)||u.dead||u.present)return false;
    const car=r.cars[u.j],m=relayPose(row);
    for(let k=0;k<12;k++)car.d.add(16+16*Math.floor(k/3)+4*(k%3)).writeFloat(m[k]);
    car.d.add(0x250).writeFloat(0);car.d.add(0x254).writeFloat(0);
    car.d.add(0x258).writeFloat(speed/.44703);car.d.add(0x260).writeFloat(speed/.44703);
    u.request={m,speed,why,at:r.t,arc:row[0]};u.safeUntil=Infinity;car.seen=false;
    trigger(r.server[u.j].p,spawn);
    send(['relay-spawn',why,u.j,r.t,row.slice(0,5),speed]);
    return true;
  }
  const rescue=makeRescue({P,U,available,actors,liveRelay,relayApi,cancel,command,startPursuit,out,ports,retire});
  function dispatch(r,pos,heading,speed,velocities){
    if((exp||!r.fleet)&&r.plan.level==='Low'||r.failure||r.t<(r.dispatchAt||0))return;
    r.dispatchAt=r.t+.2;
    const lab=fixture&&r.route===1029048163;
    const player=r.progress;
    if(!player)return;
    const paths=qrRelayRoads[r.route];
    const routeLength=player.pct>=5?Math.min(paths[0][paths[0].length-1][0],100*player.m/player.pct):paths[0][paths[0].length-1][0];
    const wave=!r.sent&&(!r.fleet||r.t>=grace)&&(lab?r.t>=.2:relayAllowed(r.plan,player.pct,r.units,routeLength));
    const here=relayProject(paths,pos,heading,player.m,Math.max(400,player.m*.25));
    if(!blockTest&&rescue(r,here,pos,speed,paths))return;
    const side=r.blockPaths?.shortcut;
    if(side){
      const junction=shortcutProject(r.blockPaths,here,pos,heading,player.m);
      if(junction&&r.blocks?.update(r,pos,junction,speed,player)||blockTest)return;
    }
    if(!here)return;
    const {plan,t}=r,units=r.units.slice(0,5);
    if(blockTest&&t>=(r.navAt||0)){
      r.navAt=t+.5;send(['relay-nav',t,player,here.arc,here.path]);
    }
    if(!side&&r.blocks?.update(r,pos,here,speed,player)||blockTest)return;
    for(const u of units)if(u.hold&&!u.dead&&u.present&&available(r,u.j)){
      const gap=r.gaps[u.j];
      const moving=relayProject(paths,r.previous[u.j],u.heading,u.arc,180)||
        relayProject(paths,r.previous[u.j],[],u.arc,65);
      if(moving){
        u.arc=moving.arc;u.path=moving.path;
        const p=r.previous[u.j],a=moving.row;
        u.lateral=(p[0]-a[2])*a[7]-(p[2]-a[4])*a[5];
      }
      const probe=lab&&!gasTest&&t>=5+(u.j-3);
      if(probe||moving&&relayEngage(u.arc-here.arc,gap,r.relative[u.j],speed)){
        cancel(u);
        command(r.client[u.j].p,startPursuit);
        out(u.j,ports.rest);
        u.hold=false;u.safeUntil=t;
        r.opening.add(u.j);
        send(['relay-engage',u.j,t,gap,u.safeUntil,here.arc-u.arc,r.relative[u.j]?.z,relayLead(speed),probe]);
      }else if(moving)advance(u,paths);
    }
    for(const u of units){
      u.recall=false;
      const j=u.j;
      if(!u.present||u.dead||u.hold||u.waiting||u.request||u.cinematic)continue;
      const gap=r.gaps[j];
      if(!Number.isFinite(gap))continue;
      const old=relayProject(paths,r.previous[j],[],here.arc,gap<100?180:Infinity);
      u.behind=relayBehind(u,here,r.previous[j],old,gap);
      if(!old&&gap>200&&t>=(u.offLog||0)){
        send(['relay-off-path',j,t,u.id,here.arc,u.behind,u.anchor?.arc,gap]);u.offLog=t+5;
      }
      if(r.clock.active[j]||gap<=relayTemplates.recall.clear)continue;
      u.recall=relayLost(u,t,u.behind,r.gaps[j]);
    }
    if(!lab&&!wave&&!units.some(u=>u.waiting||u.recall||exp&&respawnReady(plan,u,here.arc)))return;
    if(!Number.isFinite(speed)||speed>145||relayBlocked(r))return;
    const world=actors(r);
    if(!world)return;
    if(lab&&t>=(r.navAt||0)){
      r.navAt=t+2;send(['relay-nav',t,player,here.arc,here.path,world.length]);
    }
    if(exp)for(const u of units){
      if(u.dead&&rescue.cleared(r,u)&&experimentRespawn(r,u,here,pos,world,speed,{available,U,replacement,finishAttack,cancel}))return;
    }
    if(wave){
      const maxArc=lab?Infinity:here.arc+(70-player.pct)*player.m/player.pct;
      const pair=relayPick(paths,here,pos,world,plan.pattern,true,lab,maxArc);
        const first=r.fleet?r.fleet.count:3;
        if(pair&&units.slice(first).every(u=>available(r,u.j)&&!u.present)){
        r.sent=true;
        send(['relay-wave',t,player.pct,here.arc,pair.path,plan.pattern,units.map(u=>!!u.byPlayer)]);
        for(const [i,row] of pair.points.slice(0,5-first).entries()){
          units[i+first].path=pair.path;
          units[i+first].lateral=(pos[0]-here.row[2])*here.row[7]-(pos[2]-here.row[4])*here.row[5];
          deploy(r,units[i+first],row,relayTemplates.advance.speed(),'wave');
        }
        return;
      }
    }
    for(const u of units){
      const j=u.j;
      if(u.dead||u.cinematic)continue;
      if(!exp&&replacement&&u.waiting){
        if(u.present||r.actorIds.includes(u.id)||t-u.waiting<.3)continue;
        replacement.replace(r,u,()=>relayPick(paths,here,pos,world,plan.pattern+j,false,lab),relayTemplates.recall.speed(speed));
        return;
      }
      if(!u.present||r.clock.active[j]||!r.previous[j]||u.hold||u.request)continue;
      const q=r.relative[j],gap=r.gaps[j];
      if(!(u.recall||lab&&!gasTest&&t>=8&&j===0&&!r.probe)||!q||!available(r,j))continue;
      const to=relayPick(paths,here,pos,world,plan.pattern+j,false,lab);
      if(!to||(!lab||gasTest)&&relayDistance(pos,relayXYZ(to.points[0]))+25>=gap)continue;
      if(liveRelay){
        if(liveRelay.move(r,u,to.points[0],relayTemplates.recall.speed(speed))){r.probe=true;return}
        continue;
      }
      replacement.remove(r,u,gap,here,to.points[0],velocities[j]);
      return;
    }
  }
  if(spec.test==='drive')Interceptor.attach(checked(0x127db3f,'0f57c08b4f70f30f11442418f30f1005'),function(){
    if(!run?.live||run.slotsRead)return;
    const group=this.context.edi;
    const car=run.client.find(c=>valid(c,0x2590408)&&P(c.p,68).equals(group));
    if(!car)return;
    const rows=P(group,0x1fc),count=(U(group,0x200)-rows.toUInt32())/24;
    if(rows.isNull()||count<3||count>32)return;
    run.slotsRead=true;
    send(['mob-slots',U(group,0x1f8),count,[0,1,2].map(i=>{
      const p=rows.add(i*24);
      return [p.add(8).readFloat(),p.add(12).readFloat(),U(p,20)];
    })]);
  });
  Interceptor.attach(checked(0x1275650,'568bf1e808f5070084c0744883a6bc0e'),function(){
    if(!run)return;
    const j=indexOf(run.cars,this.context.ecx);if(j>=0)send(['mob-car-spawn',j,run.t]);
  });
  Interceptor.attach(checked(0x12f8060,'558bec83e4f083ec7856578bf98b7710'),{onEnter(args){
    if(!run)return;
    const j=indexOf(run.cars,this.context.ecx);
    if(j>=0&&!run.cars[j].seen){this.car=run.cars[j];this.j=j;this.buf=args[0]}
  },onLeave(){
    if(!this.car)return;
    this.car.seen=true;send(['mob-world',this.j,[48,52,56].map(i=>this.buf.add(i).readFloat())]);
  }});
  function finishAttack(car,reason,hold=false){
    const a=run.clock.rest(car,reason,run);if(!a)return;
    burst?.stop(car);
    if(a.firing)out(a.car,ports.cease);
    if(!hold)out(a.car,ports.rest);

    send(['mob-rest',reason,a.turn,a.pulses||0,a.hits||0,run.t,car]);
  }
  // Sample the exact two position sources used by the stock pursuit radius test.
  // Count slow time only while a live member of this race is within 30 m.
  function observe(){
    const r=run;
    if(r.sample!==undefined&&r.t-r.sample<(r.armed ? .03 : .095))return;
    const dt=r.t-(r.sample??r.t);r.sample=r.t;
    const xyz=p=>[44,48,52].map(i=>p.add(i).readFloat());
    const distance=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
    const gaps=r.gaps=Array(allCars.length).fill(Infinity);
    const relative=[];
    const c=r.client.find(car=>valid(car,0x2590408));
    if(!c){r.slow=0;r.last=null;return;}
    const human=target(c.p);
    if(human.isNull()){r.slow=0;r.last=null;return}
    const pos=xyz(human),speed=dt&&r.last?distance(pos,r.last)/dt:Infinity;
    r.humanId=U(human,8);
    r.speed=Math.hypot(...[56,60,64].map(k=>human.add(k).readFloat()));
    const heading=p=>[p.add(80).readFloat(),p.add(88).readFloat()];
    const forward=heading(human);
    r.last=pos;
    const kmh=v=>Number.isFinite(v)&&v>=0&&v<160?Math.round(v*3.6):null;
    const velocities=Array(allCars.length).fill(null),positions=[];
    for(const i of allCars){
      if(r.fleet?i===5||i===6:(i>=7)!==!!r.plan.police)continue;
      const u=r.units[i];u.present=false;
      const car=r.client[i];
      if(!valid(car,clientVT(i)))continue;
      const first=P(car.p,72);
      if(first.isNull()||U(car.p,76)-first.toUInt32()!==4)continue;
      const member=P(first,0);
      if(member.isNull()||(U(member,0)&11)!==3)continue;
      const v=P(member,36);
      if(v.isNull())continue;
      const p=xyz(v),d=distance(pos,p);
      if(!Number.isFinite(d)||d>100000)continue;
      gaps[i]=d;positions[i]=p;
      const axis=heading(v);
      u.present=true;u.id=U(v,8);u.heading=axis;u.actor=v;launchAnchor(r,u,p);
      if(exp&&i<5)experimentHealth(r,u,relayApi);
      if(exp&&r.fleet&&i<5&&u.id!==r.humanId){
        if(i===r.fleet.cinema)followSample(r,u,P,U,target);

      }
      if(u.transfer){
        const move=u.transfer;
        liveRelay.observe(r,u,p);
        if(!u.transfer&&u.anchor?.id===move.id&&u.anchor.arc===move.arc)
          returnEntry(r,u,move.speed,'live');
      }
      if(r.fleet&&i===3&&i<r.plan.count&&!u.started){
        u.started=true;command(car.p,startPursuit);out(i,ports.rest);
      }
      if(u.request){
        const req=u.request;
        // Avoid/Break ends roadblock mode. Restore it only on delivery of a
        // fresh Ford to a previously cleared, still-bound private controller.
        const old=r.spentRoad?.get(i);
        if(req.why==='police'&&old&&old.controller===car.p.toUInt32()&&
           u.id&&old.id!==u.id&&u.id!==r.humanId&&available(r,i)){
          const flags=U(car.p,56);
          if(flags&1){
            car.p.add(56).writeU32((flags&~0x180)|8);
            send(['police-reset',i,old.id,u.id,flags,U(car.p,56)]);
          }
          r.spentRoad.delete(i);
        }
        send(['relay-arrived',req.why,i,r.t,u.id,p,distance(p,req.m.slice(9)),req.speed]);
        u.hold=req.why==='wave';if(u.hold&&r.fleet){u.coverAt=r.t;u.coverId=u.id}u.arc=req.arc;u.anchor={arc:req.arc,pos:p,id:u.id};
        u.safeUntil=u.hold||i>=5?Infinity:r.t;u.request=null;u.first=r.t;
        if(i>=7&&(i<=10||i<=12&&req.why==='police'&&u.parked))commandPoliceStart(r,i);
        else if(i>=5)seek(u,u.destination);
        else if(u.hold)advance(u,qrRelayRoads[r.route]);
        else{
          if(exp&&u.reborn){
            if(i===r.fleet?.cinema){
              car.p.add(60).writeU32(r.humanId);
              u.target=r.humanId;u.slot=0;
              u.rebind=r.humanId;u.followAt=r.t+.1;
            }
            r.clock.reset(u,'respawn',r.t);
             if(req.why==='return')returnEntry(r,u,req.speed,'respawn');
            send(['chase-reborn',i,u.reborn,u.id,r.humanId,U(car.p,60)]);
            delete u.reborn;
          }
          command(car.p,startPursuit);out(i,ports.rest);
          send(['relay-resume',i,r.t,U(car.p,56),u.safeUntil]);
        }
      }
      relative[i]=mobRelative(pos,forward,p,axis);
      if(!relative[i])gaps[i]=Infinity;
      if(spec.test&&!r.handoff)send(['mob-axes',i,forward,axis,relative[i]]);
      if(dt>0&&dt<.35&&r.previous?.[i])velocities[i]=kmh(distance(p,r.previous[i])/dt);
      if(u.first!==undefined&&r.t-u.first>.09&&velocities[i]!==null){
        send(['relay-velocity',i,r.t,velocities[i],u.safeUntil]);delete u.first;
      }
      if(!r.handoff)send(['mob-location',i,pos,p,d]);
    }
    if(gaps.some(Number.isFinite))r.handoff=true;
    r.previous=positions;r.relative=relative;for(const u of r.units)if(u.returnEntry)checkReturn(r,u);
    passSurvey(r,forward,P,U);
    traction(r,dt);
    r.blocks?.fire(r,dt);
    trafficUpdate(r,P,U);
    if(r.plan.police){
      if(r.fleet&&!r.failure){
        r.radioLocal=!!r.humanId&&(human.add(0x3c94).readU16()&0x30)===0x10;
        radioMotion(r,pos,forward);
        patrolTick(r,pos,forward);
        if(r.t>=grace)dispatch(r,pos,forward,r.speed,velocities);
      }
      if(!r.failure)r.police?.update(r,pos,forward,r.speed);
      return;
    }
    if(!r.failure)dispatch(r,pos,forward,speed,velocities);
    if(r.t>=(r.measureAt||0)&&!r.failure&&r.t<1800){
      r.measureAt=r.t+1;
      send(['mob-kmh',+r.t.toFixed(2),kmh(speed),velocities,gaps.map(v=>Number.isFinite(v)?Math.round(v):null)]);
      send(['mob-flanks',+r.t.toFixed(2),gaps.map((_,i)=>{
        const q=r.relative[i],a=r.clock.active[i];
        return q?[+q.x.toFixed(1),+q.z.toFixed(1),+q.dot.toFixed(2),a?.slot??-1,!!a?.firing]:null;
      })]);
    }
    if(r.cinema.active||r.t-dt<grace||r.failure||dt<=0||dt>.35||!(speed<(exp?experimentBustSpeed(r.plan):20*.44703))||!gaps.some((d,j)=>d<30&&!r.units[j].dead&&r.t>=r.units[j].safeUntil)){
      r.slow=0;return;
    }
    r.slow=(r.slow||0)+dt;
    if(!fixture&&!blockTest&&!['shot','range'].includes(spec.test)&&r.slow>=[0,6,4.5,3.5,3][r.plan.difficulty])fail('caught-range');
  }
  function fail(why){
    if(run?.cinema.active){
      if(why==='shot')run.reopenDamage=true;
      send(['cinema-denied',run.t,why]);return;
    }
    if(!run||!run.live||run.failure||spec.test==='pace')return;
    const s=state(current());
    if(!s||s.phase!==6||s.sub!==6||s.key!==run.key)return;
    run.failure=why;send(['mob-failure',why,run.key,run.t]);
  }
  Interceptor.attach(checked(0x12651a0,'51568bf1f64638010f843e0100008b44'),function(args){
    if(!run)return;
    const j=run.bus?.p.equals(this.context.ecx)?0:indexOf(run.client,this.context.ecx);
    if(j<0)return;
    const e=U(args[0],4);
    if(e===ports.arrived){
      const u=run.units[j];u.seeking=false;
      send(['mob-at-point',j,run.t,u.goal?.[0]]);
      if(j>=5)u.slide=run.t;
      return;
    }
    if(e===ports.sceneDone&&run.failure){
      run.doneAt=run.t;send(['mob-scene-done',run.failure,run.t]);return;
    }
    if(run.fleet&&(e===ports.spoken||(e>=17030668&&e<=17030679)||
        (e>=17032500&&e<17032500+voiceClips.length)))voxRelease(run,j,e,ports.spoken);
    if(run.fleet&&e>=17032500&&e<17032500+voiceClips.length){
      radio27.receipt(run,j,e-17032500);return;
    }
    if(run.fleet&&e>=17030668&&e<=17030679){
      const owner=run.radioReply?.j;
      const from=owner!=null&&voxWire(run,owner,e-40)===j?owner:j;
      radioReceipt(run,from,e);send(['police-spoken',from,run.t,e]);return
    }
    if(e===ports.spoken&&run.fleet&&run.voxHorn?.j===j){
      const horn=run.voxHorn;
      if(run.t>=horn.at+.12&&run.radioGuard===horn.until)
        run.radioGuard=Math.min(horn.until,Math.max(horn.at+2.35,run.t+.51));
      run.voxHorn=null;
    }
    if(e===ports.spoken&&(j>=7||run.fleet)){send(['police-spoken',j,run.t]);return}
    if(e===ports.dead||e===ports.busted){
      // The local timer excludes wrecks and cops chasing someone else.
      if(exp&&e===ports.busted){send(['chase-native-busted',run.t]);return}
      if(run.plan.police){if(e===ports.busted&&run.police?.capturing())fail('arrest');return}
      if(e===ports.dead||run.gaps?.some((d,k)=>d<30&&!run.units[k].dead&&run.t>=run.units[k].safeUntil))
        fail(e===ports.dead?'shot':'caught');
      return;
    }
    if(e===ports.ready||e===2075855017)send(['mob-ready',j,e,run.t]);
    const a=run.clock.active[j]||run.units[j]?.gun;
    if(e===ports.gunOn||e===ports.gunOff){
      if(a?.action===1){
        a.open=e===ports.gunOn;
        if(!a.open)burst?.stop(j);
        send(['mob-sector',j,a.open,run.t]);
      }
      return;
    }
    if(e>ports.started&&e<=ports.started+3){
      if(run.clock.start(run.t,j,e-ports.started,run)){
        send(['mob-attack',j,e-ports.started,run.t]);
        if(run.fleet)run.voice={j,id:run.units[j].id,tag:e===ports.started+2?'ram':'brake',at:run.t};
      }
    }
    // The VO callback does not release a live attack.
  });
  Interceptor.attach(checked(0x994430,'83ec0ce818e2ffff85c0742d8b4c2410'),function(args){
    if(!run?.live)return;
    const e=args[0].toInt32();
    send(['mob-weapon',e,run.t]);
  });
  Interceptor.attach(checked(0x125d908,'688992af188bcee8dce51eff885e608b'),function(){
    if(run?.live){run.guard=run.t+7;send(['mob-takeout',this.context.edi.add(48).readFloat(),run.t])}
  });
  Interceptor.attach(checked(0x1265160,'8b442404817804470f880b75248b4110'),function(args){
    if(!run?.live||U(args[0],4)!==193466183)return;
    const form=P(P(this.context.ecx,16),16);
    if(!form.isNull())send(['mob-form',P(form,12).readUtf8String(),run.t]);
  });
  Interceptor.attach(checked(0x125ff9a,'68942e87aa8bcfe84abf1eff5f5e83c4'),function(){
    if(run?.live)send(['mob-bust-event',run.t]);
  });
  Interceptor.attach(checked(0x1262280,'8b4424048b40043d1dccf6727f647434'),function(args){
    if(!run?.live)return;
    const d=P(this.context.ecx,16);
    if(U(d,28)===1)send(['mob-capture',U(args[0],4)|0,d.add(20).readFloat(),d.add(24).readFloat(),run.t]);
  });
  // Bullet message 8e22789d, after the game's local vehicle and +55c tests.
  // Count each subscriber separately. Two contacts in a tick may be two
  // bullets; multiple subscribers to one contact must not multiply damage.
  Interceptor.attach(checked(0x80130e,'807b48000f84b20100008bcee8010671'),function(){
    if(!run?.armed||run.failure||spec.test==='shot')return;
    if(run.cinema.active){run.cinema.block();return}
    const guns=shooters();if(!guns.length)return;
    const key=this.context.ebx.toString(),n=run.receivers.get(key)||0;
    run.receivers.set(key,n+1);
    if(n>=guns.length||run.hitsDue[n])return;
    run.hitsDue[n]={at:run.t,native:false,guns};
    if(spec.test)send(['mob-impact',run.t,this.context.ebx.add(0x48).readU8()]);
  });
  Interceptor.attach(checked(0x801333,'68b72669a18d4be0e8b0abc4ff5e5bc2'),function(){
    if(!run?.armed)return;
    const n=run.receivers.get(this.context.ebx.toString());
    if(n&&run.hitsDue[n-1])run.hitsDue[n-1].native=true;
  });
  Interceptor.attach(checked(0x80132b,'84c00f859701000068b72669a18d4be0'),function(){
    if(run?.live&&run.cinema.active&&!run.plan.police){this.context.eax=ptr(1);return}
    if(!spec.test)return;
    if(run?.hitsDue.length&&!run.checked){
      run.checked=true;send(['mob-filter',run.t,this.context.eax.toUInt32()&255]);
    }
  });
  // The QR hit event drives the HUD, recovery and the Mob damage graph once.
  // Adjust only that graph's player counter through its existing event handler.
  const damageEvent=new NativeFunction(checked(0x1032870,'8b4424048b4004568bf13d43c1abdb74'),
    'void',['pointer','pointer'],'thiscall');
  const damageUp=order(0xdbabc143),damageDown=order(0x75995cd4);

  function mobImpact(r,a,mixed){
    if(!r.live||r.failure||r.plan.police||!r.armed||r.cinema.active)return;
    const ref=r.damageCounter,base=r.plan.difficulty+1;
    const post=a.block===true&&(a.car===5||a.car===6);
    if(!ref||!valid(ref,0x255d5d8)||!damageData(ref.d)||base<3||base>5||
       (!post&&!(a.car>=0&&a.car<5))){
      out(0,ports.hitTest);
      return;
    }
    const read=()=>ref.p.add(28).readS32(),before=read();
    if(before<0){out(0,ports.hitTest);return}
    if(before>=100){out(0,ports.hitTest);return}
    // SM_11_2 and SM_11_3: strict comparisons against 0..14 round up.
    // The integer counter alternates 2 and 3 for half of 5.
    const halves=base+(r.postHalf||0);
    // Scale the story rows 8/10/13 after rounding. Keep fractional damage
    // across pursuit hits, separately from the posts' half-point.
    const chasePct=27;
    const chase=Math.ceil(base*2.5)*chasePct+(before?r.chaseCarry||0:0);
    const points=post?Math.floor(halves/2):Math.floor(chase/100);
    function adjust(n){
      for(let i=0;i<Math.abs(n);i++)damageEvent(ref.p,n<0?damageDown:damageUp);
    }
    // Avoid even a transient crossing of the warning or death threshold.
    const pre=points<base&&((before+base>30&&before+points<=30)||
      (before+base>=100&&before+points<100))?points-base:0;
    if(pre)adjust(pre);
    const delivered=out(0,ports.hitTest);
    if(r.damageCounter!==ref||!valid(ref,0x255d5d8)||r.cinema.active)return;
    const natural=read()-before-pre;
    if(!delivered||natural!==base){
      if(pre&&natural===0)adjust(-pre);
      send(['mob-damage-skip',r.t,a.car,before,natural,base]);
      return;
    }
    adjust(points-base-pre);
    if(post)r.postHalf=halves%2;
    r.chaseCarry=post?(before?r.chaseCarry:0):chase%100;
    const after=read();
    send(['mob-damage',r.t,a.car,mixed,base,points,before,after]);
    // The graph checks death during hitTest. Extra CountUp events alone
    // update the vignette but don't re-evaluate the death condition.
    if(after>=100&&after===before+points&&!r.failure)fail('shot');
  }

  // The mapped manual reset action is EIA 36. Consume its pressed edge
  // only during a live QR defeat. Leave automatic recovery and menus alone.
  const resetEdge=checked(0x8f79c1,'6a248bcfe8c63a8d0084c07447a1cc2a880285c0741483b8d0').add(9);
  Interceptor.attach(resetEdge,function(){
    if(!run?.live||!run.failure||!(this.context.eax.toUInt32()&255))return;
    this.context.eax=ptr(0);
    send(['qr-reset-block',run.failure,run.key,run.t]);
  });

  const resetDamage=new NativeFunction(checked(0x1032820,'568bf18b46108078200074088b401489'),'void',['pointer'],'thiscall');
  const resetOrder=order(0x0db4b330);
  const damageData=d=>idx(d)===1&&U(d,20)===150&&U(d,24)===1&&U(d,28)===1&&!d.add(32).readU8();
  // Acquire the actual client counter during construction. A relayed hit
  // can execute synchronously inside emit(), before a CountUp probe runs.
  Interceptor.attach(checked(0x1035b45,'5f8bc6c64614015e5dc20800cccccccc'),function(){
    const p=this.context.esi,d=P(p,16);
    if(!damageData(d)||U(p,0)!==0x255d5d8)return;
    const l=stage();
    if(!l||l.plan.police)return;
    l.damageCounter={p,d,i:1,vt:0x255d5d8};
    if(run?.key===l.key)run.damageCounter=l.damageCounter;
    send(['cinema-bind',l.key,idx(d),U(p,28)]);
  });
  function cameraStack(manager){
    const vt=U(manager,0);
    return id=>{
      try{
        if(U(manager,0)!==vt)return false;
        const from=P(manager,0xa4),bytes=U(manager,0xa8)-from.toUInt32();
        if(bytes<0||bytes>20*128||bytes%20)return false;
        for(let i=0;i<bytes;i+=20)if(U(from,i)===id)return true;
      }catch(_){}
      return false;
    };
  }
  function healPlayer(r){
    const ref=r.damageCounter;
    if(!ref||r.plan.police||!valid(ref,ref.vt))return;
    const n=ref.p.add(28).readS32();
    if(n===0)return;
    resetDamage(ref.p);
    send(['cinema-heal',r.t,n,U(ref.p,28)]);
    if(n>=100)r.reopenDamage=true;
  }
  Interceptor.attach(checked(0x1032870,'8b4424048b4004568bf13d43c1abdb74'),function(args){
    if(!run?.live||run.failure||run.plan.police||!run.armed)return;
    const e=U(args[0],4);
    if(e!==0xdbabc143&&e!==0x75995cd4)return;
    const p=this.context.ecx,d=P(p,16);
    if(!damageData(d)||U(p,0)!==0x255d5d8)return;
    if(!run.damageCounter||!run.damageCounter.p.equals(p)){
      run.damageCounter={p,d,i:1,vt:U(p,0)};
      send(['cinema-counter',run.t,U(p,0),U(p,28)]);
    }
    if(run.cinema.active){
      args[0]=resetOrder;
      if(e===0xdbabc143)run.cinema.block();
    }
  });

  const roadStart=spec.police?new NativeFunction(checked(0x1265a20,'83ec34568bf18b4e38f6c10875138b44'),'void',['pointer','pointer'],'thiscall'):null;
  function commandPoliceStart(r,j){if(available(r,j))roadStart(r.client[j].p,startPursuit)}
  function choosePatrol(r){
    const cfg=spec.patrol,lab=cfg.lab,plan=r.plan;
    const fleet=patrolFleet(lab?.tier||options.tier,r.level,plan.level,lab?.roll??patrolRoll(plan.code),exp);
    const members=fleet.start.concat(fleet.reserve),test=spec.copTest==='sweep';
    const {marks,bank}=r;
    r.bus=r.client[0];
    if(!valid(r.bus,clientVT(0)))throw Error('Missing police presentation controller');
    r.marks={...marks};r.server=r.server.slice();r.client=r.client.slice();r.cars=r.cars.slice();
    function bindVehicle(j,type){
      const source=bank.cars[marks[type+'_car5']],model=cfg.vehicles[type];
      if(!available(r,j)||!valid(source,0x25918f0,20)||r.units[j].present||r.units[j].request)
        throw Error('Unbound patrol '+[r.route,type,j,!!source,!!r.server[j],!!r.client[j],!!r.cars[j]].join('/'));
      const d=r.cars[j].d,body=P(source.d,80),variation=P(source.d,84);
      if([body,variation].some((p,k)=>p.isNull()||P(p,12).isNull()||
          !P(p,12).readUtf8String().toLowerCase().endsWith('/'+(k?model.variation:model.body))))
        throw Error('Wrong patrol vehicle '+type);
      // Private spawner fields, not the shared blueprint or global tuning.
      d.add(80).writePointer(body);d.add(84).writePointer(variation);
      if(!P(d,80).equals(body)||!P(d,84).equals(variation))throw Error('Vehicle reference readback');
      r.cars[j].type=type;
    }
    for(let j=0;j<5;j++){
      const ctrl=marks['fed_ctrl'+j],car=marks['fed_car'+j];
      r.server[j]=bank.server[ctrl];r.client[j]=bank.client[ctrl];r.cars[j]=bank.cars[car];
      r.marks['wp'+j]=marks['fed_wp'+j];
      bindVehicle(j,members[j]||fleet.start[0]);
    }
    r.setRoad=type=>{for(let j=7;j<=12;j++)bindVehicle(j,type)};
    r.setRoad(fleet.block);
    radio27.assign(r,cast=>applyVoxCast(r,U,available,cast));
    r.fleet=fleet;
    plan.count=test?0:fleet.count;
    r.clock=rampageClock(true);
    for(let i=0;i<plan.count;i++)r.units[i].safeUntil=grace;
    r.units[fleet.cinema].cinematic=true;
    r.sayAt=.5;r.nextLong=90;
    send(['patrol-lineup',r.route,fleet,options.tier,plan.count]);
    setupPolice(r);
  }
  function standings(key,rank,rows,drivers){
    if(run?.key===key&&run.fleet)run.order={rank,rows,drivers};
  }
  // The client merges active controllers by target. Compose the group's
  // native slots after gathering the members and before road projection.
  // Inactive EBX donors, other factions and roadblock groups are excluded.
  if(spec.patrol){
    const groups=new Map();
    if(exp){
      checked(0x127c030,'83ec1c538b5c24245533ed89a9f80100');
      checked(0x127e294,'8b463883e004742f837e440075296a00');
      checked(0x1277440,'53568b74240c578b7e448bd985ff7460');
      checked(0x127dd67,'8990103e00008b4624f30f1180fc3d00');
      checked(0x127df20,'f30f114634f30f114e383b6c244c0f85');
      checked(0x1259b7c,'f30f104634f30f104f10f30f1144242c');
      Interceptor.attach(checked(0x127e2cb,'83f804740e837e44007408568bcde862'),function(){
        changeGroup(run,this.context,P,U,available,target);
      });
    }
    Interceptor.attach(checked(0x127d8c9,'d984248c000000518bcfd91c24e83575'),function(){
      const r=run;
      if(!r?.live||r.failure||!r.plan.count||!r.humanId||exp&&!r.handoff||
         !r.fleet&&(!exp||r.plan.police))return;
      const group=this.context.edi,key=group.toUInt32();
      groups.delete(key);
      const list=P(group,0x3f4),n=(U(group,0x3f8)-list.toUInt32())/4;
      if(!Number.isInteger(n)||n<1||n>5||list.isNull())return;
      const slots=P(group,0x1fc);
      if(slots.isNull()||U(group,0x200)-slots.toUInt32()!==21*24||U(group,0x1f8)>5)return;
      const actors=[],claimed=new Set(),goal=U(group,8);
      for(let i=0;i<n;i++){
        const row=P(list,i*4);
        if(row.isNull())return;
        const v=P(row,32);
        if(v.isNull())return;
        const u=r.units.find(u=>u.j<5&&u.present&&!u.dead&&!u.waiting&&!u.hold&&u.actor?.equals(v));
        if(!u||!available(r,u.j)||!P(r.client[u.j].p,68).equals(group)||u.id!==U(v,8)||claimed.has(u.j))return;
        const members=P(r.client[u.j].p,72);
        if(members.isNull()||!P(members,0).add(4).equals(row))return;
        if(exp&&(u.request||u.transfer||u.id===r.humanId||
           u.cinematic||goal!==r.humanId))return;
        claimed.add(u.j);
        const action=!u.cinematic&&r.clock.active[u.j];
        const role=action?action.slot:-1;
        const pose=exp?rampagePose(action,u.j,r.staging?.id===u.id?r.staging:null):role===2?[0,15,2]:role>=0?[role===0?3:-3,2,1]:
          [[-3.5,-15,0],[3.5,-19,0],[0,-29,0],[-3.5,-38,0],[3.5,-43,0]][u.j];
        actors.push({j:u.j,row,role,pose,action});
      }
      actors.sort((a,b)=>a.j-b.j);
      for(let i=0;i<5;i++){
        const p=slots.add(i*24);
        const [x,z,mask]=actors[i]?.pose||[i%2?4:-4,-55-8*i,0];
        p.add(8).writeFloat(x);p.add(12).writeFloat(z);p.add(20).writeU32(mask);
      }
      group.add(0x1f8).writeU32(n);
      groups.set(key,{r,actors,list,slots,goal});
    });
    Interceptor.attach(checked(0x127db3f,'0f57c08b4f70f30f11442418f30f1005'),function(){
      if(!run?.live||run.failure||exp&&!run.handoff||!run.fleet&&(!exp||run.plan.police))return;
      const g=this.context.edi,k=g.toUInt32(),a=groups.get(k);
      if(!a||a.r!==run)return;
      groups.delete(k);
      if(exp&&a.goal!==U(g,8)||!a.list.equals(P(g,0x3f4))||!a.slots.equals(P(g,0x1fc))||
         U(g,0x3f8)-a.list.toUInt32()!==a.actors.length*4||U(g,0x1f8)!==a.actors.length)return;
      const before=a.actors.map(x=>x.row.readU32());
      for(const [i,x] of a.actors.entries()){
        x.row.writeU32(i);
        if(x.action&&x.action===run.clock.active[x.j]&&x.row.readU32()===i)x.action.formed=run.t;
      }
      if((spec.patrol.lab||exp&&!run.fleet&&spec.test)&&run.t>=(run.formationLog||0)){
        run.formationLog=run.t+.5;
        send(['patrol-group',run.t,before,a.actors.map(({j,row,role})=>{
          const p=a.slots.add(row.readU32()*24);
          return [j,role,p.add(8).readFloat(),p.add(12).readFloat(),U(p,20)];
        })]);
      }
    });
  }
  function patrolTick(r,pos,forward){
    const t=r.t,cin=r.units[r.fleet.cinema],vo=spec.patrol.ports;
    (function radioDown(r,emit){
  if(!r.down)return;
  const {u,id,at,gap,witness}=r.down,t=r.t;
  if(r.units[u.j]!==u||u.id!==id||!u.dead||u.waiting||u.request||t-at>1.5||t<at){
    delete r.down;return;
  }
  if(t-at<.12)return;
  const b=r.units[3];
  if(witness&&b?.id===witness&&b.present&&!b.dead&&!b.cinematic&&!b.hold&&!b.request&&
    !b.waiting&&!b.transfer&&r.gaps[3]<100&&emit(3,id,gap,'witness',witness))r.witnessUsed=true;
  else if(!emit(u.j,id,gap,'disabled',id))return;
  delete r.down;
  r.radioReply=null;
  r.nextDown=t+12;
  r.radioGuard=t;r.sayAt=t; // voxPlaying releases on the actual receipt
})(r,(j,id,gap,tag,speakerId)=>{
      if(!available(r,j)||!vo[tag]||!out(j,vo[tag]))return false;
      send(['patrol-radio',j,tag,t,id,gap,speakerId]);return true;
    });
    function say(j,tag,details){
      if(airQuiet(r))return false;
      if(voxOccupied(r)||r.vox?.ch?.answering||r.radioReply||t<r.voxStallUntil&&!['onIt','following','copy','respond'].includes(tag))return false;
      // These windows apply only to the requesting family. If it is too
      // early, the main loop can choose an unrelated event on this frame.
      const gap=tag==='call'?4.5:tag==='long'||tag==='longSolo'?4:
        tag==='arrest'||tag==='lost'?2:0;
      if(gap&&r.voxEnd!=null&&t-r.voxEnd<gap)return false;
      if(!r.units[j]?.present||r.units[j].dead||r.units[j].cinematic||!available(r,j))return;
      if(!vo[tag]||!out(j,vo[tag]))return false;
      r.sayAt=t+4;
      r.radioGuard=t+(tag==='long'?3.1:2.35);
      if(tag==='arrest'||tag==='call'){
        r.radioGuard=t+3.85;
        r.voxHorn={j,at:t,until:r.radioGuard};
      }
      if(tag==='call'||tag==='arrest')r.voxOrdered=t;
      if(tag==='backup')r.voxAsked=t;
      r.vox?.ch?.mark();r.vox?.ch?.deck?.record(tag,j);send(['patrol-radio',j,tag,t,...(details||[])]);
      return true;
    }
    r.voxSay=say;
    r.voxEmit=team27=>out(team27.j,17032100+team27.i);
    radio27.tick(r,team27=>out(team27.j,17032100+team27.i),pos,forward,()=>{
      const rows=qrActorSnapshot(P,U,384);
      if(!rows)return null;
      return rows.filter(c=>U(c.p,8)===c.id&&((U(c.p,40)===4&&r.patrolNear<80)||
        (U(c.p,40)===2&&r.order?.drivers?.has(c.p.toString()))))
        .map(c=>{const vx=c.p.add(56).readFloat(),vz=c.p.add(64).readFloat();
          return {...c,vx,vz,speed:Math.hypot(vx,vz),traffic:U(c.p,40)===4}});
    });
    if(t>=grace&&cin.cinematic&&cin.present&&!cin.dead&&available(r,cin.j)&&r.order){
      const {rank,rows,drivers}=r.order;
      const pick=patrolTarget(r.pick,rank,rows,options.count,Math.random);
      if(pick!==undefined){
        r.pick=pick;
        const c=r.client[cin.j].p;
        if(pick===0||cin.slot!==pick||t>=(cin.recheck||0)){
          cin.recheck=t+.3;
          const world=qrActorSnapshot(P,U,384);
          const bot=world?.find(x=>x.id!==r.humanId&&drivers.get(x.p.toString())===pick&&
            (x.p.add(0x3c94).readU16()&0x30)===0x20&&!r.units.some(u=>u.id===x.id));
          const id=pick?bot?.id:r.humanId;
          if(id&&(cin.target!==id||U(c,60)!==id)&&U(c,56)&1){
            const old=U(c,60);
            c.add(60).writeU32(id);
            const v=target(c);
            if(v.isNull()||U(v,8)!==id){c.add(60).writeU32(old);return}
            command(c,startPursuit);out(cin.j,ports.rest);
            cin.slot=pick;cin.target=id;cin.cinematic=pick!==0;
            if(pick===0)r.clock.reset(cin,'player',t);
            if(exp){cin.rebind=id;cin.followAt=t+.1}
            send(['patrol-target',t,cin.j,pick,id,rank,rows.map(x=>x.rank),U(c,60),U(c,56)]);
          }
        }
      }
    }
    if(t>=grace){
      r.armed=true;
      const team=r.units.slice(0,5).filter(u=>u.present&&!u.dead&&!u.cinematic&&!u.hold&&!u.waiting&&t>=u.safeUntil);
      team.sort((a,b)=>r.gaps[a.j]-r.gaps[b.j]);
      const near=team[0],distance=near?r.gaps[near.j]:Infinity;
      r.patrolNear=distance;
      const talkers=team.filter(u=>r.radioLocal&&!u.transfer&&!u.request&&u.id&&u.id!==r.humanId&&
        (!u.target||u.target===r.humanId)&&Number.isFinite(r.gaps[u.j])&&available(r,u.j));
      const warning=voxPick(r,talkers.filter(u=>r.gaps[u.j]<30));
      if(warning&&!(t<r.voxStallUntil)&&r.speed<experimentBustSpeed(r.plan)&&!r.warn&&!r.down&&t>=r.sayAt&&say(warning.j,'arrest'))r.warn=true;
      if(distance>=55||r.speed>experimentBustSpeed(r.plan)+3)r.warn=false;
      {
      const team=talkers,distance=team.length?r.gaps[team[0].j]:Infinity;
      for(const u of team)(function radioHealth(r,u,api){
  if(!api.clientVehicle||r.t<(u.healthAt||0)||u.transfer||u.request||!u.id||
      !api.available(r,u.j)||!u.actor||u.id===r.humanId)return;
  u.healthAt=r.t+.25;
  const {P,U}=api;
  if(U(u.actor,8)!==u.id||P(u.actor,0x40bc).isNull())return;
  const iface=api.clientVehicle(u.actor);
  if(iface.isNull())return;
  const view=iface.sub(0x2e0);
  if(U(view,0)!==0x254d220||P(view,0x7c).isNull()||!P(P(view,0x7c),8).equals(u.actor))return;
  const component=P(view,0x410);
  if(component.isNull()||U(component,0)!==0x2551588)return;
  const client=P(component,0x84);
  if(client.isNull()||U(client,0)!==0x2400150)return;
  const hp=client.add(0x1878).readFloat();
  if(!(hp>0&&hp<=100))return;
  if(u.healthId===u.id&&u.radioHP>60&&hp<=60&&r.gaps[u.j]<55)
    u.damageReport={id:u.id,at:r.t,from:u.radioHP};
  u.healthId=u.id;u.radioHP=hp;
})(r,u,relayApi);
      if(!airQuiet(r))radioExchange(r,team,say,vo,Math.random);
      (function patrolSpeech(r,team,distance,rivals,say){
  const t=r.t,near=team[0];
  // Measure separation even when another line owns the channel. The entire
  // active pursuit must be behind; never use a distant cinematic rival.
  const away=near&&distance>=65&&distance<200&&r.speed>=35&&r.called&&!r.lostVisual&&
    team.every(u=>!u.transfer&&!u.request&&r.relative?.[u.j]?.z< -45);
  const prev=r.separation;
  if(!away)r.separation=null;
  else if(!prev||prev.id!==near.id||t-prev.last>.5||distance<prev.d-8||distance>prev.d+35)
    r.separation={at:t,last:t,start:distance,d:distance,id:near.id};
  else {prev.last=t;prev.d=distance}
  if(!near||!Number.isFinite(distance)||t<r.sayAt||r.down||r.radioReply||r.vox?.ch?.answering||voxOccupied(r))return;
  if(!r.called){
    const starter=voxPick(r,team.filter(u=>r.gaps[u.j]<90))||near;
    if(distance>=150)return;
    const intro=r.vox?.ch?.draw()??1;
    if(intro<.31&&r.vox?.ch){
      r.called=true;
      const ch=r.vox.ch;
      ch.offer('wanted',starter,['known','newContact'],10,.6,{range:155});
      if(ch.play(r.voxEmit)){r.nextCall=t+7;return}
      ch.cancel('wanted');r.called=false;
    }
    const introTag=rivals>0&&r.voxPack>=1&&t-r.voxPackAt<1&&intro>=.55?'beginGroup':'beginSingle';
    const ready=team.filter(u=>r.gaps[u.j]<90);
    const officer=voxPick(r,r.vox?.ch?.deck?.voices(ready,[introTag])||ready)||starter;
    if(say(officer.j,introTag)){
      r.called=true;
      r.nextCall=t+7;
    }
    return;
  }
  if(t>=(r.nextDamage||0)){
    const u=team.find(x=>x.damageReport&&x.damageReport.id===x.id&&t-x.damageReport.at>=.4&&
      t-x.damageReport.at<3.5&&x.radioHP>0&&x.radioHP<=60&&r.gaps[x.j]<70);
    if(u&&say(u.j,'damaged',[u.id,u.damageReport.from,u.radioHP])){
      delete u.damageReport;r.nextDamage=t+60;r.radioGuard=t+2;return;
    }
  }
  const q=r.separation;
  if(q&&t-q.at>=1.15&&distance>=100&&distance-q.start>=18&&t>=(r.nextGap||0)){
    const candidates=team.filter(u=>'ADE'.includes(r.vox.ch.voice(u.j))&&r.gaps[u.j]<200).sort((a,b)=>a.j-b.j);
    if(r.voxWithdrawn)return;
    if(r.progress?.pct>95&&!r.voxEvaded&&r.vox?.ch){
      const a=candidates.find(u=>r.vox.ch.voice(u.j)==='A');
      const ch=r.vox.ch;
      const other=candidates.find(u=>r.vox.ch.voice(u.j)!=='A');
      const b=team.find(u=>r.vox.ch.voice(u.j)==='B'&&r.gaps[u.j]<215);
      if(other&&b&&(!a||ch.draw()<.45)&&say(other.j,ch.voice(other.j)==='D'?'tooFast':'reportFast')){
        const end=ch.pick([b,...(a?[a]:[])]);
        ch.offer('end-search',end,[end===a?'endSearch':'cancelled'],11,5.3,{range:265,
          test:()=>r.progress?.pct>95&&r.gaps[end.j]>90&&r.relative[end.j]?.z< -60});
        r.voxEvaded=true;r.nextGap=t+35;r.separation=null;return;
      }
      if(a){
        ch.offer('evaded',a,['evaded'],11,.5,{range:200,protected:true,test:()=>r.progress?.pct>95&&!r.voxWithdrawn});
        if(ch.play(r.voxEmit)){
          r.voxEvaded=true;r.nextGap=t+35;r.separation=null;return;
        }
        ch.cancel('evaded');
      }
    }
    const choices=r.vox?.ch?.deck?.voices(candidates,['pullingAway','tooFast','escaping','reportFast']);
    const first=voxPick(r,choices?.length?choices:candidates);if(first)candidates.unshift(...candidates.splice(candidates.indexOf(first),1));
    for(const u of candidates){
      const who=r.vox.ch.voice(u.j),tags=who==='D'?['pullingAway','tooFast']:who==='A'?['escaping']:['reportFast'];
      const eligible=tags.filter(k=>!r.gapLines?.[k]);
      const tag=voxPick(r,r.vox?.ch?.deck?.best(eligible,k=>[r.vox.ch.deck.key(k,u.j)])||eligible);
      if(tag&&say(u.j,tag,[u.id,q.start,distance,t-q.at])){
        (r.gapLines??={})[tag]=true;r.nextGap=t+35;r.radioGuard=t+2.5;
        r.separation=null;return;
      }
    }
  }
  if(!r.lostVisual&&distance>180){
    if(t>=(r.nextLost||0)&&!r.vox?.ch?.has('losing')&&say(near.j,'lost')){r.lostVisual=true;r.nextLost=t+20}
    return;
  }
  if(r.lostVisual){
    if(distance<95&&!r.vox?.ch?.has('regained')&&say(near.j,'regain'))r.lostVisual=false;
    return;
  }
  const alert=r.reaction;
  if(alert&&alert.id===r.humanId&&t-alert.at<=.65&&t>=(r.nextMotion||0)){
    const spin=alert.tag==='spin';
    const audience=team.filter(u=>r.gaps[u.j]<58);
    const possible=audience.filter(u=>{
      const q=r.relative[u.j];
      if(spin)return 'DBC'.includes(r.vox.ch.voice(u.j))&&audience.length>=2;
      return r.vox.ch.voice(u.j)!=='C'&&q?.z< -4&&q.dot>.8&&Math.abs(q.x)<9&&r.speed>=10&&r.speed<=alert.to+2;
    });
    const officer=voxPick(r,r.vox?.ch?.deck?.voices(possible,[alert.tag])||possible);
    if(officer&&say(officer.j,alert.tag,[alert.id,alert.from,alert.to,alert.dot])){
      r.nextMotion=t+(spin?30:22);r.reaction=null;return;
    }
  }
  if(t>=r.nextLong&&distance<100&&r.speed>=12&&(r.voxEnd==null||t-r.voxEnd>=4)){
    const group=team.some(u=>u!==near&&r.gaps[u.j]<35);
    const tag=group?'long':'longSolo',ch=r.vox?.ch;
    const willing=team.filter(u=>(group||ch?.voice(u.j)!=='D'||r.speed>=30)&&r.gaps[u.j]<(group?35:100)&&(!ch||ch.admits(tag,u.j)));
    const speaker=voxPick(r,ch?.deck?.voices(willing,[tag])||willing);
    if(speaker&&!ch?.urgent&&!(r.voice&&t-r.voice.at<1.6)&&!(r.progress?.pct>90)&&say(speaker.j,tag)){
      r.nextLong=t+90;return;
    }
    r.nextLong=t+(speaker?5:21);
  }
  const a=r.voice;
  if(a&&!r.vox?.ch?.has('side-push')&&!r.vox?.ch?.has('front-brake')&&t-a.at<1.6&&team.some(u=>u.j===a.j)&&r.gaps[a.j]<65){
    r.voice=null;
    // The trigger is OnTacticStarted. Never predict a hit or a successful PIT.
    const repeated=t<(r.lastTactic?.[a.tag]??-Infinity)+(a.tag==='ram'?30.1:20.1);
    // Both AttackBegin and the D/E AttackRam pools can mention specific
    // manoeuvres. No ram call on BrakeCheck, no frontal-ram call on SideRam.
    const who=r.vox.ch.voice(a.j);
    const tag=a.tag==='ram'&&(repeated||'DEB'.includes(who))?'attackBegin':a.tag;
    if(tag==='brake'&&(repeated||who==='E'))return;
    if((!a.id||team.some(u=>u.j===a.j&&u.id===a.id))&&
       (tag!=='attackBegin'||t>=(r.nextAttackBegin||0))&&say(a.j,tag)){
      (r.lastTactic??={})[tag]=t;
      if(tag==='attackBegin')r.nextAttackBegin=t+20;
      return;
    }
  }
  const horns=team.filter(u=>r.gaps[u.j]<36);
  const canCall=t>=r.nextCall&&r.speed>12&&(!r.voxEnd||t-r.voxEnd>=4.5);
  const availableHorns=horns.filter(u=>r.vox?.ch?.voice(u.j)!==r.voxHornLast);
  const eligibleHorns=availableHorns.length?availableHorns:horns;
  const horn=canCall&&voxPick(r,r.vox?.ch?.deck?.voices(eligibleHorns,['call'])||eligibleHorns);
  if(horn&&say(horn.j,'call')){r.voxHornLast=r.vox?.ch?.voice(horn.j);r.nextCall=t+32;}
})(r,team,distance,options.count,say);
      }
    }
    for(const u of r.units)if(u.byPlayer&&!u.credited){
      u.credited=true;policeFeedback?.credit?.(u.id,t);
    }
    policeFeedback?.settle?.(t);
    if(t>=(r.traceAt||0)){
      r.traceAt=t+(spec.patrol.lab?1:4);
      send(['patrol-track',t,r.speed,r.units.slice(0,5).map(u=>u.present?[u.id,Math.round(r.gaps[u.j]),u.target||r.humanId,
        Math.round(Math.hypot(...[56,60,64].map(k=>u.actor.add(k).readFloat()))*3.6),u.dead||false]:null)]);
    }
  }
  function setupPolice(r){
    const plan=r.plan;
    if(plan.level!=='Low')police.collect(r);
    if((r.fleet||plan.level!=='Low')&&spec.copTest!=='sweep')
      policeFeedback??=makePoliceFeedback(['pass','ram','catalog'].includes(spec.copTest)||!!spec.patrol?.lab);
    if(r.fleet)policeFeedback?.reset();
    r.police=makePolice(plan,r.blockPaths,spec.police,{voxRecord:(tag,j)=>r.vox?.ch?.deck?.record(tag,j),
      available,deploy,actors,seek,cancel,retire,out,ports,police,fail,U,fixture:spec.copTest,feedback:policeFeedback,
      fleet:r.fleet,preview:spec.patrol?.lab
    });
  }
  function grid(g){
    burst?.stop();
    heldLoss=null;
    const l=stage();run=null;
    if(!l||l.key!==g.s.key||l.route!==g.key)return;
    run={...l,clock:rampageClock(false),t:0,live:false,spawned:false,relative:[],hitsDue:[],receivers:new Map(),opening:new Set(),
      guard:0,totals:[],lookModes:new Set(),units:allCars.map(j=>({j,safeUntil:j<l.plan.count?grace:Infinity}))};
    run.cinema=makeCinema(run,healPlayer,send);
    run.blockPaths=typeof qrSideSites==='undefined'?qrRelayRoads[l.route]:sideRoads(l.route,qrRelayRoads[l.route]);
    if(l.plan.police){
      if(!l.bank)setupPolice(run);
    }else if(!fixture&&l.plan.level!=='Low')run.blocks=makeBlocks(l.plan,run.blockPaths,{
      available,deploy,actors,seek,cancel,retire,out,ports,burst,probe:blockTest&&l.route===1029048163
    });
    send(['relay-plan',l.plan.level,l.plan.at,l.plan.pattern,fixture]);
    send(['mob-grid',l.key,l.server.length,l.client.length,l.cars.length]);
  }
  function finish(r){
    if(r?.fleet)airEnd(r,r.airPost);
    r.live=false;
    r.police?.stop(r);
    r.blocks?.stop();
    const closed=[];
    for(const u of r.units){
      const j=u.j;
      if(!(u.present||u.request)||!available(r,j))continue;
      if(r.clock.active[j])finishAttack(j,'finish',true);
      cancel(u);
      if(!r.fleet)out(j,ports.cease);
      if(!u.dead&&!u.hold&&j<5)command(r.client[j].p,endPursuit);
      retire(r,j);
      closed.push(j);
    }
    send(['mob-retired',r.key,closed]);
  }
  function tick(s){
    if(!run)return;
    if(run.live&&s?.key===run.key&&s.sub===7&&(s.phase===6||s.phase===7))finish(run);
    if(!s||s.key!==run.key||s.phase!==6||s.sub===7){burst?.stop();run=null;load=null;return;}
    if(!run.spawned&&s.sub===5){
      if(run.bank&&!run.fleet){
        if(!options.tier&&!spec.patrol.lab?.tier)return;
        choosePatrol(run);
      }
      run.spawned=true;
      for(let j=0;j<run.plan.count;j++){
        if(!valid(run.server[j],0x25911d0)||!valid(run.client[j],0x2590408)||!valid(run.cars[j],0x25918f0,20)){
          send(['mob-unavailable',j]);continue;
        }
        trigger(run.server[j].p,spawn);
        send(['mob-spawn',j,s.key,s.time]);
      }
    }
    if(run.spawned&&s.sub===5&&run.fleet&&run.plan.count===4&&!run.units[3].started&&available(run,3)){
      const p=run.client[3].p;
      if((U(p,56)&1)&&U(p,76)-U(p,72)===4){
        command(p,startPursuit);
        run.units[3].started=!!(U(p,56)&2);
        if(run.units[3].started)send(['patrol-fourth',s.time,U(p,56)]);
      }
    }
    if(s.sub!==6||!run.spawned)return;
    if(!run.live){
      run.live=true;run.t0=s.time;
      send(['mob-handoff',s.key,run.client.map(c=>valid(c,0x2590408)?U(c.p,56):null)]);
      if(spec.test!=='pace')out(0,ports.camera);
    }
    run.t=s.time-run.t0;
    if(!run.plan.police&&!run.armed&&(run.t>=grace||run.opening.size)&&spec.test!=='pace'&&!blockTest&&!fixture){
      run.armed=true;out(0,ports.begin+run.plan.difficulty-1);
    }
    run.cinema.tick();
    if(run.reopenDamage&&!run.cinema.active){
      run.reopenDamage=false;out(0,ports.begin+run.plan.difficulty-1);
    }
    observe();
    if(run.report!==Math.floor(run.t/5)&&run.t<65){
      run.report=Math.floor(run.t/5);
      send(['mob-status',run.t,run.client.map(c=>valid(c,0x2590408)?[U(c.p,56),U(c.p,104)]:null),run.gaps.map(v=>Number.isFinite(v)?Math.round(v):null),run.slow]);
    }
    if(spec.test==='pace')return;
    if(run.hitsDue.length){
      const live=shooters(),credited=new Set();
      for(const {native,at,guns} of run.hitsDue){
        if(run.failure)break;
        const eligible=guns.filter(a=>live.includes(a)&&!credited.has(a));
        if(!eligible.length)continue;
        const a=eligible.find(g=>g.block)||eligible.find(g=>g.open||run.t-g.sectorAt<.1)||eligible[0];
        credited.add(a);
        if(guns.length===1||!guns.some(a=>run.t-a.sectorAt<.1))
          burst?.pulse(a.car,run.relative[a.car],run.t,'impact');
        if(!native)mobImpact(run,a,eligible.some(g=>!!g.block!==!!a.block));
        if(guns.length===1)a.hits=(a.hits||0)+1;
        send(['mob-hit',native?'native':'relay',at,run.t,guns.length===1?a.car:null]);
      }
      run.hitsDue.length=0;run.receivers.clear();
    }
    if(spec.test==='shot'&&!run.failure){
      // Short burst, full recovery, then sustained registered hits.
      if(run.t>=11&&(run.hits||0)<47&&run.t>=(run.nextHit||0)){
        run.hits=(run.hits||0)+1;run.nextHit=run.t+.11;
        if(run.hits===12)run.nextHit=run.t+6;
        out(0,ports.hitTest);
        send(['mob-test-hit',run.hits,run.t]);
      }
      if(!run.failure)return;
    }
    if(run.failure){
      if(run.fleet)airEnd(run,run.airPost);
      if(run.fleet&&!radio27.custody(run,(j,i)=>available(run,j)&&out(j,17032100+i)))radioCustody(run,spec.patrol.ports,(j,tag,id)=>{
        const code=spec.patrol.ports[tag];
        if(!code||!available(run,j)||!out(j,code))return false;
        send(['patrol-radio',j,tag,run.t,id]);return true;
      });
      if(run.stamp===undefined){
        run.stamp=run.t;
        for(const a of run.clock.active)if(a)finishAttack(a.car,'loss');
        run.blocks?.stop();
        if(run.plan.police)run.police.stop(run);
        // The shared stop fan-out also emits UIHUDVisibility.HideHUD.
        // Leave the BUSTED widget and Retry graph on their own events.
        out(0,ports.stop);
        send(['qr-hide-hud',run.failure,run.t]);
        out(0,run.failure==='arrest'?ports.copScene:run.failure==='shot'?ports.shotScene:ports.caughtScene);
        send(['mob-wasted',run.failure]);
      }else if(!run.end&&((run.doneAt!==undefined&&run.t-run.doneAt>=.25)||run.t-run.stamp>=9)){
        run.end=true;send(['mob-scene-exit',run.t-run.stamp,run.doneAt!==undefined]);
      }
      return;
    }
    if(!run.armed)return;
    if(fixture&&run.t<25)return;
    const gaps=run.gaps.slice(0,5).map((d,i)=>{
      const c=run.client[i];
      if(!valid(c,0x2590408)||!(U(c.p,56)&1)||run.relative[i]?.dot<=.1||
         run.units[i].dead||run.units[i].cinematic||run.t<run.units[i].safeUntil)return Infinity;
      return d;
    });
    const {clock,t,relative}=run;
    clock.update(run,gaps);
    const old=new Map();
    for(const a of clock.active)if(a){
      // Drop the gun immediately on an invalid pose. Keep its reservation
      // briefly through a missing physics sample; never move its partner.
      if(!Number.isFinite(gaps[a.car])){
        a.missing??=t;
        if(t-a.missing<.25)continue;
      }else a.missing=null;
      const reason=clock.reason(t,gaps,a.car,relative,run);
      if(reason){
        old.set(a.car,a);
        finishAttack(a.car,reason,true);
      }
    }
    for(const a of clock.take(t,gaps,relative,run)){
      const prev=old.get(a.car);
      // Do not drop a continuing shooter into the tail for a frame.
      if((!prev||a.action!==1||a.slot!==prev.slot)&&(!exp||!pressureRenew(prev,a)))
        out(a.car,a.action===1?ports.position+a.slot:ports.rest);
      send(['mob-choice',a.turn,a.car,a.action,t,a.slot]);
      if(a.action===3)send(['attack-phase',a.turn,a.car,a.phase,t,a.lane]);
    }
    for(const car of old.keys())if(!clock.active[car])out(car,ports.rest);
    for(const a of clock.active){
      if(!a||a.action===1||a.started!==null||!!a.enabled===a.ready)continue;
      const code=run.fleet?spec.patrol.ports.maneuver+a.slot:ports.attack+a.action;
      a.enabled=a.ready;
      if(!out(a.car,a.ready?code:ports.rest))a.enabled=false;
    }
    for(const a of clock.active)if(a?.aimChanged){
      out(a.car,ports.position+a.slot);a.aimChanged=false;
    }
    const guns=rampageGunners(clock.active,relative);
    for(const j of guns)if(!Number.isFinite(gaps[j]))guns.delete(j);
    if(spec.volley&&t<15){
      for(const a of clock.active)if(a?.action===1)a.at=t;
      guns.clear();
    }
    for(const a of clock.active)if(a?.action===1){
      const j=a.car,p=relative[j];
      if(spec.test&&t>=(a.debugAt||0)){
        send(['mob-side',t,j,p,a.slot]);a.debugAt=t+.25;
      }
      if(a.firing&&!guns.has(j)){
        a.firing=false;a.pulse=t;a.open=false;
        out(j,ports.cease);burst?.stop(j);
        send(['mob-break',j,p,t]);
      }
      if(a.firing)burst?.move(j,p);
      if(!clock.fire(t,j,guns))continue;
      if(!a.firing)send(['mob-aim',j,Math.round(gaps[j]),t,p,a.slot,mobCell(p)]);
      a.firing=true;a.pulses=(a.pulses||0)+1;
      if(run.opening.delete(j))send(['relay-opening',j,t,gaps[j]]);
      out(j,ports.fire);
    }
  }
  function showLoss(key,death){
    const s=state(current()),item=backdrop;
    backdrop=null;
    if(!s||s.phase!==7||s.sub!==7||s.key!==key||item?.key!==key||!valid(item,0x2590408)){
      send(['loss-view-skip',key]);return;
    }
    const first=ports.finishLoss1&&[902155031,2471855321,404694020,4227477213,3279156193,3729788595,2216076914,673470717,685979703,3972396305,639338014,3133552572,3145086387,42025566,3212917778,636495838,1344729716,2210718354,995641059,3225727939,3491422009,1235015085,135745158,1855640547,1029048163,2626040943,2868701210].includes(qrStages[s.session][s.index]);
    const port=death?ports.defeat:first?ports.finishLoss1:ports.finishLoss;
    send(['loss-treatment',key,death?'capture':first?1:2]);
    emit(item.p,port);
    if(spec.stockOutros)heldLoss={item,port};
    send(['loss-view',key,death,s.time]);
  }
  function endLoss(key){
    if(!heldLoss||heldLoss.item.key!==key)return;
    const {item,port}=heldLoss;heldLoss=null;
    const s=state(current());
    if(s?.key!==key||s.phase!==7||!valid(item,0x2590408))return;
    emit(item.p,port+2);send(['loss-stop',key,port]);
  }
  Interceptor.attach(checked(0x125227e,'d900d99e44030000d94004d99e480300'),function(){
    passAim(run,this.context,U);
    trafficCommand(run,this.context,U);
    qrToll.apply(run,this.context,U);qrLines.apply(run,this.context,U);qrShore.apply(run,this.context,U);
  });
  function progress(key,m,pct){if(run?.key===key)run.progress={m,pct}}
  function approach(v,desired){
    if(!run?.live||run.failure||!(desired>0&&desired<200))return desired;
    if(exp&&run.handoff&&run.armed&&(run.fleet||!run.plan.police)){
      const demand=pressureCommand(run,v,desired,U);
      const owner=paceUnit(run,v,U);
      const next=owner?Math.min(demand,unitCeiling(run,owner)):demand;
      if(next!==desired)return next;
    }
    if(!exp&&run.fleet&&run.t>=grace){
      const car=run.units.slice(0,5).find(u=>u.present&&!u.dead&&!u.cinematic&&!u.waiting&&!u.hold&&u.actor?.equals(v));
      if(car&&car.id!==run.humanId&&U(v,8)===car.id){
        const pass=patrolPassSpeed(desired,run.speed,run.relative[car.j],run.clock.active[car.j]);
        if(pass>desired){
          if(run.t>=(car.passAt||0)){
            car.passAt=run.t+2;send(['patrol-pass',run.t,car.j,desired,pass]);
          }
          return pass;
        }
      }
      if(car&&car.id!==run.humanId&&U(v,8)===car.id&&run.relative[car.j]?.z< -40&&
          run.relative[car.j].dot>.65&&run.gaps[car.j]>50&&desired>20){
        const boost=Math.max(desired,Math.min(desired*1.30,run.speed*1.30,145));
        if(boost>desired&&run.t>=(car.boostAt||0)){
          car.boostAt=run.t+3;send(['patrol-boost',run.t,car.j,desired,boost]);
        }
        return boost;
      }
    }
    const u=run.units.find(x=>x.hold&&x.present&&!x.dead&&x.seeking&&x.actor?.equals(v));
    if(!u||U(v,8)!==u.id||u.id===run.humanId)return desired;
    // The local boost increased 36.1 m/s to ~46 on the straight.
    return Math.min(desired,(u.cruise||relayTemplates.advance.speed())/1.28);
  }
  function retireForRetry(s){
    if(!run?.live||run.key!==s.key||s.phase!==6||s.sub!==6||run.failure)return;
    finish(run);
    burst?.stop();
    run=null;load=null;
    send(['retry-retired',s.key,s.time]);
  }
  return {retireForRetry,trafficDrivers(key,map){if(run?.key===key)run.trafficDrivers=map},submit,grid,tick,progress,approach,order:standings,isProfile,showLoss,endLoss,
    failed:key=>!!(run?.failure&&run.key===key),end:key=>!!(run?.end&&run.key===key)};
}

const qrMob=installMob(qrTable("pursuit"));
