'use strict';
// PC 406667. Follow only the same client vehicle that owns this pursuit
// actor. Use the engine's linear velocity setter, without a transform change.
function makeTraction(api){
  const {P,U}=api;
  checked(0x646a20,'807c240400568bf17412e8d1c7ffff84');
  checked(0x69dab0,'8b81c0010000c3cccccccccccccccccc');
  const apply=new NativeFunction(checked(0x6475f0,'558bec83e4f083ec1c8b45080f280856'),
    'void',['pointer','pointer'],'thiscall');
  const buf=Memory.alloc(32);
  const xyz=(p,i)=>[0,4,8].map(o=>p.add(i+o).readFloat());
  const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
  function bodyFor(r,u){
    const p=u.actor;
    if(!u.present||!u.id||u.id===r.humanId||!p||!api.available(r,u.j)||
       U(p,8)!==u.id||U(p,0x3e10)!==r.humanId||P(p,0x40bc).isNull())return;
    const iface=api.clientVehicle(p);
    if(iface.isNull()||U(iface,0)!==0x254d084)return;
    const view=iface.sub(0x2e0),link=P(view,0x7c);
    if(U(view,0)!==0x254d220||link.isNull()||!P(link,8).equals(p))return;
    const comp=P(view,0x410);
    if(comp.isNull()||U(comp,0)!==0x2551588)return;
    const sim=P(comp,0x84);
    if(sim.isNull()||U(sim,0)!==0x2400150||!(sim.add(0x1878).readFloat()>0))return;
    const wrapper=P(sim,0x1c0);
    if(wrapper.isNull()||U(wrapper,0)!==0x23fd3b0)return;
    const body=P(wrapper,0x90);
    if(body.isNull()||U(body,0)!==0x2609368||U(body,0xe0)!==0x2608f8c)return;
    const vel=xyz(body,0x1b0);
    if(!(relayDistance(xyz(body,0x120),r.previous[u.j])<2&&
       relayDistance(vel,xyz(p,56))<3&&Math.hypot(...xyz(body,0x1c0))<1.6))return;
    return {wrapper,body,vel};
  }
  function assist(r,u,a,q,dt){
    const swing=a.action===2&&a.started!=null;
    const shoot=a.action===1;
    const hold=shoot&&!closingShooter(a)&&q?.dot>.93&&u&&r.previous[u.j]&&q.z>=-12&&q.z<=8&&
      Math.abs(q.x)<9&&Math.abs(r.previous[u.j][1]-r.last[1])<2;
    const line=a.action===3&&a.phase==='merge'&&(a.started==null||a.warning);
    // OnTacticStarted can fire while a shooter is still far behind.
    // Stop supplying thrust as soon as the gun is engaged, even before
    // the native confirmation. A confirmed burst consumes this approach.
    if(!q||!u||!currentFormation(a,r.t)||(shoot?!closingShooter(a)&&!hold:a.started!==null&&!swing&&!line)||!r.clock.owns(r,a)||
       q.dot<.82||q.z< -110||q.z>18||Math.abs(q.x)>15||!r.previous[u.j])return;
    if(swing){
      // Only assist the inward part of a real SideRam. Stop immediately
      // on convergence or a pass across the target's centreline.
      if((Math.abs(q.x)<1.9&&Math.abs(q.z)<3.8)||Number(q.x>0)!==a.slot)a.touch=true;
      if(a.touch||r.t-a.started>.88||Math.abs(q.z)>6||Math.abs(q.x)>8)return;
    }
    const m=bodyFor(r,u);
    if(!m)return;
    const [vx,vy,vz]=m.vel,[hx,hz]=u.heading,n=Math.hypot(hx,hz);
    if(!(n>.93&&n<1.01&&Math.abs(vy)<19))return;
    const fx=hx/n,fz=hz/n,along=vx*fx+vz*fz;
    if(!(along>13&&along<130&&Math.abs(vz*fx-vx*fz)<9))return;
    const pass=a.action===3&&a.phase==='pass',goal=a.action===3?11:0;
    const delta=pass?clamp((goal-q.z)*.85,9,25):clamp((goal-q.z)*1.25,-11,15);
    let desired=Math.min(122,r.speed+delta);
    let acc=clamp((desired-along)*2.8,pass?0:-9,pass?16:10),side=0;
    if(pass||a.action===2||shoot||line){
      // Physics speed alone excludes the AI speed scalar. Close the last
      // metres using relative motion measured in the player's frame.
      const prev=a.track;
      if(!prev||r.t-prev.t>.24||prev.slot!==a.slot){
        a.track={x:q.x,z:q.z,t:r.t,slot:a.slot,vz:along-r.speed,vx:0};
      }else if(r.t-prev.t>=.085){
        const span=r.t-prev.t;
        const vz=(q.z-prev.z)/span,vx=(q.x-prev.x)/span;
        if(Math.abs(vz)>65||Math.abs(vx)>28){a.track=null;return}
        a.track={x:q.x,z:q.z,t:r.t,slot:a.slot,vz:.65*vz+.35*prev.vz,vx:.55*vx+.45*prev.vx};
      }
      const same=(q.x>0)===!!a.slot;
      if(pass){
        // A weak car can remain at the rear quarter indefinitely despite a
        // high planner demand. Add only the missing closing acceleration.
        if(q.z<2&&q.dot>.91&&r.t-a.at>.65&&a.track.vz<6&&r.speed>=55&&along<110){
          const gain=clamp((6-a.track.vz)*1.8,0,10);
          acc=Math.min(26,acc+gain);
        }
        if(a.guide&&q.z> -38&&q.z<4&&q.dot>.93&&(q.z< -7||a.x*q.x>0)){
          side=clamp((clamp((a.x-q.x)*2.1,-4,4)-a.track.vx)*2.6,-7,7);
          if(q.z> -7&&Math.abs(q.x)<2.6&&side*q.x<0)side=0;
        }
      }else if(line){
        // Hold the moving line through the native warning. The brake task
        // takes over all three controls; never continue pulling after that.
        const error=clamp((10-q.z)*1.6,-10,10)-a.track.vz;
        acc=clamp(3*error,-14,16);
        desired=along+error;
        if(q.z>5.5)side=clamp((-q.x*2.6-a.track.vx)*5,-15,15);
      }else if(shoot){
        // Close on the moving target, not on a single point behind it.
        // The first usable rear/side/front sector wins, as in rampageGunners.
        const error=clamp((1.3-q.z)*1.65,-13,22)-a.track.vz;
        acc=hold?clamp(2.4*error,-9,8):clamp(3.2*error,-15,21);
        if(along>=115)acc=Math.min(0,acc);
        desired=clamp(along+error,0,115);
        const tx=firingLane(r,u,q,a);
        if(tx!=null&&(q.z< -12||tx*q.x>=0||Math.abs(q.x)<1.1&&q.z< -6)){
          const outside=q.z< -8,cap=outside?9:5.5;
          const speedX=clamp((tx-q.x)*(outside?2.7:1.9),outside?-5:-3,outside?5:3);
          side=clamp((speedX-a.track.vx)*(outside?3.2:2.6),-cap,cap);
          if(q.z>=-10&&Math.abs(q.x)<2.8&&side*q.x<0)side=0;
        }
      }else{
        const error=clamp(-1.65*q.z,-16,26)-a.track.vz;
        acc=clamp(3.2*error,-15,19);
        if(along>=115)acc=Math.min(0,acc);
        desired=clamp(along+error,0,115);
      }
      if(swing&&r.t-a.started>=.12&&Math.abs(q.z)<4.2){
        const inward=-Math.sign(q.x)*clamp((Math.abs(q.x)-1.6)*3.2,3,7);
        side=clamp((inward-a.track.vx)*5,-18,18);
        if(side*q.x>0)side=0;
        if(!a.swung&&Math.abs(side)>1){
          a.swung=true;
          send(['side-in',r.t,u.j,u.id,a.turn,q.x,q.z,side]);
        }
      }else if(a.action===2&&!swing&&same&&Math.abs(q.x)>2.35&&Math.abs(q.x)<9&&q.z> -18&&q.z<9&&q.dot>.93&&a.guide){
        const dx=(a.slot===0?-3.3:3.3)-q.x;
        side=clamp((clamp(dx*1.6,-4,4)-a.track.vx)*2.5,-7,7);
        if(Math.abs(q.x)<3&&side*q.x<0)side=0;
      }
    }
    if(acc>0)acc=Math.min(acc,Math.max(0,unitCeiling(r,u)-along)/dt);
    if(Math.abs(acc)+Math.abs(side)<.3)return;
    // A derived address alone does not own the original allocation.
    const v=buf.add((16-(buf.toUInt32()&15))&15);
    v.writeFloat(vx+(fx*acc-fz*side)*dt);v.add(4).writeFloat(vy);
    v.add(8).writeFloat(vz+(fz*acc+fx*side)*dt);v.add(12).writeFloat(0);
    if(!P(m.wrapper,0x90).equals(m.body)||U(u.actor,8)!==u.id)return;
    apply(m.wrapper,v);
    if(r.t>=(u.tractionAt??0)){
      u.tractionAt=r.t+1;
      send(['traction',r.t,u.j,u.id,a.turn,a.action,q.z,r.speed,along,desired,acc,
        relayDistance(xyz(m.body,0x1b0),xyz(v,0)),side,swing]);
    }
  }
  return function traction(r,dt){
    if(!r.live||r.failure||!r.handoff||!r.armed||!r.humanId||
       !(dt>0&&dt<=.09&&r.speed>=30&&r.speed<=130))return;
    for(const a of r.clock.active)if(a)assist(r,r.units[a.car],a,r.relative[a.car],dt);
  };
}

