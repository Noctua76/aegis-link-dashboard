import {useContext,useEffect,useMemo,useRef,useState} from 'react';
import {LiveVideoContext} from './LiveVideoContext';
import SettingsOverlay from '../SettingsOverlay';
import {getDashboardAuthHeaders,readDashboardSession,getDashboardSessionToken} from '../../utils/dashboardAuth';
import './ShiftReportVideo.css';
export const videoIdentity=session=>JSON.stringify([getDashboardSessionToken(session),session?.user?.effective_company_id??session?.user?.company_id,session?.user?.tenant_context_company_id,session?.user?.tenant_context_can_mutate,session?.user?.access_mode,session?.user?.permissions]);
export function apiFor(base,session,identity){return async(path,{signal,method='GET',binary=false,body}={})=>{if(videoIdentity(readDashboardSession())!==identity)throw Error('Η συνεδρία άλλαξε.');const response=await fetch(base+path,{method,signal,headers:{...getDashboardAuthHeaders(session),...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined,cache:'no-store',redirect:'error'});if(!response.ok){const e=await response.json().catch(()=>({}));const error=Error(e.code||'Η εικόνα δεν είναι διαθέσιμη.');error.status=response.status;throw error;}const data=binary?await response.blob():await response.json();if(videoIdentity(readDashboardSession())!==identity)throw Error('Η συνεδρία άλλαξε.');return data;};}
const time=value=>value?new Date(value).toLocaleString('el-GR',{dateStyle:'short',timeStyle:'short'}):'Άγνωστο';
const shift=value=>value?String(value).replace('T',' ').slice(0,16):'Άγνωστο';
function formatVideoDuration(value) {
 if (value == null || value === '') return 'Άγνωστο';
 const seconds = Number(value);
 if (!Number.isFinite(seconds) || seconds < 0) return 'Άγνωστο';
 const whole = Math.floor(seconds);
 return [Math.floor(whole / 3600), Math.floor(whole % 3600 / 60), whole % 60]
  .map(part => String(part).padStart(2, '0')).join(':');
}
export function LiveViewer({capture,api,onClose}){
 const video=useRef(null),audio=useRef(null),room=useRef(null),[status,setStatus]=useState('Σύνδεση…'),[failure,setFailure]=useState(''),[hasAudio,setHasAudio]=useState(false),[canTalk,setCanTalk]=useState(false),[conversationRecording,setConversationRecording]=useState(false),[talkReady,setTalkReady]=useState(false),[micOn,setMicOn]=useState(false),[micBusy,setMicBusy]=useState(false),[audioState,setAudioState]=useState('waiting'),[attempt,setAttempt]=useState(0);const talkAction=useRef({});
 useEffect(()=>{let alive=true,lease=null,timer=null,frameId=null,frameRetry=null,rejoinTimer=null;const abort=new AbortController();let sdkRoom,sdk,talkingTrack=null,micStream=null,talkVersion=0,ended=false,receiptSent=false,receiptBusy=false,videoPresent=false,recorderReady=false,mixerFailed=false,networkOffline=false,gateOpen=false,renewing=false;
  const stopTalk=async(release=true)=>{talkVersion++;if(micStream)for(const t of micStream.getTracks())t.stop();micStream=null;const track=talkingTrack;talkingTrack=null;if(track){track.stop();void sdkRoom?.localParticipant.unpublishTrack(track).catch(()=>{});}if(alive){setMicOn(false);setMicBusy(false);}if(lease&&release)await api('/shift-reports/video/leases/'+lease+'/talk',{method:'DELETE'}).catch(()=>{});};
  const releaseLease = () => {
   if (!lease) return;
   const closedLease = lease;
   lease = null;
   void api('/shift-reports/video/leases/'+closedLease,{method:'DELETE'}).catch(()=>{});
  };
  const refreshTalk=()=>{
   const ready=videoPresent&&recorderReady&&!networkOffline&&!ended;
   if(alive){
    setTalkReady(ready);
    setAudioState(mixerFailed?'mixer':ready?'ready':!videoPresent||networkOffline?'offline':'waiting');
   }
   if(!ready&&(gateOpen||micStream||talkingTrack))void stopTalk(!ended);
   gateOpen=ready;
  };
  const readRecorder=c=>{
   recorderReady=c?.voice_recording_ready===true;
   mixerFailed=c?.audio_interruptions?.some(gap=>gap.reason==='MIXER')===true;
   refreshTalk();
  };
  talkAction.current={stop:stopTalk,start:async()=>{const version=++talkVersion;if(!alive||ended||!videoPresent||!recorderReady||networkOffline||!sdkRoom||!sdk)return;setMicBusy(true);try{const stream=await navigator.mediaDevices.getUserMedia({video:false,audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}});if(!alive||ended||!gateOpen||version!==talkVersion){for(const t of stream.getTracks())t.stop();return;}micStream=stream;await api('/shift-reports/video/leases/'+lease+'/talk',{method:'POST',signal:abort.signal});if(!alive||ended||!gateOpen||version!==talkVersion){await stopTalk();return;}talkingTrack=new sdk.LocalAudioTrack(stream.getAudioTracks()[0]);await sdkRoom.localParticipant.publishTrack(talkingTrack,{source:sdk.Track.Source.Microphone});if(!alive||ended||!gateOpen||version!==talkVersion){await stopTalk();return;}setMicOn(true);setFailure('');}catch(e){await stopTalk();if(alive)setFailure(e.name==='NotAllowedError'?'Δεν δόθηκε άδεια μικροφώνου. Η εικόνα συνεχίζεται.':e.message==='VIDEO_VOICE_DISABLED'?'Η καταγραφή συνομιλίας δεν είναι διαθέσιμη. Η εικόνα συνεχίζεται.':e.message==='VIDEO_TALK_BUSY'?'Άλλος διαχειριστής έχει το δικαίωμα ομιλίας. Η εικόνα συνεχίζεται.':'Το μικρόφωνο δεν είναι διαθέσιμο. Η εικόνα συνεχίζεται.');}finally{if(alive)setMicBusy(false);}}};
  const retry=()=>{
   const deadline=Date.parse(capture.record_deadline||'');
   if(alive&&navigator.onLine!==false&&(!Number.isFinite(deadline)||Date.now()<deadline)&&rejoinTimer===null)
    rejoinTimer=setTimeout(()=>{if(alive)setAttempt(value=>value+1);},2500);
  };
  const end=(message,reconnect=false)=>{
   if(ended)return;
   ended=true;videoPresent=false;refreshTalk();
   clearInterval(timer);clearTimeout(frameRetry);
   if(frameId)video.current?.cancelVideoFrameCallback?.(frameId);
   releaseLease();
   abort.abort();
   void sdkRoom?.disconnect();
   for(const element of [video.current,audio.current])if(element){element.pause();element.srcObject=null;}
   if(alive){setFailure(message);setStatus('Εκτός μετάδοσης');setHasAudio(false);}
   if(reconnect)retry();
  };
  const onOffline=()=>{
   networkOffline=true;refreshTalk();
   if(alive)setStatus('Εκτός μετάδοσης · αποσύνδεση δικτύου');
  };
  const onOnline=()=>{
   networkOffline=false;
   if(ended)retry();
   else refreshTalk();
  };
  window.addEventListener('offline',onOffline);
  window.addEventListener('online',onOnline);
  if(alive)setFailure('');
  (async()=>{try{
   const access=await api('/shift-reports/video/captures/'+capture.id+'/live-access',{method:'POST',signal:abort.signal});lease=access.lease_id;if(!alive){releaseLease();return;}readRecorder(access.capture);setConversationRecording(access.conversation_recording===true);setCanTalk(access.voice_allowed===true&&access.conversation_recording===true);sdk=await import('livekit-client');if(!alive)return;sdkRoom=new sdk.Room({adaptiveStream:true});room.current=sdkRoom;
   sdkRoom.on(sdk.RoomEvent.TrackSubscribed,(track,publication,participant)=>{
    if(!alive||ended||participant.identity!=='publisher-'+capture.id)return;
    if(track.kind==='audio'){track.attach(audio.current);setHasAudio(true);return;}
    if(track.kind!=='video')return;track.attach(video.current);void video.current.play().catch(()=>{});videoPresent=true;refreshTalk();setStatus('Live');
    const confirmFrame=()=>{if(!alive||ended||receiptSent||!access.receipt||!video.current?.requestVideoFrameCallback)return;
     frameId=video.current.requestVideoFrameCallback(async()=>{
      if(receiptBusy||!alive||ended)return;receiptBusy=true;
      try{const stats=await track.getRTCStatsReport();let frames=0;stats?.forEach(s=>{if(s.type==='inbound-rtp'&&(s.kind==='video'||s.mediaType==='video'))frames=Math.max(frames,Number(s.framesDecoded)||0);});
       if(frames>0){await api('/shift-reports/video/leases/'+lease+'/viewed',{method:'POST',body:{receipt:access.receipt,frame_presented:true,frames_decoded:frames,track_sid:publication.trackSid},signal:abort.signal});receiptSent=true;}
      }catch{/* An unconfirmed frame receipt must never stop other users' ringtone. */}
      finally{receiptBusy=false;if(!receiptSent&&!ended)frameRetry=setTimeout(confirmFrame,500);}
     });
    };confirmFrame();
   });
   sdkRoom.on(sdk.RoomEvent.TrackUnsubscribed,(track,_publication,participant)=>{if(participant.identity!=='publisher-'+capture.id)return;if(track.kind==='video'){
    videoPresent=false;recorderReady=false;refreshTalk();if(video.current)video.current.srcObject=null;
    if(alive&&!ended)setStatus('Εκτός μετάδοσης · αναμονή επανασύνδεσης');
   }else{if(audio.current)audio.current.srcObject=null;setHasAudio(false);}});
   sdkRoom.on(sdk.RoomEvent.Disconnected,()=>end('Η σύνδεση διακόπηκε · αναμονή επανασύνδεσης.',true));
   sdkRoom.on(sdk.RoomEvent.Reconnecting,()=>{networkOffline=true;refreshTalk();if(alive)setStatus('Η μετάδοση διακόπηκε · επανασύνδεση…');});
   sdkRoom.on(sdk.RoomEvent.Reconnected,()=>{networkOffline=false;refreshTalk();if(alive&&videoPresent)setStatus('Live');});
   await sdkRoom.connect(access.url,access.token,{autoSubscribe:true});if(!alive){await sdkRoom.disconnect();return;}
   timer=setInterval(async()=>{if(renewing)return;renewing=true;try{const renewed=await api('/shift-reports/video/leases/'+lease+'/renew',{method:'POST',signal:abort.signal});if(!alive||ended)return;readRecorder(renewed.capture);if(talkingTrack&&renewed.talk_owned===false){await stopTalk();if(alive)setFailure('Το δικαίωμα ομιλίας έληξε. Η εικόνα συνεχίζεται.');}}catch(error){end('Η πρόσβαση ή η ζωντανή λήψη διακόπηκε.',error.message==='VIDEO_LEASE_EXPIRED'||!error.status);}finally{renewing=false;}},2000);
  }catch(error){if(alive)end(error.message,attempt>0&&(!error.status||error.status>=500||error.status===429));}})();
  return()=>{alive=false;ended=true;void stopTalk(false);
   window.removeEventListener('offline',onOffline);window.removeEventListener('online',onOnline);
   clearTimeout(rejoinTimer);clearInterval(timer);clearTimeout(frameRetry);if(frameId)video.current?.cancelVideoFrameCallback?.(frameId);abort.abort();void sdkRoom?.disconnect();for(const element of [video.current,audio.current])if(element){element.pause();element.srcObject=null;}releaseLease();};
 },[api,capture.id,attempt]);
 return <SettingsOverlay onMouseDown={e=>e.target===e.currentTarget&&onClose()}><article className="shift-live-dialog"><div className="shift-video-heading"><h2>Ζωντανή εικόνα</h2><button type="button" onClick={onClose} aria-label="Κλείσιμο ζωντανής εικόνας">Κλείσιμο</button></div><p>{capture.site_name} · {capture.guard_name}</p><p className="shift-video-meta">Βάρδια: {shift(capture.shift_start)} → {shift(capture.shift_end)}</p><video ref={video} controls autoPlay muted playsInline aria-label="Ζωντανή εικόνα φύλακα"/><audio ref={audio} muted autoPlay controls hidden={!hasAudio} aria-label="Ήχος μετάδοσης"/>{hasAudio&&<button type="button" onClick={async()=>{if(audio.current){audio.current.muted=!audio.current.muted;await audio.current.play().catch(()=>setFailure('Ο browser δεν επέτρεψε τον ήχο μετάδοσης.'));}}}>Ήχος μετάδοσης · ανεξάρτητος από NYRA</button>}{canTalk&&<div className="shift-video-heading"><button type="button" disabled={!talkReady||micBusy} aria-pressed={micOn} onClick={()=>micOn?talkAction.current.stop?.():talkAction.current.start?.()}>{micBusy?'Αίτημα μικροφώνου…':micOn?'Σίγαση μικροφώνου':'Ενεργοποίηση μικροφώνου'}</button><span className="shift-video-meta">{micOn?'Μικρόφωνο ενεργό · ένας ομιλητής':'Μικρόφωνο κλειστό'}</span></div>}{conversationRecording&&<p role="status" className="shift-video-meta">{audioState==='mixer'?'Αστοχία καταγραφής ήχου · η εικόνα συνεχίζεται και η ομιλία έχει ανασταλεί.':audioState==='offline'?'Η ομιλία έχει ανασταλεί μέχρι να επανέλθει η μετάδοση.':audioState==='waiting'?'Αναμονή επιβεβαίωσης καταγραφής συνομιλίας.':micOn?'Η φωνή σας καταγράφεται στο βίντεο της αναφοράς.':'Η συνομιλία καταγράφεται στο βίντεο της αναφοράς όταν ανοίγει μικρόφωνο διαχειριστή.'}</p>}<p role="status">{status}{hasAudio?' · εικόνα και ήχος':' · μόνο εικόνα'}</p>{failure&&<p role="alert" className="shift-video-warning">{failure}</p>}</article></SettingsOverlay>;
}
export function LiveShiftVideo({baseUrl,session,identity,allowed}){
 const shared=useContext(LiveVideoContext);
 const api=useMemo(()=>apiFor(baseUrl,session,identity),[baseUrl,identity]);
 const [localCaptures,setCaptures]=useState([]),[localEnabled,setEnabled]=useState(false),[localError,setError]=useState(''),[selected,setSelected]=useState(null);
 useEffect(()=>{if(!allowed||shared)return;let active=true,busy=false;const abort=new AbortController();const load=async()=>{if(busy)return;busy=true;try{const out=await api('/shift-reports/video/live',{signal:abort.signal});if(active){setCaptures(out.captures||[]);setEnabled(out.enabled===true);setError('');}}catch{if(active)setError('Η κατάσταση μετάδοσης δεν είναι επιβεβαιωμένη.');}finally{busy=false;}};void load();const timer=setInterval(load,5000);return()=>{active=false;abort.abort();clearInterval(timer);};},[api,allowed,Boolean(shared)]);
 const captures=shared?shared.captures:localCaptures,enabled=shared?shared.enabled:localEnabled,error=shared?shared.error:localError;
 if(!allowed||(!enabled&&!captures.length&&!error))return null;
 return <section className="shift-live-section" aria-label="Ζωντανές λήψεις Shift Reports"><div className="shift-video-heading"><h2>Ζωντανή εικόνα</h2><span className="shift-video-meta">Ζωντανή εικόνα και προαιρετικός ήχος · προσωρινή πρόσβαση</span></div>{error&&<p role="status" className="shift-video-warning">{error}</p>}{captures.length===0?(!error&&<p className="shift-video-meta">Δεν υπάρχει ενεργή ζωντανή λήψη.</p>):captures.map(c=>{const live=!error&&c.connection_state==='CONNECTED'&&c.recording_state==='RECORDING';const ended=c.recording_state==='STOPPED';return <article key={c.id} className="shift-live-row"><div><strong>{c.site_name}</strong><span>{c.guard_name}</span><small>Βάρδια: {shift(c.shift_start)} → {shift(c.shift_end)}</small></div><div><span className={'shift-video-badge '+(live?'is-live':'is-offline')}>{error?'Μη επιβεβαιωμένο':live?'Live':ended?'Τερματίστηκε':'Εκτός μετάδοσης'}</span><small>{time(c.started_at)} · {c.report_id?'Αναφορά #'+c.report_id:'Αναφορά υπό σύνταξη'}</small></div><button type="button" disabled={ended} onClick={()=>shared?shared.openViewer(c):setSelected(c)} aria-label={'Προβολή ζωντανής εικόνας '+c.site_name}>Προβολή</button></article>;})}{!shared&&selected&&<LiveViewer capture={selected} api={api} onClose={()=>setSelected(null)}/>}</section>;
}
export function StoredShiftVideo({baseUrl,session,identity,reportId,allowed}){
 const api=useMemo(()=>apiFor(baseUrl,session,identity),[baseUrl,identity]);const [captures,setCaptures]=useState([]),[error,setError]=useState('');
 useEffect(()=>{if(!allowed)return;let active=true,busy=false;const abort=new AbortController();const load=async()=>{if(busy)return;busy=true;try{const out=await api('/shift-reports/'+reportId+'/video',{signal:abort.signal});if(active){setCaptures(out.videos||(out.video?[out.video]:[]));setError('');}}catch(e){if(active){if([401,403].includes(e.status))setCaptures([]);setError('Δεν είναι διαθέσιμη η κατάσταση βίντεο.');}}finally{busy=false;}};void load();const timer=setInterval(load,5000);return()=>{active=false;abort.abort();clearInterval(timer);};},[api,reportId,allowed]);
 if(!allowed)return null;return <>{error&&<p role="alert" className="shift-video-warning">{error}</p>}{captures.map(c=><StoredVideo key={c.id} api={api} reportId={reportId} capture={c}/>)}</>;
}
function StoredVideo({api,reportId,capture}){
 const [url,setUrl]=useState(null),[loading,setLoading]=useState(false),[error,setError]=useState(''),[expired,setExpired]=useState(false);const video=useRef(null),objectUrl=useRef(null),active=useRef(true),requests=useRef(new Set());
 const clear=()=>{if(video.current){video.current.pause();video.current.removeAttribute('src');video.current.load();}if(objectUrl.current)URL.revokeObjectURL(objectUrl.current);objectUrl.current=null;setUrl(null);};
 useEffect(()=>{active.current=true;return()=>{active.current=false;for(const r of requests.current)r.abort();if(objectUrl.current)URL.revokeObjectURL(objectUrl.current);if(video.current){video.current.pause();video.current.removeAttribute('src');video.current.load();}};},[]);
 useEffect(()=>{if(!capture.expires_at)return;const remaining=new Date(capture.expires_at)-Date.now();setExpired(remaining<=0);const timer=setTimeout(()=>{clear();setExpired(true);},Math.max(0,Math.min(remaining,2147483647)));return()=>clearTimeout(timer);},[capture.expires_at]);
 const access=async(download=false)=>{const abort=new AbortController();requests.current.add(abort);setLoading(true);try{const blob=await api('/shift-reports/'+reportId+'/video/content?capture_id='+capture.id+(download?'&disposition=attachment':''),{binary:true,signal:abort.signal});if(!active.current)return;if(download){const local=URL.createObjectURL(blob),a=document.createElement('a');a.href=local;a.download='Aegis-Shift-Video-'+capture.id+(capture.mime_type==='video/mp4'?'.mp4':'.webm');a.click();setTimeout(()=>URL.revokeObjectURL(local),1000);}else{clear();objectUrl.current=URL.createObjectURL(blob);setUrl(objectUrl.current);}setError('');}catch(e){if(active.current)setError(e.message);}finally{requests.current.delete(abort);if(active.current)setLoading(false);}};
 const ready=capture.storage_state==='READY'&&!expired,deleted=Boolean(capture.physically_deleted_at),failed=capture.storage_state==='FAILED';
 return <section className="shift-stored-video" aria-label="Βίντεο αναφοράς"><h3>Βίντεο αναφοράς</h3><p className="shift-video-meta">{deleted?'Επιβεβαιωμένη διαγραφή αρχείου':expired||capture.storage_state==='EXPIRED'?'Η πρόσβαση στο βίντεο έληξε':failed?'Το βίντεο δεν πέρασε τον έλεγχο αρχείου':ready?'Αποθηκευμένο βίντεο':'Βίντεο σε αναμονή'}</p><dl className="shift-video-metadata"><dt>Τύπος</dt><dd>{capture.mode==='LIVE'?'Ζωντανή μετάδοση':'Τοπική εγγραφή'}</dd><dt>Ολοκλήρωση upload</dt><dd>{time(capture.video_ready_at)}</dd><dt>Πραγματική διάρκεια</dt><dd>{formatVideoDuration(capture.duration_seconds)}</dd><dt>Ήχος αρχείου</dt><dd>{capture.has_audio==null?'Άγνωστο':capture.has_audio?'Ναι':'Όχι'}</dd>{capture.audio_interruptions?.length>0&&<><dt>Κενά καταγραφής συνομιλίας</dt><dd><ul>{capture.audio_interruptions.map(gap=><li key={gap.reason+gap.start_ms}>{gap.reason==='NETWORK'?'Αποσύνδεση δικτύου':'Αστοχία μίξης ήχου'} · {(gap.start_ms/1000).toFixed(1)} δευτ. έως {gap.end_ms===null?'μη επιβεβαιωμένη λήξη':(gap.end_ms/1000).toFixed(1)+' δευτ.'}</li>)}</ul></dd></>}<dt>Λήξη πρόσβασης</dt><dd>{time(capture.expires_at)}</dd></dl>{capture.retention_version===2&&<p className="shift-video-meta">Διαθέσιμο για 24 ώρες από την επιβεβαιωμένη ολοκλήρωση του upload. Κατεβάστε το εγκαίρως αν χρειάζεται διατήρηση.</p>}{capture.deletion_hold&&<p className="shift-video-meta">Προϋπάρχον αρχείο · προστασία από αυτόματη διαγραφή.</p>}{error&&<p role="alert" className="shift-video-warning">{error}</p>}{ready&&<div className="shift-video-heading">{!url&&<button type="button" onClick={()=>access()} disabled={loading}>{loading?'Φόρτωση ασφαλούς βίντεο…':'Αναπαραγωγή βίντεο'}</button>}<button type="button" onClick={()=>access(true)} disabled={loading}>Download Video</button></div>}{url&&<video ref={video} src={url} controls playsInline preload="metadata" aria-label="Αποθηκευμένο βίντεο αναφοράς"/>}</section>;
}
