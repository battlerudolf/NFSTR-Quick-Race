'use strict';
function mobAudible(point){
  return !!point&&Number.isFinite(point.x)&&Number.isFinite(point.z)&&Number.isFinite(point.d)&&point.d>=0;
}
// In-car stereo listener. Smooth the direction without restarting the sample.
function mobStereo(samples,offset=0){
  const history=new Float32Array(64);
  let cursor=offset%samples.length,last=null,filtered=0,head=0;
  return function render(point,dst){
    const pan=Math.max(-1,Math.min(1,point.x/Math.max(1,point.d)));
    const rear=Math.max(0,-point.z/Math.max(1,point.d));
    const gain=Math.min(1.12,1.45/(1+.055*point.d))*(1-.12*rear);
    const next=[gain*Math.sqrt(1-.8*pan),gain*Math.sqrt(1+.8*pan),.94-.43*rear,pan*23];
    if(!last)last=[0,0,next[2],next[3]];
    const n=dst.length/2,len=samples.length;
    for(let i=0;i<n;i++){
      const f=(i+1)/n;
      const delay=Math.round(last[3]+(next[3]-last[3])*f);
      filtered+=(samples[cursor]-filtered)*(last[2]+(next[2]-last[2])*f);
      history[head]=filtered;
      const l=history[(head-Math.max(0,delay)+64)%64]*(last[0]+(next[0]-last[0])*f);
      const r=history[(head+Math.min(0,delay)+64)%64]*(last[1]+(next[1]-last[1])*f);
      head=(head+1)%64;
      dst[2*i]=Math.max(-32767,Math.min(32767,l));
      dst[2*i+1]=Math.max(-32767,Math.min(32767,r));
      cursor=(cursor+1)%len;
    }
    last=next;
  };
}

function mobMix(voices,dst,scratch,sum){
  sum.fill(0);
  let count=0;
  for(const voice of voices.values()){
    if(!mobAudible(voice.point))continue;
    voice.render(voice.point,scratch);
    count++;
    for(let i=0;i<dst.length;i++)sum[i]+=scratch[i];
  }
  const gain=1/Math.sqrt(Math.max(1,count));
  for(let i=0;i<dst.length;i++)dst[i]=Math.max(-32767,Math.min(32767,sum[i]*gain));
}
function makeMobAudio(hex){
  const win=Process.findModuleByName('winmm.dll');
  if(!win){send(['mob-audio-unavailable']);return null}
  const call=(name,args)=>new NativeFunction(win.getExportByName('waveOut'+name),'uint',args,'stdcall');
  const block=['pointer','pointer','uint'];
  const open=call('Open',['pointer','uint','pointer','uint','uint','uint']);
  const prepare=call('PrepareHeader',block),write=call('Write',block),release=call('UnprepareHeader',block);
  const reset=call('Reset',['pointer']),close=call('Close',['pointer']);
  const pcm=new Int16Array(new Uint8Array(hex.slice(88).match(/../g).map(v=>parseInt(v,16))).buffer);
  const format=Memory.alloc(18),handle=Memory.alloc(4);
  format.writeByteArray([1,0,2,0,128,187,0,0,0,238,2,0,4,0,16,0,0,0]);
  // Four 20 ms buffers. Only the timer touches the device; hooks publish pose.
  const slots=Array.from({length:4},()=>{
    const data=Memory.alloc(3840),header=Memory.alloc(32);
    header.writePointer(data);header.add(4).writeU32(3840);
    return {header,data,buf:new Int16Array(1920),prepared:false};
  });
  const voices=new Map(),scratch=new Int16Array(1920),sum=new Float32Array(1920);
  let timer=null,device=null,busy=false,retryAt=0,errors=0;
  function dispose(){
    if(!device)return;
    reset(device);
    for(const slot of slots)if(slot.prepared){
      release(device,slot.header,32);slot.prepared=false;
    }
    close(device);device=null;
  }
  function check(code){if(code)throw Error('waveOut '+code)}
  function pump(){
    if(busy)return;
    busy=true;
    try{
      for(const [id,v] of voices)if(!mobAudible(v.point)||Date.now()>v.deadline)stop(id);
      if(!voices.size){
        dispose();
        if(!voices.size){clearInterval(timer);timer=null}
        return;
      }
      if(!device){
        check(open(handle,0xffffffff,format,0,0,0));
        device=handle.readPointer();
        for(const slot of slots){
          slot.header.add(16).writeU32(0);
          check(prepare(device,slot.header,32));slot.prepared=true;
        }
      }
      for(const slot of slots){
        if(!voices.size||slot.header.add(16).readU32()&16)continue; // WHDR_INQUEUE
        mobMix(voices,slot.buf,scratch,sum);
        slot.data.writeByteArray(slot.buf.buffer);
        check(write(device,slot.header,32));
        if(errors){send(['mob-audio-recovered',errors]);errors=0}
      }
    }catch(e){
      retryAt=Date.now()+Math.min(3000,250*++errors);
      voices.clear();clearInterval(timer);timer=null;
      try{dispose()}catch(_){device=null}
      if(errors<=3)send(['mob-audio-retry',String(e),errors]);
    }finally{busy=false}
  }
  function stop(id){
    if(id===undefined){for(const key of voices.keys())stop(key);return}
    const v=voices.get(id);
    if(v)send(['mob-audio-stop',v.point?.x,v.point?.z,id]);
    voices.delete(id);
  }
  function pulse(id,point,t,why){
    if(!mobAudible(point)||Date.now()<retryAt)return;
    if(!voices.has(id)){
      voices.set(id,{render:mobStereo(pcm,1379*id),point,deadline:Date.now()+205});
      send(['mob-audio-start',why,t,point.x,point.z,id,voices.size]);
    }
    const voice=voices.get(id);
    voice.point=point;voice.deadline=Date.now()+205;
    if(timer===null)timer=setInterval(pump,10);
  }
  send(['mob-audio-ready',pcm.length,2]);
  return {pulse,stop,move(id,point){const v=voices.get(id);if(v&&mobAudible(point))v.point=point}};
}
if(typeof module!=='undefined')module.exports={mobStereo,mobMix,mobAudible,makeMobAudio};

const qrBurstData=__QR_AUDIO__;
