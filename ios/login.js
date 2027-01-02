// The web client generates the PKCE verifier. Keep a second tap from replacing
// it while iOS is still presenting the first sign-in or redeeming the code.
let signingInOnPhone=false;
let retryInNewBrowserSession=false;
async function startAuth(forLikes=false){
  if(signingInOnPhone)return;
  signingInOnPhone=true;
  const button=document.getElementById('phone-connect');
  if(button)button.disabled=true;
  try{return await beginPhoneAuth(forLikes);}
  finally{
    signingInOnPhone=false;
    if(button)button.disabled=false;
  }
}

function phoneLoginFailure(reason){
  switch(reason){
    case 'cancelled':return 'Sign-in cancelled.';
    case 'denied':return 'Spotify access was declined. Connect again and approve access to use CleanPlay.';
    case 'scope':return 'Spotify rejected a permission. Check the app scopes in the Spotify dashboard.';
    case 'client':return 'Spotify rejected this app. Check your CleanPlay Client ID.';
    case 'request':return 'Spotify rejected the sign-in request. Check the Client ID and app settings.';
    case 'spotify_unavailable':return 'Spotify could not finish sign-in. Wait a moment, then try again.';
    case 'spotify_error':return 'Spotify returned an authorization error. Try again with the account that owns this app.';
    case 'browser':return 'iOS could not complete browser sign-in. Reopen CleanPlay and try again.';
    case 'no_callback':return 'The browser closed without returning a sign-in response. Connect again.';
    case 'destination':return 'The return address did not match CleanPlay. Check the iPhone Redirect URI.';
    case 'fragment':return 'The sign-in link contained an unexpected fragment. Start a new sign-in.';
    case 'state':return 'This reply did not match your sign-in session. Connect again.';
    case 'malformed':return 'The sign-in link contained duplicate or empty fields. Connect again.';
    case 'missing_code':return 'Spotify returned without a sign-in code. Connect again.';
    default:return 'The sign-in response was incomplete. Connect again.';
  }
}

async function requestPhoneAuthorization(params,forLikes){
  const fresh=retryInNewBrowserSession;
  if(fresh)params.set('show_dialog','true');
  const result=await window.webkit.messageHandlers.cleanplay.postMessage({
    action:'authorize',url:'https://accounts.spotify.com/authorize?'+params.toString(),fresh
  });
  if(!result?.code||!result.state||result.reason){
    clearOAuthAttempt();
    state.likes?.takeSelection();
    const reason=result?.reason;
    retryInNewBrowserSession=reason!=='cancelled';
    const message=phoneLoginFailure(reason);
    if(forLikes)toast(message);
    else setAuthStatus(message,reason==='cancelled'?null:'error',true);
    return;
  }
  retryInNewBrowserSession=false;
  loadSpotifySdk({silent:true}).catch(()=>{});
  return handleAuthCallback(new URLSearchParams({state:result.state,code:result.code}));
}
