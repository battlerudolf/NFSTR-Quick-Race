'use strict';
// PC 406667: follow the spawner's sole live ServerVehicleEntity, as in
// 01270d20. Never resolve a vehicle from a position, name, or cached address.
function relayBody(r,u,api){
  if(!r.live||r.failure||!Number.isInteger(u.j)||u.j<0||u.j>=5||r.units[u.j]!==u||
     !u.present||!u.id||u.id===r.humanId||!r.actorIds?.includes(u.id)||!u.actor||
     u.cinematic||u.dead||u.hold||u.request||u.waiting||r.clock.active[u.j]||
     !api.available(r,u.j))return null;
  const {P,U}=api;
  const c=r.client[u.j].p,first=P(c,72);
  if(first.isNull()||U(c,76)-first.toUInt32()!==4||!(U(c,56)&2))return null;
  const member=P(first,0);
  if(member.isNull()||(U(member,0)&11)!==3||!P(member,36).equals(u.actor)||U(u.actor,8)!==u.id)return null;
  const head=P(r.cars[u.j].p,0xeb0);
  if(head.isNull())return null;
  const node=P(head,0);
  if(node.isNull()||node.equals(head)||!P(node,0).equals(head)||!P(head,4).equals(node))return null;
  const entry=P(node,8);
  if(entry.isNull())return null;
  const ref=P(entry,12);
  if(ref.isNull()||U(ref,0)!==0x259835c)return null;
  const car=ref.sub(0x110);
  if(U(car,0)!==0x25983c8)return null;
  const link=P(car,0xa8);
  if(link.isNull())return null;
  const actor=P(link,8);
  if(actor.isNull()||U(actor,8)!==u.id)return null;
  let physics=P(car,0x200);
  if(physics.isNull())physics=P(car,0x204);
  if(physics.isNull())return null;
  const sim=P(physics,0x94);
  if(sim.isNull()||U(sim,0)!==0x2400150)return null;
  // The host and the client have different simulation objects. Only
  // the latter supplies the HUD, and a wreck must never be recalled.
  if(P(u.actor,0x40bc).isNull())return null;
  const iface=api.clientVehicle(u.actor);
  if(iface.isNull())return null;
  const view=iface.sub(0x2e0);
  if(U(view,0)!==0x254d220||P(view,0x7c).isNull()||!P(P(view,0x7c),8).equals(u.actor))return null;
  const component=P(view,0x410);
  if(component.isNull()||U(component,0)!==0x2551588)return null;
  const client=P(component,0x84);
  if(client.isNull()||U(client,0)!==0x2400150)return null;
  const hp=client.add(0x1878).readFloat();
  if(!(hp>0&&hp<=100)||!P(entry,12).equals(ref)||!P(head,0).equals(node))return null;
  return {car,sim,view,component,client,hp};
}
function makeLiveRelay(api){
  checked(0x1270d20,'8b467c39000f84f80000008b088b4108');
  checked(0x1270e17,'e8d48d07005e8be55dc2040080be8600');
  checked(0x69e2f0,'d98178180000c3cccccccccccccccccc');
  api.clientVehicle=new NativeFunction(checked(0x1242f80,'8b89bc4000008b018b5048ffe2cccccc'),'pointer',['pointer'],'thiscall');
  const relocate=new NativeFunction(checked(0x12e9bf0,'558bec83e4f081ec240100005356578b'),'void',
    ['pointer','pointer','pointer','pointer','int','int','int'],'thiscall');
  const scratch=Memory.alloc(128);
  function resolve(r,u){
    try{return relayBody(r,u,api)}
    catch(e){if(!/access violation accessing/i.test(String(e)))throw e;return null}
  }
  function move(r,u,row,speed){
    if(u.transfer||r.t<(u.retryMove||0)||!Number.isFinite(speed)||speed<0||
       speed>relayTemplates.recall.speed(145))return false;
    const body=resolve(r,u);
    if(!body){
      if(!u.blocked){send(['relay-ineligible',u.j,r.t,u.id]);u.blocked=true}
      u.retryMove=r.t+.5;return false;
    }
    const pose=relayPose(row);
    if(!pose.every(Number.isFinite))return false;
    const mat=scratch.add((16-(scratch.toUInt32()&15))&15),velocity=mat.add(64),zero=mat.add(80);
    for(let i=0;i<16;i++)mat.add(i*4).writeFloat(i%4===3?(i===15?1:0):pose[3*Math.floor(i/4)+i%4]);
    for(let i=0;i<4;i++){velocity.add(i*4).writeFloat(i===3?0:speed*pose[6+i]);zero.add(i*4).writeFloat(0)}
    // Same reset flags as the game's NFSAIActorSpawner. No Unspawn,
    // Spawn, vehicle replacement, health override or visual repair.
    const next={...body,id:u.id,at:r.t,arc:row[0],dest:relayXYZ(row),speed};
    u.transfer=next;
    relocate(body.car,mat,velocity,zero,0,0,0);
    u.safeUntil=Infinity;
    send(['relay-transfer',u.j,r.t,u.id,body.car,body.view,body.client,body.hp,row[0],speed]);
    return true;
  }
  function observe(r,u,p){
    const prev=u.transfer;
    if(!prev)return;
    const dt=r.t-prev.at,d=relayDistance(p,prev.dest);
    if(d>Math.max(14,prev.speed*dt+8)&&dt<.65)return;
    const now=resolve(r,u);
    if(!now&&dt<.65)return;
    const ok=now&&u.id===prev.id&&now.car.equals(prev.car)&&now.sim.equals(prev.sim)&&
      now.view.equals(prev.view)&&now.client.equals(prev.client)&&now.component.equals(prev.component)&&
      now.hp<=prev.hp+.001&&
      d<=Math.max(14,prev.speed*dt+8);
    u.transfer=null;u.safeUntil=r.t;
    if(!ok){
      u.anchor=null;u.retryMove=r.t+2;
      send(['relay-transfer-miss',u.j,r.t,prev.id,u.id,d,prev.hp,now?.hp]);return;
    }
    u.anchor={arc:prev.arc,pos:p,id:u.id};u.behind=0;u.recall=false;
    send(['relay-preserved',u.j,r.t,u.id,now.car,now.view,now.client,prev.hp,now.hp,d,dt]);
  }
  return {move,observe};
}
if(typeof module!=='undefined')module.exports={relayBody,makeLiveRelay};

