'use strict';
function policeNative(config,api){
  const {P,U,order}=api;
  const drive=new NativeFunction(checked(0x1265a20,'83ec34568bf18b4e38f6c10875138b44'),'void',['pointer','pointer'],'thiscall');
  const move=new NativeFunction(checked(0x11837d0,'8b4424046a0150e804c0ffffc20400cc'),'void',['pointer','pointer'],'thiscall');
  const on=order(0x8ba423e4),off=order(0xf90216b1);
  const enter=order(201149837),cross=order(211736858),avoid=order(205894224);
  const sides=[
    ['client','f8 fe 54 02',0x254fef8,0xf64cd0,'56578b7c240c578bf1e8123322008b47'],
    ['server','90 e2 59 02',0x259e290,0x135a630,'568b74240857568bf9e8b2d9e2ff8b47']
  ];
  const buffer=Memory.alloc(96);
  const handlers=sides.map(([side,pattern,vt,handler,bytes])=>({
    side,pattern,vt,event:new NativeFunction(checked(handler,bytes),'void',['pointer','pointer'],'thiscall')
  }));
  // Capture the private records as they are loaded. Confirm both realms
  // once the grid exists; never keep a pointer across a level change.
  for(const [i,h] of handlers.entries()){
    const ctor=i?checked(0x135a510,'558bec83e4f051538b5d0c56578b7d08'):checked(0xf64a50,'558bec83e4f083ec1453568b7508578b');
    Interceptor.attach(ctor,function(args){
      if(!api.active())return;
      const d=args[1],j=-6100-d.add(0x44).readFloat();
      if(!Number.isInteger(j)||j<0||j>=config.propSlots||d.add(0x54).readU8()>1)return;
      if(d.add(12).readU16()!==0||d.add(16).readFloat()!==1||d.add(36).readFloat()!==1||d.add(56).readFloat()!==1)return;
      const mesh=P(d,0x74);
      if(mesh.isNull()||P(mesh,12).isNull()||!P(mesh,12).readUtf8String().toLowerCase().endsWith('/sawhorse_policea_mesh'))return;
      const l=api.stage();
      if(l){
        // Initialize through the normal world setup. These private models
        // start under the level and remain owned by it for the entire leg.
        d.add(0x54).writeByteArray([1]);
        l.boards[h.side][j]={...h,p:ptr(this.context.ecx.toUInt32()),d:ptr(d.toUInt32()),j};
      }
    });
  }
  function collect(r){
    send(['police-boards',r.boards.client.filter(valid).length,r.boards.server.filter(valid).length,
      ...['client','server'].map(side=>r.boards[side].map(b=>valid(b)?U(b.p,8)&0x8000:0))]);
  }
  function transform(p){
    const a=P(p,28);
    return U(p,8)&0x20000?a.add(16+80*a.add(6).readU8()):a;
  }
  const valid=b=>b&&U(b.p,0)===b.vt&&P(b.p,20).equals(b.d);
  const wood=(function woodPhysics({U,P,order,on,valid,transform,move}){
  const setBody=new NativeFunction(checked(0x64c5d0,'558bec83e4f083ec58568b75080f285e'),
    'void',['pointer','pointer'],'thiscall');
  const registered=new NativeFunction(checked(0x6432d0,'8b81900000008b493850e801b4fcffc3'),
    'uint8',['pointer'],'thiscall');
  const addBody=new NativeFunction(checked(0x646c50,'83ec0c5355568bf18b5e1c5783cfffc1'),
    'void',['pointer'],'thiscall');
  const enablePart=new NativeFunction(checked(0x650e90,'538b5c2408558be98b451c2500000040'),
    'void',['pointer','uint'],'thiscall');
  const resetClient=new NativeFunction(checked(0xf6a560,'535556578bf98b77188b6e7483c67033'),
    'void',['pointer'],'thiscall');
  checked(0x1358440,'568bf185f674058d4e2ceb0233c98b46');
  checked(0x1358de0,'5355568be98b751083c670578b7e0433');
  const reset=order(0x0db4b330);
  const xyz=m=>[48,52,56].map(i=>m.add(i).readFloat());
  const aligned=m=>!(m.toUInt32()&15);
  function read(b){
    if(!valid(b))return null;
    const server=b.side==='server',p=b.p,ph=P(p,server?0x3c:0x40);
    if(ph.isNull()||U(ph,0)!==0x23fca08)return null;
    const body=P(ph,0x90);
    if(body.isNull()||!aligned(body))return null;
    const vec=server?0x60:0xd0,begin=P(p,vec);
    const part=!begin.isNull()&&begin.add(4).equals(P(p,vec+4))?P(begin,0):null;
    const known=part&&!part.isNull()&&U(part,0)===(server?0x259a940:0x25509a8);
    const n=U(ph,0x74),state=known?part.add(0x1c).readU8():null;
    return {ph,body,state,part:known?part:null,n,mask:n===1?U(ph,0x70)&1:null,
      hp:known&&server?part.add(0x44).readFloat():null,world:!!U(body,8)};
  }
  function note(b,label,x,t){
    if(!x){
      const ph=P(b.p,b.side==='server'?0x3c:0x40);
      send(['wood-unsupported',t,b.j,b.side,ph.isNull()?null:U(ph,0).toString(16)]);
      return;
    }
    send(['wood-'+label,t,b.j,b.side,x.state,x.hp,x.mask,x.world,
      xyz(transform(b.p)),xyz(x.body.add(0xf0)),x.n,x.body.add(0xe8).readU8()]);
  }
  // The disabled part is still owned by the model. Restore it only on
  // reuse, after the last deployment has been returned below the level.
  function prepare(b,t){
    if(!(U(b.p,8)&0x8000))b.event(b.p,on);
    let x=read(b);
    if(!x||!(U(b.p,8)&0x8000)){note(b,'disabled',x,t);return false}
    const hpTable=x.hp===null?null:P(x.part,0x38);
    if(x.state===1||(x.state===0&&hpTable&&!hpTable.isNull()&&x.hp<hpTable.readFloat())){
      if(x.n!==1||!P(x.part,0x10).equals(x.ph)||b.side==='server'&&hpTable.isNull()){
        note(b,'reset-guard',x,t);return false;
      }
      if(b.side==='server'){
        if(U(b.p,0x2c)!==0x259e268)return false;
        if(P(b.p,0x30).equals(b.p.add(0x2c))&&!U(b.p,0x70))return false;
        b.event(b.p,reset);
      }else{
        if(U(b.p,0x28)!==0x254fed8)return false;
        resetClient(b.p.add(0x28));
      }
      x=read(b);
      note(b,'reset',x,t);
      if(!x||x.state!==0)return false;
    }
    if(x.state===0&&x.mask===0&&P(x.part,0x10).equals(x.ph)){
      enablePart(x.ph,0);
      x=read(b);
      note(b,'enabled',x,t);
      if(!x)return false;
    }
    if(x.state!==null&&x.state!==0||x.mask===0){note(b,'unready',x,t);return false}
    return true;
  }
  function relocate(b,matrix,show,t){
    const x=read(b);
    if(!x||!aligned(matrix)){note(b,'invalid',x,t);return false}
    const before=xyz(x.body.add(0xf0));
    move(b.p,matrix);
    b.shown=true; // rollback also covers failures after the visual move
    const tr=transform(b.p);
    if(!aligned(tr))return false;
    const intermediate=xyz(x.body.add(0xf0));
    setBody(x.ph,tr);
    if(show&&!registered(x.ph)&&x.mask===1&&x.state===0)addBody(x.ph);
    const y=read(b);
    if(!y)return false;
    const actual=y.body.add(0xf0);
    let error=0;
    for(let i=0;i<64;i+=4)if(i%16!==12)
      error=Math.max(error,Math.abs(actual.add(i).readFloat()-matrix.add(i).readFloat()));
    const active=!!registered(y.ph);
    if(show)send(['wood-sync',t,b.j,b.side,before,intermediate,xyz(actual),error,active]);
    note(b,show?'placed':'home',y,t);
    b.woodState=[y.state,y.hp,y.mask,y.world].join('/');
    b.woodNext=t+.15;
    const ok=error<.025&&(!show||active);
    if(!show&&ok)b.shown=false;
    if(!ok)send(['wood-mismatch',t,b.j,b.side,show,error,active]);
    return ok;
  }
  function sample(r){
    for(const side of ['server','client'])for(const b of r.boards[side]){
      if(!b?.shown||r.t<b.woodNext||!valid(b))continue;
      b.woodNext=r.t+.1;
      const x=read(b);
      if(!x)continue;
      const key=[x.state,x.hp,x.mask,x.world].join('/');
      if(key!==b.woodState){b.woodState=key;note(b,'state',x,r.t)}
    }
  }
  return {prepare,relocate,sample};
})({U,P,order,on,valid,transform,move});
  function hide(r){
    if(!r.boards)return;
    for(const side of ['server','client'])for(const b of r.boards[side]){
      if(!valid(b)||!b.shown)continue;
      // Move the entire rigid body and its lamps out of the playable
      // area. Keep the physics instance alive until normal layer teardown.
      if(!b.home)continue;
      if(!wood.relocate(b,b.home,false,r.t))
        send(['wood-hide-failed',r.t,b.j,b.side]);
    }
  }
  function place(r,rows){
    hide(r);
    if(!rows.length)return true;
    if(!r.boards||!rows.every((_,j)=>valid(r.boards.server[j])&&valid(r.boards.client[j])))return false;
    // Keep the allocation itself captured by place(). An aligned pointer
    // alone does not keep the backing storage alive between loads.
    const matrix=buffer.add((16-(buffer.toUInt32()&15))&15);
    for(const [j,row] of rows.entries()){
      const pose=row.woodPose||relayPose(row);
      if(!pose.every(Number.isFinite)){hide(r);return false}
      for(let k=0;k<12;k++)matrix.add(16*Math.floor(k/3)+4*(k%3)).writeFloat(pose[k]);
      matrix.add(60).writeFloat(1);
      for(const side of ['server','client']){
        const b=r.boards[side][j];
        if(!b.home){
          const storage=Memory.alloc(96);
          b.storage=storage;b.home=storage.add((16-(storage.toUInt32()&15))&15);
          const tr=transform(b.p);
          for(let k=0;k<16;k++)b.home.add(4*k).writeFloat(tr.add(4*k).readFloat());
          if(b.home.add(52).readFloat()>-400){hide(r);return false}
        }
        if(!wood.prepare(b,r.t)||!wood.relocate(b,matrix,true,r.t)){
          send(['wood-place-failed',r.t,b.j,b.side]);hide(r);return false;
        }
        const m=transform(b.p),pos=[48,52,56].map(k=>m.add(k).readFloat());
        if(!(U(b.p,8)&0x8000)||relayDistance(pos,relayXYZ(row))>.12){
          send(['police-board-mismatch',j,side,U(b.p,8),pos,relayXYZ(row)]);hide(r);return false;
        }
      }
    }
    return true;
  }
  function announce(r,j,what){
    const c=r.client[j];
    if(!c||U(c.p,0)!==0x2590798||!P(c.p,16).equals(c.d)||!(U(c.p,56)&1))return false;
    drive(c.p,what==='enter'?enter:what==='break'?cross:avoid);
    return true;
  }
  return {collect,place,hide,announce,sample:wood.sample};
}

'use strict';
// PC 406667. Follow the actual outcome reported by the player's blockade.
// Use the native XPBonusEntity award path, the localized CopBusterXP keys,
// and the shared gameplay category. Rebind the category on every outcome.
function makePoliceFeedback(debug){
  const P=(p,i)=>p.add(i).readPointer(),U=(p,i)=>p.add(i).readU32();
  const valid=p=>!p.isNull()&&p.toUInt32()>65535;
  checked(0x80290d,'8b4114d940708b5068518b486cd91c24');
  const award=new NativeFunction(checked(0x7f8f80,'8b44240c83ec205556578bf9d947286a'),
    'void',['pointer','pointer','pointer','uint','float'],'thiscall');
  checked(0x7f6ba4,'c70674f54602c7076cf54602895e24f3');
  checked(0x8764a7,'c70650a84702c7450048a84702c74608');
  const defs={
    dodged:[0,'ID_XP_CLEANPASS',Memory.allocUtf8String('ID_XP_ROADBLOCKCLEAN'),50,0x28c0],
    broken:[1,'ID_XP_DIRTYPASS',Memory.allocUtf8String('ID_XP_ROADBLOCKDIRTY'),25,0x28c4]
  };
  let notifications=0;
  const taken=Memory.allocUtf8String('ID_XP_COPTAKEDOWN'),pending=[];
  let nativeCredits=0,inDispatch=false;
  function get(label){
    const [i,match,id,points,field]=defs[label];
    const base=ptr(0x2882500).readPointer(),stats=ptr(0x28824f0).readPointer();
    if(!valid(base)||!valid(stats))return;
    const manager=base.add(8);
    if(U(manager,0)!==0x246f574||U(stats,0)!==0x247a850)return;
    const info=P(manager,0x2c);
    if(!valid(info))return;
    const lists=P(info,0x1c);
    if(!valid(lists)||U(lists,-4)!==6)return;
    const list=P(lists,0);
    if(!valid(list)||U(list,-4)!==8)return;
    const b=P(list,i*4);
    if(!valid(b)||U(b,28)!==points||!valid(P(b,20))||P(b,20).readUtf8String()!==match||
       !valid(P(b,24))||P(b,24).add(0x15).readU8()!==1)return;
    return {manager,category:P(b,24),id,stats:U(stats,field),points};
  }
  if(debug){
    for(const [a,bytes,label] of [[0x8cbe80,'a1f024880256578bb8c02800008bf18b','dodged'],
      [0x8cbed0,'a1f024880256578bb8c42800008bf18b','broken']]){
      let once=false;
      Interceptor.attach(checked(a,bytes),function(){
        if(once)return;once=true;send(['trial-road-check',label,this.context.ecx]);
      });
    }
  }
  Interceptor.attach(checked(0x7dd2b0,'81ec4401000056578d4c240ce80f75a8'),function(args){
    const d=args[0],length=U(d,4)-U(d,0);
    if(length<1||length>=100)return;
    const id=P(d,0).readUtf8String(length);
    if(id==='ID_XP_ROADBLOCKCLEAN'||id==='ID_XP_ROADBLOCKDIRTY')notifications++;
    if(id==='ID_XP_COPTAKEDOWN'&&!inDispatch)nativeCredits++;
    if(debug)send(['trial-xp-hud',id,U(d,16)]);
  });
  function watch(live,t){
    if(!live.entered||live.feedbackDone)return;
    if(!live.before){
      const avoided=get('dodged'),broken=get('broken');
      if(!avoided||!broken||!avoided.category.equals(broken.category)){
        if(debug){
          const mgr=ptr(0x2882500).readPointer().add(8),stats=ptr(0x28824f0).readPointer();
          const info=valid(mgr)?P(mgr,0x2c):ptr(0),lists=valid(info)?P(info,28):ptr(0);
          const a=valid(lists)&&U(lists,-4)===6?P(lists,0):ptr(0);
          send(['trial-xp-missing',valid(mgr)&&U(mgr,0),valid(stats)&&U(stats,0),info,valid(lists)&&U(lists,-4),
            valid(a)&&U(a,-4),valid(a)&&U(a,-4)===10&&[8,9].map(i=>{
              const v=P(a,i*4);return valid(v)&&[U(v,0),U(v,28),U(v,32),P(v,20),P(v,24)];
            })]);
        }
        live.feedbackDone=true;return;
      }
      live.before={dodged:avoided.stats,broken:broken.stats,notifications};
      if(debug)send(['trial-xp-counts',live.before]);
    }
    if(!live.response||t-live.response.at<.35)return;
    live.feedbackDone=true;
    const label=live.response.result,o=get(label),other=label==='dodged'?'broken':'dodged';
    const second=get(other);
    if(!o||!second)return;
    if(debug)send(['trial-xp-after',label,o.stats,second.stats,notifications]);
    // The local track has eight gameplay bonuses. StatsMgr still counts
    // the maneuver; require exactly one matching, unannounced result.
    if(notifications!==live.before.notifications||o.stats!==live.before[label]+1||second.stats!==live.before[other])return;
    if(debug)send(['trial-xp-dispatch',label,U(o.manager,0x50),o.manager.add(0x28).readFloat()]);
    award(o.manager,o.category,o.id,o.points,2.5);
    if(debug)send(['trial-xp-dispatched',label,U(o.manager,0x50)]);
    send(['police-award',label,o.points,t]);
  }
  watch.reset=()=>{pending.length=0;nativeCredits=0};
  watch.credit=(id,t)=>pending.push({id,t});
  watch.settle=t=>{
    while(pending.length&&t-pending[0].t>=.45){
      const e=pending.shift();
      if(nativeCredits){nativeCredits--;send(['patrol-xp-native',e.id,t]);continue}
      const base=get('broken');if(!base)continue;
      inDispatch=true;
      try{award(base.manager,base.category,taken,100,2.5)}finally{inDispatch=false}
      send(['patrol-xp',e.id,100,t]);
    }
  };
  return watch;
}

