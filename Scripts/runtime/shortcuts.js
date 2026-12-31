;'use strict';
// Race navigation can ask for the same decision during the intro and again
// while driving. A grid (including a retry) owns one choice per car and path.
function makeShortcutChoices(routes,draw,log){
  let grid=null;
  const start=(key,token)=>{
    grid=routes[key]?{key,token,groups:routes[key],cars:new Map()}:null;
  };
  function choose(token,id,group,original){
    if(!grid||grid.token!==token||!id)return;
    const rule=grid.groups[group];
    if(!rule||!Number.isFinite(original)||Math.abs(rule[0]/100-original)>.0001)return;
    const [pct,path]=rule;
    let turns=grid.cars.get(id);
    if(!turns){
      if(grid.cars.size>=11)return;
      grid.cars.set(id,turns=new Map());
    }
    if(!turns.has(path)){
      const use=pct===10?null:Number(draw()<.5);
      turns.set(path,use);
      log(['shortcut-roll',grid.key,id,group,path,pct,use]);
    }
    return turns.get(path);
  }
  return {start,choose};
}
function installShortcutUsage(routes){
  const book=makeShortcutChoices(routes,Math.random,send);
  let currentGrid=null,warned=false;
  // PC 406667: only change the pending probability after the game filtered
  // the available lanes. Do not edit the RoadAI table or a car's steering.
  Interceptor.attach(checked(0x121e930,'8d8c2490000000e894552bffd9442414'),function(){
    if(!currentGrid)return;
    try{
      const {esp,edi}=this.context;
      if(esp.add(0x1c).readU8())return;
      const nav=esp.add(0xa8).readPointer();
      if(nav.isNull()||!nav.add(0x355c).equals(esp.add(0xa4).readPointer()))return;
      const car=nav.sub(0x5a0);
      if(car.add(0x28).readU32()!==2||(car.add(0x3c94).readU16()&0x30)!==0x20||
         (nav.readU32()&0x4000000))return;
      const s=state(current());
      if(!s||s.phase!==6||s.key!==currentGrid.token||qrStages[s.session]?.[s.index]!==currentGrid.key)return;
      const seg=esp.add(0x36).readU16();
      if(seg===0xffff)return;
      const group=edi.add(0x14).readPointer().add(88*seg+0x4a).readU16();
      const threshold=esp.add(0x14);
      const result=book.choose(s.key,car.add(8).readU32(),group,threshold.readFloat());
      if(result===0||result===1)threshold.writeFloat(result);
    }catch(error){
      if(!warned){warned=true;send(['shortcut-error',String(error)])}
    }
  });
  return g=>{
    currentGrid=g?{key:g.key,token:g.s.key}:null;
    book.start(currentGrid?.key,currentGrid?.token);
    if(g)send(['shortcut-grid',g.key,g.s.key]);
  };
}
if(typeof module!=='undefined')module.exports={makeShortcutChoices,installShortcutUsage};

const qrShortcutGrid=installShortcutUsage(qrTable("shortcuts"));

