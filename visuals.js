'use strict';

// A procedural light canvas. Its only inputs are dimensions, a local clock and touch.
function createVisuals(dialog) {
  const canvas = dialog.querySelector('canvas');
  if (!dialog.showModal || !canvas.getContext) return null;
  const ctx = canvas.getContext('2d', {alpha:false});
  if (!ctx) return null;
  const byId = id => document.getElementById('visuals-' + id);
  const header = byId('header'), footer = byId('footer'), reveal = byId('reveal');
  const motion = byId('motion'), speed = byId('speed'), close = byId('close');
  const buttons = [...dialog.querySelectorAll('[data-scene]')];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const storageKey = 'cp_visuals_v1';
  const speeds = [0.5, 1, 1.5];
  const {sin,cos,PI} = Math, tau = 2*PI;
  let w=0, h=0, cx=0, cy=0, size=0, scale=1;
  let scene='aurora', rate=1, frozen=reduced.matches;
  let frame=null, last=null, clock=0, drag=null, dx=0, dy=0;
  try {
    const saved=JSON.parse(localStorage.getItem(storageKey));
    if (buttons.some(b=>b.dataset.scene===saved?.scene)) scene=saved.scene;
    if (speeds.includes(saved?.rate)) rate=saved.rate;
    frozen=frozen||saved?.frozen===true;
  } catch { /* Preferences are optional. */ }

  // Reuse the same stars, so points drift instead of flickering each frame.
  const stars=Array.from({length:210},(_,i)=>[
    (i*0.61803399)%1, (sin(i*23.31)*0.5+0.5), ((i*43)%101)/101
  ]);
  function ink(x1,y1,x2,y2,colors) {
    const gradient=ctx.createLinearGradient(x1,y1,x2,y2);
    colors.forEach((color,i)=>gradient.addColorStop(i/(colors.length-1),color));
    return gradient;
  }
  function glow(x,y,rx,ry,color) {
    ctx.save();
    ctx.translate(x,y);
    ctx.scale(rx,ry);
    const g=ctx.createRadialGradient(0,0,0,0,0,1);
    g.addColorStop(0,color);
    g.addColorStop(1,color.slice(0,7)+'00');
    ctx.fillStyle=g;
    ctx.fillRect(-1,-1,2,2);
    ctx.restore();
  }
  function sky(t) {
    ctx.fillStyle='#060714';
    ctx.fillRect(0,0,w,h);
    const colors={
      aurora:['#1448a87e','#65209385'],
      orbit:['#64265c82','#ae382962'],
      pulse:['#74165775','#49229788']
    }[scene];
    glow(w*.22,cy-size*.2,w*.82,h*.66,colors[0]);
    glow(w*.78,cy+size*.1,w*.77,h*.59,colors[1]);
    ctx.fillStyle='#e9f7ff';
    for(const [a,b,d] of stars) {
      const r=.55+d*d*1.45;
      ctx.globalAlpha=(.16+.62*d)*(.76+.24*sin(t*1.5+50*a));
      ctx.fillRect((a*w+t*d*3)%w,b*h+12*sin(9*a+t*.22),r,r);
    }
    ctx.globalAlpha=1;
  }

  // Translucent strands fan out from a folded spine. Their varying density
  // creates the bright seams and the soft shadow between the folds.
  function aurora(t) {
    const palette=ink(0,0,w,h*.08,['#12e3c8','#80fffa','#5894ff','#be80ff','#ff83db']);
    const amp=Math.min(h*.245,w*.42);
    const lag=dx*1.6+t*.52;
    glow(w*.19,cy-amp*.34,w*.42,amp*1.35,'#00dfcb48');
    glow(w*.69,cy+amp*.16,w*.48,amp*1.65,'#623dfa84');
    ctx.globalCompositeOperation='lighter';
    ctx.lineJoin='round';
    const steps=Math.min(220,Math.max(104,Math.floor(w/6)));
    const strand=(band,u)=>{
      const k=u-.5;
      ctx.beginPath();
      for(let i=0;i<=steps;i++) {
        const a=i/steps;
        const f=a*6.25+lag+band*2.21;
        const drift=sin(t*.38+a*2.7+band);
        const y=cy+amp*(
          .48*sin(f+k*.67+.65*drift)+.2*sin(f*2.05-t*.81+k*.62)
          + k*(.4+.82*cos(f+drift)+.27*sin(f*2.4+u))
          + .27*sin(3.3*a-t*.29+k*1.5)+band*.33+dy*(1.1+.46*cos(a*6.3))
        );
        ctx.lineTo(a*w,y);
      }
    };
    ctx.strokeStyle=palette;
    for(let band=1;band>=0;band--){
      const count=band ? 36 : 74;
      for(let j=0;j<=count;j++) {
        const u=j/count;
        strand(band,u);
        ctx.globalAlpha=(band ? .36 : 1)*(.055+.32*Math.pow(1-u,5)+.075*Math.pow(sin(u*8),4));
        ctx.lineWidth=.85+Math.min(w,880)/1600;
        ctx.stroke();
        if(!band && j%9===0){
          ctx.lineWidth=9;
          ctx.globalAlpha=.025;
          ctx.stroke();
        }
      }
    }
    ctx.globalAlpha=1;
  }

  // A slowly precessing ring seen in perspective, built from nested paths.
  function orbit(t) {
    const r=size*.309, phase=t*.58+dx*2;
    const x=cx+dx*w*.24, y=cy+dy*h*.17;
    glow(x,y,1.85*r,1.85*r,'#b846806e');
    glow(x+.39*r,y-.39*r,r*1.25,r*1.05,'#ff764a57');
    ctx.translate(x,y);
    ctx.rotate(-.48+.2*sin(t*.3)+dx*.55);
    const tilt=.57+.21*cos(t*.39)+.32*dy;
    const shine=ink(-r,-r,r,r,['#ffa853','#ff5181','#d96aff','#ff8d5f','#ffc674']);
    ctx.lineWidth=1;
    ctx.strokeStyle=shine;
    const point=(a,b)=>{
      const section=b+.55*sin(3*a+phase);
      const radius=1+.29*cos(section)+.09*sin(4*a+phase+b*.65);
      const lift=.37*sin(section)+.13*sin(3*a-phase);
      const z=radius*sin(a);
      const p=r/(1-.108*z);
      return [p*radius*cos(a),p*(z*tilt+lift),p/r];
    };
    for(const side of [-1,1]){
      ctx.globalCompositeOperation='lighter';
      for(let j=0;j<80;j++){
        ctx.beginPath();
        for(let i=0;i<=96;i++){
          const a=side*PI*i/96;
          const [px,py]=point(a,j*tau/80);
          ctx.lineTo(px,py);
        }
        ctx.globalAlpha=(.19+.12*cos(j*.314+phase))*(side===1?1:.67);
        ctx.stroke();
      }
      ctx.globalAlpha=1;
      for(let i=0;i<140;i++){
        const a=side*PI*((i*.618+t*(.045+(i%5)*.009))%1);
        const [px,py,p]=point(a,i*1.87);
        const radius=(i%17===0?2.65:1.1)*p;
        if(i%17===0)glow(px,py,11*p,11*p,'#fd945a95');
        ctx.beginPath();
        ctx.arc(px,py,radius,0,tau);
        ctx.fillStyle=i%3?'#ffc792':'#fff4ea';
        ctx.fill();
      }
      ctx.globalCompositeOperation='source-over';
      if(side===-1){
        const sun=r*(.424+.021*sin(phase*2));
        glow(0,0,sun*1.75,sun*1.75,'#ff684ee6');
        const g=ctx.createRadialGradient(-sun*.28,-sun*.39,.02*sun,0,0,sun);
        ['#fffbd5','#ffbd75','#fc6965','#a32262','#ff9275'].forEach((c,i)=>g.addColorStop([0,.39,.72,.96,1][i],c));
        ctx.beginPath();ctx.arc(0,0,sun,0,tau);ctx.fillStyle=g;ctx.fill();
      }
    }
  }

  // A bank of light columns and their broken reflections on the horizon.
  function pulse(t) {
    const base=cy+size*.195+dy*h*.12;
    const count=Math.max(32,Math.min(96,Math.round(w/10)));
    const step=w*.94/count;
    const tone=ink(w*.03,0,w*.97,0,['#892afc','#f83eab','#ff5449','#ffcd59','#ff4562','#a644ff']);
    glow(cx,base,w*.66,size*.62,'#f3266365');
    glow(cx,base,w*.59,13,'#ff733bbb');
    ctx.fillStyle=tone;
    for(let j=0;j<count;j++){
      const u=(j+.5)/count,x=w*.03+u*w, a=t*2.4+dx*4;
      const envelope=.54-.46*cos(tau*u);
      const energy=.49+.19*sin(17*u+a)+.16*sin(35*u-a*1.33)+.08*sin(9*j+a*2)+.08*sin(a*2.7+10*u);
      const high=size*(.025+.69*energy*envelope);
      const bar=step*.68;
      ctx.globalAlpha=.2;
      ctx.fillRect(x-step*.55,base-high,step*1.1,high);
      ctx.globalAlpha=.95;
      ctx.fillRect(x-bar/2,base-high,bar,high);
      ctx.globalAlpha=.98;
      ctx.fillStyle='#fff5d7';
      ctx.fillRect(x-bar/2,base-high-1,bar,2);
      ctx.fillStyle=tone;
      ctx.globalAlpha=.69;
      ctx.fillRect(x-bar/2,base-high-7-step*.39,bar,2);
      for(let k=1;k<22;k++){
        const b=k/22;
        const wave=sin(9*b+a+u*7)+.72*sin(45*b+u*2-a*1.4);
        ctx.globalAlpha=.53*(1-b)*(1-b);
        ctx.fillRect(x+wave*b*step*2-bar/2,base+4+b*high*.76,bar,Math.max(1,high*.026));
      }
    }
    ctx.globalAlpha=1;
    glow(cx,base,w*.5,3,'#fffccce6');
  }

  const renderers={aurora,orbit,pulse};
  function paint() {
    if(!dialog.open || document.hidden || !w || !h)return;
    ctx.save();
    ctx.setTransform(scale,0,0,scale,0,0);
    sky(clock);
    renderers[scene](clock);
    ctx.restore();
  }
  function fit() {
    if(!dialog.open)return;
    w=canvas.clientWidth;h=canvas.clientHeight;
    if(!w || !h)return;
    // Bound both fill rate and backing memory on retina displays.
    scale=Math.min(devicePixelRatio||1,2,Math.sqrt(2000000/(w*h)));
    canvas.width=Math.ceil(w*scale);
    canvas.height=Math.ceil(h*scale);
    cx=w/2;cy=h*(w>h ? .46 : .43);
    size=Math.min(w,h*.85);
    paint();
  }
  function stop() {
    if(frame!==null)cancelAnimationFrame(frame);
    frame=null;last=null;
  }
  function animate(now) {
    frame=null;
    if(!dialog.open || frozen || document.hidden)return;
    const elapsed=last===null?0:now-last;
    if(last===null || elapsed>=32){
      // No fast forward on wake, or after long main thread stalls.
      const dt=Math.min(.09,elapsed/1000);
      last=now;
      clock+=rate*dt;
      if(!drag){
        dx*=Math.exp(-2*dt);
        dy*=Math.exp(-2*dt);
      }
      paint();
    }
    frame=requestAnimationFrame(animate);
  }
  function resume() {
    stop();
    if(!dialog.open || document.hidden)return;
    if(!frozen)frame=requestAnimationFrame(animate);
  }
  function refresh(save=true) {
    if(save)try{localStorage.setItem(storageKey,JSON.stringify({scene,rate,frozen}));}catch{}
    for(const button of buttons)button.setAttribute('aria-pressed',String(button.dataset.scene===scene));
    speed.textContent=rate+'×';
    speed.setAttribute('aria-label','Motion speed '+rate+'×. Change speed');
    speed.disabled=frozen;
    motion.textContent=frozen?'Animate':'Freeze';
    motion.setAttribute('aria-label',frozen?'Animate visuals':'Freeze visuals');
    paint();
    resume();
  }
  function controls(visible) {
    header.hidden=footer.hidden=!visible;
    reveal.hidden=visible;
    if(visible)close.focus({preventScroll:true});
    else reveal.focus({preventScroll:true});
  }
  buttons.forEach(button=>button.addEventListener('click',()=>{
    scene=button.dataset.scene;dx=dy=0;
    refresh();
  }));
  speed.addEventListener('click',()=>{
    rate=speeds[(speeds.indexOf(rate)+1)%speeds.length];refresh();
  });
  motion.addEventListener('click',()=>{frozen=!frozen;refresh();});
  reveal.addEventListener('click',()=>controls(true));
  close.addEventListener('click',()=>dialog.close());
  canvas.addEventListener('pointerdown',event=>{
    if(!event.isPrimary || event.button!==0)return;
    // Prevent the compatibility mouse event from stealing focus after a tap.
    event.preventDefault();
    drag={id:event.pointerId,x:event.clientX,y:event.clientY,moved:false};
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove',event=>{
    if(!drag || drag.id!==event.pointerId)return;
    if(!drag.moved && Math.hypot(event.clientX-drag.x,event.clientY-drag.y)<6)return;
    drag.moved=true;
    dx=event.clientX/w-.5;dy=event.clientY/h-.5;
    if(frozen)paint();
  });
  canvas.addEventListener('pointerup',event=>{
    if(!drag || drag.id!==event.pointerId)return;
    if(!drag.moved)controls(header.hidden);
    drag=null;
  });
  canvas.addEventListener('lostpointercapture',()=>{drag=null;});
  dialog.addEventListener('close',()=>{
    if(dialog.open)return;
    stop();
    drag=null;dx=dy=0;
    canvas.width=canvas.height=1;
    window.removeEventListener('resize',fit);
  });
  document.addEventListener('visibilitychange',()=>{
    if(dialog.open && !document.hidden)fit();
    resume();
  });
  window.addEventListener('pagehide',stop);
  window.addEventListener('pageshow',()=>{if(dialog.open){fit();resume();}});
  reduced.addEventListener('change',event=>{
    if(event.matches){frozen=true;refresh(false);}
  });
  return function open(){
    if(dialog.open)return;
    header.hidden=footer.hidden=false;
    reveal.hidden=true;
    dialog.showModal();
    close.focus({preventScroll:true});
    window.addEventListener('resize',fit);
    fit();
    refresh(false);
  };
}
