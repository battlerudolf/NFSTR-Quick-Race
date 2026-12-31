'use strict';
// The session array can have just one entry for four legs. Keep the
// selection by playlist position and leave the underlying array alone.
function makeQuickTOD(routes,draw,log){
  let choice=null;
  function submit(a,keys){
    choice=null;
    if(!a||!Number.isInteger(a.session)||a.session<0||a.session>63||
       ![0,1].includes(a.tod)||!keys?.length||keys.some(k=>!routes[k]))return;
    choice={session:a.session,random:a.tod===1,legs:keys.map(key=>({key}))};
    log(['tod-settings',a.session,a.tod,keys]);
  }
  function resolve(session,index,key,original,accept){
    const leg=choice?.legs[index];
    if(!leg||choice.session!==session||leg.key!==key||![4,7,8].includes(original))return;
    const route=routes[key];
    if(leg.value==null){
      let value=original;
      if(choice.random){
        const values=route.allowed.filter(n=>accept(n));
        if(values.length)value=values.length===1?values[0]:values[Math.floor(draw()*values.length)];
        else log(['tod-fallback',session,index,key,original]);
      }
      leg.value=value;leg.original=original;leg.uses=0;
    }
    if(leg.original!==original)return;
    leg.uses++;
    return {value:leg.value,original,uses:leg.uses,level:route.level,random:choice.random};
  }
  return {submit,resolve};
}

function installQuickTOD(routes,stages,P,U){
  const lab=typeof qrTODProbe!=='undefined'?qrTODProbe:null;
  const tod=makeQuickTOD(routes,Math.random,send);
  const manager=()=>ptr(0x288ad3c).readPointer();
  function table(p){
    const start=P(p,8),n=(U(p,12)-start.toUInt32())/32;
    if(start.isNull()||n<1||n>1024||n%1)return [];
    const rows=[];
    for(let i=0;i<n;i++){
      const row=start.add(i*32),s=P(row,0);
      if(s.isNull())continue;
      const name=s.readUtf8String().toLowerCase();
      const ids=[];
      for(let j=0;j<=8;j++)if(row.add(21+j).readU8())ids.push(j);
      if(ids.length||/tod_|_tod|timeofday/.test(name))
        rows.push([name.split('/').pop(),ids,row.add(20).readU8(),row.toUInt32()]);
    }
    return rows;
  }
  let applied=null;
  checked(0x855970,'578bf98b470450e844637e0085c07507');
  checked(0xe6d190,'538b5c240855568bf1578b7e083b7e0c');
  Interceptor.attach(checked(0x866d15,'568d44240c83c2785089542410e86964'),function(){
    applied=null;
    try{
      const c=this.context,p=c.ecx,mode=ptr(0x288239c).readPointer(),client=ptr(0x28823bc).readPointer();
      if(p.isNull()||!p.equals(manager())||mode.isNull()||U(mode,4)!==1||client.isNull())return;
      const session=U(client,4),i=U(client,8),key=stages[session]?.[i],stock=c.esi.toUInt32();
      const s=state(current());
      if(lab)send(['tod-client',session,i,key,stock,s?.phase,s?.sub,s?.session,s?.index,U(c.edx,96),U(c.edx,100)]);
      if(!s||s.phase!==6||s.session!==session||s.index!==i||!key||
         c.edx.isNull()||U(c.edx,96)!==3909811294||U(c.edx,100)!==key)return;
      const rows=table(p);
      const rule=routes[key];
      if(!rule)return;
      if(lab)send(['tod-mask',rows.map(row=>row.slice(0,3))]);
      const available=n=>rows.some(row=>row[1].includes(n)&&(!rule.light||row[0]===rule.light[n]));
      const selected=tod.resolve(session,i,key,stock,available);
      if(!selected)return;
      const {value,uses,random}=selected;
      if(random&&value!==stock&&!available(value)){
        send(['tod-fallback',session,i,key,stock]);return;
      }
      const keep=new Set();
      if(random&&value!==stock){
        for(const [name,ids,,address] of rows){
          if(ids.includes(stock)===ids.includes(value))continue;
          if(!name.includes('tod_')||rule.side?.includes(name))keep.add(address);
        }
        c.esi=ptr(value);
      }
      applied={session,i,key,value,stock,keep,thread:this.threadId,p};
      send(['tod-choice',session,i,key,stock,value,uses,random]);
    }catch(e){send(['tod-error',String(e)])}
  });
  // The loader performs two passes. For non-lighting rows read the
  // original event's inclusion bit in both passes. Do not edit any mask
  // bytes, cached EBX, collision objects or the explicit route sublevels.
  function preserve(c,thread,n){
    const a=applied;
    return a&&a.thread===thread&&a.keep.size&&a.p.equals(c.esi)&&
      a.value===n.toUInt32()&&a.keep.has(c.edi.toUInt32());
  }
  Interceptor.attach(checked(0xe6d1b5,'807c0715007519807f140175138b4e04'),function(){
    const c=this.context;
    if(preserve(c,this.threadId,c.eax))c.eax=ptr(applied.stock);
  });
  Interceptor.attach(checked(0xe6d1f8,'38440f15741f807f140174198b57108b'),function(){
    const c=this.context;
    if(preserve(c,this.threadId,c.ecx))c.ecx=ptr(applied.stock);
  });
  Interceptor.attach(checked(0x866d27,'8b0d9c23880256e85d8dfeff5f5e59c3'),function(){
    if(!applied)return;
    const a=applied;applied=null;
    try{
      const rows=table(manager()),active=rows.filter(v=>v[2]).map(v=>v[0]);
      send(['tod-loaded',a.session,a.i,a.key,this.context.esi.toUInt32(),active,a.keep.size]);
    }catch(e){send(['tod-error',String(e)])}
  });
  return {submit:a=>tod.submit(a,stages[a.session])};
}

// Only appended to the build with the private CareerMode performance layers.
{
const roster=makeRoster(qrCars,Math.random,qrTuning.CheaterSlots),P=(p,o)=>p.add(o).readPointer(),U=(p,o)=>p.add(o).readU32();
let active=null,grid=null,last='';
const live=installRefined();
const music=typeof qrMusic==='undefined'?null:scorePlayer;
const choose=typeof qrDraws==='undefined'?null:installGauntlet(qrDraws,qrStages,P,U);
