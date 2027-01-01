import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import vm from 'node:vm';

// Exercise the actual rendered actions through to Spotify's HTTP boundary.
// Only the browser, clock and network are fixtures. No credentials or audio.
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const app=new vm.Script([...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)].map(m=>m[1]).join('\n'));
function track(id,number=2,total=8){
  return {id,type:'track',uri:'spotify:track:'+id,name:'Song '+id,track_number:number,
    artists:[{id:'A',name:'Test band'}],album:{id:'Record',uri:'spotify:album:Record',name:'Record',total_tracks:total}};
}
function deferred(){
  let resolve;
  const promise=new Promise(done=>{resolve=done;});
  return {promise,resolve};
}
function listener({search=[],storage={},respond,query=''}={}){
  const calls=[],elements=new Map(),events=new Map(),data=new Map(Object.entries(storage));
  const element=id=>{
    if(!elements.has(id))elements.set(id,{
      id,style:{},dataset:{},value:'',innerHTML:'',textContent:'',classList:{
        contains:()=>id==='app',add(){},remove(){},toggle(){}
      },setAttribute(){},removeAttribute(){},querySelector(){return null;}
    });
    return elements.get(id);
  };
  const context=vm.createContext({
    URL,URLSearchParams,Response,AbortController,console,
    navigator:{onLine:true},window:{location:{href:'https://test.invalid/'+query,search:query},scrollTo(){},addEventListener:(k,cb)=>events.set(k,cb)},
    document:{visibilityState:'visible',getElementById:element,querySelectorAll:()=>[],querySelector:()=>null,addEventListener(){}},
    localStorage:{getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,value),removeItem:key=>data.delete(key)},
    sessionStorage:{getItem:()=>null,removeItem(){}},setTimeout(){},clearTimeout(){},setInterval(){},clearInterval(){},
    fetch:async (url,init)=>{
      const path=url.replace('https://api.spotify.com/v1','');
      calls.push({method:init.method,path,body:init.body?JSON.parse(init.body):null});
      if(init.method!=='GET'){await respond?.(path,init);return new Response(null,{status:204});}
      const result=await respond?.(path);
      return Response.json(result??(path.startsWith('/search?')?{tracks:{items:search}}:{items:[]}));
    }
  });
  app.runInContext(context);
  vm.runInContext("Object.assign(state,{accessToken:'fixture',tokenExpires:Date.now()+60000,activeDeviceId:'Speaker',activeView:'search'})",context);
  async function click(list,index=0){
    const row=[...element(list).innerHTML.matchAll(/<button class="item-main"[^>]*onclick="([^"]+)"/g)][index];
    assert.ok(row,'rendered selection in '+list);
    await vm.runInContext(row[1],context);
    await new Promise(resolve=>setImmediate(resolve));
  }
  async function pick(index=0){
    element('search-input').value='music';
    await context.doSearch();
    await click('search-results',index);
  }
  return {calls,click,pick,element,context,data,events,writes:()=>calls.filter(c=>c.method!=='GET')};
}

test('old launch bookmarks and preferences still run player startup and keep saved music', async()=>{
  for(const query of ['', '?web','?player','?web&code=callback&state=example']){
    const saved='[{"type":"track","uri":"spotify:track:Keep","name":"Keep"}]';
    const user=listener({query,storage:{cp_start_web_v1:'1',cp_web_firefox_v1:'1',cp_saved_v1:saved}});
    let started=0;
    Object.assign(user.context,{initSeekDrag(){},renderSearchHistory(){},renderSongMode(){},decideNextScreen(){started++;}});
    await user.events.get('DOMContentLoaded')();
    assert.equal(started,1);
    assert.equal(user.data.get('cp_saved_v1'),saved);
    assert.equal(user.context.window.location.search,query);
    assert.deepEqual(user.calls,[]);
  }
});

test('startup retires the lock screen switch without changing sign-in, music or playback',async()=>{
  const retained={cp_refresh_token:'fixture',cp_auth_scopes:'user-library-read user-library-modify',
    cp_saved_v1:'[]',cp_after_song_v1:'mix',cp_preferred_target_v1:'{"version":1,"kind":"here"}'};
  const user=listener({storage:{...retained,cp_spotify_lock_screen_v1:'1'}});
  Object.assign(user.context,{initSeekDrag(){},renderSearchHistory(){},renderSongMode(){},decideNextScreen(){}});
  await user.events.get('DOMContentLoaded')();
  assert.deepEqual(Object.fromEntries(user.data),retained);
  assert.deepEqual(user.calls,[]);
  assert.ok(!/spotify-lock-screen|Use Spotify for song titles|changeLockScreen|renderLockScreen/.test(html));
});

test('a shared track appears inside CleanPlay and plays only on an explicit tap',async()=>{
  const user=listener({respond:path=>path==='/tracks/Two'?track('Two'):null});
  user.element('search-input').value='https://open.spotify.com/intl-en/track/Two?si=private#fragment';
  await user.context.doSearch();
  assert.deepEqual(user.calls.map(c=>c.path),['/tracks/Two']);
  assert.equal(user.data.has('cp_search_history'),false);
  assert.match(user.element('search-results').innerHTML,/Song Two/);
  assert.equal(user.element('search-input').value,'spotify:track:Two');
  assert.doesNotMatch(user.element('search-results').innerHTML,/showOnWeb|https?:|href=|↗/);
  await user.click('search-results');
  assert.deepEqual(user.writes().map(c=>c.body),[{context_uri:'spotify:album:Record',offset:{uri:'spotify:track:Two'}}]);
});

test('a slow shared track lookup cannot replace a newer search or a signed-out session',async()=>{
  for(const action of ['search','signout']){
    const pending=deferred();
    const user=listener({search:[track('New')],respond:path=>path==='/tracks/Old'?pending.promise:null});
    const input=user.element('search-input');
    input.value='spotify:track:Old';
    const lookup=user.context.doSearch();
    if(action==='search'){input.value='new';await user.context.doSearch();}
    else vm.runInContext('state._authEpoch=9',user.context);
    const visible=user.element('search-results').innerHTML;
    pending.resolve(track('Old'));await lookup;
    assert.equal(user.element('search-results').innerHTML,visible);
    assert.deepEqual(user.writes(),[]);
  }
});

test('the player never hands unsupported items to a browser or plays a mismatched lookup',async()=>{
  const user=listener({respond:()=>track('Other')});
  for(const uri of ['spotify:episode:Pod','spotify:show:Show','spotify:audiobook:Book','spotify:chapter:Part','spotify:track:Wanted']){
    user.element('search-input').value=uri;
    await user.context.doSearch();
    const result=user.element('search-results').innerHTML;
    assert.match(result,/unavailable|not supported|only supports/i);
    assert.doesNotMatch(result,/onclick|Other|href=/);
  }
  assert.deepEqual(user.calls.map(c=>c.path),['/tracks/Wanted']);
});

test('album order is still available for a Search selection',async()=>{
  const user=listener({search:[track('One'),track('Two')],storage:{cp_after_song_v1:'album'}});
  await user.pick(1);
  assert.deepEqual(user.writes(),[{method:'PUT',path:'/me/player/play?device_id=Speaker',
    body:{context_uri:'spotify:album:Record',offset:{uri:'spotify:track:Two'}}}]);
});

function song(id,...artists){
  return {...track(id),artists:artists.map(id=>({name:'Band '+id,id}))};
}
test('a single Search tap starts the pick first, then a varied mix from the artist and collaborators',async()=>{
  const seed=song('Seed','A');
  const user=listener({search:[seed,song('Unrelated','Z')],respond:path=>{
    if(!path.startsWith('/search?'))return;
    const query=new URL(path,'https://fixture.invalid').searchParams.get('q');
    if(query==='artist:"Band A"')return {tracks:{items:[
      seed,song('Joint','A','B'),song('More','A'),song('More','A'),song('Wrong','Q'),
      {...song('Double','A'),name:'Song Seed (Remastered 2022)'},
      {...song('Local','A'),is_local:true},{...song('Blocked','A'),is_playable:false},null
    ]}};
    if(query==='artist:"Band B"')return {tracks:{items:[song('Guest','B'),song('Joint','A','B')]}};
  }});
  await user.pick();
  assert.equal(user.writes().length,1);
  const [first,...rest]=user.writes()[0].body.uris;
  assert.equal(first,seed.uri);
  assert.deepEqual(rest.sort(),['spotify:track:Guest','spotify:track:Joint','spotify:track:More']);
  assert.equal(user.calls.filter(c=>c.path.startsWith('/search?')).length,3);
  assert.deepEqual(JSON.parse(user.data.get('cp_queue_ledger_v1')).uris,user.writes()[0].body.uris);
  assert.deepEqual(JSON.parse(user.data.get('cp_search_history')),['music']);
});

test('Spotify only sends an isolated song and leaves subsequent recommendations to the device',async()=>{
  const user=listener({search:[track('X'),track('Y')],storage:{cp_after_song_v1:'spotify'}});
  await user.pick();
  assert.deepEqual(user.writes().map(w=>w.body),[{uris:['spotify:track:X']}]);
  assert.equal(user.calls.filter(c=>c.path.startsWith('/search?')).length,1);
});

test('unavailable mix results fall back to the selected album, without a second playback command',async()=>{
  const user=listener({search:[track('Only')],respond:path=>{
    if(path.includes('artist%3A'))return {tracks:{items:[]}};
  }});
  await user.pick();
  assert.equal(user.calls.filter(c=>c.path.includes('artist%3A')).length,1);
  assert.deepEqual(user.writes().map(c=>c.body),[{context_uri:'spotify:album:Record',offset:{uri:'spotify:track:Only'}}]);
});

test('a pending manual addition is applied before automatic songs even if the mix finishes first',async()=>{
  const catalog=deferred(),manual=deferred();
  const user=listener({search:[track('Start')],respond:path=>{
    if(path.includes('artist%3A'))return catalog.promise;
    if(path.startsWith('/me/player/queue?'))return manual.promise;
  }});
  const start=user.pick();
  await new Promise(resolve=>setImmediate(resolve));
  const add=user.context.addToQueue('spotify:track:Manual');
  await new Promise(resolve=>setImmediate(resolve));
  catalog.resolve({tracks:{items:[track('Extra'),track('Manual')]}});
  await new Promise(resolve=>setImmediate(resolve));
  manual.resolve();
  await Promise.all([start,add]);
  assert.deepEqual(user.writes().map(c=>c.body),[null,{uris:['spotify:track:Start','spotify:track:Manual','spotify:track:Extra']}]);
});

test('two quick manual additions around an artist lookup are committed before starting playback',async()=>{
  const gates=[deferred(),deferred()];
  const user=listener({search:[track('Seed'),track('Extra')],respond:path=>{
    if(path.startsWith('/me/player/queue?'))return gates[path.includes('Manual1')?0:1].promise;
  }});
  const tick=()=>new Promise(resolve=>setImmediate(resolve));
  const a=user.context.addToQueue('spotify:track:Manual1');
  const start=user.pick();
  await tick();
  const b=user.context.addToQueue('spotify:track:Manual2');
  gates[0].resolve();
  await tick();
  assert.equal(user.writes().filter(c=>c.method==='PUT').length,0);
  gates[1].resolve();
  await Promise.all([a,b,start]);
  assert.deepEqual(user.writes().at(-1).body.uris,['Seed','Manual1','Manual2','Extra'].map(id=>'spotify:track:'+id));
});

test('mix ignores blocked local results, caps at 20 and never follows a server-supplied URL',async()=>{
  const user=listener({search:[track('First'),{...track('No'),is_playable:false},{...track('Local'),is_local:true},
    {...track('Market'),restrictions:{reason:'market'}},track('Also')],respond:path=>{
    if(!path.includes('artist%3A'))return;
    const offset=path.includes('offset=10')?10:0;
    return {tracks:{items:Array.from({length:10},(_,i)=>track(String(i+offset))),next:'https://example.org/fake'}};
  }});
  await user.pick();
  const [head,...tail]=user.writes()[0].body.uris;
  assert.equal(head,'spotify:track:First');
  assert.equal(new Set(tail).size,20);
  assert.ok(tail.every(uri=>/^spotify:track:(Also|\d+)$/.test(uri)));
  assert.ok(user.calls.every(c=>c.path.startsWith('/')));
  assert.equal(user.calls.filter(c=>c.path.includes('artist%3A')).length,2);
});

test('an isolated saved track gets an artist mix, while explicit playlists and albums keep their own offsets',async()=>{
  const user=listener({storage:{cp_saved_v1:JSON.stringify([track('Seed')])},respond:path=>{
    if(path==='/tracks/Seed')return track('Seed');
    if(path.includes('artist%3A'))return {tracks:{items:[track('Next')]}};
  }});
  user.context.renderSavedLibrary();
  await user.click('saved-local-list');
  assert.deepEqual(user.writes()[0].body,{uris:['spotify:track:Seed','spotify:track:Next']});
  for(const type of ['album','playlist']){
    const uri='spotify:'+type+':Record';
    await user.context.playUriInContext('spotify:track:Seed',uri);
    assert.deepEqual(user.writes().at(-1).body,{context_uri:uri,offset:{uri:'spotify:track:Seed'}});
  }
  assert.equal(user.calls.filter(c=>c.path.includes('artist%3A')).length,1);
});

test('a delayed artist search cannot write after a pause, device change, backgrounding or a later pick',async()=>{
  for(const action of ['pause','transfer','hide','pick']){
    const gate=deferred();
    const user=listener({search:[track('Old')],respond:path=>path.includes('artist%3A')?gate.promise:null});
    const old=user.pick();
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(user.writes().length,0);
    if(action==='pause')await user.context.togglePlay(false);
    if(action==='transfer')await user.context.transferTo('Other');
    if(action==='hide')user.context.document.visibilityState='hidden';
    if(action==='pick')await user.context.playUriInContext('spotify:track:New','spotify:album:New');
    gate.resolve({tracks:{items:[track('Late')]}});
    await old;
    assert.equal(user.writes().some(w=>JSON.stringify(w.body).includes('Old')),false,action);
    assert.equal(user.data.has('cp_queue_ledger_v1'),false,action);
  }
});

test('Listen Later keeps the following tracks, putting deliberate queue entries first without repeating suggestions',async()=>{
  const storage={
    cp_saved_v1:JSON.stringify([track('A'),track('B'),{type:'album',name:'Album',uri:'spotify:album:Record'},track('C'),track('D')]),
    cp_queue_ledger_v1:JSON.stringify({version:1,updatedAt:Date.now(),uris:['spotify:track:D','spotify:track:Old']}),
    cp_recent_queued:JSON.stringify([{uri:'spotify:track:D',ts:Date.now()}])
  };
  const user=listener({storage});
  user.context.renderSavedLibrary();
  await user.click('saved-local-list',1);
  assert.deepEqual(user.writes().map(c=>c.body),[{uris:['spotify:track:B','spotify:track:D','spotify:track:C']}]);
});

test('playing from liked songs continues through available tracks and skips unavailable items',async()=>{
  const user=listener({respond:path=>path.startsWith('/me/tracks?')?{items:[
    {track:track('A')},{track:track('B')},null,{track:null},
    {track:{...track('C'),is_playable:false}},{track:track('D')},{track:track('E')}
  ]}:null});
  await user.context.loadSpotifyLibrary();
  await user.click('library-list',1);
  assert.deepEqual(user.writes().map(c=>c.body),[{uris:['spotify:track:B','spotify:track:D','spotify:track:E']}]);
});

test('the Jump back in card restores the next tracks without duplicating the current song',async()=>{
  const user=listener({storage:{
    cp_last_played:JSON.stringify({trackUri:'spotify:track:A',trackName:'A'}),
    cp_queue_ledger_v1:JSON.stringify({version:1,updatedAt:Date.now(),uris:['spotify:track:A','spotify:track:B','spotify:track:C']})
  }});
  user.context.renderResume();
  await user.element('np-resume').onclick();
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(user.writes().map(c=>c.body),[{uris:['spotify:track:A','spotify:track:B','spotify:track:C']}]);
});

test('when playback advances on the Queue screen its title and next selection advance together',async()=>{
  let now=track('One'),next=track('Two');
  const user=listener({respond:path=>path==='/me/player/queue'?
    {currently_playing:now,queue:[null,now,next,next]}:
    {item:now,is_playing:true,device:{id:'Speaker',name:'Speaker'}}});
  user.context.switchView('queue');
  await new Promise(resolve=>setImmediate(resolve));
  now=next;next=track('Three');
  await user.context.fetchState();
  await new Promise(resolve=>setImmediate(resolve));
  assert.match(user.element('queue-list').innerHTML,/Song Three/);
  assert.doesNotMatch(user.element('queue-list').innerHTML,/Song One/);
  assert.deepEqual(user.writes(),[]);
  await user.click('queue-list');
  assert.deepEqual(user.writes().map(c=>c.body),[{uris:['spotify:track:Three']}]);
});

test('an isolated saved link resolves the Spotify album without adding metadata to local storage',async()=>{
  const saved=JSON.stringify([{type:'track',uri:'spotify:track:Only',name:'Only'}]);
  const user=listener({storage:{cp_saved_v1:saved},respond:path=>path==='/tracks/Only'?track('Only'):null});
  user.context.renderSavedLibrary();
  await user.click('saved-local-list');
  assert.deepEqual(user.writes().map(c=>c.body),[{context_uri:'spotify:album:Record',offset:{uri:'spotify:track:Only'}}]);
  assert.equal(user.data.get('cp_saved_v1'),saved);
});

test('a newer selection cancels a slow album lookup before it can replace the queue',async()=>{
  const gate=deferred();
  const user=listener({search:[track('New')],storage:{cp_saved_v1:JSON.stringify([track('Old')])},
    respond:path=>path==='/tracks/Old'?gate.promise:null});
  user.context.renderSavedLibrary();
  const pending=user.click('saved-local-list');
  await new Promise(resolve=>setImmediate(resolve));
  await user.pick();
  gate.resolve(track('Old'));
  await pending;
  assert.deepEqual(user.writes().map(c=>c.body.offset.uri),['spotify:track:New']);
});

test('a manual queue wins over a search album and no unrelated result is inserted',async()=>{
  const user=listener({search:[track('Seed'),song('Other','Unrelated')]});
  await user.context.addToQueue('spotify:track:Manual');
  await user.pick();
  assert.deepEqual(user.writes().map(c=>c.body),[null,{uris:['spotify:track:Seed','spotify:track:Manual']}]);
});

test('a saved list starts with the chosen song and sends at most 50 in one command',async()=>{
  const items=Array.from({length:70},(_,i)=>track(String(i)));
  const user=listener({storage:{cp_saved_v1:JSON.stringify(items)}});
  user.context.renderSavedLibrary();
  await user.click('saved-local-list',12);
  const writes=user.writes();
  assert.equal(writes.length,1);
  assert.equal(writes[0].body.uris.length,50);
  assert.equal(writes[0].body.uris[0],'spotify:track:12');
  assert.equal(writes[0].body.uris.at(-1),'spotify:track:61');
});

test('an older queue response cannot overwrite a more recent queue or change a tapped song',async()=>{
  const gate=deferred();
  let first=true;
  const user=listener({respond:()=>{
    if(first){first=false;return gate.promise;}
    return {currently_playing:track('Now'),queue:[track('Fresh')]};
  }});
  const pending=user.context.loadQueue();
  await new Promise(resolve=>setImmediate(resolve));
  await user.context.loadQueue();
  gate.resolve({currently_playing:track('Now'),queue:[track('Old')]});
  await pending;
  await user.click('queue-list');
  assert.deepEqual(user.writes().map(c=>c.body),[{uris:['spotify:track:Fresh']}]);
});

test('device transfer supersedes an in-flight isolated track lookup',async()=>{
  const album=deferred(),transfer=deferred();
  const user=listener({storage:{cp_saved_v1:JSON.stringify([track('Only')])},respond:path=>
    path==='/tracks/Only'?album.promise:path==='/me/player'?transfer.promise:null});
  user.context.renderSavedLibrary();
  const earlier=user.click('saved-local-list');
  await new Promise(resolve=>setImmediate(resolve));
  const move=user.context.transferTo('Another');
  await new Promise(resolve=>setImmediate(resolve));
  album.resolve(track('Only'));
  await new Promise(resolve=>setImmediate(resolve));
  transfer.resolve();
  await earlier;
  assert.equal(await move,true);
  assert.deepEqual(user.writes().map(c=>c.path),['/me/player']);
});

test('two deliberate queue additions survive a full 50-song list and a new selection',async()=>{
  const items=Array.from({length:65},(_,i)=>track(String(i)));
  const user=listener({search:[track('Seed')],storage:{cp_saved_v1:JSON.stringify(items)}});
  user.context.renderSavedLibrary();
  await user.click('saved-local-list');
  await user.context.addToQueue('spotify:track:Manual1');
  await user.context.addToQueue('spotify:track:Manual2');
  await user.pick();
  assert.deepEqual(user.writes().at(-1).body,{uris:['spotify:track:Seed','spotify:track:Manual1','spotify:track:Manual2']});
});
