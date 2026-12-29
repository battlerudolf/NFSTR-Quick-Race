;'use strict';
// Project everything into the forward map basis, including the reverse event.
// Side +1 is the bay. Never ask an AI already on that side to cross a fence.
function makeShore(track){
  const cells=new Map(),rows=track.main;
  const bucket=(x,z)=>Math.floor(x/32)*1024+Math.floor(z/32);
  for(let i=0;i<rows.length;i++){
    const [,,x,z]=rows[i],k=bucket(x,z);
    if(!cells.has(k))cells.set(k,[]);
    cells.get(k).push(i);
  }
  function project(x,z){
    const key=bucket(x,z);
    let best=36*36,at=-1;
    for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++){
      const points=cells.get(key+1024*a+b);if(!points)continue;
      for(const i of points){
        const q=rows[i],d=(x-q[2])**2+(z-q[3])**2;
        if(d<best){best=d;at=i}
      }
    }
    if(at<=0||at>=rows.length-1)return null;
    const [s,n,u,v,fx,fz]=rows[at];
    return {s:s+(x-u)*fx+(z-v)*fz,l:(x-u)*fz-(z-v)*fx,n,fx,fz};
  }
  function along(s,l){
    let a=0,b=rows.length-1;
    while(b-a>1){const i=(a+b)>>1;if(rows[i][0]<=s)a=i;else b=i}
    const p=rows[a],q=rows[b],t=(s-p[0])/(q[0]-p[0]);
    if(!(t>=0&&t<=1))return null;
    const mix=k=>p[k]+(q[k]-p[k])*t;
    return [mix(2)+mix(5)*l,mix(3)-mix(4)*l];
  }
  const clamp=(x,l,h)=>Math.max(l,Math.min(x,h));
  function guard(key,x,z,hx,hz,vx,vz,tx,tz){
    const sign=key===902155031?1:key===2471855321?-1:0;
    if(!sign)return;
    const p=project(x,z);
    if(!p||p.s<5465||p.s>(sign<0?6838:6810)||Math.abs(p.l)>26)return;
    const dir=sign*(p.fx*hx+p.fz*hz);
    if(dir<.1)return;
    const q=project(tx,tz);
    if(!q||Math.abs(q.s-p.s)>85)return;
    // Keep the diagonal access to 486..493 open on the city bank.
    if(p.s<5640&&p.l< -12&&q.l< -15&&q.s<5624)return;
    const side=Math.abs(p.l)>2.5?Math.sign(p.l):Math.abs(q.l)>2?Math.sign(q.l):-1;
    const speed=Math.hypot(vx,vz);
    const look=clamp(speed*.42+5,10,32);
    const end=p.s+sign*look;
    if(end<5480||end>6838)return;
    // A gate at each end of the platforms, before the tagged median starts.
    const lane=s=>{
      const entry=clamp((s-5480)/51,0,1);
      const wide=clamp(Math.min((s-5800)/53,(6460-s)/70),0,1);
      return [(9.55+2.55*wide)*entry,8.2+(10.1+2.55*wide)*entry];
    };
    const [lo,hi]=lane(end);
    if(lo<.1)return;
    const l=side*p.l,t=side*q.l,drift=side*(vx*p.fz-vz*p.fx);
    const ahead=sign*(q.s-p.s),future=l+.28*drift;
    if(t>=lo&&t<=hi&&future>=lo-1.6&&future<=hi+1.6&&ahead>2)return;
    const target=clamp(t,lo,hi);
    // Across the rails the closest nav point may be behind the car. Advance
    // along the same carriageway and avoid steering at a point on the nose.
    const level=clamp(target+clamp(-drift*.14,-2,2),lo,hi);
    const point=along(end,side*level);
    if(!point||((point[0]-x)*hx+(point[1]-z)*hz)<2)return;
    return point;
  }
  return {guard,project,along};
}
if(typeof module!=='undefined')module.exports={makeShore};

function installShore(track){
  const {guard}=makeShore(track);
  let grid=null,fault=false;
  const F=(p,i)=>p.add(i).readFloat();
  function start(g){
    grid=g&&[902155031,2471855321].includes(g.key)?{key:g.key,token:g.s.key}:null;
  }
  function apply(run,ctx,U){
    if(!grid||fault)return;
    try{
      const {eax:point,esi:v,edi,esp}=ctx;
      if(!point.equals(esp.add(0x7c))||U(edi,20)!==2)return;
      const y=F(v,48);
      if(!(y>297&&y<306)||Math.abs(y-F(point,4))>5)return;
      const x=F(v,44),z=F(v,52);
      if(x< -960||x> -460||z< -970||z>310)return;
      const type=U(v,40),id=U(v,8);
      if(!id||v.add(0x5a0).readU32()&0x4000000)return;
      if(type===2){
        if((v.add(0x3c94).readU16()&0x30)!==0x20)return;
      }else if(type===1||type===8){
        if(!run?.live||run.route!==grid.key||run.failure||id===run.humanId||
           !run.units.some(u=>u.j<5&&u.present&&u.id===id&&!u.dead&&!u.hold&&!u.transfer&&!u.waiting&&u.actor?.equals(v)))return;
      }else return;
      const s=state(current());
      if(!s||s.phase!==6||s.sub!==6||s.key!==grid.token||qrStages[s.session]?.[s.index]!==grid.key)return;
      const tx=F(point,0),tz=F(point,8);
      const to=guard(grid.key,x,z,F(v,80),F(v,88),F(v,56),F(v,64),tx,tz);
      if(!to||!to.every(Number.isFinite)||Math.hypot(to[0]-x,to[1]-z)>52)return;
      point.writeFloat(to[0]);point.add(8).writeFloat(to[1]);
    }catch(e){fault=true;send(['roads-error','shore',String(e)])}
  }
  return {start,apply};
}

const qrShore=installShore(qrTable("waterfront"));

