const qrDraws=qrTable("draws");
'use strict';
// Pool rows: original session index, leg, key, time, chance, min, max.
function drawGauntlet(pool,random){
  let candidates=pool;
  const rows=[];
  while(rows.length<5){
    const row=candidates[Math.floor(random()*candidates.length)];
    rows.push(row);
    candidates=candidates.filter(r=>r[2]!==row[2]);
  }
  for(let i=4;i>0;i--){
    const j=Math.floor(random()*(i+1));
    [rows[i],rows[j]]=[rows[j],rows[i]];
  }
  return rows;
}

function installGauntlet(pool,stages,P,U){
  if(pool.length!==195||new Set(pool.map(r=>r[2])).size!==78||
    pool.some(([s,i,k,t,...a])=>!s||stages[s][i]!==k||![4,7,8].includes(t)||
      a.length!==3||a.some(n=>!Number.isFinite(n)||n<0||n>1)))throw Error('Gauntlet pool');
  let rows=null,printed=new Set();
  function arrays(g){
    if(g.isNull()||P(g,16).readUtf8String()!=='GAUNTLET')return null;
    const a=[28,32,36].map(offset=>P(g,offset));
    if(a.some(p=>p.isNull()||U(p,-4)!==5)||rows.some((_,i)=>U(a[0],8*i)!==3909811294))
      throw Error('GAUNTLET layout');
    return a;
  }
  // Both the client UI and the server request the session here. Resolve
  // each copy anew; the FE bundle may have been released between stages.
  Interceptor.attach(checked(0x103bcc0,'8b411085c074198b404c8b4c24043b48'),{
    onEnter(args){this.selected=rows&&args[0].toInt32()===0;},
    onLeave(g){
      if(!this.selected||!rows)return;
      const a=arrays(g);
      if(!a)return;
      const [keys,times,traffic]=a;
      const matches=()=>rows.every((r,i)=>U(keys,8*i+4)===r[2]&&U(times,4*i)===r[3]&&
        r.slice(4).every((x,j)=>traffic.add(12*i+j*4).readFloat()===x));
      if(matches())return;
      rows.forEach((r,i)=>{
        keys.add(8*i+4).writeU32(r[2]);
        times.add(4*i).writeU32(r[3]);
        r.slice(4).forEach((x,j)=>traffic.add(12*i+j*4).writeFloat(x));
      });
      if(!matches())throw Error('GAUNTLET readback');
      send(['gauntlet-loaded',g.toString(),stages[0]]);
    }
  });
  // Stock setup resets RouteIndex to zero before looping over every leg.
  // Use the loop index for this division only, leaving the manager intact.
  Interceptor.attach(checked(0x13fff80,'f7f58d2c5203ed03edd904298d4c2438'),function(){
    const {esi,esp,edi,ebp,ecx}=this.context;
    if(!rows||!esi.equals(current())||U(esi,4)!==0||ebp.toInt32()!==5)return;
    const a=arrays(P(esp,0x14)),i=U(esp,0x18);
    if(!a||i>=5||!ecx.equals(a[2])||!edi.equals(a[0].add(8*i))||U(edi,4)!==rows[i][2])return;
    this.context.eax=ptr(i);
    send(['gauntlet-traffic',i,rows[i][2],rows[i].slice(4)]);
  });
  // Observe the actual attributes handed to InfoRace_3, including leg five.
  Interceptor.attach(checked(0x1400065,'8b8e580f00003b8e5c0f00008d86540f'),function(){
    const {esi,esp}=this.context;
    if(rows&&esi.equals(current())&&U(esi,4)===0&&arrays(P(esp,0x14)))
      send(['traffic-result',U(esp,0x18),esp.add(0x65).readU8(),esp.add(0x68).readFloat()]);
  });
  Interceptor.attach(checked(0x855987,'8b4820568b71fcba0700000085f6740a'),function(){
    if(!rows)return;
    const {eax,edi}=this.context,a=arrays(eax),i=U(edi,8);
    if(a&&i<5&&!printed.has('time'+i)){
      printed.add('time'+i);send(['gauntlet-tod',i,U(a[1],4*i)]);
    }
  });
  Interceptor.attach(checked(0x85126a,'0fb641048a942484000000b9d89f8602'),function(){
    if(!rows)return;
    const {esp,esi,ecx}=this.context,i=esi.toInt32();
    if(i<0||i>=5||printed.has(i))return;
    const a=arrays(P(esp,16));
    if(!a)return;
    printed.add(i);
    send(['gauntlet-tech',i,U(a[0],8*i+4),P(ecx,0).readUtf8String(),ecx.add(4).readU8()]);
  });
  let entries=0;
  return index=>{
    printed.clear();
    rows=index===0?drawGauntlet(pool,Math.random):null;
    if(rows){
      if(typeof qrReplayRows!=='undefined'&&++entries===2)rows=qrReplayRows;
      stages[0]=rows.map(r=>r[2]);
      send(['gauntlet',rows]);
    }
  };
}
if(typeof module!=='undefined')module.exports={drawGauntlet,installGauntlet};

