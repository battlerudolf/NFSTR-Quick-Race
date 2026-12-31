;// Only the value exported to Carousel_2.isLoaner. The offline QR graph
// alone pairs loaners with a visible tier filter. Leave the stock menu,
// isLocked, isNew, the car and the profile untouched.
(()=>{
  try{
    checked(0x93d4f6,'68243559588bc8ffd2399c245c010000');
    checked(0x93d508,'80bc24440100000175498d8c24080100');
    checked(0x93deec,'385c2417740d8b4c24203859187504b001eb0232c0');
    checked(0x93df56,'88842414020000899c24b0000000899c24b4000000');
    checked(0x93df83,'686843480250898424b4000000898424b800000089');
    Interceptor.attach(checked(0x93df01,'8a94242c020000b9d89f860280e2fb53'),function(){
      const cpu=this.context,bits=cpu.eax.toUInt32(),sp=cpu.esp;
      if((bits&255)!==1||sp.add(0x17).readU8()!==1||sp.add(0x144).readU8()!==1||
         sp.add(0x15c).readU32()===0)return;
      cpu.eax=ptr(bits-1);
    });
  }catch(e){
    // Unknown UI build: retain the standard badge and stock loaner flow.
    send(['garage-label-stock',String(e)]);
  }
})();
