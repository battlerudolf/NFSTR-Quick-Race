'use strict';
function makeLaunchGuard(catalog,roads){
  const index=new Map(Object.keys(catalog).map(k=>[roads[k],catalog[k]]));
  const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
  function apart(a,b){
    const x=a.m[9]-b.m[9],y=a.m[10]-b.m[10],z=a.m[11]-b.m[11];
    return x*x+y*y+z*z>=289;
  }
  function plan(road,requested){
    if(!requested.length)return requested;
    const map=index.get(road),anchors=map?.anchors;
    if(!anchors||anchors.length<requested.length)return [];
    // Choose the closest ordered subset; no extra draws on restart.
    const out=[];
    const ceiling=Math.max(requested[0].dist,Math.min(1500,road.dist*.15));
    let high=anchors.length-1;
    while(high>=requested.length&&anchors[high].dist>ceiling)high--;
    for(let i=0;i<requested.length;i++){
      const low=requested.length-1-i;
      let best=high;
      for(let j=high;j>=low;j--)
        if(Math.abs(anchors[j].dist-requested[i].dist)<Math.abs(anchors[best].dist-requested[i].dist))best=j;
      out.push(anchors[best]);high=best-1;
    }
    if(out.every((a,i)=>a.dist===requested[i].dist))return out;
    // Keep the original groups and distances together. The ordered
    // fallback above ensures that a legal solution exists at every depth.
    map.pool??=anchors.concat(map.reserve.filter(a=>a.flex)).sort((a,b)=>a.dist-b.dist);
    let paths=[];
    for(let i=0;i<requested.length;i++){
      const target=requested[i].dist,desired=i?requested[i-1].dist-target:0;
      const next=[];
      for(const a of map.pool){
        const shift=Math.abs(a.dist-target);
        if(a.dist>ceiling||shift>140&&a!==out[i])continue;
        const cost=shift*(i===0?1.5:1)+(shift?3:0)+(a.flex ? .01 : 0);
        let parent=null,best=Infinity;
        for(const prev of paths){
          const gap=prev.a.dist-a.dist;
          if(gap<18||prev.cost>=best||!apart(a,prev.a))continue;
          const penalty=desired<=25?(gap>30?250:0):desired>=45&&gap<30?180:0;
          const value=prev.cost+penalty+Math.abs(gap-desired)*.65;
          if(value<best){parent=prev;best=value}
        }
        if(!i||parent)next.push({a,parent,cost:cost+(i?best:0)});
      }
      paths=next;
    }
    if(!paths.length)return out;
    let last=paths.reduce((a,b)=>a.cost<b.cost?a:b);
    const final=[];
    while(last){
      if(final.some(a=>!apart(a,last.a)))return out;
      final.unshift(last.a);last=last.parent;
    }
    return final;
  }
  // Only a car which never got away may qualify. Once disarmed it cannot
  // be re-armed by a later collision, rewind or a change of actor identity.
  function stalled(a,t,pos,speed){
    if(a.done)return false;
    if(!a.first){
      a.first=pos;a.still=pos;a.since=t;a.last=t;
      if(t>1.3)a.done=true;
    }
    if(t<a.last||t-a.last>.6||t>7||distance(a.first,pos)>65||
       !Number.isFinite(speed)||speed>100||Math.abs(pos[1]-a.first[1])>12)a.done=true;
    if(a.done)return false;
    a.last=t;
    if(speed>3.5||distance(a.still,pos)>3.5){
      a.still=pos;a.since=t;
      if(t>3.2)a.done=true;
      return false;
    }
    return t-a.since>=2.6&&t>=2.8;
  }
  function landing(key,arc,pos,world,id){
    if(!Number.isFinite(arc)||!world?.length)return null;
    let best=null,score=Infinity;
    for(const a of catalog[key].reserve){
      const d=a.dist-arc,p=a.m.slice(9),step=distance(pos,p);
      if(d< -55||d>30||step<7||step>60||Math.abs(p[1]-pos[1])>11)continue;
      const cost=Math.abs(d)+(d>0?14:0)+step*.15;
      if(cost>=score)continue;
      if(world.some(o=>{
        if(o.id===id)return false;
        const v=o.vel,x=o.pos[0]-p[0],y=o.pos[1]-p[1],z=o.pos[2]-p[2];
        const t=Math.max(0,Math.min(.6,-(x*v[0]+y*v[1]+z*v[2])/(1+v[0]**2+v[1]**2+v[2]**2)));
        return Math.hypot(x+t*v[0],y+t*v[1],z+t*v[2])<(o.human?26:12);
      }))continue;
      best=a;score=cost;
    }
    return best;
  }
  return {plan,stalled,landing};
}
if(typeof module!=='undefined')module.exports={makeLaunchGuard};

function installLaunchGuard(logic){
  const P=(p,i)=>p.add(i).readPointer(),U=(p,i)=>p.add(i).readU32();
  const move=new NativeFunction(checked(0x12e9bf0,'558bec83e4f081ec240100005356578b'),'void',
    ['pointer','pointer','pointer','pointer','int','int','int'],'thiscall');
  const client=new NativeFunction(checked(0x1242f80,'8b89bc4000008b018b5048ffe2cccccc'),'pointer',['pointer'],'thiscall');
  const scratch=Memory.alloc(128);
  function server(id,p,n){
    const mgr=ptr(0x28a3220).readPointer();
    if(mgr.isNull()||U(p,8)!==id||U(p,40)!==2||(p.add(0x3c94).readU16()&48)!==32||
       (U(p,0x5a0)&0x4000000)||P(p,0x40bc).isNull())return;
    const start=P(mgr,0x78);
    const owners=(U(mgr,0x7c)-start.toUInt32())/4;
    // The local server list can also include active pursuers.
    if(start.isNull()||!Number.isInteger(owners)||owners<n||owners>24)return;
    const local=P(start,0);
    if(local.isNull()||local.add(0x260).readU8()!==0)return;
    const localCar=P(local,0x308);
    if(localCar.isNull()||P(localCar,0xa8).isNull())return;
    const human=P(P(localCar,0xa8),8);
    if(human.isNull()||U(human,8)===id)return;
    const iface=client(p);
    if(iface.isNull()||U(iface,0)!==0x254d084)return;
    const view=iface.sub(0x2e0);
    if(U(view,0)!==0x254d220||P(view,0x7c).isNull()||!P(P(view,0x7c),8).equals(p))return;
    const comp=P(view,0x410);
    if(comp.isNull()||U(comp,0)!==0x2551588)return;
    const body=P(comp,0x84);
    if(body.isNull()||U(body,0)!==0x2400150)return;
    const hp=body.add(0x1878).readFloat();
    if(!(hp>0&&hp<=100))return;
    for(let i=1;i<owners;i++){
      const owner=P(start,i*4);
      if(owner.isNull()||owner.add(0x260).readU8()!==1)continue;
      const car=P(owner,0x308);
      if(car.isNull()||car.equals(localCar)||U(car,0)!==0x25983c8)continue;
      const link=P(car,0xa8);
      if(link.isNull())continue;
      const actor=P(link,8);
      if(actor.isNull()||U(actor,8)!==id)continue;
      const phys=P(car,0x200).isNull()?P(car,0x204):P(car,0x200);
      if(phys.isNull()||P(phys,0x94).isNull()||U(P(phys,0x94),0)!==0x2400150)return;
      if(P(owner,0x308).equals(car)&&U(p,8)===id)return car;
    }
  }
  function place(car,a){
    const mat=scratch.add((16-(scratch.toUInt32()&15))&15),v=mat.add(64),zero=mat.add(80);
    for(let i=0;i<16;i++)mat.add(i*4).writeFloat(i%4===3?Number(i===15):a.m[Math.floor(i/4)*3+i%4]);
    for(let i=0;i<4;i++){v.add(4*i).writeFloat(i===3?0:a.m[6+i]*11);zero.add(4*i).writeFloat(0)}
    move(car,mat,v,zero,0,0,0);
  }
  function start(g,count){
    const states=new Map();
    let begin,next=0,ended=false,cooldown=0;
    return {
      bind(slot,c){
        if(ended||slot<1||slot>count||!Number.isInteger(slot))return;
        const p=c.sub(0x3c94),id=U(p,8),old=states.get(slot);
        if(!old&&id)states.set(slot,{id,addr:p.toUInt32()});
        else if(old&&(old.id!==id||old.addr!==p.toUInt32()))old.done=true;
      },
      tick(s,rows,failed){
        if(ended)return;
        if(failed||s.phase!==6||s.sub!==6||s.key!==g.s.key||qrStages[s.session]?.[s.index]!==g.key){
          ended=true;return;
        }
        begin??=s.time;
        const t=s.time-begin;
        if(t<0||t>7){ended=true;states.clear();return}
        if(t<next)return;
        next=t+.15;
        try{
          const world=qrActorSnapshot(P,U,384);
          if(!world)return;
          const human=world.find(o=>U(o.p,40)===2&&(o.p.add(0x3c94).readU16()&48)===16);
          if(!human)return;
          for(const [slot,a] of states){
            if(a.done)continue;
            const o=world.find(z=>z.id===a.id&&z.p.toUInt32()===a.addr);
            if(!o||o===human||U(o.p,40)!==2||(o.p.add(0x3c94).readU16()&48)!==32){a.done=true;continue}
            const speed=Math.hypot(...[56,60,64].map(k=>o.p.add(k).readFloat()));
            if(!a.first){
              const fx=o.p.add(80).readFloat(),fz=o.p.add(88).readFloat();
              const overlap=world.find(z=>{
                if(z===o||Math.abs(o.pos[1]-z.pos[1])>1.8)return false;
                const dx=z.pos[0]-o.pos[0],dz=z.pos[2]-o.pos[2];
                return Math.abs(dx*fx+dz*fz)<4.8&&Math.abs(dx*fz-dz*fx)<2;
              });
              if(overlap)send(['grid-close',g.key,slot,a.id,overlap.id,t]);
            }
            if(!logic.stalled(a,t,o.pos,speed)||t<cooldown)continue;
            const arc=rows[slot].add(40).readFloat(),initial=g.stage.poses[slot-1]?.dist||0;
            if(!(arc>=0&&arc<initial+235&&arc>initial-95))continue;
            if(!a.logged){send(['grid-stall',g.key,slot,a.id,t,arc,o.pos]);a.logged=true}
            for(const z of world){
              z.human=z===human;
              z.vel=[56,60,64].map(k=>z.p.add(k).readFloat());
            }
            if(world.some(z=>!z.vel.every(Number.isFinite)))continue;
            const dest=logic.landing(g.key,arc,o.pos,world,a.id);
            if(!dest)continue;
            const car=server(a.id,o.p,rows.length);
            if(!car){
              if(!a.blocked){send(['grid-skip',g.key,slot,a.id,'identity']);a.blocked=true}
              continue;
            }
            a.done=true;cooldown=t+.45;
            place(car,dest);
            send(['grid-rescue',g.key,slot,a.id,t,arc,dest.dist,dest.m.slice(9)]);
            break;
          }
        }catch(e){ended=true;send(['grid-guard-error',String(e)])}
      }
    };
  }
  return {start};
}

const qrLaunch=makeLaunchGuard(JSON.parse(qrQuoted("grid")),qrRoads);
const qrLaunchWatch=installLaunchGuard(qrLaunch);

