'use strict';
function makeSpreadLimit(poses){
  return poses.map(p=>p.dist>500?{start:p.dist,cut:.30}:null);
}
function spreadAttempt(plans){
  const slots=plans.map(p=>p&&({...p,done:false}));
  return {slots,update(t,human,positions){
    if(!Number.isFinite(human)||human<=0)return [];
    const release=500,events=[];
    for(let i=0;i<slots.length;i++){
      const bot=positions[i],s=slots[i];
      if(!s||s.done||!Number.isFinite(bot)||bot<=0)continue;
      s.gap=bot-human;
      if(s.gap<=release){
        s.done=true;events.push([i+1,Math.round(s.gap),Math.round(release)]);
      }
    }
    return events;
  }};
}
function spreadSpeed(rule,desired,base){
  if(!rule||rule.done||!(desired>0&&desired<200))return desired;
  // The actor's own normal top speed, not the current cornering request.
  if(!(base>=40&&base<=145))return desired;
  return Math.min(desired,base*(1-rule.cut));
}
if(typeof module!=='undefined')module.exports={makeSpreadLimit,spreadAttempt,spreadSpeed};

// PC 406667: the vehicle marker owns both the light and flare lists.
// The game's setter refreshes both, including the deferred light registry.
function makeRivalLights(P,U){
  checked(0xfd134d,'c703c063550233f68973148973188973');
  checked(0xfc9470,'5153558be98b4d602b4d5cb8abaaaa2a');
  checked(0xfc9529,'88442410384174740a8b54241052e8c4');
  checked(0xfc95d1,'8078090075bf80bd520500000075b6b1');
  const suppress=new NativeFunction(checked(0xfc9630,'8a442404388152050000740b88815205'),
    'void',['pointer','int'],'thiscall');
  const hidden=new Map();
  function linked(view,marker){
    if(marker.isNull()||U(marker,0)!==0x25563c0||!P(view,0xec).equals(marker))return false;
    const c=P(view,0x1c),i=marker.add(12).readU8();
    return !!(U(view,8)&0x20000)&&!c.isNull()&&P(c,0).equals(view)&&P(marker,8).equals(c)&&
      i<c.add(6).readU8()&&P(c,16+16*i).equals(marker);
  }
  // Camera changes can ask for the beams again during the loss screen.
  Interceptor.attach(checked(0xf8e1b4,'e877b4030084db740689bed801000057'),function(){
    if(!hidden.size)return;
    const {esi,ecx,esp}=this.context,rec=hidden.get(ecx.toUInt32());
    if(!rec)return;
    const v=esi.sub(0xe0);
    if(v.toUInt32()!==rec.view||U(v,0)!==0x254d220||v.add(0x581).readU8()||!linked(v,ecx))return;
    const back=P(v,0x7c);
    if(back.isNull())return;
    const p=P(back,8);
    if(p.isNull()||p.toUInt32()!==rec.addr||U(p,8)!==rec.id)return;
    esp.writeU8(1);
  });
  function change(view,car,restore){
    const marker=P(view,0xec);
    if(!linked(view,marker))return;
    const key=marker.toUInt32(),flag=marker.add(0x552),before=flag.readU8();
    if(before>1)return;
    const rec=hidden.get(key);
    if(restore){
      if(!rec||rec.id!==car.id||rec.view!==view.toUInt32()||rec.addr!==car.addr)return;
      hidden.delete(key);
      if(!rec.before&&before)suppress(marker,0);
    }else{
      hidden.set(key,{id:car.id,addr:car.addr,view:view.toUInt32(),before});
      if(!before)suppress(marker,1);
    }
    send(['rivals-lights',car.id,restore,before,flag.readU8()]);
  }
  return {change,reset:()=>hidden.clear()};
}

// The hidden split0 text field is a private feed to WidgetHudPlaygroup.
// The visible position and gap use one snapshot even if animations lag.
function directBoard(latest){
  if(!latest||latest.rank<1||latest.rank>12)return null;
  const {seconds,rawGap,rank}=latest;
  const elapsed=Number.isFinite(seconds)?seconds:rawGap;
  if(!Number.isFinite(elapsed)||elapsed<0||elapsed>600)return null;
  const value=elapsed.toFixed(2);
  return 'QR|'+rank+'|'+value+'|';
}

