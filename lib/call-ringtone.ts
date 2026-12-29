// Short original synthesized telephone sound effects; no speech or sampled music.
type Pulse={at:number;duration:number;frequencies:number[];level:number};
export function ringtonePulses(style:string):Pulse[]{
 if(style==="ringback")return [{at:0,duration:.65,frequencies:[395,465],level:.055}];
 if(style==="soft")return [{at:0,duration:.26,frequencies:[510,765],level:.045},{at:.32,duration:.34,frequencies:[570,855],level:.04}];
 if(style==="digital")return [{at:0,duration:.13,frequencies:[710,1065],level:.065},{at:.18,duration:.13,frequencies:[710,1065],level:.065},{at:.40,duration:.20,frequencies:[610,915],level:.055}];
 return [{at:0,duration:.24,frequencies:[475,712],level:.08},{at:.34,duration:.24,frequencies:[475,712],level:.08},{at:.85,duration:.25,frequencies:[475,712],level:.075}];
}
export function playCallTone(ctx:AudioContext,style:string){
 for(const p of ringtonePulses(style)){
  const start=ctx.currentTime+p.at,stop=start+p.duration;
  for(const frequency of p.frequencies){
   const tone=ctx.createOscillator(),gain=ctx.createGain();
   tone.type="sine";tone.frequency.value=frequency;tone.connect(gain);gain.connect(ctx.destination);
   gain.gain.setValueAtTime(.0001,start);gain.gain.exponentialRampToValueAtTime(p.level/p.frequencies.length,start+.024);gain.gain.exponentialRampToValueAtTime(.0001,stop-.012);
   tone.start(start);tone.stop(stop);tone.onended=()=>{tone.disconnect();gain.disconnect()};
  }
 }
}
