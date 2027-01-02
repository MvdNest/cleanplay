import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const source=readFileSync(new URL('../login.js',import.meta.url),'utf8');
function fixture() {
  const log=[], button={disabled:false};
  let answer={reason:'denied'};
  const ctx=vm.createContext({
    URLSearchParams,document:{getElementById:()=>button},
    state:{likes:{takeSelection(){log.push('forget selection');}}},
    clearOAuthAttempt(){log.push('forget attempt');},
    toast(msg){log.push(msg);},
    setAuthStatus(msg){log.push(msg);},
    async loadSpotifySdk(){log.push('sdk');},
    handleAuthCallback(params){log.push(params.get('code'));},
    window:{webkit:{messageHandlers:{cleanplay:{
      async postMessage(request){log.push(request);return answer;}
    }}}}
  });
  vm.runInContext(source+'\nfunction beginPhoneAuth(likes){return requestPhoneAuthorization(new URLSearchParams(),likes)}',ctx);
  return {ctx,log,button,set:(value)=>{answer=value;}};
}

test('phone login keeps a single attempt and uses a fresh session only on deliberate retry',async()=>{
  const {ctx,log,button,set}=fixture();
  const first=ctx.startAuth();
  assert.equal(button.disabled,true);
  await Promise.all([first,ctx.startAuth()]);
  assert.equal(button.disabled,false);
  assert.equal(log.filter(x=>x.action==='authorize').length,1);
  assert.equal(log[0].fresh,false);
  assert.ok(log.includes('forget attempt')&&log.includes('forget selection'));
  assert.ok(!log.includes('sdk'));
  set({code:'fixture',state:'example'});
  await ctx.startAuth();
  const last=log.find(x=>x.fresh);
  assert.match(last.url,/show_dialog=true/);
  assert.equal(log.at(-1),'fixture');
  await ctx.startAuth();
  assert.equal(log.filter(x=>x.action==='authorize').at(-1).fresh,false);
});

test('only destination failures mention Redirect URI and no raw error is shown',async()=>{
  for(const reason of ['cancelled','denied','scope','client','request','spotify_unavailable',
    'spotify_error','browser','no_callback','destination','fragment','state','malformed',
    'missing_code','private-unknown-message']){
    const {ctx,log,set}=fixture();
    set({reason});
    await ctx.startAuth(true);
    assert.ok(!log.includes('sdk'));
    assert.equal(log.at(-1).includes('Redirect URI'),reason==='destination');
    assert.ok(!log.at(-1).includes('private-unknown-message'));
  }
});
