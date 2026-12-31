'use strict';
// Original v9 replacement path. Intentionally separate from live relocation.
// A future Takedown reserve must own its own eligibility and replacement
// budget. These two steps alone never authorize a dead unit to spawn.
function makeRelayReplacement({retire,out,ports,deploy}){
  return {
    remove(r,u,gap,here,to,velocity){
      const {j}=u;
      r.probe=true;u.waiting=r.t;u.safeUntil=Infinity;
      if(!r.fleet)out(j,ports.cease);
      out(j,ports.rest);
      retire(r,j);
      send(['relay-remove',j,r.t,u.id,gap,here.arc,to[0],u.behind,velocity]);
    },
    replace(r,u,pick,speed){
      if(!u.waiting||u.dead||u.present||r.actorIds.includes(u.id)||r.t-u.waiting<.3)return false;
      const to=pick();
      if(!to||!deploy(r,u,to.points[0],speed,'return'))return false;
      u.waiting=null;
      return true;
    }
  };
}
if(typeof module!=='undefined')module.exports={makeRelayReplacement};

