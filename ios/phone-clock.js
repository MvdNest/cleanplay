let phoneClockActive=false;
function sendPhoneClock(title,duration,position,playing){
  const local=state.accessToken&&state.sdkReady&&state.cleanplayDeviceId&&
      state.preferredTarget?.kind==='here'&&state.activeDeviceId===state.cleanplayDeviceId;
  const valid=!!(local&&title&&Number.isFinite(position)&&Number.isFinite(duration)&&duration>0);
  if(!valid&&!phoneClockActive)return;
  phoneClockActive=valid;
  // Never forward the Spotify payload, URL, credentials, images or device details.
  const packet=valid?{action:'clock',title,duration,position,playing:!!playing,timestamp:Date.now()}:
    {action:'clock',clear:true};
  try{window.webkit.messageHandlers.cleanplay.postMessage(packet).catch(()=>{});}catch{}
}

// Refresh once at a visibility transition, even when API polling is suspended.
// Any newer SDK event, command or device switch makes the answer obsolete.
async function refreshPhoneClock(){
  const player=state.webPlayer, generation=state.sdkGeneration, revision=state.mediaRevision;
  if(!player||!state.sdkReady||!state.accessToken||!state.cleanplayDeviceId||
     state.preferredTarget?.kind!=='here'||state.activeDeviceId!==state.cleanplayDeviceId)return;
  const clock=activeMediaClock();
  if(clock)sendPhoneClock(clock.item.name,clock.duration,mediaPosition(clock),clock.playing);
  const started=Date.now();
  const sample=await sdkCallWithin(()=>player.getCurrentState(),700,null);
  if(player!==state.webPlayer||generation!==state.sdkGeneration||revision!==state.mediaRevision||
     Date.now()-started>1200||!sample?.track_window?.current_track?.uri||!Number.isFinite(sample.position))return;
  publishSdkMetadata(sample);
}
