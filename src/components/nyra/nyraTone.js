// The approved, unmodified recording. No synthetic oscillator or generated substitute.
export const NYRA_RING_URL = new URL('../../assets/nyra-incoming-video-call.wav', import.meta.url).href;
export const NYRA_RING_PERIOD_MS = 10000; // Original file rings at 0s and 5s; duration 7s.
export function nyraSoundKey(session) { const id=session?.user?.id;return id==null?null:`aegis-nyra-sound:v1:${encodeURIComponent(String(id))}`; }
export function readNyraSound(key,storage=globalThis.localStorage){try{return !key||storage?.getItem(key)!=='muted';}catch{return true;}}
export function saveNyraSound(key,wanted,storage=globalThis.localStorage){try{if(key)storage?.setItem(key,wanted?'enabled':'muted');}catch{/* preference storage may be unavailable */}}
export function createNyraTone(getAudioContext=()=>globalThis.AudioContext||globalThis.webkitAudioContext,
 {wanted:initial=true,persist=()=>{},load=async()=>{const r=await fetch(NYRA_RING_URL);if(!r.ok)throw Error('NYRA_SOUND_UNAVAILABLE');return r.arrayBuffer();},locks=globalThis.navigator?.locks,lockName='aegis-nyra-ring',clock=globalThis}={}){
 let context=null,buffer=null,wanted=initial,source=null,timer=null,unlocking=null,generation=0,testing=false,owner=false,releaseLock=null,requesting=false,blocked=false;
 const calls=new Set(),listeners=new Set();
 const enabled=()=>Boolean(wanted&&context?.state==='running'&&buffer);
 const status=()=>({wanted,ready:enabled(),blocked,ringing:Boolean(source),pending:calls.size>0});
 const notify=()=>listeners.forEach(fn=>fn(status()));
 function halt(){clock.clearTimeout(timer);timer=null;if(source){const old=source;source=null;old.onended=null;try{old.stop();old.disconnect();}catch{/* already ended */}}}
 function release(){releaseLock?.();releaseLock=null;owner=false;}
 function playNow(){if(!context||context.state!=='running'||!buffer||source)return false;const node=source=context.createBufferSource();node.buffer=buffer;node.connect(context.destination);node.onended=()=>{if(source===node){source=null;node.disconnect();if(testing){testing=false;if(wanted&&calls.size){timer=clock.setTimeout(()=>{timer=null;schedule();},Math.max(0,NYRA_RING_PERIOD_MS-buffer.duration*1000));}else release();}notify();}};node.start();notify();return true;}
 function schedule(){if(!wanted||!calls.size||!enabled()||testing)return;acquire();if(!owner||timer)return;if(!source)playNow();timer=clock.setTimeout(()=>{timer=null;schedule();},NYRA_RING_PERIOD_MS);}
 function acquire(){if(owner||requesting)return;if(!locks){owner=globalThis.document?.hasFocus?.()!==false;return;}requesting=true;void locks.request(lockName,{ifAvailable:true},async lock=>{requesting=false;if(!lock)return;if(!wanted||!calls.size)return;owner=true;const held=new Promise(resolve=>{releaseLock=resolve;});schedule();await held;owner=false;}).catch(()=>{requesting=false;});}
 const api={enabled,status,subscribe(fn){listeners.add(fn);fn(status());return()=>listeners.delete(fn);},
  setPreference(value,save=true){wanted=value===true;generation++;if(!wanted){halt();testing=false;release();}if(save)persist(wanted);notify();if(wanted)schedule();},
  async unlock(force=false){if(!wanted&&!force)return false;if(context?.state==='running'&&buffer){schedule();return true;}if(unlocking)return unlocking;const version=generation;unlocking=(async()=>{try{const Audio=getAudioContext();if(!Audio)return false;if(!context||context.state==='closed')context=new Audio({latencyHint:'interactive'});const audio=context;audio.onstatechange=notify;await audio.resume();if(!buffer)buffer=await audio.decodeAudioData(await load());if(version!==generation||audio!==context)return false;blocked=audio.state!=='running';notify();schedule();return !blocked;}catch{blocked=true;notify();return false;}})();try{return await unlocking;}finally{unlocking=null;}},
  enable(){api.setPreference(true);return api.unlock();},disable(){api.setPreference(false);},
  setCalls(ids){calls.clear();for(const id of ids)calls.add(id);if(!calls.size){halt();testing=false;release();}else schedule();notify();},
  play(id){if(id)calls.add(id);schedule();return Boolean(source);},
  async test(){halt();testing=true;if(locks&&!owner){const granted=await new Promise(resolve=>{void locks.request(lockName,{ifAvailable:true},async lock=>{if(!lock){resolve(false);return;}owner=true;const held=new Promise(done=>{releaseLock=done;});resolve(true);await held;owner=false;}).catch(()=>resolve(false));});if(!granted){testing=false;notify();return false;}}if(!await api.unlock(true)){testing=false;release();return false;}return playNow();},
  pause(){generation++;calls.clear();halt();testing=false;release();unlocking=null;const old=context;context=null;buffer=null;if(old){old.onstatechange=null;void old.close().catch(()=>{});}notify();},
  close(){api.pause();listeners.clear();}
 };
 return api;
}
