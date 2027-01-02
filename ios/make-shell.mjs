// Build a standalone phone shell from this branch's own CleanPlay sources.
// No live site responses, account data or Spotify scripts are bundled.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';
import vm from 'node:vm';
const root=new URL('../',import.meta.url);
const read=name=>readFileSync(new URL(name,root),'utf8').replaceAll('\r\n','\n');
let html=read('index.html');
function change(before,after){
  assert.equal(html.split(before).length,2,'Missing or ambiguous anchor '+before.slice(0,65));
  html=html.replace(before,()=>after);
}
function section(start,end,after=''){
  const i=html.indexOf(start),j=html.indexOf(end,i+start.length);
  assert.ok(i!==-1&&j>i,'Missing '+start);
  change(html.slice(i,j),after);
}
const font=readFileSync(new URL('fonts/manrope-latin.woff2',root)).toString('base64');
const css=read('app.css').replace('./fonts/manrope-latin.woff2','data:font/woff2;base64,'+font);
section('<link rel="manifest"','</head>','<style>'+css+'\n'+read('ios/phone.css')+'</style>\n');
for(const file of ['library-backup.js','likes.js','visuals.js']){
  const src=read(file);
  assert.ok(!/<\/script/i.test(src));
  const tag=html.match(new RegExp('<script[^>]+src="\\./'+file+'[^"]*"></script>'))[0];
  change(tag,'<script>\n'+src+'\n</script>');
}
change('Play in CleanPlay','CleanPlay for iPhone');
change('Search, play and queue music here with no album covers or artist photos.','Browse by song and artist. WebKit image blocking is on.');
section('    <summary>Connect the CleanPlay player</summary>','  <div class="setup-step">\n    <div class="field">',`    <summary>Connect your Spotify account</summary>
    <p>Use your Spotify Premium account and your existing Spotify developer app.</p>
    <div class="phone-redirect">
      <strong>One-time setup</strong>
      <p>In the Spotify Developer Dashboard, open your app’s Settings. Add this Redirect URI, keep the web address and save.</p>
      <div class="code-block">
        <span id="redirect-uri-display"></span>
        <button class="copy-btn" id="copy-uri-btn" onclick="copyText('redirect-uri-display','copy-uri-btn')">Copy</button>
      </div>
      <p>Paste the Client ID below. Keep the Client Secret private.</p>
    </div>
`);
change('  <p id="connect-feedback"',`  <p class="phone-notice">Sign-in opens in the system browser. The image filter applies to the player. Your iPhone controls the lock screen and may still show an image.</p>
  <p id="connect-feedback"`);
section('        <details class="help-details" id="safari-help"','        <div>\n          <div class="settings-row">',`        <details class="help-details" id="phone-help"><summary>iPhone playback</summary>
          <p>Choose This device, then tap a song. If Spotify needs a second tap to start playback, tap Play.</p>
          <p>WebKit blocks images in the player. Spotify supplies the lock screen details. Check the title and artist again when the next song starts.</p>
          <p id="phone-media-check"></p>
        </details>
`);
change('CleanPlay - v4.8.1 - no album art','CleanPlay for iPhone · 1.2 · Player 4.8.1');
section('async function copyCleanPlayLink(){','async function importSavedBackup(input){',`async function exportSavedBackup(){
  try{
    const data=CleanPlayBackup.serialize(readSavedLibrary());
    await window.webkit.messageHandlers.cleanplay.postMessage({action:'backup',data});
  }catch{toast('Could not share Listen Later. Please try again.','error');}
}
`);
change("const REDIRECT_URI = window.location.href.split('?')[0].split('#')[0];",
       "const REDIRECT_URI='za.co.cleanplay.player.auth://callback';");
change('onclick="startAuth()"','id="phone-connect" onclick="startAuth()"');
change('async function startAuth(forLikes=false){',read('ios/login.js')+'\nasync function beginPhoneAuth(forLikes=false){');
change("    window.location='https://accounts.spotify.com/authorize?'+params.toString();",
       "    await requestPhoneAuthorization(params,forLikes);");
change("async function handleAuthCallback(){\n  const params=new URLSearchParams(window.location.search),code=params.get('code'),error=params.get('error');",
       "async function handleAuthCallback(params){\n  const code=params.get('code'),error=params.get('error');");
change("  clearOAuthAttempt();window.history.replaceState(null,null,REDIRECT_URI);","  clearOAuthAttempt();");
section('async function decideNextScreen(){','  state.clientId=localStorage.getItem(KEYS.clientId);','async function decideNextScreen(){\n');
change("    showApp();\n    state.likes?.restoreSelection", "    showApp();\n    window.scrollTo(0,0);\n    state.likes?.restoreSelection");
change("  window.location.reload();","  window.webkit.messageHandlers.cleanplay.postMessage({action:'reload'}).catch(()=>toast('Reopen the app to reload.'));");
section('function registerServiceWorker(){',"window.addEventListener('DOMContentLoaded',async()=>{");
change("  registerServiceWorker();",`  document.getElementById('phone-media-check').textContent=
    typeof navigator.requestMediaKeySystemAccess==='function'?'Protected playback API detected.':'Protected playback API unavailable on this device.';`);
change('function updateMediaSession(data){',read('ios/phone-clock.js')+'\nfunction updateMediaSession(data){');
change('  state.mediaClock=item?.uri&&', '  sendPhoneClock(title,duration,position,data?.is_playing);\n  state.mediaClock=item?.uri&&');
for(const hook of ['function disconnectWebPlayer(){','function invalidateSdkDevice(reason,reportedId){']){
  change(hook,hook+'\n  sendPhoneClock();');
}
change('function setPreferredTarget(kind,deviceId){', "function setPreferredTarget(kind,deviceId){\n  if(kind!=='here')sendPhoneClock();");
change("document.addEventListener('visibilitychange',function(){",
       "document.addEventListener('visibilitychange',function(){\n  refreshPhoneClock().catch(()=>{});");
change('    state._lastSdkPlayingPosition=laterPosition;',
       '    state._lastSdkPlayingPosition=laterPosition;\n    if(activeMediaClock()?.item.uri===uri)publishSdkMetadata(later);');
change('enableMediaSession:false, // Keep CleanPlay responsible for text-only metadata.',"enableMediaSession:true, // The native image rule is installed before loading this page.");
change("name:'CleanPlay - this device',","name:'CleanPlay iPhone',");
change("window.addEventListener('DOMContentLoaded',async()=>{",`window.addEventListener('DOMContentLoaded',async()=>{
  if(!window.webkit?.messageHandlers?.cleanplay||!window.isSecureContext||!window.crypto?.subtle){
    document.querySelector('#starting p').textContent='Secure playback is unavailable. Reopen CleanPlay on your iPhone.';
    return;
  }`);
assert.doesNotMatch(html,/<script[^>]*\bsrc=|<link\b|navigator\.serviceWorker|<img\b|https:\/\/open\.spotify\.com/);
const scripts=Array.from(html.matchAll(/<script>([\s\S]*?)<\/script>/g),m=>m[1]);
assert.ok(scripts.length>=5);
new vm.Script(scripts.join('\n'));
mkdirSync(new URL('Resources/',import.meta.url),{recursive:true});
writeFileSync(new URL('Resources/CleanPlay.html',import.meta.url),html);
console.log('Bundled',scripts.length,'scripts, local font and styles.');
