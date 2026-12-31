'use strict';
// The hidden race board services only a single move on each update.
// Only change its animation delay for a complete in-race QR field.
function installQuickBoard(active,U,P){
  let latest=null;
  // Keep the crossing time of the same race-progress station. The longer
  // and shorter routes share the authoritative race-distance axis.
  function gap(r,rows,local,rank){
    const t=r.hudTime;
    if(!Number.isFinite(t))return;
    if(!r.trail||t<r.trail.at(-1)?.t||t-r.trail.at(-1)?.t>1)r.trail=[];
    const history=r.trail;
    if(!history.length||t-history.at(-1).t>=.075){
      history.push({t,m:rows.map(x=>x.m)});
      if(history.length>450)history.shift();
    }
    const other=rows.findIndex(x=>x.rank===(rank===1?2:rank-1));
    if(other<0)return;
    const first=rank===1?local:other,behind=rank===1?other:local;
    const d=rows[behind].m;
    if(d<=0||rows[first].m<d)return;
    let b={t,m:rows.map(x=>x.m)};
    for(let i=history.length-1;i>=0;i--){
      const a=history[i],lo=a.m[first],hi=b.m[first];
      if(lo>d){b=a;continue}
      if(hi<=lo||lo<=0||hi-lo>60||b.t<=a.t)return;
      return t-a.t-(b.t-a.t)*(d-lo)/(hi-lo);
    }
  }
  Interceptor.attach(checked(0x900fc6,'8b4020488944243c8d4424285068d015'),function(){
    latest=null;
    const r=active();if(!r||!r.hudTime)return;
    const {eax:me,edi:board}=this.context,n=r.hudCount;
    if(n<2||n>12||me.isNull()||U(me,0)!==0x247a798)return;
    const mgr=ptr(0x28824f8).readPointer();
    if(mgr.isNull())return;
    const base=P(mgr,0x3c),list=P(board,0x2a8);
    if(base.isNull()||list.isNull()||U(mgr,0x40)-base.toUInt32()!==4*n||
       U(board,0x2ac)-list.toUInt32()!==16*n)return;
    const local=U(me,16),rank=U(me,32),rows=[],places=new Set(),shown=new Set();
    let change=false;
    for(let i=0;i<n;i++){
      const p=P(base,4*i);
      if(p.isNull()||U(p,0)!==0x247a798)return;
      const id=U(p,16),pos=U(p,32),m=p.add(40).readFloat(),row=U(list,16*i);
      if(id>=n||pos<1||pos>n||row>=n||rows[id]||places.has(pos)||shown.has(row)||
         !(m>=-500&&m<100000)||(id===local&&!me.equals(p)))return;
      rows[id]={rank:pos,m};places.add(pos);shown.add(row);
      if(U(list,16*(pos-1))!==id)change=true;
    }
    if(!rows[local]||rows[local].rank!==rank)return;
    // Alternate route progress and place come from the same clock that
    // determines the winner. Rendering must not depend on MoveFrom/MoveTo.
    const snap=r.hudSnapshot;
    const seconds=snap?snap.seconds:gap(r,rows,local,rank);
    const neighbour=rows.find(p=>p.rank===(rank===1?2:rank-1));
    const rawGap=snap?snap.rawGap:Math.abs(rows[local].m-neighbour.m)/70;
    latest={r,board,rank:snap?snap.rank:rank,clientRank:rank,change,seconds,rawGap};
  });
  // Override only the neighbour's stack-local float before the native
  // formatter. No writes to participant order, finish place, time or XP.
  Interceptor.attach(checked(0x901071,'8b97a8020000d9442420d86413088d0c'),function(){
    const s=latest;
    if(!s||active()!==s.r)return;
    const {esi,edi,esp}=this.context;
    if(!s.board.equals(edi)||esp.add(0x3c).readS32()!==s.clientRank-1)return;
    if(typeof directBoard==='function'&&esi.toInt32()===0){
      s.feed=directBoard(s);
      if(s.feed){
        // Force a refresh only on a changed payload. Values 1 and 2 live
        // solely in this hidden field's formatter and cache.
        if(s.r.lastFeed!==s.feed){
          s.r.lastFeed=s.feed;s.r.pulse=s.r.pulse===1?2:1;
        }
        esp.add(0x20).writeFloat(s.r.pulse);
        return;
      }
    }
    if(!(s.seconds>0&&s.seconds<60)||esi.toInt32()!==(s.rank===1?1:s.rank-2))return;
    esp.add(0x20).writeFloat(s.seconds);
  });
  if(typeof directBoard==='function')Interceptor.attach(checked(0x9010fa,'3b742444730768b4154802eb0568ac15'),function(){
    const s=latest,{esp,esi,edi}=this.context;
    if(!s?.feed||active()!==s.r||esi.toInt32()!==0||!s.board.equals(edi))return;
    const buffer=P(esp,4);
    if(!buffer.equals(esp.add(0x138))||s.feed.length>=32)return;
    buffer.writeUtf8String(s.feed);
    if(s.r.hudRank!==s.rank){
      s.r.hudRank=s.rank;
      send(['rank-feed',s.r.hudTime,s.rank,s.feed]);
    }
  });
  checked(0x90d0ae,'c6853c03000001f30f118540030000e8');
  Interceptor.attach(checked(0x90c97e,'389d3c030000743ef30f108540030000'),function(){
    if(!latest?.change||active()!==latest.r)return;
    const board=this.context.ebp;
    if(!board.equals(latest.board)||!board.add(0x33c).readU8())return;
    const timer=board.add(0x340),dt=timer.readFloat();
    if(dt>0&&dt<=.331)timer.writeFloat(0);
  });
  return function updateQuickBoard(r,participants){
    if(typeof directBoard!=='function')return;
    r.hudSnapshot=null;
    const n=participants.length,rows=[],places=new Set();
    for(let i=0;i<n;i++){
      const p=participants[i],rank=U(p,32),m=p.add(40).readFloat();
      if(U(p,16)!==i||rank<1||rank>n||places.has(rank)||!(m>=-500&&m<100000))return;
      rows.push({m,rank});places.add(rank);
    }
    const rank=rows[0].rank,other=rows.find(p=>p.rank===(rank===1?2:rank-1));
    if(!other)return;
    r.hudSnapshot={rank,seconds:gap(r,rows,0,rank),rawGap:Math.abs(rows[0].m-other.m)/70};
  };
}

// Only loaded for v2, PC 406667, offline playlist. All handles are per load.
