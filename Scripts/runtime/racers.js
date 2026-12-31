const qrLighting=installQuickTOD(qrTable("lighting"),qrStages,P,U);
Interceptor.attach(checked(0xed2d14,'e8876ffaff8b4c2424c1e906f6c10174'),function(){
  if(this.context.edi.toUInt32()!==0x34b07936)return;
  const sp=this.context.esp,v=P(sp,0x28);
  if(v.isNull())return;
  const str=U(sp,0x24)&64?v.readPointer():v;
  if(str.isNull()||str.readU8()!==81||str.readU32()!==0x525f5251)return;
  const a=roster.submit(str.readUtf8String());
  if(a&&typeof qrMob!=='undefined')qrMob.submit(a);
  if(a){active=a;last='';live.reset();qrShore.start(null);qrLines.start(null);qrToll.start(null);if(music)music.reset();if(choose)choose(a.session);qrLighting.submit(a);send(['options',this.context.edi,a]);}
});
const profile=checked(0x125f170,'56578b7c240c57e8f4caffff8bf085ff');
const distance=checked(0x12616c0,'56578b7c240c57e874deffff8bf085ff');
function pace(addr,offset,fn){
  Interceptor.attach(addr,{onEnter(args){
    if(!active)return;
    const data=P(args[0],0xc0),index=data.add(12).readU16();
    const s=state(current());
    if(!s||!roster.get(s.session)||s.phase>6)return;
    if(offset===3&&typeof qrMob!=='undefined'&&qrMob.isProfile(s,index,data)){
      send(['mob-profile',index,'Hard']);return;
    }
    if(offset!==2&&!qrIndices.includes(index-offset)){send(['unexpected-profile',index,offset]);return;}
    fn(data,index);
  }});
}
pace(profile,3,(d,i)=>{
  if(d.add(0x50).readU8()!==1||Math.abs(d.add(0x10).readFloat()-0.3)>0.001)return;
  const row=d.add(16*active.difficulty).readByteArray(16);
  for(let j=1;j<=4;j++)d.add(16*j).writeByteArray(row);
  send(['profile',i,active.difficulty,d.add(16).readFloat(),d.add(20).readFloat()]);
});
pace(distance,2,(d,i)=>{
  const name=P(d,16);
  if(name.isNull())return;
  const match=/^QR\.Slot\.([1-9]|10|11)$/.exec(name.readUtf8String());
  if(!match)return;
  const slot=+match[1];
  if(!qrIndices.includes(i-(slot===1?2:slot+2)))return;
  if(slot===1)live.reset();
  if(slot>active.count){
    // A group with no spawned link can fall back to every racer.
    // Clear just this private mode's Racer flag before construction.
    if(d.add(20).readU8()===1&&d.add(21).readU8()===0)d.add(20).writeByteArray([0]);
    return;
  }
  const rival=isCheater(active,slot);
  live.mode(d,slot);
  d.add(0x18).writeFloat(Math.min(1,qrTuning.DifficultyPercent/100));
  d.add(0x20).writeFloat(qrTuning.CatchUpPercent/100);
  d.add(0x28).writeFloat(qrTuning.TargetGap);
  if(!rival){
    const b=P(d,0x1c);
    if(!b.isNull()&&b.add(16).readFloat()===-4000){
      for(const [j,x] of [-200,25,0,5,4,6,8,12].entries())b.add(16+4*j).writeFloat(x);
    }
  }
  if(slot===1)send(['pace',i,d.add(0x18).readFloat(),d.add(0x20).readFloat(),d.add(0x28).readFloat()]);
});
const poses=new Map();
function spread(g,key,selected){
  if(U(g,0)!==0x25b9ad0||U(g,0x28)-U(g,0x24)!==48)return;
  const slots=P(g,0x24),road=qrRoads[key];
  if(!road)return;
  for(const [i,a] of selected.entries()){
    const slot=P(slots,i*4);
    if(U(slot,0)!==0x25918f0){poses.clear();return;}
    poses.set(slot.toString(),{...a,base:road.grid,seen:0});
  }
  send(['spread',key,selected.map(x=>x.dist)]);
}
Interceptor.attach(checked(0x12f8060,'558bec83e4f083ec7856578bf98b7710'),{
  onEnter(a){
    if(!poses.size)return;
    this.pose=poses.get(this.context.ecx.toString());
    if(this.pose)this.out=a[0];
  },onLeave(){
    const t=this.pose;
    if(!t)return;
    const v=this.out;
    const original=[48,52,56].map(i=>v.add(i).readFloat());
    if(Math.hypot(...original.map((x,j)=>x-t.base[j]))>100)return;
    for(let i=0;i<12;i++)v.add(16*Math.floor(i/3)+4*(i%3)).writeFloat(t.m[i]);
    if(!t.seen++)send(['world',t.segment,original,t.m.slice(9)]);
  }
});
Interceptor.attach(checked(0x13d6320,'83ec685355568bd98b8bb005000033f6'),{onEnter(){
  grid=null;
  poses.clear();
  const s=state(current()),m=this.context.ecx;
  if(!s||s.phase!==6||!roster.get(s.session)||!m.equals(ptr(0x28e5c90).readPointer()))return;
  const info=P(P(m,0x5b0),0x14),key=U(info,0x64);
  if(U(info,0x60)!==3909811294||qrStages[s.session][s.index]!==key||U(m,0x5c8)!==8||U(m,0x5cc)!==4){
    send(['unexpected-grid',key,s]);return;
  }
  grid={m,key,s,next:0,stage:roster.stage(s,qrRoads[key],qrIntros[key])};
  live.start(active,grid);qrShore.start(grid);qrLines.start(grid);qrToll.start(grid);
  if(typeof qrMob!=='undefined')qrMob.grid(grid);
  if(music)music.grid(s);
  m.add(0x5c8).writeU32(active.count+1);
  m.add(0x5cc).writeU32(active.count+1);
  send(['grid',key,s.key,active.count+1,U(m,0x5cc)]);
  send(['cheater-slots',key,Array.from({length:active.rivals},(_,j)=>active.count-j)]);
},onLeave(){
  if(grid)send(['created',grid.next]);
  grid=null;
}});
Interceptor.attach(checked(0x13d59f0,'83ec30535556578bf1e882e5c5ff8d8e'),{onEnter(a){
  if(!grid)return;
  if(this.returnAddress.equals(ptr(0x13d6497))&&a[1].isNull()){
    const player=a[2].toUInt32(),r=roster.select(grid.s.session,player);
    if(!r){send(['unknown-car',player]);return;}
    grid.keys=r.keys;
    if(active.spread)spread(P(this.context.esp,0x44),grid.key,grid.stage.poses);
    send(['lineup',grid.key,r]);
  }else if(this.returnAddress.equals(ptr(0x13d6653))&&a[1].toInt32()===1&&grid.keys&&grid.next<grid.keys.length){
    a[2]=ptr(grid.keys[grid.next++]);
  }
}});
const previousObserver=transitionObserver;
transitionObserver=s=>{
  previousObserver(s);
  live.tick(s);
  if(typeof qrMob!=='undefined')qrMob.tick(s);
  if(!s||s.phase!==6||s.sub>=6)poses.clear();
  if(!s||!roster.get(s.session)||s.phase!==6||s.sub!==6||s.time>70)return;
  const stamp=s.key+':'+Math.floor(s.time/5);
  if(stamp===last)return;
  last=stamp;
  const m=ptr(0x28e5c90).readPointer(),base=P(m,0x56c),n=(U(m,0x570)-U(m,0x56c))/4;
  if(n<2||n>12||n%1)return;
  const rows=Array.from({length:n},(_,i)=>P(base,i*4));
  if(rows.every(p=>U(p,0)===0x25b6df8))send(['progress',s.time,rows.map(p=>U(p,0x2c)),rows.map(p=>Math.round(p.add(40).readFloat()))]);
};
}

