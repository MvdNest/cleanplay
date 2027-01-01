// Local UI-only fixture. Never serves mock playback in production or calls Spotify.
// Run: node tests/preview-server.mjs, then http://127.0.0.1:8765/preview
import http from 'node:http';
import { readFileSync } from 'node:fs';
const root = new URL('../', import.meta.url);
const fixtures = `
const sampleTracks=['The Quiet Hours','Somewhere, Slowly','A Different Kind of Morning','The Long Way Home','Everything in Its Own Time','Still Here'].map((name,i)=>({type:'track',id:'Demo'+i,uri:'spotify:track:Demo'+i,name,duration_ms:214000+i*2000,artists:[{id:'Artist1',uri:'spotify:artist:Artist1',name:'The Slow Notes'}],album:{id:'Album1',uri:'spotify:album:Album1',name:'Room to Breathe',release_date:'2025-01-01'},explicit:false}));
let demoIndex=0,demoPlaying=true;
let demoQueue=sampleTracks.slice(1);
const demoDevice={id:'preview-device',name:'This browser',type:'Computer',volume_percent:65,supports_volume:true};
loadSpotifySdk=async()=>true;registerServiceWorker=()=>{};setupMediaSession=()=>{};
resumeSession=async()=>true;startPolling=()=>{};startProgressTick=()=>{};
function demoPaint(){Object.assign(state,{currentTrack:sampleTracks[demoIndex],currentTrackUri:sampleTracks[demoIndex].uri,currentTrackId:sampleTracks[demoIndex].id,isPlaying:demoPlaying,localProgress:67000,localDuration:sampleTracks[demoIndex].duration_ms});updateNowPlaying({item:state.currentTrack,device:demoDevice});updateControls();}
const demoLikes=new Set(sampleTracks.slice(1).map(track=>track.uri));
api=async(path,method,body)=>{
 if(path.startsWith('/me/library')){
   const uris=new URLSearchParams(path.split('?')[1]).get('uris').split(',');
   if(method==='GET')return uris.map(uri=>demoLikes.has(uri));
   if(method==='PUT')demoLikes.add(uris[0]);
   if(method==='DELETE')demoLikes.delete(uris[0]);
   return {};
 }
 if(method==='PUT'||method==='POST'){
  if(path.includes('/pause'))demoPlaying=false;
  else if(path.includes('/next')){
   if(demoQueue.length)demoIndex=sampleTracks.indexOf(demoQueue.shift());
   else demoPlaying=false;
  }
  else if(path.includes('/previous')){
   demoQueue.unshift(sampleTracks[demoIndex]);
   demoIndex=(demoIndex+sampleTracks.length-1)%sampleTracks.length;
  }
  else if(path.includes('/queue?')){
   const uri=new URLSearchParams(path.split('?')[1]).get('uri');
   const track=sampleTracks.find(t=>t.uri===uri);
   if(track)demoQueue.push(track);
  }
  else if(path.startsWith('/me/player/play')){
   demoPlaying=true;
   const selected=body?.offset?.uri||body?.uris?.[0];
   const index=sampleTracks.findIndex(t=>t.uri===selected);
   if(index>=0)demoIndex=index;
   else if(body?.context_uri)demoIndex=0;
   if(body?.uris)demoQueue=body.uris.slice(1).map(uri=>sampleTracks.find(t=>t.uri===uri)).filter(Boolean);
   else if(body?.context_uri)demoQueue=sampleTracks.slice(demoIndex+1);
  }
  demoPaint();return {};
 }
 if(path.startsWith('/tracks/'))return sampleTracks.find(t=>t.id===path.slice(8))||null;
 if(path.includes('/recently-played'))return {items:[{track:sampleTracks[0]}]};
 if(path.startsWith('/me/tracks?'))return {items:sampleTracks.filter(track=>demoLikes.has(track.uri)).map(track=>({track}))};
 if(path.startsWith('/me/playlists?'))return {items:[{id:'List1',uri:'spotify:playlist:List1',name:'Evening mix',owner:{display_name:'Preview'},items:{total:sampleTracks.length}}]};
 if(path.includes('/playlists/List1/'))return {items:sampleTracks.map(track=>({item:track,track})),total:sampleTracks.length};
 if(path.includes('/playlists/List1'))return {name:'Evening mix',owner:{display_name:'Preview'},items:{total:sampleTracks.length}};
 if(path.includes('/search'))return {tracks:{items:sampleTracks},albums:{items:[sampleTracks[0].album]},artists:{items:sampleTracks[0].artists},playlists:{items:[]}};
 if(path.includes('/albums/')&&path.includes('/tracks'))return {items:sampleTracks,total:sampleTracks.length,next:null};
 if(path.includes('/albums/'))return {...sampleTracks[0].album,total_tracks:6,artists:sampleTracks[0].artists,tracks:{items:sampleTracks}};
 if(path.includes('/queue'))return {currently_playing:sampleTracks[demoIndex],queue:demoQueue};
 if(path.includes('/devices'))return {devices:[demoDevice]};
 if(path==='/me/player')return {item:sampleTracks[demoIndex],device:demoDevice,is_playing:demoPlaying,shuffle_state:false,repeat_state:'off',progress_ms:67000};
 return {items:[]};
};
decideNextScreen=async()=>{
 Object.assign(state,{accessToken:'preview-only',authScopes:SCOPES,user:{display_name:'Preview account'},preferredTarget:{kind:'remote'},activeDeviceId:demoDevice.id,activeDeviceName:demoDevice.name});
 document.getElementById('setup').style.display='none';document.getElementById('app').classList.add('active');
 setConnectionHealth('online','Connected','Local UI preview — no Spotify requests.');demoPaint();switchView('now-playing');
 document.getElementById('settings-account').textContent='Local preview';
};
`;
const assets = new Map([['/app.css','app.css'],['/fonts/manrope-latin.woff2','fonts/manrope-latin.woff2'],['/library-backup.js','library-backup.js'],['/likes.js','likes.js'],['/visuals.js','visuals.js'],['/manifest.webmanifest','manifest.webmanifest']]);
http.createServer((request,response)=>{
 const path=new URL(request.url,'http://127.0.0.1').pathname;
 response.setHeader('Cache-Control','no-store');
 if(path==='/preview'){
  let html=readFileSync(new URL('index.html',root),'utf8');
  html=html.replace('</body>','<script>'+fixtures+'</script></body>');
  response.setHeader('Content-Type','text/html; charset=utf-8');response.end(html);return;
 }
 if(assets.has(path)){response.setHeader('Content-Type',path.endsWith('.woff2')?'font/woff2':path.endsWith('.css')?'text/css':path.endsWith('.js')?'text/javascript':'application/json');response.end(readFileSync(new URL(assets.get(path),root)));return;}
 response.writeHead(404);response.end('Not found');
}).listen(8765,'127.0.0.1',()=>console.log('UI-only preview: http://127.0.0.1:8765/preview'));
