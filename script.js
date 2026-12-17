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
