// Loaded after retry.js for the offline post-race build only. The client
// sometimes runs a final FadeIn from the departing level after exitIngame.
// Ignore that event in the dispatcher; leave the incoming level untouched.
const eventCheck=checked(0xee3ea9,'3de4b4f6950f84950000003dad4bcd540f8517010000');
checked(0xee3fd1,'e82ad3ffff5f5e5d5b83c428c20400');
const exitLevel=checked(0xe11b45,'8b8eec0000005e85c97405e82b1315');
const requestLoad=checked(0x904190,'c6470401e8075b57008b106a006a0068');
let result=null,departing=null;
function observeTransition(s){
  if(!s){result=departing=null;return;}
  if(s.phase===8&&s.sub===7&&s.index+1<s.count){
    result=s;
    return;
  }
  if(result&&s.phase===3&&s.session===result.session&&s.count===result.count&&
     s.index===result.index+1&&s.time<0.5){
    departing={key:s.key,thread:null};
  }
  result=null;
  if(s.phase!==3||s.key!==departing?.key||s.time>2.5)departing=null;
}
Interceptor.attach(exitLevel,function(){
  if(departing)departing.thread=this.threadId;
});
Interceptor.attach(requestLoad,function(){departing=null;});
Interceptor.attach(eventCheck,function(){
  if(!departing||departing.thread!==this.threadId||this.context.eax.toUInt32()!==0x95f6b4e4)return;
  const s=state(current());
  if(!s||s.phase!==3||s.sub!==-1||s.key!==departing.key||s.time>2.5)return;
  // Neither FadeIn nor FadeOut: follow the original "other event" return.
  // Only the local comparison changes. Do not edit the shared event.
  this.context.eax=ptr(0);
  departing=null;
  send(['skip-exit-fade-in',s.key,s.time]);
});

transitionObserver=observeTransition;
// Only loaded for the local playlist with the corresponding UI graph.
// Wait for the widget's real completion, including level-up cards. Let the
// server do the regular timer check, track change and session summary.
let awardDone=null;
Interceptor.attach(fade,{onEnter(args){
  const params=args[0].readPointer().readPointer();
  if(params.isNull()||params.sub(4).readU32()!==3||
     params.add(8).readPointer().readUtf8String()!=='QR_AwardsDone_v1')return;
  const s=state(current());
  if(!s||s.phase!==8||s.sub!==7||s.time<0.1||awardDone)return;
  awardDone={key:s.key,time:s.time};
  send(['awards-complete',s.key,s.time]);
}});
transitionObserver=function(s){
  observeTransition(s);
  if(!awardDone)return;
  const done=awardDone;
  awardDone=null;
  if(!s||s.phase!==8||s.sub!==7||s.key!==done.key||s.time<done.time||s.time-done.time>1)return;
  const settings=ptr(0x2880420).readPointer();
  if(settings.isNull()||settings.add(0x28).readFloat()!==44||s.time>=44)return;
  current().add(0x1074).writeFloat(44);
};

