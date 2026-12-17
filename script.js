const toggle=document.querySelector('.menu-toggle');
const nav=document.querySelector('.nav');
if(toggle&&nav){
  toggle.addEventListener('click',()=>{
    const open=nav.classList.toggle('open');
    toggle.setAttribute('aria-expanded',String(open));
    toggle.setAttribute('aria-label',open?'Close navigation':'Open navigation');
  });
  nav.querySelectorAll('a').forEach(link=>link.addEventListener('click',()=>{
    nav.classList.remove('open');
    toggle.setAttribute('aria-expanded','false');
    toggle.setAttribute('aria-label','Open navigation');
  }));
  document.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&nav.classList.contains('open')){
      nav.classList.remove('open');
      toggle.setAttribute('aria-expanded','false');
      toggle.setAttribute('aria-label','Open navigation');
      toggle.focus();
    }
  });
}
const year=document.getElementById('year');
if(year)year.textContent=new Date().getFullYear();

// Live Manila clock; the visitor's device timezone is never assumed.
const clock=document.getElementById('manila-clock');
const updateClock=()=>{
  if(!clock)return;
  clock.textContent=new Intl.DateTimeFormat('en-PH',{
    timeZone:'Asia/Manila',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false
  }).format(new Date())+' PHT';
};
updateClock();
setInterval(updateClock,1000);

// Reveal sections as they enter the viewport.
const revealItems=document.querySelectorAll('.reveal');
if('IntersectionObserver' in window){
  const observer=new IntersectionObserver(entries=>{
    entries.forEach(entry=>{
      if(entry.isIntersecting){
        entry.target.classList.add('is-visible');
        observer.unobserve(entry.target);
      }
    });
  },{threshold:.12});
  revealItems.forEach(item=>observer.observe(item));
}else{
  revealItems.forEach(item=>item.classList.add('is-visible'));
}

// Reading progress and quick return to the top.
const progress=document.querySelector('.scroll-progress');
const backTop=document.querySelector('.back-top');
const updateScroll=()=>{
  const max=document.documentElement.scrollHeight-window.innerHeight;
  const percent=max>0?(window.scrollY/max)*100:0;
  if(progress)progress.style.width=percent+'%';
  if(backTop)backTop.classList.toggle('visible',window.scrollY>500);
};
window.addEventListener('scroll',updateScroll,{passive:true});
updateScroll();
if(backTop)backTop.addEventListener('click',()=>window.scrollTo({top:0,behavior:'smooth'}));


// Interactive particle field: decorative only, with no network or tracking.
(()=>{
  const canvas=document.getElementById('hero-particles');
  const hero=document.querySelector('.hero');
  if(!canvas||!hero||!canvas.getContext)return;
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if(reduced)return;
  const ctx=canvas.getContext('2d');
  if(!ctx)return;
  let width=0,height=0,frame=0,raf=0,particles=[];
  const pointer={x:-1000,y:-1000,active:false};
  const countForWidth=()=>Math.min(68,Math.max(24,Math.floor(width/19)));
  const resize=()=>{
    const rect=hero.getBoundingClientRect();
    const dpr=Math.min(window.devicePixelRatio||1,1.6);
    width=rect.width;height=rect.height;
    canvas.width=Math.round(width*dpr);canvas.height=Math.round(height*dpr);
    canvas.style.width=width+'px';canvas.style.height=height+'px';
    ctx.setTransform(dpr,0,0,dpr,0,0);
    particles=Array.from({length:countForWidth()},()=>({
      x:Math.random()*width,y:Math.random()*height,
      vx:(Math.random()-.5)*.22,vy:(Math.random()-.5)*.22,
      r:Math.random()*1.4+.45
    }));
  };
  const draw=()=>{
    if(document.hidden){raf=0;return}
    ctx.clearRect(0,0,width,height);
    for(let i=0;i<particles.length;i++){
      const p=particles[i];
      const dx=pointer.x-p.x,dy=pointer.y-p.y,dist=Math.hypot(dx,dy);
      if(pointer.active&&dist<125){p.vx-=dx/(dist||1)*.0014;p.vy-=dy/(dist||1)*.0014}
      p.vx=Math.max(-.38,Math.min(.38,p.vx));p.vy=Math.max(-.38,Math.min(.38,p.vy));
      p.x+=p.vx;p.y+=p.vy;p.vx*=.997;p.vy*=.997;
      if(p.x<0||p.x>width)p.vx*=-1;
      if(p.y<0||p.y>height)p.vy*=-1;
      ctx.beginPath();ctx.arc(p.x,p.y,p.r,0,Math.PI*2);
      ctx.fillStyle='rgba(223,193,138,.72)';ctx.fill();
      for(let j=i+1;j<particles.length;j++){
        const q=particles[j],x=p.x-q.x,y=p.y-q.y,d=Math.hypot(x,y);
        if(d<105){
          ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.lineTo(q.x,q.y);
          ctx.strokeStyle='rgba(198,166,107,'+((1-d/105)*.17)+')';
          ctx.lineWidth=.65;ctx.stroke();
        }
      }
    }
    frame++;raf=requestAnimationFrame(draw);
  };
  const move=e=>{
    const r=hero.getBoundingClientRect();
    pointer.x=e.clientX-r.left;pointer.y=e.clientY-r.top;pointer.active=true;
    hero.style.setProperty('--pointer-x',pointer.x+'px');
    hero.style.setProperty('--pointer-y',pointer.y+'px');
  };
  const leave=()=>{pointer.active=false;pointer.x=-1000;pointer.y=-1000};
  const start=()=>{if(!raf)raf=requestAnimationFrame(draw)};
  const stop=()=>{if(raf){cancelAnimationFrame(raf);raf=0}};
  resize();start();
  hero.addEventListener('pointermove',move,{passive:true});
  hero.addEventListener('pointerleave',leave,{passive:true});
  window.addEventListener('resize',resize,{passive:true});
  document.addEventListener('visibilitychange',()=>document.hidden?stop():start());
})();


// Local project brief builder. It does not transmit or store form data.
(()=>{
 const form=document.getElementById('project-brief');
 const copy=document.getElementById('copy-brief');
 const feedback=document.getElementById('brief-feedback');
 if(!form||!copy||!feedback)return;
 let prepared='';
 form.addEventListener('submit',event=>{
   event.preventDefault();
   const data=new FormData(form);
   prepared=[
     'CED GROUP — PROJECT BRIEF',
     'Name: '+String(data.get('name')||'').trim(),
     'Email: '+String(data.get('email')||'').trim(),
     'Area: '+String(data.get('service')||'').trim(),
     '',
     'Goal / opportunity:',
     String(data.get('goal')||'').trim()
   ].join('\n');
   copy.disabled=false;
   feedback.textContent='Your project brief is ready. Copy it to share through your preferred email or messaging app.';
   copy.focus();
 });
 copy.addEventListener('click',async()=>{
   if(!prepared)return;
   try{
     if(navigator.clipboard&&window.isSecureContext){
       await navigator.clipboard.writeText(prepared);
     }else{
       const field=document.createElement('textarea');
       field.value=prepared;field.setAttribute('readonly','');
       field.style.position='fixed';field.style.opacity='0';
       document.body.appendChild(field);field.select();
       const ok=document.execCommand('copy');field.remove();
       if(!ok)throw new Error('Copy unavailable');
     }
     feedback.textContent='Project brief copied. You can now paste and send it yourself.';
   }catch(error){
     feedback.textContent='Copy was blocked by your browser. Please select and copy the brief details manually.';
   }
 });
})();


// Accessible portfolio category filters.
(()=>{
 const controls=[...document.querySelectorAll('.portfolio-filter')];
 const cards=[...document.querySelectorAll('#portfolio-items article[data-category]')];
 const count=document.getElementById('portfolio-count');
 if(!controls.length||!cards.length)return;
 controls.forEach(button=>button.addEventListener('click',()=>{
   const filter=button.dataset.filter;
   controls.forEach(item=>{
     const active=item===button;
     item.classList.toggle('active',active);
     item.setAttribute('aria-pressed',String(active));
   });
   let visible=0;
   cards.forEach(card=>{
     const show=filter==='all'||card.dataset.category===filter;
     card.hidden=!show;
     if(show)visible++;
   });
   if(count)count.textContent=filter==='all'?'Showing all '+visible+' directions':'Showing '+visible+' '+filter+' direction'+(visible===1?'':'s');
 }));
})();

// Allow visitors to save the locally generated project brief as a text file.
(()=>{
 const download=document.getElementById('download-brief');
 const copy=document.getElementById('copy-brief');
 const form=document.getElementById('project-brief');
 if(!download||!form)return;
 let prepared='';
 const build=()=>{
   const data=new FormData(form);
   prepared=[
     'CED GROUP — PROJECT BRIEF',
     'Name: '+String(data.get('name')||'').trim(),
     'Email: '+String(data.get('email')||'').trim(),
     'Area: '+String(data.get('service')||'').trim(),
     '',
     'Goal / opportunity:',
     String(data.get('goal')||'').trim()
   ].join('\n');
 };
 form.addEventListener('submit',()=>{build();download.disabled=false;});
 download.addEventListener('click',()=>{
   if(!prepared)return;
   const blob=new Blob([prepared],{type:'text/plain;charset=utf-8'});
   const url=URL.createObjectURL(blob);
   const link=document.createElement('a');
   link.href=url;link.download='ced-group-project-brief.txt';
   document.body.appendChild(link);link.click();link.remove();
   setTimeout(()=>URL.revokeObjectURL(url),1000);
 });
})();
