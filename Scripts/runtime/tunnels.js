// Local steering only. A vehicle commits to its nearest opening before
// the islands, and remains on that side until it clears the guardrails.
function portalAim(x,z,hx,hz,vx,vz,tx,tz,previous){
  if(!(x>=1691&&x<=1800&&z>=-1309&&z<=-1276&&hx<-.6&&vx< -3))return;
  const lane=previous??(z< -1295.1?-1299.7:z< -1286.35?-1290.55:
    x<1765?-1281.55:-1290.55);
  const speed=Math.hypot(vx,vz),ahead=x-tx;
  const look=Math.min(28,Math.max(10,speed*.45));
  const projected=z+.25*vz;
  if(Math.abs(tz-lane)<1.25&&Math.abs(projected-lane)<1.35&&ahead>3)
    return {lane};
  const target=lane+Math.max(-1,Math.min(1,-vz*.14));
  if((target-z)*hz-look*hx<3)return;
  return {lane,point:[x-look,target]};
}
function parkAim(x,z,hx,hz,vx,vz,tx,tz,previous,pursuit=false){
  const fx=-.637,fz=.771,arc=(x+265)*fx+(z-146)*fz;
  const lateral=(x+265)*fz-(z-146)*fx;
  if(arc< -81||arc>28||Math.abs(lateral)>20||hx*fx+hz*fz<.6||vx*fx+vz*fz<3)return;
  const drift=vx*fz-vz*fx,requested=(tx+265)*fz-(tz-146)*fx;
  // A chaser cutting across the centre can still be aimed at the island
  // when its nose has already crossed. Commit using the direction of travel.
  const side=lateral+(pursuit?Math.max(-1.5,Math.min(1.5,drift*.25)):0);
  const lane=previous??(lateral< -8.5?-13:lateral>8.6?13:side>0?4.6:-4.6);
  if(Math.abs(requested-lane)<1&&Math.abs(lateral+.28*drift-lane)<1.3&&
     (tx-x)*fx+(tz-z)*fz>3)return {lane,arc};
  const edge=pursuit&&arc< -12&&Math.abs(lane)<6?
    Math.max(0,Math.min(1,(3.4-Math.sign(lane)*(lateral+.2*drift))/1.4)):0;
  const look=Math.min(27-10*edge,Math.max(10,Math.hypot(vx,vz)*.42));
  const shift=lane-lateral-Math.max(-.9,Math.min(.9,drift*.14))+Math.sign(lane)*edge*.85;
  const X=x+fx*look+fz*shift,Z=z+fz*look-fx*shift;
  if((X-x)*hx+(Z-z)*hz<3)return;
  return {lane,arc,point:[X,Z]};
}
function makePortal(){
  const lanes=new Map();
  let token=null,route=null,disabled=false;
  function start(g){
    route=g?.key;
    token=[2868701210,3607652224].includes(route)?g.s.key:null;
    lanes.clear();
  }
  function apply(run,ctx,U){
    if(!token||disabled)return;
    try{
      const {eax:p,esi:v,edi,esp}=ctx;
      if(!p.equals(esp.add(0x7c))||U(edi,20)!==2)return;
      const F=(a,i)=>a.add(i).readFloat();
      const x=F(v,44),y=F(v,48);
      const park=route===3607652224;
      if(park?(x< -345||x> -180||y<172||y>182):(x<1691||x>1800||y<162||y>169))return;
      if(Math.abs(F(p,4)-y)>5)return;
      const id=U(v,8),type=U(v,40);
      if(!id||U(v,0x5a0)&0x4000000)return;
      if(type===2){
        if((v.add(0x3c94).readU16()&48)!==32)return;
      }else if(type===1||type===8){
        if(!run?.live||run.route!==route||run.failure||run.humanId===id||
          !run.units.some(u=>u.j<5&&u.present&&u.id===id&&!u.dead&&!u.hold&&!u.transfer&&!u.waiting&&u.actor?.equals(v)))return;
      }else return;
      const s=state(current());
      if(!s||s.phase!==6||s.sub!==6||s.key!==token||qrStages[s.session]?.[s.index]!==route)return;
      const z=F(v,52),prev=lanes.get(id);
      const lane=prev&&Math.hypot(x-prev.x,z-prev.z)<32&&Math.abs(s.time-prev.t)<.4?prev.lane:null;
      const a=(park?parkAim:portalAim)(x,z,F(v,80),F(v,88),F(v,56),F(v,64),F(p,0),F(p,8),lane,type!==2);
      if(!a)return;
      if(park?a.arc>=(type===2?-43:-64):x<=1768)lanes.set(id,{lane:a.lane,t:s.time,x,z});
      if(a.point?.every(Number.isFinite)){
        p.writeFloat(a.point[0]);p.add(8).writeFloat(a.point[1]);
      }
    }catch(e){disabled=true;send(['portal-error',String(e)])}
  }
  return {start,apply};
}
if(typeof module!=='undefined')module.exports={portalAim,parkAim};

const qrToll=makePortal();

