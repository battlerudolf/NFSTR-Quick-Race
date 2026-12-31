'use strict';
// PC 406667 only. Loaded by native.py into the isolated offline launch.
const game=Process.mainModule;
if(game.name.toLowerCase()!=='need for speed the run.exe'||Process.arch!=='ia32'||game.base.toUInt32()!==0x400000)
  throw Error('Wrong game image');
function checked(a,hex){
  const p=ptr(a);
  const found=Array.from(new Uint8Array(p.readByteArray(hex.length/2)),v=>v.toString(16).padStart(2,'0')).join('');
  if(found!==hex)throw Error('Unexpected game code '+p);
  return p;
}
const step=checked(0x1403a90,'83ec30f30f104c2434578bf9f30f1087');
const load=checked(0x1400fb0,'568bf1e898eeffff6a038bcee8afadff');
checked(0x13ffe50,'83ec745355568bf18b4604573b867c10');
checked(0x13fbf30,'8b44240483ec34894108568d4c2408e8');
const fade=checked(0x88c7b0,'83ec1053568b74241c8b068b088b49fc');
const split=checked(0x9010d2,'f30f5a442430f20f100dd8833e0283c4');
const enter=new NativeFunction(load,'void',['pointer'],'thiscall');
const current=()=>ptr(0x28e688c).readPointer();
let pending=null,previous='',locked=false,printed=false;
let transitionObserver=null;
let restartGuard=null;
function state(p){
  if(p.isNull()||!p.equals(current())||!p.readPointer().equals(ptr(0x25bdf48)))return null;
  const n=off=>p.add(off).readU32(),phase=n(0x1070),time=p.add(0x1074).readFloat();
  const list=p.add(0xf64).readPointer(),count=(n(0xf68)-n(0xf64))/4;
  const index=n(8),session=n(4),mgr=ptr(0x28e5c90).readPointer();
  if(mgr.isNull()||list.isNull()||session>=(typeof qrDraws==='undefined'?63:64)||session!==n(0x107c)||count<1||count>16||count%1||index>=count)return null;
  const race=mgr.add(0x5ac).readPointer(),sub=race.isNull()?-1:race.add(0xb8).readU32();
  const route=list.add(index*4).readPointer();
  if(route.isNull())return null;
  return {phase,time,sub,session,index,count,route,key:[session,index,count,route].join(':')};
}
Interceptor.attach(fade,{onEnter(args){
  const params=args[0].readPointer().readPointer();
  if(params.isNull()||params.sub(4).readU32()!==3)return;
  if(params.add(8).readPointer().readUtf8String()!=='QR_RetryCurrent_v1')return;
  const s=state(current());
  if(!s||s.phase!==6||s.sub!==6||pending||locked){send(['ignored',s]);return;}
  pending={key:s.key,at:Date.now(),ticks:0};
  send(['confirm',s.key,s.time]);
}});
Interceptor.attach(step,{onEnter(){
  const p=this.context.ecx,s=state(p);
  if(restartGuard)restartGuard.tick(s);
  if(transitionObserver)transitionObserver(s);
  if(!s){pending=null;return;}
  const phase=s.key+':'+s.phase+':'+s.sub;
  if(phase!==previous){send(['state',phase,s.time]);previous=phase;}
  if(s.phase!==6||s.sub!==6){pending=null;locked=false;return;}
  if(!pending||locked)return;
  if(s.key!==pending.key||Date.now()-pending.at>3000){pending=null;return;}
  if(++pending.ticks<4)return; // let pause dismissal and input restoration finish
  pending=null;locked=true;
  // The stock intermission synchronously advances (index+1)%count, publishes
  // the route and enters state 3. No finish, score or next-session event.
  const index=p.add(8);
  if(restartGuard&&!restartGuard.arm(p,s)){
    locked=false;send(['restart-deferred',s.key]);return;
  }
  qrMob.retireForRetry(s);
  index.writeU32((s.index+s.count-1)%s.count);
  try {enter(p);}
  finally {if(p.equals(current())&&index.readU32()!==s.index)index.writeU32(s.index);}
  const after=state(p);
  send(['retry',s.key,after&&after.key,after&&after.phase]);
}});
// Same float as the single-player HUD, before the standings round it to
// tenths. Only touch this call site's local formatting buffer, never scores.
Interceptor.attach(split,function(){
  const sp=this.context.esp,v=sp.add(0x30).readFloat();
  if(!(v>0&&v<600))return;
  const text=sp.add(0x140);
  const first=text.readU8();
  if(first<48||first>57)return;
  const cs=Math.trunc(v*100);
  text.writeUtf8String(Math.floor(cs/100)+'.'+String(cs%100).padStart(2,'0'));
  if(!printed){send(['split',v,text.readUtf8String()]);printed=true;}
});

'use strict';
// Protect only the outgoing race on a confirmed pause restart. Never touch
// the wait list, the result timer, another race or a real finish in phase 6.
function makeRetryGuard(current,state,ptr,checked,attach,send,now){
  const P=(p,i)=>p.add(i).readPointer(),U=(p,i)=>p.add(i).readU32();
  let token=null;
  const manager=()=>ptr(0x28e5c90).readPointer();
  function arm(p,s){
    token=null;
    const m=manager();
    if(!p.equals(current())||m.isNull()||s.phase!==6||s.sub!==6)return false;
    const race=P(m,0x5ac);
    if(race.isNull()||U(race,0xb8)!==6||U(race,0xbc)!==6)return false;
    token={p,m,race,key:s.key,expires:now()+3000,hits:0};
    send(['guard-armed',s.key,race.toString(),U(race,0xbc)]);
    return true;
  }
  function match(m){
    if(!token||!m.equals(token.m)||!m.equals(manager())||!current().equals(token.p))return false;
    const s=state(token.p);
    if(now()>token.expires||!s||s.key!==token.key||!P(m,0x5ac).equals(token.race)){
      token=null;return false;
    }
    return s.phase===3&&s.sub===6&&U(token.race,0xbc)===1;
  }
  function hit(source){
    if(++token.hits<=3)send(['guard-block',source,token.key,token.race.toString()]);
  }
  for(const [a,bytes] of [[0x13ca314,'84c074088bce5ee940feffff5ec3cccc'],[0x13d15bb,'84c074078bcee89a8bffff5f5e59c204']]){
    attach(checked(a,bytes),function(){
      if(token&&(this.context.eax.toInt32()&255)&&match(this.context.esi)){
        hit(a);this.context.eax=ptr(0);
      }
    });
  }
  function beforeState(args){
    if(!token||!this.context.ecx.equals(token.race))return;
    if(!this.shadow)send(['guard-request',args[0].toInt32(),U(token.race,0xb8),U(token.race,0xbc)]);
    if(args[0].toInt32()!==7||!match(token.m))return;
    if(!this.shadow)hit('late-result');
    args[0]=ptr(1);
  }
  attach(checked(0x13e46e0,'8b44240483ec48568bf13986b8000000'),{onEnter:beforeState});
  return {arm,tick(s){
    if(token&&s&&s.phase===3&&s.sub===6&&!token.sampled&&manager().equals(token.m)&&P(token.m,0x5ac).equals(token.race)){
      token.sampled=true;
      send(['guard-window',s.key,U(token.race,0xb8),U(token.race,0xbc)]);
      // Automatic lab only. Pass a private JS array, never a game argument.
      if(typeof qrGuardReplay!=='undefined'&&qrGuardReplay){
        const args=[ptr(7)];
        beforeState.call({shadow:true,context:{ecx:token.race}},args);
        send(['guard-shadow',s.key,7,args[0].toInt32()]);
      }
    }
    if(token&&(!s||s.key!==token.key||s.phase!==3||s.sub<0||now()>token.expires)){
      send(['guard-end',token.key,token.hits,s&&s.sub]);token=null;
    }
  }};
}
if(typeof module!=='undefined')module.exports=makeRetryGuard;

restartGuard=makeRetryGuard(current,state,ptr,checked,(p,h)=>Interceptor.attach(p,h),send,Date.now);
