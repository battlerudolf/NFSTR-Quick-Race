'use strict';
function makeRouteLines(){
  const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
  // Keep the crossing in the open span between the supports at -745 and
  // -661. The two construction sites at -971 and -789 close the east bank.
  function corridor(z){
    if(z< -990)return 541.5+clamp((-990-z)/100,0,1)*19;
    if(z< -735)return 541.5;
    return 541.5+clamp((z+735)/64,0,1)*14.5;
  }
  function anchor(a){
    if(!a||a[2]<520||a[2]>581||a[3]<61||a[3]>67||a[4]< -1060||a[4]> -505)return a;
    const target=corridor(a[4]);
    // No fresh deployment during a lateral transition or on the bridge kink.
    if(a[4]< -979||a[4]> -815&&a[4]< -600||a[4]>-547)return null;
    const b=a.slice();
    b[2]=target;
    b[5]=0;b[6]=0;b[7]=Math.sign(a[7]);
    return b;
  }
  // World axes; z increases from the bridge to Lower Wacker. The middle
  // row of columns is not represented in the 25 m traffic cross section.
  function columns(sign,q){
    const {x,y,z,hx,hz,vx,vz,tx,tz}=q;
    if(x<522||x>581||y<60||y>67||z< -1130||z> -437||hz*sign<.35||vz*sign<1)return;
    const look=clamp(Math.hypot(vx,vz)*.39,10,27),end=z+look*sign;
    if(end< -1090||end> -462)return;
    let lane=corridor(end);
    const transition=z> -752&&z< -651;
    // Give the front tyres a lead into the open span. Do not reverse
    // the command halfway just because the rear axle is still crossing.
    const crossing=transition&&sign*(z+703)>-43&&sign*(z+703)<41;
    if(crossing)lane=corridor(end+sign*10);
    const posts=[-944.5,-902.9,-857.5,-804.8,-744.9,-660.6,-617.4,-566];
    const bank=x+vx*.25>=548.5?1:-1;
    const pin=posts.find(at=>(at-z)*sign>=-2&&(at-z)*sign<look+6);
    if(pin!=null&&!crossing&&Math.abs(x-548)>2.5&&bank*(lane-548)<0)lane=bank>0?555.5:541.5;
    if(crossing&&pin!=null&&sign*(z+703)>0&&sign*(x+vx*.3-548)<-3)lane=sign>0?541.5:555.5;
    const bend=crossing||Math.abs(lane-corridor(z))>1.3;
    const width=bend?.45:1.55;
    const future=x+.33*vx;
    const low=lane-width,high=lane+width;
    if(tx>=low&&tx<=high&&future>=low-1&&future<=high+1&&sign*(tz-z)>3)return {bank};
    const X=clamp(lane+clamp(tx-lane,-1.1,1.1)-vx*.23,low,high);
    if((X-x)*hx+(end-z)*hz<3)return;
    return {bank,point:[X,end]};
  }
  // Along the narrow pair of industrial tunnels use the actual tunnel
  // centreline as the basis. Avoid aiming at a pipe opening from the side.
  function industrial(q){
    const {x,y,z,hx,hz,vx,vz,tx,tz}=q;
    if(x<2370||x>2725||y<51||y>58||hx>-.65||vx> -3)return;
    const fx=-.96095,fz=-.27672;
    const side=(a,b)=>(a-2608)*fz-(b+1485.1)*fx;
    const current=side(x,z),desired=side(tx,tz),lateral=vx*fz-vz*fx;
    if(Math.abs(current)>7||Math.abs(tx-x)>70)return;
    if(Math.abs(desired)<1.9&&Math.abs(current+.33*lateral)<2.05&&tx<x-3)return;
    const ahead=clamp(Math.hypot(vx,vz)*.48,10,30);
    const shift=clamp(desired-lateral*.16,-1.45,1.45)-current;
    return {point:[x+fx*ahead+fz*shift,z+fz*ahead-fx*shift]};
  }
  return {columns,industrial,anchor,corridor};
}
function installRouteLines(){
  const lanes=makeRouteLines(),mode=new Map([
    [2793258518,1],[583799871,-1],[1871112108,2],[1511544472,2]
  ]);
  let grid=null,fault=false;
  const F=(p,i)=>p.add(i).readFloat();
  function start(g){
    grid=g&&mode.has(g.key)?{key:g.key,token:g.s.key,sign:mode.get(g.key)}:null;
  }
  function apply(run,ctx,U){
    if(!grid||fault)return;
    try{
      const {eax:p,esi:v,edi,esp}=ctx;
      if(!p.equals(esp.add(0x7c))||U(edi,20)!==2)return;
      const x=F(v,44),y=F(v,48),z=F(v,52);
      if(y<51||y>67||Math.abs(F(p,4)-y)>5)return;
      if(grid.sign===2?(x<2370||x>2725):(x<522||x>581||z< -1130||z> -437))return;
      const type=U(v,40),id=U(v,8);
      if(!id||U(v,0x5a0)&0x4000000)return;
      if(type===2){
        if((v.add(0x3c94).readU16()&48)!==32)return;
        // Keep the existing last-metre evasive command for an active post.
        const bot=run?.traffic?.cars?.get(id);
        if(bot?.p?.equals(v)&&bot.gap?.d<42&&run.t-run.traffic.t>=0&&run.t-run.traffic.t<.25)return;
      }else if(type===1||type===8){
        if(!run?.live||run.route!==grid.key||run.failure||run.humanId===id||
          !run.units.some(u=>u.j<5&&u.present&&u.id===id&&!u.dead&&!u.hold&&!u.transfer&&!u.waiting&&u.actor?.equals(v)))return;
      }else return;
      const s=state(current());
      if(!s||s.phase!==6||s.sub!==6||s.key!==grid.token||qrStages[s.session]?.[s.index]!==grid.key)return;
      const q={x,y,z,hx:F(v,80),hz:F(v,88),vx:F(v,56),vz:F(v,64),tx:F(p,0),tz:F(p,8)};
      const cmd=grid.sign===2?lanes.industrial(q):lanes.columns(grid.sign,q);
      const dest=cmd?.point;
      if(!dest||!dest.every(Number.isFinite)||Math.hypot(dest[0]-x,dest[1]-z)>45)return;
      p.writeFloat(dest[0]);p.add(8).writeFloat(dest[1]);
    }catch(e){fault=true;send(['nav-error',String(e)])}
  }
  return {start,apply,anchor(a,wave=false){
    if(!grid||grid.sign===2)return a;
    // The column row starts before the old Lower Wacker spawn exclusion.
    // Reject both wave slots here. A moving car uses the through corridor.
    if(wave&&a&&a[2]>=520&&a[2]<=581&&a[3]>=61&&a[3]<=67&&a[4]>-505&&a[4]<-373)return null;
    return lanes.anchor(a);
  }};
}
if(typeof module!=='undefined')module.exports={makeRouteLines};

const qrLines=installRouteLines();

send(['grid-guard','full']);

