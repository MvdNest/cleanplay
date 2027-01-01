import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import vm from 'node:vm';

const code=readFileSync(new URL('../likes.js',import.meta.url),'utf8');
const ctx=vm.createContext({URLSearchParams,encodeURIComponent});
new vm.Script(code).runInContext(ctx);
const a='spotify:track:A', b='spotify:track:B';
function waitable(){
  let resolve;
  const promise=new Promise(done=>{resolve=done;});
  return {promise,resolve};
}
function fixture(hook){
  const saved=new Set(),calls=[];
  const store=ctx.createLikeStore(async (path,method,body,opts)=>{
    const url=new URL('https://test.invalid'+path);
    const uris=url.searchParams.get('uris').split(',');
    calls.push({path:url.pathname,method,uris});
    assert.equal(body,null);
    if(hook){
      const result=await hook({path,method,uris,opts,saved,step:calls.length});
      if(result!==undefined)return result;
    }
    if(method==='GET'){
      assert.equal(url.pathname,'/me/library/contains');
      return uris.map(uri=>saved.has(uri));
    }
    assert.equal(url.pathname,'/me/library');
    assert.equal(uris.length,1);
    if(method==='PUT')saved.add(uris[0]);
    else {assert.equal(method,'DELETE');saved.delete(uris[0]);}
    return {};
  });
  return {store,calls,saved};
}

test('check a visible batch once, ignore bad or non-track URIs, cap at 40 and cache results',async()=>{
  const {store,calls,saved}=fixture();
  saved.add(b);
  const tracks=Array.from({length:45},(_,i)=>'spotify:track:T'+i);
  await store.load([a,b,a,'spotify:album:A','spotify:track:B,spotify:track:A','spotify:local:x',null,...tracks]);
  await store.load([a,b]);
  assert.deepEqual(calls.map(c=>c.uris.length),[40,7]);
  assert.equal(store.get(a),false);
  assert.equal(store.get(b),true);
  assert.equal(store.get('spotify:album:A'),undefined);
});

test('one explicit selection, one track, read before and after, including removal',async()=>{
  const {store,calls,saved}=fixture();
  saved.add(b);
  assert.equal(await store.set(a,true),'changed');
  assert.ok(saved.has(a)&&saved.has(b));
  assert.equal(store.get(a),true);
  assert.equal(await store.set(a,false),'changed');
  assert.equal(store.get(a),false);
  assert.deepEqual([...saved],[b]);
  assert.deepEqual(calls.map(c=>c.method),['GET','PUT','GET','GET','DELETE','GET']);
  assert.ok(calls.every(c=>c.uris[0]===a));
});

test('a stale empty heart cannot remove a song liked on another device',async()=>{
  const {store,calls,saved}=fixture();
  await store.load([a]);
  saved.add(a);
  assert.equal(await store.set(a,true),'unchanged');
  assert.equal(store.get(a),true);
  assert.ok(calls.every(c=>c.method==='GET'));
});

test('overlapping taps and late status reads cannot reverse a newer change',async()=>{
  const old=waitable(),write=waitable();
  const {store,calls}=fixture(async({step})=>step===1?old.promise:step===3?write.promise:undefined);
  const loading=store.load([a]);
  const changed=store.set(a,true);
  assert.equal(await store.set(a,false),'busy');
  write.resolve();
  assert.equal(await changed,'changed');
  old.resolve([false]);await loading;
  assert.equal(store.get(a),true);
  assert.equal(calls.filter(c=>c.method!=='GET').length,1);
});

test('sign-out during a pending read invalidates it before any write',async()=>{
  const read=waitable();
  const {store,calls}=fixture(()=>read.promise);
  const pending=store.set(a,true);
  store.reset();read.resolve([false]);
  assert.equal(await pending,'cancelled');
  assert.equal(calls.length,1);
  assert.equal(store.get(a),undefined);
});

test('a manual refresh supersedes any older in-flight status check',async()=>{
  const slow=waitable();
  const {store,calls,saved}=fixture(({step})=>step===1?slow.promise:undefined);
  const old=store.load([a]);
  saved.add(a);
  store.expire();
  await store.load([a]);
  slow.resolve([false]);
  await old;
  assert.equal(store.get(a),true);
  assert.equal(calls.length,2);
});

test('rate limits and permission errors stop repeated background checks',async()=>{
  for(const status of [403,429]){
    const {store,calls}=fixture(({opts})=>{
      opts.failureSink.status=status;
      return null;
    });
    for(let i=0;i<10;i++)await store.load([a,b]);
    assert.equal(calls.length,1);
    assert.equal(store.get(a),undefined);
    assert.equal(await store.set(a,true),status===429?'limited':'forbidden');
    assert.ok(calls.every(c=>c.method==='GET'));
  }
});

test('uncertain save is verified once and never replayed',async()=>{
  const {store,calls}=fixture(({method,saved,opts})=>{
    if(method==='PUT'){saved.add(a);opts.failureSink.status=0;return null;}
  });
  assert.equal(await store.set(a,true),'changed');
  assert.deepEqual(calls.map(c=>c.method),['GET','PUT','GET']);
});

test('a verified mismatch, an unreadable status and insufficient permission never claim success',async()=>{
  const mismatch=fixture(({method})=>method==='PUT'?{}:undefined);
  assert.equal(await mismatch.store.set(a,true),'unconfirmed');
  assert.equal(mismatch.store.get(a),false);
  const malformed=fixture(()=>['false']);
  assert.equal(await malformed.store.set(a,true),'unconfirmed');
  assert.equal(malformed.calls.length,1);
  for(const status of [403,429]){
    const failure=fixture(({method,opts})=>{
      if(method==='PUT'){opts.failureSink.status=status;return null;}
    });
    assert.equal(await failure.store.set(a,true),status===403?'forbidden':'limited');
    assert.equal(failure.calls.length,2);
    assert.equal(failure.store.get(a),false);
  }
});

test('invalid, non-track, or ambiguous inputs cannot issue any request',async()=>{
  const {store,calls}=fixture();
  for(const uri of [null,'spotify:local:A','spotify:episode:A','spotify:track:A\n',a+','+b,'https://example.invalid/']){
    assert.equal(await store.set(uri,true),'invalid');
  }
  assert.equal(await store.set(a,undefined),'invalid');
  assert.equal(calls.length,0);
});

// Simulate a held touch or Space while the player or its status changes.
function uiFixture(){
  const events={},calls=[],attrs={},saved=new Set();
  const label={};
  const player={
    dataset:{},closest:()=>player,querySelector:()=>label,
    getAttribute:key=>attrs[key],setAttribute:(key,v)=>{attrs[key]=v;},removeAttribute:key=>{delete attrs[key];}
  };
  const document={
    getElementById:id=>id==='np-like'?player:{addEventListener(){}},
    querySelector(){},querySelectorAll:()=>[player],
    addEventListener:(name,fn)=>{events[name]=fn;}
  };
  const env=vm.createContext({
    document,window:{addEventListener(){}},MutationObserver:class {observe(){}},
    setTimeout(){},clearTimeout(){},toast(){},sessionStorage:{removeItem(){}},
    state:{user:{id:'fixture'},accessToken:'fixture',authScopes:'user-library-read user-library-modify'},
    api:async(path,method)=>{
      calls.push(method);
      const uri=decodeURIComponent(path.split('=')[1]);
      if(method==='GET')return [saved.has(uri)];
      if(method==='PUT')saved.add(uri);
      if(method==='DELETE')saved.delete(uri);
      return {};
    }
  });
  new vm.Script(code).runInContext(env);
  const ui=env.initSpotifyLikes();
  const send=(name,key)=>events[name]({target:player,key});
  ui.nowPlaying({uri:a,name:'First'});
  return {ui,send,calls,attrs,saved};
}
test('holding a heart across a track change never likes or removes the next song',async()=>{
  for(const input of ['pointerdown','keydown']){
    const {ui,send,calls}=uiFixture();
    send(input,' ');
    ui.nowPlaying({uri:b,name:'Second'});
    await send('click');
    assert.deepEqual(calls,[]);
  }
});
test('a status change during a tap cannot turn Like into Remove',async()=>{
  const {send,attrs,saved,calls}=uiFixture();
  send('pointerdown');
  saved.add(a);
  attrs['aria-pressed']='true';
  await send('click');
  assert.ok(saved.has(a));
  assert.ok(!calls.includes('DELETE'));
});
test('a keyboard click updates both the saved item and its accessible state',async()=>{
  const {send,attrs,saved}=uiFixture();
  await send('click');
  assert.ok(saved.has(a));
  assert.equal(attrs['aria-pressed'],'true');
  await send('click');
  assert.equal(attrs['aria-pressed'],'false');
  assert.ok(!saved.has(a));
});
