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

// CED AI Workspace: all processing below stays in this browser.
const toolTabs=document.querySelectorAll('.tool-tab');
const toolViews=document.querySelectorAll('.tool-view');
toolTabs.forEach(tab=>tab.addEventListener('click',()=>{
 toolTabs.forEach(t=>t.classList.toggle('active',t===tab));
 toolViews.forEach(view=>view.classList.toggle('active',view.id==='tool-'+tab.dataset.tool));
}));
const byId=id=>document.getElementById(id);
const value=id=>(byId(id)?.value||'').trim();
const setOutput=(id,text)=>{if(byId(id))byId(id).value=text;};
const copyText=async(text,feedback)=>{
 if(!text){if(feedback)feedback.textContent='Create some content first.';return;}
 try{await navigator.clipboard.writeText(text);if(feedback)feedback.textContent='Copied to clipboard.';}
 catch{if(feedback)feedback.textContent='Clipboard access unavailable in this browser.';}
};
byId('build-prompt')?.addEventListener('click',()=>{
 const task=value('prompt-task'),role=value('prompt-role')||'a knowledgeable expert',audience=value('prompt-audience')||'the intended audience',style=value('prompt-style'),context=value('prompt-context');
 if(!task){byId('prompt-feedback').textContent='Describe what you want to create first.';return;}
 setOutput('prompt-output',`Act as ${role}.\n\nOBJECTIVE\n${task}\n\nAUDIENCE\n${audience}\n\nSTYLE\n${style}\n\nCONTEXT AND CONSTRAINTS\n${context||'Ask clarifying questions if essential information is missing. Do not invent facts.'}\n\nOUTPUT REQUIREMENTS\nProvide a clear, useful, well-structured result. State assumptions, identify risks, and give practical next steps. If information is uncertain, say so.`);
 byId('prompt-feedback').textContent='Prompt structured. Copy it into your chosen AI model.';
});
byId('clear-prompt')?.addEventListener('click',()=>{['prompt-task','prompt-role','prompt-audience','prompt-context','prompt-output'].forEach(id=>setOutput(id,''));byId('prompt-feedback').textContent='';});
byId('copy-prompt')?.addEventListener('click',()=>copyText(value('prompt-output'),byId('prompt-feedback')));
const textInput=byId('text-input');
const updateTextStats=()=>{const t=textInput?.value||'',words=t.trim()?t.trim().split(/\s+/).length:0;if(byId('word-count'))byId('word-count').textContent=words;if(byId('char-count'))byId('char-count').textContent=t.length;if(byId('read-time'))byId('read-time').textContent=words?Math.ceil(words/200):0;};
textInput?.addEventListener('input',updateTextStats);
document.querySelectorAll('[data-transform]').forEach(btn=>btn.addEventListener('click',async()=>{
 if(!textInput?.value){byId('text-feedback').textContent='Enter text first.';return;}
 const mode=btn.dataset.transform;let t=textInput.value;
 if(mode==='upper')textInput.value=t.toLocaleUpperCase();
 if(mode==='lower')textInput.value=t.toLocaleLowerCase();
 if(mode==='title')textInput.value=t.toLocaleLowerCase().replace(/(^|\s)\S/g,s=>s.toLocaleUpperCase());
 if(mode==='clean')textInput.value=t.replace(/[ \t]+/g,' ').replace(/\s*\n\s*/g,'\n').trim();
 if(mode==='copy'){await copyText(t,byId('text-feedback'));return;}
 updateTextStats();byId('text-feedback').textContent='Text updated locally.';
}));
byId('build-idea')?.addEventListener('click',()=>{
 const name=value('idea-name'),problem=value('idea-problem'),solution=value('idea-solution');
 if(!name||!problem||!solution){byId('idea-feedback').textContent='Complete the idea, problem and solution fields.';return;}
 setOutput('idea-output',`PROJECT: ${name}\n\nPROBLEM\n${problem}\n\nPROPOSED SOLUTION\n${solution}\n\nTARGET USERS\nDefine the primary users and their most important needs.\n\nSUCCESS MEASURES\nChoose measurable outcomes that demonstrate the problem is being solved.\n\nRISKS AND ASSUMPTIONS\nList the assumptions to validate, dependencies, costs and potential risks.\n\nFIRST THREE STEPS\n1. Interview or observe target users.\n2. Validate the core problem and smallest useful solution.\n3. Build a small prototype and test it with real users.`);
 byId('idea-feedback').textContent='Project brief created from your inputs.';
});
byId('copy-idea')?.addEventListener('click',()=>copyText(value('idea-output'),byId('idea-feedback')));
byId('build-code')?.addEventListener('click',()=>{
 const stack=value('code-stack'),task=value('code-task'),constraints=value('code-constraints');
 if(!stack||!task){byId('code-feedback').textContent='Add a language/stack and describe the task.';return;}
 setOutput('code-output',`Act as a senior software engineer specializing in ${stack}.\n\nTASK\n${task}\n\nPROJECT CONSTRAINTS\n${constraints||'Ask for the existing architecture and version details before making assumptions.'}\n\nENGINEERING REQUIREMENTS\n- Explain the proposed approach before changing code.\n- Produce complete, maintainable implementation details.\n- Validate inputs and handle errors safely.\n- Consider security, accessibility and performance.\n- Include tests and exact verification commands.\n- Do not invent files, dependencies, APIs or successful test results.\n- Identify assumptions and unresolved risks.`);
 byId('code-feedback').textContent='Coding prompt prepared for your AI coding model.';
});
byId('copy-code')?.addEventListener('click',()=>copyText(value('code-output'),byId('code-feedback')));
