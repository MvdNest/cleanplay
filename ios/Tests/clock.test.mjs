import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const source=readFileSync(new URL('../Resources/PlaybackClock.js',import.meta.url),'utf8');
function fixture(overrides={}){
  const top={}, timers=new Set(), states=[], notices=[];
  const metadata=Object.freeze({title:'Sunrise',artist:'Artist'});
  const session={metadata,setPositionState:v=>states.push(v?{...v}:null)};
  let now=3000;
  const ctx=vm.createContext({
    location:{origin:'https://sdk.scdn.co',pathname:'/embedded/index.html'},top,parent:top,
    navigator:{mediaSession:session},Date:{now:()=>now},
    setTimeout(fn){timers.add(fn);return fn;},clearTimeout:fn=>timers.delete(fn),
    webkit:{messageHandlers:{cleanPlayClock:{postMessage:x=>notices.push(x)}}},
    ...overrides
  });
  ctx.window=ctx;
  vm.runInContext(source,ctx);
  const send=(extra={})=>ctx.cleanPlayPosition({sequence:1,title:'Sunrise',timestamp:now,
    duration:193500,position:12500,playing:true,...extra});
  return {ctx,session,metadata,states,notices,send,timers,
    tick:ms=>{now+=ms;for(const fn of [...timers]){timers.delete(fn);fn();}}};
}

test('the clock only runs on the direct HTTPS Spotify SDK playback frame',()=>{
  for(const overrides of [
    {parent:{}},{location:{origin:'https://sdk.scdn.co.other.test',pathname:'/embedded/index.html'}},
    {location:{origin:'http://sdk.scdn.co',pathname:'/embedded/index.html'}},
    {location:{origin:'https://sdk.scdn.co',pathname:'/another-page'}},
    {location:{origin:'https://mvdnest.github.io',pathname:'/cleanplay/',href:'about:srcdoc'}},
    {navigator:{}}
  ]){
    const f=fixture(overrides);
    assert.equal(f.ctx.cleanPlayPosition,undefined);
    assert.deepEqual(f.notices,[]);
  }
  assert.deepEqual(fixture().notices,['ready']);
});

test('publishes seconds in the playing frame and leaves title, artwork and controls alone',()=>{
  const f=fixture();
  f.send();
  assert.deepEqual(f.states[0],{duration:193.5,position:12.5,playbackRate:1});
  assert.equal(f.session.playbackState,'playing');
  f.tick(650);
  assert.equal(f.states.at(-1).position,13.15);
  assert.equal(f.session.metadata,f.metadata);
  assert.equal(f.session.metadata.artwork,undefined);
  assert.deepEqual(f.notices,['ready']);
  f.send({sequence:2,position:100000,playing:false});
  f.tick(1500);
  assert.equal(f.states.at(-1).position,100);
  assert.equal(f.session.playbackState,'paused');
  f.send({sequence:3,position:100000});
  f.tick(800);
  assert.equal(f.states.at(-1).position,100.8);
});

test('late title, previous song, duplicate delivery, disconnect and stale retry',()=>{
  const f=fixture();
  f.send({title:'Evening'});
  assert.equal(f.states.length,0);
  f.session.metadata={title:'Evening'};
  f.tick(400);
  assert.equal(f.states.at(-1).position,12.9);
  f.send({sequence:2,title:'Evening',position:32000});
  f.send({sequence:1,title:'Evening',position:11000});
  assert.equal(f.states.at(-1).position,32);
  f.send({sequence:3,clear:true});
  assert.equal(f.states.at(-1),null);
  assert.equal(f.timers.size,0);
  const count=f.states.length;
  f.send({sequence:4,title:'Evening',timestamp:-9000});
  f.tick(30000);
  assert.equal(f.states.length,count);
  f.send({sequence:5,title:'Evening',position:300000});
  assert.equal(f.states.at(-1).position,193.5);
});

test('the iPhone sender sends only timing fields for the selected local device',()=>{
  const calls=[];
  const state={accessToken:'private',sdkReady:true,activeDeviceId:'my-phone',cleanplayDeviceId:'my-phone',preferredTarget:{kind:'here'}};
  const ctx=vm.createContext({state,window:{webkit:{messageHandlers:{cleanplay:{
    postMessage:async data=>{calls.push({...data});}
  }}}}});
  vm.runInContext(readFileSync(new URL('../phone-clock.js',import.meta.url),'utf8'),ctx);
  ctx.sendPhoneClock('Sunrise',190000,500,true);
  assert.deepEqual(Object.keys(calls[0]).sort(),['action','duration','playing','position','timestamp','title']);
  assert.equal(calls[0].position,500);
  state.preferredTarget.kind='remote';
  ctx.sendPhoneClock('Other',1000,200,true);
  assert.deepEqual(calls.at(-1),{action:'clock',clear:true});
  ctx.sendPhoneClock('Other',1000,300,true);
  assert.equal(calls.length,2);
});

test('a visibility read cannot replace a newer event or write to playback',async()=>{
  const calls=[];
  let respond;
  const player={getCurrentState:()=>new Promise(resolve=>{respond=resolve;})};
  const state={accessToken:'test',sdkReady:true,activeDeviceId:'a',cleanplayDeviceId:'a',
    webPlayer:player,sdkGeneration:2,mediaRevision:1,preferredTarget:{kind:'here'}};
  const ctx=vm.createContext({state,activeMediaClock:()=>null,sdkCallWithin:fn=>fn(),
    publishSdkMetadata:sample=>calls.push(sample.position)});
  vm.runInContext(readFileSync(new URL('../phone-clock.js',import.meta.url),'utf8'),ctx);
  const sample={track_window:{current_track:{uri:'spotify:track:A'}},position:44000};
  let pending=ctx.refreshPhoneClock();
  state.mediaRevision++;
  respond(sample);
  await pending;
  assert.deepEqual(calls,[]);
  pending=ctx.refreshPhoneClock();
  respond(sample);
  await pending;
  assert.deepEqual(calls,[44000]);
});
