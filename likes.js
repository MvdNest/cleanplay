'use strict';

// Status is scoped to the current signed-in page. Only a tap may call set().
function createLikeStore(request){
  const records=new Map();
  let generation=0,recheckAfter=0;
  const valid=uri=>typeof uri==='string'&&/^spotify:track:[A-Za-z0-9]{1,128}$/.test(uri);
  const statusPath=uris=>'/me/library/contains?uris='+uris.map(encodeURIComponent).join(',');
  const confirmed=(values,count)=>Array.isArray(values)&&values.length===count&&values.every(v=>typeof v==='boolean');
  function remember(record,value){
    record.value=value;
    record.checked=Date.now();
  }
  async function load(uris){
    if(Date.now()<recheckAfter)return;
    const unique=[...new Set(uris)].filter(valid);
    const currentGeneration=generation;
    const current=()=>currentGeneration===generation;
    while(unique.length&&current()){
      const batch=[];
      while(unique.length&&batch.length<40){
        const uri=unique.shift(),record=records.get(uri);
        if(record?.busy||record?.loading||Date.now()-record?.checked<60000)continue;
        const pending={...record,loading:true};
        records.set(uri,pending);
        batch.push({uri,pending});
      }
      if(!batch.length)break;
      const failureSink={};
      const values=await request(statusPath(batch.map(item=>item.uri)),'GET',null,{silent:true,failureSink,guard:current});
      if(!current())return;
      const ok=confirmed(values,batch.length);
      batch.forEach(({pending},index)=>{
        pending.loading=false;
        if(ok)remember(pending,values[index]);
      });
      if(!ok){
        // A scroll or row rerender must not hammer a restricted endpoint.
        const wait=failureSink.status===429?failureSink.retryAfter||60:failureSink.status===403?60:10;
        recheckAfter=Date.now()+wait*1000;
        break;
      }
    }
  }
  async function set(uri,wanted){
    if(!valid(uri)||typeof wanted!=='boolean')return 'invalid';
    const prior=records.get(uri);
    if(prior?.busy)return 'busy';
    // Replace the cached record so a slow batch cannot overwrite this choice.
    const record={value:prior?.value,busy:true};
    records.set(uri,record);
    const current=()=>records.get(uri)===record;
    const failureSink={};
    const options={silent:true,failureSink,guard:current};
    async function check(){
      const values=await request(statusPath([uri]),'GET',null,options);
      if(!current())return 'cancelled';
      if(!confirmed(values,1))return failure();
      remember(record,values[0]);
    }
    function failure(){
      return failureSink.status===403?'forbidden':failureSink.status===429?'limited':'unconfirmed';
    }
    try{
      const error=await check();
      if(error||!current())return error||'cancelled';
      if(record.value===wanted)return 'unchanged';
      const response=await request('/me/library?uris='+encodeURIComponent(uri),wanted?'PUT':'DELETE',null,options);
      if(!current())return 'cancelled';
      if(response===null&&failureSink.status>=400&&failureSink.status<500)return failure();
      // Even a timeout may mean the request reached Spotify. Read back once.
      record.value=undefined;
      record.checked=0;
      const verification=await check();
      if(!current())return 'cancelled';
      return verification||(record.value===wanted?'changed':'unconfirmed');
    }finally{record.busy=false;}
  }
  return {
    load,set,get:uri=>records.get(uri)?.value,busy:uri=>!!records.get(uri)?.busy,
    expire(){
      generation++;
      for(const [uri,record] of records){
        if(!record.busy)records.set(uri,{value:record.value});
      }
    },
    reset(){generation++;recheckAfter=0;records.clear();}
  };
}

function initSpotifyLikes(){
  const player=document.getElementById('np-like');
  const selector='.spotify-like[data-like-uri]';
  const valid=track=>track&&!track.is_local&&(!track.type||track.type==='track')&&
    typeof track.uri==='string'&&/^spotify:track:[A-Za-z0-9]{1,128}$/.test(track.uri);
  const permitted=scope=>state.authScopes.split(/\s+/).includes(scope);
  const signedIn=()=>!!(state.user&&state.accessToken);
  const readable=()=>signedIn()&&permitted('user-library-read');
  const writable=()=>readable()&&permitted('user-library-modify');
  const store=createLikeStore((path,method,body,options)=>api(path,method,body,{
    ...options,guard:()=>options.guard()&&(method==='GET'?readable():writable())
  }));
  let timer,selectedUri;
  function button(track){
    if(!valid(track))return '';
    return '<button type="button" class="icon-btn spotify-like" data-like-uri="'+track.uri+
      '" data-like-name="'+escapeHtml(track.name)+'" aria-label="Like '+escapeHtml(track.name)+
      ' on Spotify" title="Like on Spotify"><svg aria-hidden="true"><use href="#like-heart"/></svg></button>';
  }
  function paint(el){
    const uri=el.dataset.likeUri;
    const liked=store.get(uri),busy=store.busy(uri);
    const name=el.dataset.likeName||'song';
    if(liked===undefined)el.removeAttribute('aria-pressed');
    else el.setAttribute('aria-pressed',String(liked));
    el.setAttribute('aria-disabled',String(busy));
    el.setAttribute('aria-busy',String(busy));
    el.title=liked?'Remove from Liked Songs':'Like on Spotify';
    el.setAttribute('aria-label',liked?'Remove '+name+' from Spotify Liked Songs':'Like '+name+' on Spotify');
    if(el===player){
      const label=el.querySelector('.like-label'),text=liked?'Liked':'Like';
      if(label.textContent!==text)label.textContent=text;
    }
  }
  function sync(){
    document.querySelectorAll(selector).forEach(paint);
  }
  async function checkVisible(){
    if(!readable()||document.hidden)return;
    const uris=[];
    document.querySelectorAll('.view.active '+selector).forEach(el=>{
      const rect=el.getBoundingClientRect();
      if(rect.width&&rect.bottom>=-300&&rect.top<=window.innerHeight+450)uris.push(el.dataset.likeUri);
    });
    if(player.dataset.likeUri)uris.push(player.dataset.likeUri);
    if(!uris.length)return;
    await store.load(uris);
    sync();
  }
  function schedule(){
    clearTimeout(timer);
    timer=setTimeout(checkVisible,65);
  }
  function nowPlaying(track){
    if(!valid(track)){
      player.hidden=true;
      delete player.dataset.likeUri;
      delete player.dataset.likeName;
      return;
    }
    if(player.dataset.likeUri===track.uri)return;
    player.dataset.likeUri=track.uri;
    player.dataset.likeName=track.name||'song';
    player.hidden=false;
    paint(player);
    schedule();
  }
  // Rows are replaced by search, pagination and queue updates.
  new MutationObserver(changes=>{
    const hasHeart=node=>node.nodeType===1&&(node.matches(selector)||node.querySelector(selector));
    if(changes.some(change=>Array.from(change.addedNodes).some(hasHeart)))schedule();
  }).observe(document.querySelector('.view-shell'),{subtree:true,childList:true});
  window.addEventListener('scroll',schedule,{passive:true});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)schedule();});

  async function invalidateLibrary(){
    const epoch=state._authEpoch;
    state.libraryLoaded=false;
    state.librarySequence=(state.librarySequence||0)+1;
    if(state.spotifyLibraryPromise)await state.spotifyLibraryPromise;
    if(state._authEpoch===epoch&&state.activeView==='spotify')await loadSpotifyLibrary(true);
  }
  // The player button can change songs or finish a status check mid-gesture.
  const presses=new WeakMap();
  function capture(event){
    const el=event.target.closest(selector);
    if(el)presses.set(el,{uri:el.dataset.likeUri,liked:el.getAttribute('aria-pressed')==='true',busy:store.busy(el.dataset.likeUri)});
  }
  document.addEventListener('pointerdown',capture);
  document.addEventListener('pointercancel',event=>presses.delete(event.target.closest(selector)));
  document.addEventListener('keydown',event=>{
    if(!event.repeat&&(event.key===' '||event.key==='Enter'))capture(event);
  });
  document.addEventListener('click',async event=>{
    const el=event.target.closest(selector);
    if(!el)return;
    const start=presses.get(el);
    presses.delete(el);
    const uri=el.dataset.likeUri;
    const liked=el.getAttribute('aria-pressed')==='true';
    if(start&&(start.uri!==uri||start.liked!==liked||start.busy))return;
    if(store.busy(uri))return;
    if(!signedIn()){toast('Reconnect to Spotify to use Liked Songs.','error');return;}
    if(!writable()){
      selectedUri=uri;
      openModal('likes');
      return;
    }
    const wanted=!liked;
    const pending=store.set(uri,wanted);
    sync();
    const result=await pending;
    sync();
    if(result==='cancelled'||result==='busy')return;
    if(result==='changed'||result==='unchanged'){
      toast(wanted?'Saved to Spotify Liked Songs':'Removed from Spotify Liked Songs');
      await invalidateLibrary();
    }else if(result==='limited')toast('Spotify is busy. Try again later.','error');
    else if(result==='forbidden')toast('Spotify denied access to Liked Songs. Reconnect to check permissions.','error');
    else toast('Could not confirm Liked Songs. Check your connection and try again.','error');
  });

  // Reopen just the selected song after consent. Never replay a write on return.
  const pendingKey='cp_like_selection';
  const account=()=>state.user?.account_id||state.user?.id;
  document.getElementById('likes-connect').addEventListener('click',()=>{
    if(!signedIn()||!selectedUri)return;
    closeModal();
    startAuth(true);
  });
  function rememberSelection(oauthState){
    try{
      sessionStorage.setItem(pendingKey,JSON.stringify({uri:selectedUri,account:account(),oauthState,at:Date.now()}));
    }catch{}
  }
  function takeSelection(){
    try{
      const raw=sessionStorage.getItem(pendingKey);
      sessionStorage.removeItem(pendingKey);
      return JSON.parse(raw);
    }catch{return null;}
  }
  function restoreSelection(selection,oauthState){
    if(!selection||selection.oauthState!==oauthState||!account()||selection.account!==account()||
      !(Date.now()-selection.at<600000)||!valid(selection))return;
    if(!writable()){toast('Spotify has not granted access to change Liked Songs.','error');return;}
    switchView('search');
    document.getElementById('search-input').value=selection.uri;
    doSearch();
    toast('Connected. Tap the heart to confirm.');
  }
  function reset(){
    clearTimeout(timer);
    selectedUri=null;
    takeSelection();
    if(state.openModalId==='modal-likes')closeModal();
    store.reset();
    nowPlaying(null);
    sync();
  }
  return {button,nowPlaying,schedule,reset,expire:store.expire,rememberSelection,takeSelection,restoreSelection};
}
