// native.py concatenates the files as one script. Only Rampage declares
// rampageClock (hoisted); do not change Classic or the old experimental QR.
if(typeof rampageClock==='function')installRaceAwards();
function installRaceAwards(){
  const P=(p,k=0)=>p.add(k).readPointer(),U=(p,k=0)=>p.add(k).readU32(),F=(p,k)=>p.add(k).readFloat();
  // police-branches.tsv: a physically shorter fork (>=30 m) or a secret
  // path. Avoid awarding One Track Mind for an unavoidable result.
  const shortcuts=new Set([
    404694020,4227477213,1903427309,3237798227,639338014,3133552572,3367355324,3155576792,
    2712873868,3789417884,2524203739,1779073641,1527338055,2999650402,1816023978,1061473582,
    1385412676,3562064780,1561600791,3590184034,1089393083,12380388,1167711938,995641059,
    3800723461,615171447,2793258518,583799871,335028720,1871112108,1511544472,1029048163,
    2626040943,2868701210,3186850262,85410657
  ]);
  const titles={6:'LEADINGTHEPACK',8:'THEFLASH',9:'ONETRACKMIND',11:'CLEANRUN',12:'THREADER',
    14:'SPEEDDEMON',15:'DEVASTATOR',18:'THRUSTMOVE',27:'SLOWANDSTEADY'};
  // Check all instruction boundaries before attaching. The probe in
  // experiment/awards-probe.js can run alongside these two sites.
  checked(0x87567f,'837f20017521f30f108630280000f30f5a4c24400f5ac0f2');
  checked(0x8756dc,'ff86582a000083be582a00001e7515518bced91c24899e582a0000e824f4ffff');
  checked(0x874cb5,'8b7f108b0d788f880257e89c186b0085c0742a8bc8e8c1936b0085c0741f8d48');
  checked(0xf26560,'8b4424043b4108720533c0c204008b89c00000008b0481c20400');
  checked(0xf2e090,'568bb11803000085f6');
  checked(0x11cb400,'8b411085c074048b4008c3');
  checked(0x1403789,'8b45148b7d1033db894424143bf874418da4240000000083fb0373678b0f');
  const sample=checked(0x8756a7,'8b4c243c8b96c82900008b86c4290000');
  const pick=checked(0x140378f,'33db894424143bf874418da424000000');
  const selected=Memory.alloc(12);
  let race=null;
  const previous=transitionObserver;
  transitionObserver=s=>{
    previous(s);
    if(!s||s.key!==race?.key||!(s.phase===6&&s.sub>=6||s.phase===7&&s.sub===7))race=null;
  };
  // ID is the race slot, not the actor ID, car key or row index. Re-read all
  // pointers each time. Client rows may be sorted in a different order.
  function grid(server){
    const m=P(ptr(server?0x28e5c90:0x28824f8)),off=server?0x56c:0x3c;
    if(m.isNull())return;
    const b=P(m,off),n=(U(m,off+4)-b.toUInt32())/4;
    if(b.isNull()||n<2||n>12||n%1)return;
    const rank=[];
    let seen=0;
    for(let i=0;i<n;i++){
      const p=P(b,4*i);
      if(p.isNull()||U(p)!==(server?0x25b6df8:0x247a798))return;
      const id=U(p,16),place=U(p,32);
      if(id>=n||rank[id]||place<1||place>n||(seen&(1<<place)))return;
      if(server&&U(p,20)!==(id?1:0))return;
      // The client may still be in the intro or already in the outro while
      // the server is in 6:6. Match the local check in 00875674.
      if(!server&&!id&&U(p,24)!==6)return null;
      rank[id]=place;seen|=1<<place;
    }
    return rank;
  }
  // Same client player lookup as 00874CB5. Use the same linear velocity
  // vector and instant for everyone, including the human. No AI target speed.
  function speeds(r){
    const n=r.n,miss=(tag,i=-1)=>{r.missing??=[tag,i,r.frames]};
    const players=P(ptr(0x2888f78));
    if(players.isNull()||U(players,8)<n)return miss('players');
    const slots=P(players,0xc0);
    if(slots.isNull()||!P(slots).equals(P(players,0xbc)))return miss('local');
    const ids=new Set(),v=[];
    for(let i=0;i<n;i++){
      const owner=P(slots,i*4);
      if(owner.isNull())return miss('owner',i);
      const view=P(owner,0x318);
      if(view.isNull()||U(view)!==0x254d220)return miss('view',i);
      const link=P(view,0x7c);
      if(link.isNull())return miss('link',i);
      const a=P(link,8);
      if(a.isNull()||(a.add(0x3c94).readU16()&0x30)!==(i?0x20:0x10))return miss('actor',i);
      const id=U(a,8),speed=Math.hypot(F(a,56),F(a,60),F(a,64));
      if(!id||ids.has(id)||!(speed>=0&&speed<180))return miss('velocity',i);
      ids.add(id);v.push(speed);
    }
    return v;
  }
  function track(r,c){
    const dt=F(c.esp,0x3c),tick=U(c.esi,0x2a58);
    const rank=grid(false);
    if(rank===null)return;
    if(!rank||!(dt>=0&&dt<=1)||tick>=30||r.n&&r.n!==rank.length){r.issue='grid';return}
    if(!r.n){
      r.n=rank.length;
      for(const field of ['lead','peak','passes','flash'])r[field]=Array(r.n).fill(0);
    }
    if(r.tick!=null&&tick!==(r.tick+1)%30)r.issue='tick';
    r.tick=tick;
    r.frames++;
    // Keep comparisons of positions independent of vehicle availability.
    const first=rank.indexOf(1);
    r.lead[first]=Math.fround(r.lead[first]+dt);
    let v;
    try{v=speeds(r)}catch(e){r.missing??=[String(e),-1,r.frames]}
    if(v){
      r.motion++;
      for(let i=0;i<r.n;i++)r.peak[i]=Math.max(r.peak[i],v[i]);
    }
    // 008756DC increments the counter. Only every 30th update reaches
    // 00874B20, which adds max(previous place - current place, 0).
    if(tick!==29)return;
    const old=U(c.esi,0x292c);
    if(old!==(r.last?.[0]??0))r.passGap??=[old,r.last?.[0]??0,r.frames];
    if(r.last)for(let i=0;i<r.n;i++){
      const gained=r.last[i]-rank[i];
      if(gained<=0)continue;
      r.passes[i]+=gained;
      if(v)r.flash[i]=Math.max(r.flash[i],v[i]);
      else r.flashGap=true;
    }
    r.last=rank;
  }
  Interceptor.attach(sample,function(){
    try{
      const c=this.context,s=state(current());
      if(s?.phase!==6||s.sub!==6||!c.esi.equals(P(ptr(0x28824f0))))return;
      if(!race||race.key!==s.key)race={key:s.key,frames:0,motion:0};
      if(!race.issue)track(race,c);
    }catch(e){if(race)race.issue=String(e)}
  });
  // The actual, single local StatsReport. Never insert empty bot reports.
  function report(){
    const mgr=P(ptr(0x28e5c88));
    if(mgr.isNull()||U(mgr,24)!==1)return;
    const node=ptr((U(mgr,20)&~1)>>>0);
    if(node.isNull()||U(node,12)!==0||U(node,24)!==1)return;
    return {lead:F(node,16),flash:F(node,20),peak:F(node,32),nitro:U(node,64),
      clean:U(node,68),dirty:U(node,72)};
  }
  function qualify(ok,r,h){
    const best=x=>x[0]>0&&x[0]===Math.max(...x);
    if(best(r.lead)&&Math.abs(h.lead-r.lead[0])<.001)ok.add(6);
    if(r.motion===r.frames&&Math.min(...r.peak)>0&&Math.max(...r.peak)>Math.min(...r.peak)){
      if(best(r.peak))ok.add(14);
      if(r.peak[0]===Math.min(...r.peak))ok.add(27);
    }
    if(r.passGap||!r.last||r.passes[0]!==h.clean+h.dirty)return;
    if(!r.flashGap&&best(r.flash)&&h.flash>0)ok.add(8);
    // A bot cannot have more dirty or nitro passes than its TOTAL gains.
    // This proves some wins (ties count) without inventing bot contacts.
    const bound=Math.max(...r.passes.slice(1));
    if(h.dirty>0&&h.dirty>=bound)ok.add(15);
    if(h.nitro>0&&h.nitro<=r.passes[0]&&h.nitro>=bound)ok.add(18);
  }
  Interceptor.attach(pick,function(){
    const c=this.context,s=state(current());
    if(s?.phase!==7||s.sub!==7||U(c.ebp,12)!==0)return;
    const begin=c.edi,end=c.eax,n=(end.toUInt32()-begin.toUInt32())/4;
    if(n<1||n>28||n%1||!P(c.ebp,16).equals(begin)||!P(c.ebp,20).equals(end))return;
    const ids=[],kept=[],ok=new Set([11,12]),route=qrStages[s.session]?.[s.index];
    if(shortcuts.has(route))ok.add(9);
    const r=race?.key===s.key?race:null;
    let h,final;
    try{
      final=grid(true);
      if(!final||final[0]!==1||qrMob.failed(s.key))ok.clear();
      else if((h=report())&&r&&!r.issue&&r.n===final.length)qualify(ok,r,h);
      for(let i=0;i<n;i++){
        const a=P(begin,4*i),id=U(a,28);
        ids.push(id);
        if(!ok.has(id)||kept.length===3||P(a,12).readUtf8String()!=='ID_ACCOLADE_'+titles[id]+'_NAME')continue;
        selected.add(4*kept.length).writePointer(a);
        kept.push(id);ok.delete(id);
      }
    }catch(e){
      kept.length=0;
      send(['unexpected-awards',s.key,String(e)]);
    }
    // At 0140378F only the local begin/end registers remain to be consumed.
    // No writes to the original vector. Native GUID lookup, empty padding,
    // delivery, XP, level-up and UI stay together, even with no awards.
    c.edi=selected;
    c.eax=selected.add(4*kept.length);
    send(['post-awards',s.key,route,ids,kept,final||null,h||null,r]);
  });
  send(['post-awards-ready',1]);
}

